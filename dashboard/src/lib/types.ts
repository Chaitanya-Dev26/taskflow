export type Queue = "high" | "default" | "low";
export type JobState = "scheduled" | "queued" | "running" | "retrying" | "succeeded" | "dead" | "cancelled";

export interface Job {
  id: string;
  type: string;
  queue: Queue;
  payload: unknown;
  state: JobState;
  attempts: number;
  max_attempts: number | null;
  timeout_s: number | null;
  run_at: string;
  idempotency_key: string | null;
  worker_id: string | null;
  last_error: string | null;
  result: unknown;
  schedule_id: string | null;
  target_url: string | null;
  callback_url: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface Attempt {
  attempt_no: number;
  worker_id: string;
  started_at: string;
  finished_at: string | null;
  outcome: "succeeded" | "failed" | "timed_out" | "lost" | null;
  error: string | null;
  duration_ms: number | null;
}

export interface LogLine {
  id: string;
  attempt_no: number;
  level: string;
  message: string;
  ts: string;
}

export interface JobDetail extends Job {
  attempts_detail: Attempt[];
  logs: LogLine[];
}

export interface QueueStats {
  name: Queue;
  paused: boolean;
  ready_depth: number;
  counts: Partial<Record<JobState, number>>;
  oldest_waiting_s: number | null;
}

export interface Worker {
  id: string;
  hostname: string;
  pid: number;
  queues: string[];
  status: "active" | "stopping" | "stopped" | "dead";
  started_at: string;
  last_heartbeat_at: string;
  jobs_processed: string;
  current_job_id: string | null;
  heartbeat_age_s: number;
}

export interface Schedule {
  id: string;
  name: string;
  cron_expr: string;
  timezone: string;
  job_type: string;
  payload: Record<string, unknown>;
  queue: Queue;
  enabled: boolean;
  next_run_at: string | null;
  last_run_at: string | null;
  last_job_id: string | null;
}

export interface Target {
  job_type: string;
  url: string;
  timeout_s: number;
  enabled: boolean;
  secret?: string;
  updated_at: string;
}

export interface StatsBucket {
  t: string;
  succeeded: number;
  failed: number;
  timed_out: number;
  lost: number;
  p50_ms: number | null;
  p95_ms: number | null;
}

export interface Stats {
  window_min: number;
  bucket_s: number;
  buckets: StatsBucket[];
  totals_by_state: Partial<Record<JobState, number>>;
}
