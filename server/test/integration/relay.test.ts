import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { OutboxRelay } from "../../src/coordinator/relay.js";
import { createJobsRepo } from "../../src/db/jobs.js";
import { createPool } from "../../src/db/pool.js";
import { createLogger } from "../../src/lib/logger.js";
import { keys } from "../../src/redis/keys.js";
import { TEST_DB_URL, TEST_REDIS_URL, resetState, setupTestDb } from "./helpers.js";

const logger = createLogger("test", "silent");
let db: ReturnType<typeof createPool>;
let redis: Redis;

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

describe("jobs repo + outbox", () => {
  it("writes the job and its outbox row in one transaction", async () => {
    const { job } = await createJobsRepo(db).create({ type: "noop", queue: "high", payload: { a: 1 } });
    expect(job.state).toBe("queued");
    const { rows } = await db.query("SELECT job_id, queue, target FROM outbox");
    expect(rows).toEqual([{ job_id: job.id, queue: "high", target: "ready" }]);
  });
});

describe("OutboxRelay", () => {
  const relay = () => new OutboxRelay(db, redis, TEST_DB_URL, logger, { pollMs: 50, batchSize: 3 });

  it("moves outbox rows into the right Redis queues, FIFO, and empties the outbox", async () => {
    const repo = createJobsRepo(db);
    const { job: a } = await repo.create({ type: "noop", queue: "default", payload: {} });
    const { job: b } = await repo.create({ type: "noop", queue: "default", payload: {} });
    const { job: c } = await repo.create({ type: "noop", queue: "low", payload: {} });

    const n = await relay().drainBatch();
    expect(n).toBe(3);
    // LPUSH + RPOP/LMOVE RIGHT = FIFO: the oldest job sits at the right end.
    expect(await redis.lrange(keys.queue("default"), 0, -1)).toEqual([b.id, a.id]);
    expect(await redis.lrange(keys.queue("low"), 0, -1)).toEqual([c.id]);
    expect((await db.query("SELECT count(*)::int AS n FROM outbox")).rows[0].n).toBe(0);
  });

  it("drains more than one batch when triggered", async () => {
    const repo = createJobsRepo(db);
    for (let i = 0; i < 8; i++) await repo.create({ type: "noop", queue: "default", payload: { i } });
    await relay().trigger();
    expect(await redis.llen(keys.queue("default"))).toBe(8);
  });

  it("keeps outbox rows when Redis fails, so nothing is lost", async () => {
    await createJobsRepo(db).create({ type: "noop", queue: "default", payload: {} });
    const broken = new Redis("redis://localhost:1", { maxRetriesPerRequest: 0, retryStrategy: () => null, lazyConnect: true });
    const r = new OutboxRelay(db, broken, TEST_DB_URL, logger, { pollMs: 50, batchSize: 10 });
    await expect(r.drainBatch()).rejects.toBeTruthy();
    expect((await db.query("SELECT count(*)::int AS n FROM outbox")).rows[0].n).toBe(1);
    broken.disconnect();
  });

  it("wakes up via LISTEN/NOTIFY well before the poll interval", async () => {
    const r = new OutboxRelay(db, redis, TEST_DB_URL, logger, { pollMs: 60_000, batchSize: 100 });
    await r.start();
    try {
      const { job } = await createJobsRepo(db).create({ type: "noop", queue: "default", payload: {} });
      const deadline = Date.now() + 2000;
      while (Date.now() < deadline && (await redis.llen(keys.queue("default"))) === 0) {
        await new Promise((res) => setTimeout(res, 20));
      }
      expect(await redis.lrange(keys.queue("default"), 0, -1)).toEqual([job.id]);
    } finally {
      await r.stop();
    }
  });
});
