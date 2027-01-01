import type { IncomingMessage, ServerResponse } from "node:http";
import { TaskFlowClient } from "./client.js";
import { SIGNATURE_HEADER, verifySignature } from "./signature.js";
import type { EnqueueOptions, Job } from "./types.js";

/** Throw this in a job when trying again can't help, such as an order that doesn't exist. */
export class PermanentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentError";
  }
}

/** What a job knows about itself. `id` stays the same when the job is tried again. */
export interface JobInfo {
  id: string;
  type: string;
  attempt: number;
  maxAttempts: number | null;
}

/** A job is a function that gets its data, and may return a result to save. */
export type JobFunction = (data: never, job: JobInfo) => unknown;
export type JobFunctions = Record<string, JobFunction>;
export type JobData<F extends JobFunction> = Parameters<F> extends [infer Data, ...unknown[]] ? Data : Record<string, never>;

export interface RunOptions extends Omit<EnqueueOptions, "idempotencyKey" | "targetUrl"> {
  /** The same job with the same key is only accepted once. Use what it is about, such as the payment's id. */
  key?: string;
}

export interface TaskFlowOptions<Jobs extends JobFunctions> {
  /** Every job of your app, by name. */
  jobs: Jobs;
  /** Where TaskFlow runs. Default: TASKFLOW_URL. */
  url?: string;
  /** Default: TASKFLOW_API_KEY. */
  apiKey?: string;
  /** Proves that a request comes from TaskFlow. Default: TASKFLOW_SIGNING_SECRET. */
  signingSecret?: string;
  /** Your app's address, as TaskFlow reaches it. Default: APP_URL. */
  appUrl?: string;
  /** Where your app serves `handler` or `nodeHandler`. Default: /api/taskflow. */
  path?: string;
}

export interface TaskFlow<Jobs extends JobFunctions> {
  /** Run one of your jobs in the background. */
  run<Name extends keyof Jobs & string>(name: Name, data: JobData<Jobs[Name]>, options?: RunOptions): Promise<Job>;
  /** Receives jobs in frameworks with web requests, such as Next.js: `export const POST = taskflow.handler`. */
  handler: (request: Request) => Promise<Response>;
  /** Receives jobs in Express and plain Node.js. Register it before `express.json()`. */
  nodeHandler: (request: IncomingMessage, response: ServerResponse) => Promise<void>;
  /** Everything else: schedules, reading a job, waiting for its result. */
  readonly client: TaskFlowClient;
}

interface Answer {
  status: number;
  body: unknown;
}

/** TaskFlow's API accepts 1 MB, so a real job always fits. */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/** Connects your app to TaskFlow: `run` sends your jobs, and `handler` receives them when it is time. */
export function createTaskFlow<Jobs extends JobFunctions>(options: TaskFlowOptions<Jobs>): TaskFlow<Jobs> {
  // Settings are read on first use, because they are often missing while an app is being built.
  const setting = (value: string | undefined, variable: string): string => {
    const found = value ?? process.env[variable];
    if (!found) throw new Error(`TaskFlow: ${variable} is not set`);
    return found;
  };

  let client: TaskFlowClient | undefined;
  const getClient = () =>
    (client ??= new TaskFlowClient({
      baseUrl: setting(options.url, "TASKFLOW_URL"),
      apiKey: setting(options.apiKey, "TASKFLOW_API_KEY"),
    }));

  const receive = async (rawBody: string, signature: string | null | undefined): Promise<Answer> => {
    if (!verifySignature(setting(options.signingSecret, "TASKFLOW_SIGNING_SECRET"), rawBody, signature)) {
      return { status: 401, body: { error: "bad signature" } };
    }
    const { job_id, type, attempt, max_attempts, payload } = JSON.parse(rawBody) as {
      job_id: string;
      type: string;
      attempt: number;
      max_attempts: number | null;
      payload: never;
    };
    const job = Object.hasOwn(options.jobs, type) ? options.jobs[type] : undefined;
    if (!job) return { status: 404, body: { error: `this app has no job "${type}"` } };
    try {
      const result = await job(payload, { id: job_id, type, attempt, maxAttempts: max_attempts });
      return { status: 200, body: result };
    } catch (error) {
      const status = error instanceof PermanentError ? 422 : 500;
      return { status, body: { error: error instanceof Error ? error.message : String(error) } };
    }
  };

  return {
    run: async (name, data, { key, ...rest } = {}) => {
      const targetUrl = new URL(options.path ?? "/api/taskflow", setting(options.appUrl, "APP_URL")).href;
      return getClient().enqueue(name, data as Record<string, unknown>, {
        ...rest,
        targetUrl,
        ...(key === undefined ? {} : { idempotencyKey: `${name}:${key}` }),
      });
    },

    handler: async (request) => {
      const { status, body } = await receive(await request.text(), request.headers.get(SIGNATURE_HEADER));
      return new Response(toJson(body), { status, headers: { "content-type": "application/json" } });
    },

    nodeHandler: async (request, response) => {
      const answer = await readBody(request)
        .then((raw) => receive(raw, request.headers[SIGNATURE_HEADER] as string | undefined))
        .catch((error: unknown): Answer => ({ status: 500, body: { error: (error as Error).message } }));
      response.writeHead(answer.status, { "content-type": "application/json" }).end(toJson(answer.body));
    },

    get client() {
      return getClient();
    },
  };
}

/** The job is already done here, so a result that can't be saved must not make it run again. */
function toJson(body: unknown): string {
  try {
    return JSON.stringify(body) ?? "null";
  } catch {
    return JSON.stringify({ note: "the result could not be saved as JSON" });
  }
}

async function readBody(request: IncomingMessage): Promise<string> {
  if (request.readableEnded) {
    throw new Error("TaskFlow: the request was already read. Register nodeHandler before express.json()");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("TaskFlow: the request is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
