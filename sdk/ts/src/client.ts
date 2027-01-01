import { randomUUID } from "node:crypto";
import { parseDuration } from "./duration.js";
import type { EnqueueOptions, Job, JobDetail, JobState, Schedule, ScheduleInput } from "./types.js";

export class TaskFlowError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "TaskFlowError";
  }
}

export interface TaskFlowClientOptions {
  baseUrl: string;
  apiKey: string;
  /** Retries for network errors and 5xx (only for requests that are safe to repeat). Default 3. */
  maxRetries?: number;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

const FINAL: JobState[] = ["succeeded", "dead", "cancelled"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class TaskFlowClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: TaskFlowClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.fetchImpl = opts.fetch ?? fetch;
  }

  /** Submit a job. Safe to retry: an idempotency key is always sent. */
  async enqueue<P extends Record<string, unknown>>(type: string, payload: P = {} as P, options: EnqueueOptions = {}): Promise<Job<P>> {
    const body: Record<string, unknown> = { type, payload };
    if (options.queue) body.queue = options.queue;
    if (options.delay !== undefined) body.delay_ms = parseDuration(options.delay);
    if (options.runAt !== undefined) body.run_at = new Date(options.runAt).toISOString();
    if (options.maxAttempts !== undefined) body.max_attempts = options.maxAttempts;
    if (options.timeoutSeconds !== undefined) body.timeout_s = options.timeoutSeconds;
    if (options.targetUrl) body.target_url = options.targetUrl;
    if (options.callbackUrl) body.callback_url = options.callbackUrl;
    const key = options.idempotencyKey ?? `sdk:${randomUUID()}`;
    const res = await this.request<{ job: Job<P> }>("POST", "/v1/jobs", body, { "idempotency-key": key }, true);
    return res.job;
  }

  async getJob<P = Record<string, unknown>, R = unknown>(id: string): Promise<JobDetail<P extends Record<string, unknown> ? P : never, R>> {
    return (await this.request<{ job: JobDetail<never, R> }>("GET", `/v1/jobs/${encodeURIComponent(id)}`)).job as never;
  }

  async listJobs(filter: { state?: JobState; type?: string; queue?: string; limit?: number; cursor?: string } = {}) {
    const qs = new URLSearchParams(Object.entries(filter).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
    return this.request<{ jobs: Job[]; next_cursor: string | null }>("GET", `/v1/jobs?${qs}`);
  }

  async cancel(id: string): Promise<Job> {
    return (await this.request<{ job: Job }>("POST", `/v1/jobs/${encodeURIComponent(id)}/cancel`)).job;
  }

  async retry(id: string, extraAttempts = 1): Promise<Job> {
    return (await this.request<{ job: Job }>("POST", `/v1/jobs/${encodeURIComponent(id)}/retry`, { extra_attempts: extraAttempts })).job;
  }

  /** Poll until the job reaches a final state (succeeded / dead / cancelled). */
  async waitFor<R = unknown>(id: string, { timeoutMs = 60_000, pollMs = 250 } = {}): Promise<JobDetail<never, R>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const job = await this.getJob<never, R>(id);
      if (FINAL.includes(job.state)) return job;
      if (Date.now() + pollMs > deadline) throw new TaskFlowError(`Timed out waiting for job ${id} (state: ${job.state})`, 0, "timeout");
      await sleep(pollMs);
    }
  }

  readonly schedules = {
    list: async () => (await this.request<{ schedules: Schedule[] }>("GET", "/v1/schedules")).schedules,
    create: async (s: ScheduleInput) =>
      (
        await this.request<{ schedule: Schedule }>("POST", "/v1/schedules", {
          name: s.name,
          cron_expr: s.cron,
          job_type: s.type,
          payload: s.payload ?? {},
          timezone: s.timezone ?? "UTC",
          queue: s.queue ?? "default",
          max_attempts: s.maxAttempts,
          timeout_s: s.timeoutSeconds,
          target_url: s.targetUrl,
          enabled: s.enabled ?? true,
        })
      ).schedule,
    trigger: async (id: string) => (await this.request<{ job: Job }>("POST", `/v1/schedules/${id}/trigger`)).job,
    delete: async (id: string) => {
      await this.request("DELETE", `/v1/schedules/${id}`);
    },
  };

  readonly targets = {
    /** Route a job type to an endpoint in your app. Returns the signing secret on creation. */
    register: async (jobType: string, url: string, opts: { timeoutSeconds?: number } = {}) =>
      (
        await this.request<{ target: { job_type: string; url: string; secret?: string } }>(
          "PUT",
          `/v1/targets/${encodeURIComponent(jobType)}`,
          { url, timeout_s: opts.timeoutSeconds ?? 30 },
          {},
          true,
        )
      ).target,
  };

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
    retrySafe = method === "GET",
  ): Promise<T> {
    const maxRetries = retrySafe ? (this.opts.maxRetries ?? 3) : 0;
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method,
          headers: { "x-api-key": this.opts.apiKey, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000),
        });
      } catch (err) {
        if (attempt < maxRetries) {
          await sleep(100 * 2 ** attempt);
          continue;
        }
        throw new TaskFlowError(`Request failed: ${(err as Error).message}`, 0, "network_error");
      }
      if (res.status >= 500 && attempt < maxRetries) {
        await sleep(100 * 2 ** attempt);
        continue;
      }
      if (res.status === 204) return undefined as T;
      const data = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string; details?: unknown } };
      if (!res.ok) {
        throw new TaskFlowError(data.error?.message ?? `HTTP ${res.status}`, res.status, data.error?.code ?? "http_error", data.error?.details);
      }
      return data as T;
    }
  }
}
