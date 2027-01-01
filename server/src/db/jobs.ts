import { JOB_COLUMNS, insertJobWithOutbox, type InsertJob } from "./insertJob.js";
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
  schedule_id: string | null;
  target_url: string | null;
  callback_url: string | null;
  request_id: string | null;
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

export type NewJob = InsertJob;

export interface JobFilter {
  ids?: string[];
  state?: JobState;
  type?: string;
  queue?: string;
  /** Words in the type, idempotency key or payload, in any order. It reads every job: about 2 s for a million. */
  search?: string;
  /** Text in the last error. */
  error?: string;
  /** Leaves out jobs that finished before this time. */
  finishedAfter?: Date;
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

export class IdempotencyConflictError extends Error {}

export interface CreateResult {
  job: JobRow;
  /** false = the idempotency key was already used by an identical request; `job` is that job. */
  created: boolean;
}

export type CancelResult = { ok: true; job: JobRow } | { ok: false; reason: "not_found" | "invalid_state"; state?: JobState };

export type RetryResult = { ok: true } | { ok: false; reason: "not_found" | "invalid_state"; state?: JobState };

export interface JobDetail extends JobRow {
  attempts_detail: AttemptRow[];
  logs: LogRow[];
}

/** Data-access boundary for jobs; the API depends on this interface (easy to fake in tests). */
export interface JobsRepo {
  create(job: NewJob): Promise<CreateResult>;
  /** Cancel a job that has not started (scheduled / queued / retrying). */
  cancel(id: string): Promise<CancelResult>;
  get(id: string): Promise<JobDetail | null>;
  list(filter: JobFilter, limit: number, cursor?: string): Promise<Page<JobRow>>;
  count(filter: JobFilter): Promise<number>;
  /** Re-queue a dead/cancelled job, granting `extraAttempts` more attempts. */
  retry(id: string, extraAttempts: number): Promise<RetryResult>;
  /** Bulk re-queue dead jobs matching the filter, oldest first. Returns their ids. */
  replayDead(filter: Omit<JobFilter, "state">, limit: number, extraAttempts: number): Promise<string[]>;
  listWorkers(): Promise<WorkerRow[]>;
}

/** Cursor = "<created_at in epoch microseconds>_<id>" (exact; JS Dates would lose µs). */
function decodeCursor(cursor: string): [string, string] | null {
  const m = /^(\d{1,20})_([0-9a-f-]{36})$/.exec(cursor);
  return m ? [m[1]!, m[2]!] : null;
}

/** A JobFilter in SQL. It uses $1 to $7, which `filterValues` fills in. */
const MATCHES_FILTER = `($1::uuid[] IS NULL OR id = ANY($1))
            AND ($2::text IS NULL OR state = $2)
            AND ($3::text IS NULL OR type = $3)
            AND ($4::text IS NULL OR queue = $4)
            AND ($5::text[] IS NULL OR lower(concat_ws(' ', type, idempotency_key, payload)) LIKE ALL ($5))
            AND ($6::text IS NULL OR lower(last_error) LIKE $6)
            AND ($7::timestamptz IS NULL OR finished_at IS NULL OR finished_at > $7)`;

/** The SQL pattern for a text that contains this one, in upper or lower case. */
const containing = (text: string) => `%${text.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;

const filterValues = ({ ids, state, type, queue, search, error, finishedAfter }: JobFilter) =>
  [ids, state, type, queue, search?.split(/\s+/).map(containing), error && containing(error), finishedAfter].map(
    (value) => value ?? null,
  );

export function createJobsRepo(db: Db): JobsRepo {
  return {
    async create(job) {
      // Job row + outbox row in ONE transaction: either both exist or neither does.
      const row = await withTx(db, (tx) => insertJobWithOutbox(tx, job));
      if (row) return { job: row, created: true };
      // Idempotency key already used: return the original job if the request matches.
      const { rows } = await db.query<JobRow & { idempotency_fingerprint: string | null }>(
        `SELECT ${JOB_COLUMNS}, idempotency_fingerprint FROM jobs WHERE idempotency_key = $1`,
        [job.idempotencyKey],
      );
      const existing = rows[0];
      if (!existing) throw new Error("idempotency conflict but no existing job found");
      const { idempotency_fingerprint: fp, ...existingJob } = existing;
      if (fp !== (job.idempotencyFingerprint ?? null)) {
        throw new IdempotencyConflictError(
          `Idempotency-Key "${job.idempotencyKey}" was already used with a different request`,
        );
      }
      return { job: existingJob, created: false };
    },

    async cancel(id) {
      const { rows } = await db.query<JobRow>(
        `UPDATE jobs SET state = 'cancelled', finished_at = now()
          WHERE id = $1 AND state IN ('scheduled', 'queued', 'retrying')
          RETURNING ${JOB_COLUMNS}`,
        [id],
      );
      if (rows[0]) return { ok: true, job: rows[0] };
      const cur = await db.query<{ state: JobState }>(`SELECT state FROM jobs WHERE id = $1`, [id]);
      return cur.rows[0]
        ? { ok: false, reason: "invalid_state", state: cur.rows[0].state }
        : { ok: false, reason: "not_found" };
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
        // The newest lines, because those explain why the job failed (ISSUE-049).
        db.query<LogRow>(
          `SELECT * FROM (
             SELECT id, attempt_no, level, message, ts FROM job_logs
              WHERE job_id = $1 ORDER BY id DESC LIMIT 500) newest
           ORDER BY id`,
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
          WHERE ${MATCHES_FILTER}
            AND ($8::bigint IS NULL OR (created_at, id) <
                 ('epoch'::timestamptz + $8::bigint * interval '1 microsecond', $9::uuid))
          ORDER BY created_at DESC, id DESC
          LIMIT $10`,
        [...filterValues(filter), c?.[0] ?? null, c?.[1] ?? null, limit + 1],
      );
      const page = rows.slice(0, limit);
      const last = page[page.length - 1];
      const items = page.map(({ cursor_us: _c, ...job }) => job);
      return { items, nextCursor: rows.length > limit && last ? `${last.cursor_us}_${last.id}` : null };
    },

    async count(filter) {
      const { rows } = await db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM jobs WHERE ${MATCHES_FILTER}`,
        filterValues(filter),
      );
      return rows[0]!.n;
    },

    async retry(id, extraAttempts) {
      const { rowCount } = await db.query(
        `WITH upd AS (
           UPDATE jobs SET state = 'queued', run_at = now(), finished_at = NULL, worker_id = NULL,
                           unhandled_since = NULL, max_attempts = attempts + $2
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
      const { rows } = await db.query<{ job_id: string }>(
        `WITH picked AS (
           SELECT id FROM jobs
            WHERE ${MATCHES_FILTER}
            ORDER BY finished_at
            LIMIT $8
            FOR UPDATE SKIP LOCKED),
         upd AS (
           UPDATE jobs j SET state = 'queued', run_at = now(), finished_at = NULL, worker_id = NULL,
                             unhandled_since = NULL, max_attempts = j.attempts + $9
             FROM picked WHERE j.id = picked.id
           RETURNING j.id, j.queue, j.run_at)
         INSERT INTO outbox (job_id, queue, target, run_at)
         SELECT id, queue, 'ready', run_at FROM upd
         RETURNING job_id`,
        [...filterValues({ ...filter, state: "dead" }), limit, extraAttempts],
      );
      return rows.map((row) => row.job_id);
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
