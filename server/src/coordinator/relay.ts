import pg from "pg";
import type { Db } from "../db/pool.js";
import type { Logger } from "../lib/logger.js";
import type { Redis } from "../redis/client.js";
import { outboxRelayed } from "../lib/metrics.js";
import { delayedMember, keys } from "../redis/keys.js";

const RECONNECT_MS = 1000;

interface OutboxRow {
  id: string;
  job_id: string;
  queue: string;
  target: "ready" | "delayed";
  run_at: Date;
}

export interface RelayOptions {
  pollMs: number;
  batchSize: number;
}

/**
 * Outbox relay: the ONLY component that writes job ids into Redis ready/delayed queues.
 *
 * Per batch: lock outbox rows (SKIP LOCKED so several relays could coexist), push ids to
 * Redis, then delete the rows and commit. A crash after the Redis push but before COMMIT
 * re-pushes the same ids later — harmless, because workers claim jobs with a conditional
 * UPDATE in Postgres, so a duplicate id is simply skipped.
 */
export class OutboxRelay {
  private listener: pg.Client | null = null;
  private timer: NodeJS.Timeout | null = null;
  private draining = false;
  private rerun = false;
  private stopped = false;

  constructor(
    private readonly db: Db,
    private readonly redis: Redis,
    private readonly databaseUrl: string,
    private readonly logger: Logger,
    private readonly opts: RelayOptions,
  ) {}

  async start(): Promise<void> {
    this.stopped = false;
    await this.listen();
    this.timer = setInterval(() => void this.trigger(), this.opts.pollMs);
    void this.trigger();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.listener?.end().catch(() => {});
    this.listener = null;
    while (this.draining) await new Promise((r) => setTimeout(r, 10));
  }

  /** LISTEN for inserts so jobs reach Redis in ~ms instead of waiting for the poll. */
  private async listen(): Promise<void> {
    const client = new pg.Client({
      connectionString: this.databaseUrl,
      connectionTimeoutMillis: 5000,
      keepAlive: true,
    });
    client.on("notification", () => void this.trigger());
    client.on("error", (err) => this.onListenerLost(client, err));
    client.on("end", () => this.onListenerLost(client));
    try {
      await client.connect();
      await client.query("LISTEN tf_outbox");
    } catch (err) {
      void client.end().catch(() => {});
      throw err;
    }
    if (this.stopped) void client.end().catch(() => {});
    else this.listener = client;
  }

  private onListenerLost(client: pg.Client, err?: Error): void {
    if (this.stopped || this.listener !== client) return; // still connecting, or already handled
    this.listener = null;
    this.logger.warn({ err }, "relay LISTEN connection lost; falling back to polling and reconnecting");
    void this.reconnect();
  }

  /** Keeps trying until LISTEN works again: the database may be away for minutes (ISSUE-042). */
  private async reconnect(): Promise<void> {
    while (!this.stopped) {
      await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
      if (this.stopped) return;
      try {
        await this.listen();
        this.logger.info("relay LISTEN connection restored");
        void this.trigger(); // pick up what was inserted while nobody was listening
        return;
      } catch (err) {
        this.logger.debug({ err }, "relay can't LISTEN yet; will retry");
      }
    }
  }

  /** Coalesce triggers: never run two drains at once, but don't miss a wake-up either. */
  async trigger(): Promise<void> {
    if (this.stopped) return;
    if (this.draining) {
      this.rerun = true;
      return;
    }
    this.draining = true;
    try {
      do {
        this.rerun = false;
        while ((await this.drainBatch()) === this.opts.batchSize) {
          /* keep draining full batches */
        }
      } while (this.rerun && !this.stopped);
    } catch (err) {
      this.logger.error({ err }, "outbox relay batch failed; will retry on next tick");
    } finally {
      this.draining = false;
    }
  }

  /** Relay one batch. Returns the number of rows relayed. */
  async drainBatch(): Promise<number> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<OutboxRow>(
        `SELECT id, job_id, queue, target, run_at FROM outbox
         ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED`,
        [this.opts.batchSize],
      );
      if (rows.length === 0) {
        await client.query("COMMIT");
        return 0;
      }

      const pipeline = this.redis.multi();
      for (const row of rows) {
        if (row.target === "delayed") pipeline.zadd(keys.delayed, row.run_at.getTime(), delayedMember(row.queue, row.job_id));
        else pipeline.lpush(keys.queue(row.queue), row.job_id);
      }
      const results = await pipeline.exec();
      const failed = results?.find(([err]) => err);
      if (!results || failed) throw failed?.[0] ?? new Error("redis MULTI aborted");

      await client.query(`DELETE FROM outbox WHERE id = ANY($1::bigint[])`, [rows.map((r) => r.id)]);
      await client.query("COMMIT");
      for (const row of rows) outboxRelayed.inc({ target: row.target });
      this.logger.debug({ count: rows.length }, "relayed outbox batch");
      return rows.length;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
