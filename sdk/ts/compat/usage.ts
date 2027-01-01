// A customer's TypeScript project that uses every public export of @taskflow/client.
// scripts/check-compat.sh type-checks this against several TypeScript versions, so a change
// that breaks customers on older (or newer) compilers fails CI before it ships.
import { createServer } from "node:http";
import {
  PermanentError,
  SIGNATURE_HEADER,
  TaskFlowClient,
  TaskFlowError,
  createTaskFlow,
  parseDuration,
  verifySignature,
  type EnqueueOptions,
  type Job,
  type JobDetail,
  type JobInfo,
  type JobState,
  type Queue,
  type RunOptions,
  type Schedule,
  type ScheduleInput,
  type TaskFlowClientOptions,
} from "@taskflow/client";

const options: TaskFlowClientOptions = { baseUrl: "http://localhost:8080", apiKey: "k", maxRetries: 2 };
const tf = new TaskFlowClient(options);
const queue: Queue = "high";
const enqueue: EnqueueOptions = { delay: "10m", queue, idempotencyKey: "welcome:1", callbackUrl: "https://app/cb" };
const input: ScheduleInput = { name: "nightly", cron: "0 2 * * *", type: "report", timezone: "Asia/Kolkata", targetUrl: "https://app/jobs" };

export async function customerCode(): Promise<void> {
  const job: Job<{ userId: number }> = await tf.enqueue("send_welcome_email", { userId: 1 }, enqueue);
  const done: JobDetail<never, { sent: boolean }> = await tf.waitFor<{ sent: boolean }>(job.id, { timeoutMs: 1000 });
  const state: JobState = done.state;
  const sent: boolean | undefined = done.result?.sent;
  const page = await tf.listJobs({ state: "dead", limit: 10 });
  const schedule: Schedule = await tf.schedules.create(input);
  const target = await tf.targets.register("make_invoice", "https://app/jobs/invoice");
  const ms: number = parseDuration("30s");
  const valid: boolean = verifySignature("secret", "{}", null);
  console.log(state, sent, page.next_cursor, schedule.next_run_at, target.secret, ms, valid, SIGNATURE_HEADER);
}

interface Order {
  orderId: string;
}

const taskflow = createTaskFlow({
  jobs: {
    create_invoice: async ({ orderId }: Order) => ({ number: `INV-${orderId}` }),
    send_email: async ({ to }: { to: string }, job: JobInfo) => {
      if (!to) throw new PermanentError(`${job.id} has no address`);
    },
    clean_up: () => undefined,
  },
});

export const POST: (request: Request) => Promise<Response> = taskflow.handler;
export const server = createServer(taskflow.nodeHandler);

export async function afterPayment(paymentId: string): Promise<void> {
  const options: RunOptions = { key: paymentId, delay: "5m", maxAttempts: 5 };
  const job: Job = await taskflow.run("create_invoice", { orderId: "1042" }, options);
  await taskflow.run("clean_up", {});
  await taskflow.client.waitFor(job.id);
  // @ts-expect-error: no such job
  await taskflow.run("create_invoise", { orderId: "1042" });
  // @ts-expect-error: wrong data for this job
  await taskflow.run("send_email", { orderId: "1042" });
}

customerCode().catch((err: unknown) => {
  if (err instanceof TaskFlowError) console.log(err.status, err.code, err.message);
});
