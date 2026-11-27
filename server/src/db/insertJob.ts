import type { Tx } from "./pool.js";
import type { JobRow } from "./jobs.js";

export const JOB_COLUMNS = `id, type, queue, payload, state, attempts, max_attempts, timeout_s, run_at,
  idempotency_key, worker_id, last_error, result, created_at, started_at, finished_at, schedule_id,
  target_url, callback_url, request_id`;

export interface InsertJob {
  type: string;
  queue: string;
  payload: Record<string, unknown>;
  maxAttempts?: number | null;
  timeoutS?: number | null;
  /** Run no earlier than this. Omitted = now. */
  runAt?: Date | null;
  delayMs?: number | null;
  idempotencyKey?: string | null;
  scheduleId?: string | null;
  idempotencyFingerprint?: string | null;
  /** HTTP target mode: POST the job to this URL instead of running a Python handler. */
  targetUrl?: string | null;
  /** POST the job's final result here when it reaches succeeded/dead/cancelled. */
  callbackUrl?: string | null;
  /** API request id, stored for end-to-end tracing (API log → job → worker logs). */
  requestId?: string | null;
}

/**
 * Insert a job and its outbox row inside the caller's transaction.
 *
 * - run_at in the future -> state `scheduled`, outbox target `delayed`; otherwise `queued`/`ready`.
 * - With an idempotency key that already exists, nothing is inserted and `null` is returned.
 * run_at is computed with Postgres' clock (not the API host's) so claim checks are consistent.
 */
export async function insertJobWithOutbox(tx: Tx, job: InsertJob): Promise<JobRow | null> {
  const { rows } = await tx.query<JobRow>(
    `WITH t AS (
       SELECT COALESCE($6::timestamptz, now() + make_interval(secs => COALESCE($7::float8, 0) / 1000.0)) AS run_at
     )
     INSERT INTO jobs (type, queue, payload, max_attempts, timeout_s, run_at, state,
                       idempotency_key, schedule_id, idempotency_fingerprint, target_url, callback_url, request_id)
     SELECT $1, $2, $3, $4, $5, t.run_at,
            CASE WHEN t.run_at > now() THEN 'scheduled' ELSE 'queued' END, $8, $9, $10, $11, $12, $13
       FROM t
     ON CONFLICT (idempotency_key) DO NOTHING
     RETURNING ${JOB_COLUMNS}`,
    [
      job.type,
      job.queue,
      JSON.stringify(job.payload),
      job.maxAttempts ?? null,
      job.timeoutS ?? null,
      job.runAt ?? null,
      job.delayMs ?? null,
      job.idempotencyKey ?? null,
      job.scheduleId ?? null,
      job.idempotencyFingerprint ?? null,
      job.targetUrl ?? null,
      job.callbackUrl ?? null,
      job.requestId ?? null,
    ],
  );
  const row = rows[0];
  if (!row) return null;
  await tx.query(`INSERT INTO outbox (job_id, queue, target, run_at) VALUES ($1, $2, $3, $4)`, [
    row.id,
    row.queue,
    row.state === "scheduled" ? "delayed" : "ready",
    row.run_at,
  ]);
  return row;
}
