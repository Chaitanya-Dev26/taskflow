export type Queue = "high" | "default" | "low";
export type JobState = "scheduled" | "queued" | "running" | "retrying" | "succeeded" | "dead" | "cancelled";

export interface Job<P = Record<string, unknown>, R = unknown> {
  id: string;
  type: string;
  queue: Queue;
  payload: P;
  state: JobState;
  attempts: number;
  max_attempts: number | null;
  timeout_s: number | null;
  run_at: string;
  idempotency_key: string | null;
  worker_id: string | null;
  last_error: string | null;
  result: R | null;
  schedule_id: string | null;
  target_url: string | null;
  callback_url: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface JobDetail<P = Record<string, unknown>, R = unknown> extends Job<P, R> {
  attempts_detail: { attempt_no: number; worker_id: string; outcome: string | null; error: string | null; duration_ms: number | null }[];
  logs: { attempt_no: number; level: string; message: string; ts: string }[];
}

export interface EnqueueOptions {
  queue?: Queue;
  /** Run after a delay: milliseconds or "30s" / "10m" / "2h" / "1d". */
  delay?: number | string;
  /** Run at (or after) this time. */
  runAt?: Date | string;
  maxAttempts?: number;
  timeoutSeconds?: number;
  /**
   * Deduplicates submissions. Defaults to a random UUID per `enqueue()` call so that the
   * SDK's automatic retries are safe; pass your own (e.g. `welcome:${userId}`) to dedupe
   * across calls.
   */
  idempotencyKey?: string;
  /** HTTP target mode: TaskFlow POSTs the job to this URL in your app. */
  targetUrl?: string;
  /** TaskFlow POSTs the final result here. */
  callbackUrl?: string;
}

export interface Schedule {
  id: string;
  name: string;
  cron_expr: string;
  timezone: string;
  job_type: string;
  payload: Record<string, unknown>;
  queue: Queue;
  max_attempts: number | null;
  timeout_s: number | null;
  target_url: string | null;
  enabled: boolean;
  next_run_at: string | null;
  last_run_at: string | null;
}

export interface ScheduleInput {
  name: string;
  cron: string;
  type: string;
  payload?: Record<string, unknown>;
  timezone?: string;
  queue?: Queue;
  maxAttempts?: number;
  timeoutSeconds?: number;
  /** HTTP target mode: TaskFlow POSTs the jobs of this schedule to this URL in your app. */
  targetUrl?: string;
  enabled?: boolean;
}
