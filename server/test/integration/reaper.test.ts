import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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

async function registerWorker(id: string, alive: boolean) {
  await db.query(`INSERT INTO workers (id, hostname, pid, queues) VALUES ($1, 'h', 1, '{default}')`, [id]);
  await redis.sadd(keys.workers, id);
  if (alive) await redis.set(keys.alive(id), "1", "EX", 15);
}

async function running(workerId: string, attempts: number, maxAttempts: number) {
  const id = await insertJob(db, { state: "running", attempts, max_attempts: maxAttempts, worker_id: workerId });
  await db.query(`INSERT INTO job_attempts (job_id, attempt_no, worker_id) VALUES ($1, $2, $3)`, [id, attempts, workerId]);
  await redis.lpush(keys.processing(workerId), id);
  return id;
}

describe("Reaper", () => {
  it("recovers every kind of job left behind by a dead worker", async () => {
    await registerWorker("w-dead", false);
    const inFlight = await running("w-dead", 1, 3);
    const lastTry = await running("w-dead", 3, 3);
    const unclaimed = await insertJob(db, { state: "queued" });
    await redis.lpush(keys.processing("w-dead"), unclaimed);
    const finished = await insertJob(db, { state: "succeeded", attempts: 1 });
    await redis.lpush(keys.processing("w-dead"), finished);
    await db.query(`UPDATE jobs SET unhandled_since = now() - interval '1 day' WHERE id = $1`, [inFlight]);

    const [result] = await new Reaper(db, redis, logger).reapDeadWorkers();

    expect(result!.jobs).toEqual({
      [inFlight]: "requeued",
      [lastTry]: "dead",
      [unclaimed]: "restored",
      [finished]: "skipped",
    });
    const states = await db.query(`SELECT id, state, worker_id, unhandled_since FROM jobs`);
    const byId = Object.fromEntries(states.rows.map((r) => [r.id, r]));
    expect(byId[inFlight]).toMatchObject({ state: "retrying", worker_id: null, unhandled_since: null });
    expect(byId[lastTry].state).toBe("dead");
    expect(byId[finished].state).toBe("succeeded");

    const outbox = await db.query(`SELECT job_id, target FROM outbox ORDER BY id`);
    expect(outbox.rows.map((r) => r.job_id).sort()).toEqual([inFlight, unclaimed].sort());

    const attempt = await db.query(`SELECT outcome FROM job_attempts WHERE job_id = $1`, [inFlight]);
    expect(attempt.rows[0].outcome).toBe("lost");

    expect(await redis.exists(keys.processing("w-dead"))).toBe(0);
    expect(await redis.sismember(keys.workers, "w-dead")).toBe(0);
    const w = await db.query(`SELECT status FROM workers WHERE id = 'w-dead'`);
    expect(w.rows[0].status).toBe("dead");
  });

  it("leaves live workers alone", async () => {
    await registerWorker("w-alive", true);
    const id = await running("w-alive", 1, 3);
    expect(await new Reaper(db, redis, logger).reapDeadWorkers()).toEqual([]);
    expect(await redis.lrange(keys.processing("w-alive"), 0, -1)).toEqual([id]);
    const { rows } = await db.query(`SELECT state FROM jobs WHERE id = $1`, [id]);
    expect(rows[0].state).toBe("running");
  });

  it("does not touch a job that another worker already owns", async () => {
    await registerWorker("w-dead", false);
    const id = await running("w-other", 2, 3);
    await redis.lpush(keys.processing("w-dead"), id); // stale duplicate entry
    const [res] = await new Reaper(db, redis, logger).reapDeadWorkers();
    expect(res!.jobs[id]).toBe("skipped");
    const { rows } = await db.query(`SELECT state, worker_id FROM jobs WHERE id = $1`, [id]);
    expect(rows[0]).toEqual({ state: "running", worker_id: "w-other" });
  });

  it("restores an unclaimed delayed job to the delayed set target", async () => {
    await registerWorker("w-dead", false);
    const id = await insertJob(db, { state: "retrying", run_at: new Date(Date.now() + 60_000) });
    await redis.lpush(keys.processing("w-dead"), id);
    await new Reaper(db, redis, logger).reapDeadWorkers();
    const { rows } = await db.query(`SELECT target FROM outbox WHERE job_id = $1`, [id]);
    expect(rows[0].target).toBe("delayed");
  });
});
