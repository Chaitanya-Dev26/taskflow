import type { Db } from "./pool.js";
import { withTx } from "./pool.js";

export type JobState =
  | "scheduled" | "queued" | "running" | "retrying" | "succeeded" | "dead" | "cancelled";

export interface JobRow {
  id: string;
  type: string;
  queue: string;
  payload: unknown;
  state: JobState;
  attempts: number;
  max_attempts: number | null;
  timeout_s: number | null;
  run_at: Date;
  idempotency_key: string | null;
  worker_id: string | null;
  last_error: string | null;
  result: unknown;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
}

export interface AttemptRow {
  attempt_no: number;
  worker_id: string;
  started_at: Date;
  finished_at: Date | null;
  outcome: string | null;
  error: string | null;
  duration_ms: number | null;
}

export interface LogRow {
  id: string;
  attempt_no: number;
  level: string;
  message: string;
  ts: Date;
}

export interface NewJob {
  type: string;
  queue: string;
  payload: Record<string, unknown>;
  maxAttempts?: number;
  timeoutS?: number;
}

export interface JobFilter {
  state?: JobState;
  type?: string;
  queue?: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface WorkerRow {
  id: string;
  hostname: string;
  pid: number;
  queues: string[];
  status: string;
  started_at: Date;
  last_heartbeat_at: Date;
  jobs_processed: string;
  current_job_id: string | null;
  heartbeat_age_s: number;
}

export type RetryResult = { ok: true } | { ok: false; reason: "not_found" | "invalid_state"; state?: JobState };

export interface JobDetail extends JobRow {
  attempts_detail: AttemptRow[];
  logs: LogRow[];
}

/** Data-access boundary for jobs; the API depends on this interface (easy to fake in tests). */
export interface JobsRepo {
  create(job: NewJob): Promise<JobRow>;
  get(id: string): Promise<JobDetail | null>;
  list(filter: JobFilter, limit: number, cursor?: string): Promise<Page<JobRow>>;
  /** Re-queue a dead/cancelled job, granting `extraAttempts` more attempts. */
  retry(id: string, extraAttempts: number): Promise<RetryResult>;
  /** Bulk re-queue dead jobs matching the filter. Returns how many were re-queued. */
  replayDead(filter: Omit<JobFilter, "state">, limit: number, extraAttempts: number): Promise<number>;
  listWorkers(): Promise<WorkerRow[]>;
}

/** Cursor = "<created_at in epoch microseconds>_<id>" (exact; JS Dates would lose µs). */
function decodeCursor(cursor: string): [string, string] | null {
  const m = /^(\d{1,20})_([0-9a-f-]{36})$/.exec(cursor);
  return m ? [m[1]!, m[2]!] : null;
}

const JOB_COLUMNS = `id, type, queue, payload, state, attempts, max_attempts, timeout_s, run_at,
  idempotency_key, worker_id, last_error, result, created_at, started_at, finished_at`;

export function createJobsRepo(db: Db): JobsRepo {
  return {
    async create(job) {
      // Job row + outbox row in ONE transaction: either both exist or neither does.
      return withTx(db, async (tx) => {
        const { rows } = await tx.query<JobRow>(
          `INSERT INTO jobs (type, queue, payload, state, max_attempts, timeout_s)
           VALUES ($1, $2, $3, 'queued', $4, $5)
           RETURNING ${JOB_COLUMNS}`,
          [job.type, job.queue, JSON.stringify(job.payload), job.maxAttempts ?? null, job.timeoutS ?? null],
        );
        const row = rows[0]!;
        await tx.query(
          `INSERT INTO outbox (job_id, queue, target, run_at) VALUES ($1, $2, 'ready', $3)`,
          [row.id, row.queue, row.run_at],
        );
        return row;
      });
    },

    async get(id) {
      const { rows } = await db.query<JobRow>(`SELECT ${JOB_COLUMNS} FROM jobs WHERE id = $1`, [id]);
      const job = rows[0];
      if (!job) return null;
      const [attempts, logs] = await Promise.all([
        db.query<AttemptRow>(
          `SELECT attempt_no, worker_id, started_at, finished_at, outcome, error, duration_ms
           FROM job_attempts WHERE job_id = $1 ORDER BY attempt_no`,
          [id],
        ),
        db.query<LogRow>(
          `SELECT id, attempt_no, level, message, ts FROM job_logs
           WHERE job_id = $1 ORDER BY id LIMIT 500`,
          [id],
        ),
      ]);
      return { ...job, attempts_detail: attempts.rows, logs: logs.rows };
    },

    async list(filter, limit, cursor) {
      const c = cursor ? decodeCursor(cursor) : null;
      const { rows } = await db.query<JobRow & { cursor_us: string }>(
        `SELECT ${JOB_COLUMNS}, (extract(epoch FROM created_at) * 1000000)::bigint::text AS cursor_us
           FROM jobs
          WHERE ($1::text IS NULL OR state = $1)
            AND ($2::text IS NULL OR type = $2)
            AND ($3::text IS NULL OR queue = $3)
            AND ($4::bigint IS NULL OR (created_at, id) <
                 ('epoch'::timestamptz + $4::bigint * interval '1 microsecond', $5::uuid))
          ORDER BY created_at DESC, id DESC
          LIMIT $6`,
        [filter.state ?? null, filter.type ?? null, filter.queue ?? null, c?.[0] ?? null, c?.[1] ?? null, limit + 1],
      );
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];
      const items = page.map(({ cursor_us: _c, ...job }) => job);
      return { items, nextCursor: rows.length > limit && last ? `${last.cursor_us}_${last.id}` : null };
    },

    async retry(id, extraAttempts) {
      const { rowCount } = await db.query(
        `WITH upd AS (
           UPDATE jobs SET state = 'queued', run_at = now(), finished_at = NULL, worker_id = NULL,
                           max_attempts = attempts + $2
            WHERE id = $1 AND state IN ('dead', 'cancelled')
            RETURNING id, queue, run_at)
         INSERT INTO outbox (job_id, queue, target, run_at)
         SELECT id, queue, 'ready', run_at FROM upd`,
        [id, extraAttempts],
      );
      if (rowCount === 1) return { ok: true };
      const { rows } = await db.query<{ state: JobState }>(`SELECT state FROM jobs WHERE id = $1`, [id]);
      return rows[0] ? { ok: false, reason: "invalid_state", state: rows[0].state } : { ok: false, reason: "not_found" };
    },

    async replayDead(filter, limit, extraAttempts) {
      const { rowCount } = await db.query(
        `WITH picked AS (
           SELECT id FROM jobs
            WHERE state = 'dead'
              AND ($1::text IS NULL OR type = $1)
              AND ($2::text IS NULL OR queue = $2)
            ORDER BY finished_at
            LIMIT $3
            FOR UPDATE SKIP LOCKED),
         upd AS (
           UPDATE jobs j SET state = 'queued', run_at = now(), finished_at = NULL, worker_id = NULL,
                             max_attempts = j.attempts + $4
             FROM picked WHERE j.id = picked.id
           RETURNING j.id, j.queue, j.run_at)
         INSERT INTO outbox (job_id, queue, target, run_at)
         SELECT id, queue, 'ready', run_at FROM upd`,
        [filter.type ?? null, filter.queue ?? null, limit, extraAttempts],
      );
      return rowCount ?? 0;
    },

    async listWorkers() {
      const { rows } = await db.query<WorkerRow>(
        `SELECT id, hostname, pid, queues, status, started_at, last_heartbeat_at,
                jobs_processed::text, current_job_id,
                extract(epoch FROM now() - last_heartbeat_at)::float8 AS heartbeat_age_s
           FROM workers
          ORDER BY (status = 'active') DESC, started_at DESC
          LIMIT 200`,
      );
      return rows;
    },
  };
}
