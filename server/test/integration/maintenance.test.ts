import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RedisRebuilder, StaleQueueReconciler, pruneWorkers } from "../../src/coordinator/maintenance.js";
import { Reaper } from "../../src/coordinator/reaper.js";
import { createPool } from "../../src/db/pool.js";
import { createLogger } from "../../src/lib/logger.js";
import { keys } from "../../src/redis/keys.js";
import { TEST_DB_URL, TEST_REDIS_URL, insertJob, resetState, setupTestDb } from "./helpers.js";

let db: ReturnType<typeof createPool>;
let redis: Redis;
const logger = createLogger("test", "silent");

beforeAll(async () => {
  await setupTestDb();
  db = createPool(TEST_DB_URL, 5);
  redis = new Redis(TEST_REDIS_URL);
});
afterAll(async () => {
  await db.end();
  await redis.quit();
});
beforeEach(async () => resetState(db, redis));

const outbox = async () =>
  (await db.query<{ job_id: string; target: string }>(`SELECT job_id, target FROM outbox ORDER BY id`)).rows;

describe("RedisRebuilder", () => {
  it("rebuilds every waiting job from Postgres when tf:epoch is missing, then is a no-op", async () => {
    const queued = await insertJob(db, { state: "queued" });
    const retrying = await insertJob(db, { state: "retrying" });
    const scheduled = await insertJob(db, { state: "scheduled", run_at: new Date(Date.now() + 3_600_000) });
    await insertJob(db, { state: "running", worker_id: "w" });
    await insertJob(db, { state: "succeeded" });
    await db.query(`UPDATE queues SET paused = true WHERE name = 'low'`);

    const rb = new RedisRebuilder(db, redis, logger);
    expect(await rb.ensureEpoch()).toBe(3);
    const rows = Object.fromEntries((await outbox()).map((r) => [r.job_id, r.target]));
    expect(rows).toEqual({ [queued]: "ready", [retrying]: "ready", [scheduled]: "delayed" });
    expect(await redis.exists(keys.epoch)).toBe(1);
    expect(await redis.smembers(keys.paused)).toEqual(["low"]);

    expect(await rb.ensureEpoch()).toBeNull();
    expect(await outbox()).toHaveLength(3);
  });
});

describe("Postgres-side sweep (stale running jobs)", () => {
  async function worker(id: string, heartbeatAgoS: number, status = "active") {
    await db.query(
      `INSERT INTO workers (id, hostname, pid, queues, status, last_heartbeat_at)
       VALUES ($1, 'h', 1, '{default}', $2, now() - make_interval(secs => $3))`,
      [id, status, heartbeatAgoS],
    );
  }
  async function setCurrent(workerId: string, jobId: string) {
    await db.query(`UPDATE workers SET current_job_id = $2 WHERE id = $1`, [workerId, jobId]);
  }
  async function running(workerId: string) {
    const id = await insertJob(db, { state: "running", attempts: 1, max_attempts: 3, worker_id: workerId });
    await db.query(`INSERT INTO job_attempts (job_id, attempt_no, worker_id) VALUES ($1, 1, $2)`, [id, workerId]);
    return id;
  }

  it("recovers jobs whose worker is stale, dead or unknown; leaves healthy ones alone", async () => {
    await worker("fresh", 2);
    await worker("stale", 120);
    await worker("dead", 1, "dead");
    const ok = await running("fresh");
    const a = await running("stale");
    const b = await running("dead");
    const c = await running("ghost"); // no workers row at all
    await setCurrent("stale", a);

    const out = await new Reaper(db, redis, logger).sweepStaleRunning(60);
    expect(out).toEqual({ [a]: "requeued", [b]: "requeued", [c]: "requeued" });
    const { rows } = await db.query(`SELECT state FROM jobs WHERE id = $1`, [ok]);
    expect(rows[0].state).toBe("running");
    // ISSUE-018: the stale worker rows themselves are retired too; healthy ones untouched.
    const ws = await db.query(`SELECT id, status, current_job_id FROM workers ORDER BY id`);
    expect(ws.rows).toEqual([
      { id: "dead", status: "dead", current_job_id: null },
      { id: "fresh", status: "active", current_job_id: null },
      { id: "stale", status: "dead", current_job_id: null },
    ]);
    const lost = await db.query(`SELECT error FROM job_attempts WHERE outcome = 'lost'`);
    expect(lost.rows).toHaveLength(3);
    expect(lost.rows[0].error).toContain("no heartbeat in postgres for 60s");
  });
});

