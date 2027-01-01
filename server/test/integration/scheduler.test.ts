import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LeaderElector } from "../../src/coordinator/leader.js";
import { Scheduler } from "../../src/coordinator/scheduler.js";
import { createPool } from "../../src/db/pool.js";
import { syncPausedToRedis } from "../../src/db/queues.js";
import { createLogger } from "../../src/lib/logger.js";
import { TEST_DB_URL, TEST_REDIS_URL, resetState, setupTestDb } from "./helpers.js";

let db: ReturnType<typeof createPool>;
let redis: Redis;
const logger = createLogger("test", "silent");

beforeAll(async () => {
  await setupTestDb();
  db = createPool(TEST_DB_URL, 10);
  redis = new Redis(TEST_REDIS_URL);
});
afterAll(async () => {
  await db.end();
  await redis.quit();
});
beforeEach(async () => resetState(db, redis));

async function schedule(cron: string, nextRunAt: string, enabled = true): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO schedules (name, cron_expr, job_type, enabled, next_run_at)
     VALUES ($1, $2, 'noop', $3, now() + $4::interval) RETURNING id`,
    [`s-${Math.random()}`, cron, enabled, nextRunAt],
  );
  return rows[0]!.id;
}

describe("Scheduler", () => {
  it("fires due schedules once, links the job, and advances next_run_at into the future", async () => {
    const id = await schedule("*/5 * * * *", "-1 second");
    const fired = await new Scheduler(db, logger).fireDue();
    expect(fired).toHaveLength(1);
    expect(fired[0]!.jobId).not.toBeNull();

    const { rows } = await db.query(`SELECT next_run_at > now() AS future, last_job_id FROM schedules WHERE id = $1`, [id]);
    expect(rows[0]).toEqual({ future: true, last_job_id: fired[0]!.jobId });
    const jobs = await db.query(`SELECT schedule_id, idempotency_key FROM jobs`);
    expect(jobs.rows[0].schedule_id).toBe(id);
    expect(jobs.rows[0].idempotency_key).toMatch(new RegExp(`^sched:${id}:`));
    expect((await db.query(`SELECT count(*)::int AS n FROM outbox`)).rows[0].n).toBe(1);
  });

  it("sends the job to the schedule's address, for apps that receive jobs over HTTP", async () => {
    const id = await schedule("*/5 * * * *", "-1 second");
    await db.query("UPDATE schedules SET target_url = 'https://shop.example/api/taskflow' WHERE id = $1", [id]);
    await new Scheduler(db, logger).fireDue();
    expect((await db.query("SELECT target_url FROM jobs")).rows).toEqual([{ target_url: "https://shop.example/api/taskflow" }]);
  });

  it("ignores schedules that are not due or disabled", async () => {
    await schedule("*/5 * * * *", "1 hour");
    await schedule("*/5 * * * *", "-1 minute", false);
    expect(await new Scheduler(db, logger).fireDue()).toEqual([]);
  });

  it("misfire policy: after a long outage it fires ONCE, then jumps to the next future time", async () => {
    await schedule("* * * * *", "-3 hours"); // every minute; 180 fire times were missed
    expect(await new Scheduler(db, logger).fireDue()).toHaveLength(1);
    expect(await new Scheduler(db, logger).fireDue()).toHaveLength(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM jobs`)).rows[0].n).toBe(1);
  });

  it("never double-fires, even when re-run for the same fire time or run concurrently", async () => {
    const id = await schedule("*/5 * * * *", "-1 second");
    const { rows } = await db.query(`SELECT next_run_at FROM schedules WHERE id = $1`, [id]);
    const fireTime = rows[0].next_run_at;

    // 5 schedulers racing (as if leadership briefly overlapped).
    const results = await Promise.all(Array.from({ length: 5 }, () => new Scheduler(db, logger).fireDue()));
    expect(results.flat()).toHaveLength(1);

    // Simulate a crash after the insert but before next_run_at advanced: reset it and fire again.
    await db.query(`UPDATE schedules SET next_run_at = $2 WHERE id = $1`, [id, fireTime]);
    const again = await new Scheduler(db, logger).fireDue();
    expect(again[0]!.jobId).toBeNull(); // unique idempotency key prevented a duplicate
    expect((await db.query(`SELECT count(*)::int AS n FROM jobs`)).rows[0].n).toBe(1);
  });
});

describe("LeaderElector", () => {
  const opts = { retryMs: 50, healthCheckMs: 100, lockKey: 99_000_001 };

  it("elects exactly one leader and fails over when it releases", async () => {
    const a = new LeaderElector(TEST_DB_URL, logger, opts);
    const b = new LeaderElector(TEST_DB_URL, logger, opts);
    await a.acquire(() => {});
    let bLeader = false;
    const bDone = b.acquire(() => {}).then(() => (bLeader = true));
    await new Promise((r) => setTimeout(r, 300));
    expect(a.isLeader).toBe(true);
    expect(bLeader).toBe(false);

    await a.release();
    await bDone;
    expect(b.isLeader).toBe(true);
    await b.release();
  });

  it("reports lost leadership when its connection is killed", async () => {
    const reasons: string[] = [];
    const b = new LeaderElector(TEST_DB_URL, logger, { ...opts, lockKey: 99_000_002 });
    await b.acquire((reason) => reasons.push(reason));
    await db.query(
      `SELECT pg_terminate_backend(pid) FROM pg_locks
        WHERE locktype = 'advisory' AND objid = $1 AND granted`,
      [99_000_002],
    );
    const deadline = Date.now() + 3000;
    while (reasons.length === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
    expect(reasons.length).toBeGreaterThan(0);
    expect(b.isLeader).toBe(false);
    await b.release();
  });
});

describe("syncPausedToRedis", () => {
  it("rebuilds tf:paused from Postgres", async () => {
    await db.query(`UPDATE queues SET paused = true WHERE name IN ('low', 'high')`);
    await redis.sadd("tf:paused", "default"); // stale cache entry
    expect((await syncPausedToRedis(db, redis)).sort()).toEqual(["high", "low"]);
    expect((await redis.smembers("tf:paused")).sort()).toEqual(["high", "low"]);
  });
});
