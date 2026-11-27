import pg from "pg";
import type { Logger } from "../lib/logger.js";
import { isLeader } from "../lib/metrics.js";

/** Arbitrary but fixed 64-bit key for the coordinator's session-level advisory lock. */
export const COORDINATOR_LOCK_KEY = 7_461_726_001;

/**
 * Leader election with a Postgres session-level advisory lock.
 *
 * Exactly one coordinator holds the lock and runs the loops; others poll as hot standbys.
 * The lock lives as long as the holder's connection, so if the leader dies (crash, kill -9,
 * network loss), Postgres releases it and a standby takes over within `retryMs`.
 *
 * Note: correctness does NOT depend on this lock. Every loop is already safe to run
 * concurrently (SKIP LOCKED, atomic Lua, unique fire keys). The lock prevents duplicate work
 * and makes "who is in charge" observable.
 */
export class LeaderElector {
  private client: pg.Client | null = null;
  private healthTimer: NodeJS.Timeout | null = null;
  private stopped = false;
  isLeader = false;

  constructor(
    private readonly databaseUrl: string,
    private readonly logger: Logger,
    private readonly opts: { retryMs: number; healthCheckMs: number; lockKey?: number },
  ) {}

  /** Resolves once this process holds the lock. `onLost` fires if it is lost afterwards. */
  async acquire(onLost: (reason: string) => void): Promise<void> {
    let announced = false;
    while (!this.stopped) {
      try {
        const client = await this.connect(onLost);
        const { rows } = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock($1) AS ok", [
          this.opts.lockKey ?? COORDINATOR_LOCK_KEY,
        ]);
        if (rows[0]?.ok) {
          this.isLeader = true;
          isLeader.set(1);
          this.startHealthCheck(onLost);
          this.logger.info("acquired leadership");
          return;
        }
        if (!announced) this.logger.info("standby: another coordinator is leader; waiting");
        announced = true;
      } catch (err) {
        this.logger.warn({ err }, "leader election attempt failed; retrying");
        await this.dropClient();
      }
      await new Promise((r) => setTimeout(r, this.opts.retryMs));
    }
  }

  private async connect(onLost: (reason: string) => void): Promise<pg.Client> {
    if (this.client) return this.client;
    const client = new pg.Client({ connectionString: this.databaseUrl, keepAlive: true });
    client.on("error", (err) => {
      if (this.isLeader) this.lose(onLost, `lock connection error: ${err.message}`);
    });
    client.on("end", () => {
      if (this.isLeader) this.lose(onLost, "lock connection closed");
    });
    await client.connect();
    this.client = client;
    return client;
  }

  private startHealthCheck(onLost: (reason: string) => void): void {
    this.healthTimer = setInterval(() => {
      this.client?.query("SELECT 1").catch((err: Error) => this.lose(onLost, `health check failed: ${err.message}`));
    }, this.opts.healthCheckMs);
  }

  private lose(onLost: (reason: string) => void, reason: string): void {
    if (!this.isLeader) return;
    this.isLeader = false;
    isLeader.set(0);
    if (this.healthTimer) clearInterval(this.healthTimer);
    this.logger.error({ reason }, "lost leadership");
    onLost(reason);
  }

  private async dropClient(): Promise<void> {
    const c = this.client;
    this.client = null;
    await c?.end().catch(() => {});
  }

  /** Release the lock (clean shutdown) so a standby takes over immediately. */
  async release(): Promise<void> {
    this.stopped = true;
    if (this.healthTimer) clearInterval(this.healthTimer);
    this.isLeader = false;
    await this.dropClient();
  }
}