describe("StaleQueueReconciler", () => {
  it("re-enqueues only long-waiting jobs that have no pending outbox row", async () => {
    const old = await insertJob(db, { state: "queued", run_at: new Date(Date.now() - 3_600_000) });
    await insertJob(db, { state: "queued" }); // recent: just waiting its turn
    const oldWithOutbox = await insertJob(db, { state: "retrying", run_at: new Date(Date.now() - 3_600_000) });
    await db.query(`INSERT INTO outbox (job_id, queue, target, run_at) VALUES ($1, 'default', 'ready', now())`, [oldWithOutbox]);

    expect(await new StaleQueueReconciler(db, logger, 600).reconcile()).toBe(1);
    expect((await outbox()).map((r) => r.job_id)).toEqual([oldWithOutbox, old]);
  });

  describe("with a large backlog (ISSUE-039)", () => {
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
    /** One run, then the relay: returns the ids it pushed to Redis. */
    async function run(limit = 3) {
      await new StaleQueueReconciler(db, logger, 600, limit).reconcile();
      const ids = (await outbox()).map((r) => r.job_id);
      await db.query(`DELETE FROM outbox`);
      return ids;
    }

    it("ignores paused queues, and picks their jobs up again after a resume", async () => {
      const waiting = await insertJob(db, { queue: "low", run_at: hoursAgo(5) });
      await db.query(`UPDATE queues SET paused = true WHERE name = 'low'`);
      expect(await run()).toEqual([]);
      await db.query(`UPDATE queues SET paused = false WHERE name = 'low'`);
      expect(await run()).toEqual([waiting]);
    });

    it("rescues a lost job in one queue although another queue has a longer backlog", async () => {
      for (let i = 0; i < 5; i++) await insertJob(db, { queue: "low", run_at: hoursAgo(5) });
      const lost = await insertJob(db, { queue: "high", run_at: hoursAgo(1) });
      expect(await run()).toContain(lost);
    });

    it("works through the whole backlog of one queue instead of re-adding the oldest jobs", async () => {
      const ids: string[] = [];
      for (let i = 0; i < 7; i++) ids.push(await insertJob(db, { run_at: hoursAgo(20 - i) }));
      expect([await run(), await run(), await run()]).toEqual([ids.slice(0, 3), ids.slice(3, 6), ids.slice(6)]);
      expect(await run()).toEqual([]); // all were re-added less than 600 s ago

      await db.query(`UPDATE jobs SET requeued_at = requeued_at - interval '1 hour' WHERE id = $1`, [ids[4]]);
      expect(await run()).toEqual([ids[4]]);
    });
  });
});

describe("pruneWorkers (ISSUE-005)", () => {
  it("deletes only stopped/dead workers past retention", async () => {
    await db.query(`
      INSERT INTO workers (id, hostname, pid, queues, status, last_heartbeat_at) VALUES
        ('old-stopped', 'h', 1, '{}', 'stopped', now() - interval '2 days'),
        ('old-dead',    'h', 1, '{}', 'dead',    now() - interval '2 days'),
        ('new-stopped', 'h', 1, '{}', 'stopped', now() - interval '1 hour'),
        ('old-active',  'h', 1, '{}', 'active',  now() - interval '2 days')`);
    expect(await pruneWorkers(db, 24)).toBe(2);
    const { rows } = await db.query(`SELECT id FROM workers ORDER BY id`);
    expect(rows.map((r) => r.id)).toEqual(["new-stopped", "old-active"]);
  });
});
