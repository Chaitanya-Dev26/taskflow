import { insertJobWithOutbox } from "../db/insertJob.js";
import type { Db } from "../db/pool.js";
import type { ScheduleRow } from "../db/schedules.js";
import { CronError, nextRun } from "../lib/cron.js";
import type { Logger } from "../lib/logger.js";
import { schedulesFired } from "../lib/metrics.js";

export interface FireResult {
  scheduleId: string;
  fireTime: Date;
  jobId: string | null; // null = this fire time was already enqueued (duplicate prevented)
  nextRunAt: Date | null;
}

/**
 * Fires due cron schedules.
 *
 * Exactly-once *enqueue* per (schedule, fire time) comes from two layers:
 *  1. `FOR UPDATE SKIP LOCKED`: concurrent schedulers never pick the same row at once.
 *  2. `idempotency_key = sched:<id>:<fire time>` UNIQUE: even if a fire is retried (crash after
 *     insert, before advancing next_run_at), the second insert is a no-op.
 *
 * Misfire policy: if the coordinator was down across several fire times, a schedule fires
 * ONCE for the most overdue time and then jumps to the next future time (no burst catch-up).
 */
export class Scheduler {
  constructor(
    private readonly db: Db,
    private readonly logger: Logger,
    private readonly batchSize = 100,
  ) {}

  async fireDue(): Promise<FireResult[]> {
    const client = await this.db.connect();
    const fired: FireResult[] = [];
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<ScheduleRow>(
        `SELECT * FROM schedules
          WHERE enabled AND next_run_at <= now()
          ORDER BY next_run_at
          LIMIT $1
          FOR UPDATE SKIP LOCKED`,
        [this.batchSize],
      );
      for (const s of rows) {
        const fireTime = s.next_run_at!;
        const job = await insertJobWithOutbox(client, {
          type: s.job_type,
          queue: s.queue,
          payload: s.payload,
          maxAttempts: s.max_attempts,
          timeoutS: s.timeout_s,
          targetUrl: s.target_url,
          scheduleId: s.id,
          idempotencyKey: `sched:${s.id}:${fireTime.toISOString()}`,
        });
        let next: Date | null;
        try {
          next = nextRun(s.cron_expr, s.timezone, new Date(Math.max(Date.now(), fireTime.getTime())));
        } catch (err) {
          // Should not happen (validated on write), but never let one bad row block the rest.
          if (!(err instanceof CronError)) throw err;
          this.logger.error({ err, scheduleId: s.id }, "invalid schedule; disabling");
          next = null;
        }
        await client.query(
          `UPDATE schedules
              SET next_run_at = $2, last_run_at = $3, enabled = enabled AND $2::timestamptz IS NOT NULL,
                  last_job_id = COALESCE($4, last_job_id)
            WHERE id = $1`,
          [s.id, next, fireTime, job?.id ?? null],
        );
        fired.push({ scheduleId: s.id, fireTime, jobId: job?.id ?? null, nextRunAt: next });
        schedulesFired.inc({ result: job ? "enqueued" : "duplicate" });
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    if (fired.length) this.logger.info({ fired: fired.length }, "fired cron schedules");
    return fired;
  }
}
