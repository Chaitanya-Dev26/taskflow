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

export interface JobDetail extends JobRow {
  attempts_detail: AttemptRow[];
  logs: LogRow[];
}

/** Data-access boundary for jobs; the API depends on this interface (easy to fake in tests). */
export interface JobsRepo {
  create(job: NewJob): Promise<JobRow>;
  get(id: string): Promise<JobDetail | null>;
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
  };
}
