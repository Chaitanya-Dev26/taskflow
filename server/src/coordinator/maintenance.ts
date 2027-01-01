import type { Db } from "../db/pool.js";
import { syncPausedToRedis } from "../db/queues.js";
import type { Logger } from "../lib/logger.js";
import { redisRebuilds } from "../lib/metrics.js";
import type { Redis } from "../redis/client.js";
import { keys } from "../redis/keys.js";

/**
 * Detects a wiped/replaced Redis and rebuilds every queue from Postgres.
 *
 * `tf:epoch` is written after each rebuild. If it is missing (FLUSHALL, a fresh Redis
 * without persistence, failover to an empty replica), every job that should be waiting
 * (queued / retrying / scheduled) gets an outbox row again, and the relay re-pushes them.
 * Duplicates are harmless: workers claim with a conditional UPDATE.
 */
export class RedisRebuilder {
  constructor(
    private readonly db: Db,
    private readonly redis: Redis,
    private readonly logger: Logger,
  ) {}

  /** Returns the number of jobs re-enqueued, or null if Redis was intact. */
  async ensureEpoch(): Promise<number | null> {
    if (await this.redis.exists(keys.epoch)) return null;
    const { rowCount } = await this.db.query(
      `INSERT INTO outbox (job_id, queue, target, run_at)
       SELECT id, queue, CASE WHEN run_at > now() THEN 'delayed' ELSE 'ready' END, run_at
         FROM jobs
        WHERE state IN ('queued', 'retrying', 'scheduled')`,
    );
    await syncPausedToRedis(this.db, this.redis);
    await this.redis.set(keys.epoch, new Date().toISOString());
    redisRebuilds.inc();
    this.logger.warn({ requeued: rowCount }, "redis epoch missing: rebuilt queues from postgres");
    return rowCount ?? 0;
  }
}

/**
 * Safety net for partial Redis data loss (e.g. the last second of AOF writes lost in a crash,
 * while `tf:epoch` survived): re-enqueue jobs that have been due for longer than `staleAfterS`
 * without being started and have no pending outbox row.
 *
 * Each run takes up to `limit` jobs per queue, so a backlog in one queue can't hide a lost job in
 * another. `requeued_at` makes later runs continue where this one stopped (ISSUE-039). Paused
 * queues are left out: their jobs are supposed to wait.
 *
 * Trade-off (documented): under a backlog longer than `staleAfterS`, this adds duplicate ids
 * for jobs that are merely waiting their turn, at most one per job every `staleAfterS`.
 * Duplicates are skipped at claim time, so this costs some Redis memory, never correctness.
 */
export class StaleQueueReconciler {
  constructor(
    private readonly db: Db,
    private readonly logger: Logger,
    private readonly staleAfterS: number,
    private readonly limit = 1000,
  ) {}

  async reconcile(): Promise<number> {
    const { rowCount } = await this.db.query(
      `WITH picked AS (
         SELECT stale.id
           FROM queues q
          CROSS JOIN LATERAL (
            SELECT j.id
              FROM jobs j
             WHERE j.queue = q.name
               AND j.state IN ('queued', 'retrying', 'scheduled')
               AND j.run_at < now() - make_interval(secs => $1)
               AND (j.requeued_at IS NULL OR j.requeued_at < now() - make_interval(secs => $1))
               AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.job_id = j.id)
             ORDER BY GREATEST(j.run_at, j.requeued_at)
             LIMIT $2
               FOR UPDATE SKIP LOCKED) stale
          WHERE NOT q.paused),
       marked AS (
         UPDATE jobs j SET requeued_at = now()
           FROM picked WHERE j.id = picked.id
         RETURNING j.id, j.queue, j.run_at)
       INSERT INTO outbox (job_id, queue, target, run_at)
       SELECT id, queue, 'ready', run_at FROM marked ORDER BY run_at`,
      [this.staleAfterS, this.limit],
    );
    if (rowCount) this.logger.warn({ requeued: rowCount }, "re-enqueued long-waiting jobs (reconciler)");
    return rowCount ?? 0;
  }
}

/** Deletes rows of workers that stopped or died more than `retentionH` hours ago (ISSUE-005). */
export async function pruneWorkers(db: Db, retentionH: number): Promise<number> {
  const { rowCount } = await db.query(
    `DELETE FROM workers
      WHERE status IN ('stopped', 'dead')
        AND last_heartbeat_at < now() - make_interval(hours => $1)`,
    [retentionH],
  );
  return rowCount ?? 0;
}
