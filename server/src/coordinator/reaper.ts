import type { Db } from "../db/pool.js";
import { withTx } from "../db/pool.js";
import type { Logger } from "../lib/logger.js";
import { recovered } from "../lib/metrics.js";
import type { Redis } from "../redis/client.js";
import { keys } from "../redis/keys.js";

export type RecoveryOutcome = "requeued" | "dead" | "restored" | "skipped" | "missing";

export interface ReapResult {
  workerId: string;
  jobs: Record<string, RecoveryOutcome>;
}

const DEFAULT_MAX_ATTEMPTS = 3;

/**
 * Finds workers whose heartbeat key (`tf:alive:{id}`, TTL 15s) has expired and recovers
 * every job id left in their processing list.
 *
 * Per job id (in a Postgres transaction, row locked):
 *  - running on the dead worker   -> attempt marked `lost`; job -> retrying (or dead if out
 *                                    of attempts); requeued through the outbox
 *  - queued/retrying/scheduled    -> the worker took the id from Redis but died before
 *                                    claiming it; put the id back via the outbox ("restored")
 *  - anything else                -> already finished or owned by another worker; drop it
 */
export class Reaper {
  constructor(
    private readonly db: Db,
    private readonly redis: Redis,
    private readonly logger: Logger,
  ) {}

  async reapDeadWorkers(): Promise<ReapResult[]> {
    const workerIds = await this.redis.smembers(keys.workers);
    const results: ReapResult[] = [];
    for (const workerId of workerIds) {
      if (await this.redis.exists(keys.alive(workerId))) continue;
      results.push(await this.reapWorker(workerId));
    }
    return results;
  }

  async reapWorker(workerId: string): Promise<ReapResult> {
    const ids = await this.redis.lrange(keys.processing(workerId), 0, -1);
    const jobs: Record<string, RecoveryOutcome> = {};
    for (const id of ids) {
      jobs[id] = await this.recoverJob(id, workerId, "heartbeat expired");
      recovered.inc({ source: "reaper", outcome: jobs[id] });
      // Remove each id only after its recovery is committed: a crash mid-reap just repeats it.
      await this.redis.lrem(keys.processing(workerId), 1, id);
    }
    await this.db.query(
      `UPDATE workers SET status = 'dead', current_job_id = NULL
        WHERE id = $1 AND status IN ('active', 'stopping')`,
      [workerId],
    );
    await this.redis.srem(keys.workers, workerId);
    this.logger.warn({ workerId, jobs }, "reaped dead worker");
    return { workerId, jobs };
  }

  /**
   * Postgres-side sweep: recover jobs stuck in `running` whose worker is gone according to
   * POSTGRES (no row, marked dead/stopped, or no heartbeat for `staleAfterS`). This catches
   * what the Redis-based reaper cannot see, e.g. a worker that died after Redis was wiped
   * (its processing list no longer exists).
   */
  async sweepStaleRunning(staleAfterS: number): Promise<Record<string, RecoveryOutcome>> {
    const { rows } = await this.db.query<{ id: string; worker_id: string }>(
      `SELECT j.id, j.worker_id
         FROM jobs j
         LEFT JOIN workers w ON w.id = j.worker_id
        WHERE j.state = 'running'
          AND (w.id IS NULL
               OR w.status IN ('dead', 'stopped')
               OR w.last_heartbeat_at < now() - make_interval(secs => $1))
        LIMIT 500`,
      [staleAfterS],
    );
    const out: Record<string, RecoveryOutcome> = {};
    for (const r of rows) {
      out[r.id] = await this.recoverJob(r.id, r.worker_id, `no heartbeat in postgres for ${staleAfterS}s`);
      recovered.inc({ source: "pg_sweep", outcome: out[r.id]! });
    }
    // Also retire the stale workers themselves (ISSUE-018). Without this, a worker that died
    // while invisible to the Redis reaper (e.g. after a Redis wipe) stays "active" forever,
    // still pointing at a job that has long since been recovered.
    const { rows: retired } = await this.db.query<{ id: string }>(
      `UPDATE workers SET status = 'dead', current_job_id = NULL
        WHERE status IN ('active', 'stopping')
          AND last_heartbeat_at < now() - make_interval(secs => $1)
        RETURNING id`,
      [staleAfterS],
    );
    if (retired.length) this.logger.warn({ workers: retired.map((w) => w.id) }, "marked stale workers dead (postgres sweep)");
    if (rows.length) this.logger.warn({ jobs: out }, "recovered jobs stuck on stale workers (postgres sweep)");
    return out;
  }

  recoverJob(jobId: string, workerId: string, reason: string): Promise<RecoveryOutcome> {
    return withTx(this.db, async (tx) => {
      const { rows } = await tx.query<{
        state: string;
        worker_id: string | null;
        attempts: number;
        max_attempts: number | null;
        queue: string;
        run_at: Date;
      }>(
        `SELECT state, worker_id, attempts, max_attempts, queue, run_at
           FROM jobs WHERE id = $1 FOR UPDATE`,
        [jobId],
      );
      const job = rows[0];
      if (!job) return "missing";

      if (job.state === "running" && job.worker_id === workerId) {
        const outOfAttempts = job.attempts >= (job.max_attempts ?? DEFAULT_MAX_ATTEMPTS);
        const error = `worker ${workerId} lost (${reason})`;
        await tx.query(
          `UPDATE jobs
              SET state = $2, last_error = $3, run_at = now(), worker_id = NULL, unhandled_since = NULL,
                  finished_at = CASE WHEN $2 = 'dead' THEN now() ELSE NULL END
            WHERE id = $1`,
          [jobId, outOfAttempts ? "dead" : "retrying", error],
        );
        await tx.query(
          `UPDATE job_attempts SET outcome = 'lost', error = $3, finished_at = now(),
                  duration_ms = (extract(epoch FROM now() - started_at) * 1000)::int
            WHERE job_id = $1 AND attempt_no = $2 AND outcome IS NULL`,
          [jobId, job.attempts, error],
        );
        if (outOfAttempts) return "dead";
        await tx.query(
          `INSERT INTO outbox (job_id, queue, target, run_at) VALUES ($1, $2, 'ready', now())`,
          [jobId, job.queue],
        );
        return "requeued";
      }

      if (job.state === "queued" || job.state === "retrying" || job.state === "scheduled") {
        const delayed = job.run_at.getTime() > Date.now();
        await tx.query(
          `INSERT INTO outbox (job_id, queue, target, run_at) VALUES ($1, $2, $3, $4)`,
          [jobId, job.queue, delayed ? "delayed" : "ready", job.run_at],
        );
        return "restored";
      }
      return "skipped";
    });
  }
}
