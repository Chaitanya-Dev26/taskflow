import type { Db } from "../db/pool.js";
import type { Logger } from "../lib/logger.js";
import { callbacks as callbackMetric } from "../lib/metrics.js";
import { SIGNATURE_HEADER, signatureHeader } from "../lib/signing.js";
import { UnsafeUrlError, assertSafeUrl } from "../lib/ssrf.js";

export interface CallbackOptions {
  signingSecret: string;
  allowPrivate: boolean;
  timeoutMs: number;
  maxAttempts: number;
  batchSize: number;
}

interface DueCallback {
  id: string;
  job_id: string;
  url: string;
  final_state: string;
  attempts: number;
}

/**
 * Delivers result callbacks from the `callbacks` outbox (filled by a trigger on jobs).
 * Signed POST; 2xx = delivered; anything else retries with exponential backoff
 * (2^n seconds, capped at 1 h) until `maxAttempts`, then the row is marked failed.
 */
export class CallbackDispatcher {
  constructor(
    private readonly db: Db,
    private readonly logger: Logger,
    private readonly opts: CallbackOptions,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async deliverDue(): Promise<{ delivered: number; failed: number }> {
    const client = await this.db.connect();
    let delivered = 0;
    let failed = 0;
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<DueCallback>(
        `SELECT id, job_id, url, final_state, attempts FROM callbacks
          WHERE delivered_at IS NULL AND failed_at IS NULL AND next_attempt_at <= now()
          ORDER BY next_attempt_at LIMIT $1 FOR UPDATE SKIP LOCKED`,
        [this.opts.batchSize],
      );
      if (rows.length) {
        const jobs = await client.query(
          `SELECT id, type, queue, state, attempts, result, last_error, created_at, finished_at
             FROM jobs WHERE id = ANY($1::uuid[])`,
          [rows.map((r) => r.job_id)],
        );
        const byId = new Map(jobs.rows.map((j) => [j.id as string, j]));
        const outcomes = await Promise.all(rows.map((cb) => this.send(cb, byId.get(cb.job_id))));
        for (const [i, cb] of rows.entries()) {
          const o = outcomes[i]!;
          if (o.ok) {
            delivered++;
            callbackMetric.inc({ result: "delivered" });
            await client.query(
              `UPDATE callbacks SET delivered_at = now(), attempts = attempts + 1, last_status = $2, last_error = NULL WHERE id = $1`,
              [cb.id, o.status],
            );
          } else {
            const attempts = cb.attempts + 1;
            const giveUp = attempts >= this.opts.maxAttempts || o.permanent;
            if (giveUp) failed++;
            callbackMetric.inc({ result: giveUp ? "failed" : "retry" });
            await client.query(
              `UPDATE callbacks SET attempts = $2::int, last_status = $3, last_error = $4,
                      next_attempt_at = now() + make_interval(secs => least(3600, power(2, $2::int))),
                      failed_at = CASE WHEN $5::boolean THEN now() ELSE NULL END
                WHERE id = $1`,
              [cb.id, attempts, o.status ?? null, o.error, giveUp],
            );
          }
        }
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    if (delivered || failed) this.logger.info({ delivered, failed }, "callbacks processed");
    return { delivered, failed };
  }

  private async send(
    cb: DueCallback,
    job: Record<string, unknown> | undefined,
  ): Promise<{ ok: true; status: number } | { ok: false; status?: number; error: string; permanent: boolean }> {
    try {
      await assertSafeUrl(cb.url, this.opts.allowPrivate);
      const body = JSON.stringify({ event: `job.${cb.final_state}`, job });
      const res = await this.fetchImpl(cb.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": "TaskFlow-Callbacks/1.0",
          [SIGNATURE_HEADER]: signatureHeader(this.opts.signingSecret, body),
        },
        body,
        signal: AbortSignal.timeout(this.opts.timeoutMs),
        redirect: "manual",
      });
      if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status };
      return { ok: false, status: res.status, error: `HTTP ${res.status}`, permanent: false };
    } catch (err) {
      return { ok: false, error: (err as Error).message, permanent: err instanceof UnsafeUrlError };
    }
  }
}
