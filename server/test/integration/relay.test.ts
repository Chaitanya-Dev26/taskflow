import net from "node:net";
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

  it("gets LISTEN/NOTIFY back after the database was unreachable for a while (ISSUE-042)", async () => {
    // The relay's LISTEN connection goes through a proxy that this test can cut.
    const target = new URL(TEST_DB_URL);
    const sockets = new Set<net.Socket>();
    let down = false;
    const proxy = net.createServer((client) => {
      if (down) return client.destroy();
      const upstream = net.connect(Number(target.port || 5432), target.hostname);
      for (const s of [client, upstream]) {
        sockets.add(s);
        s.on("error", () => {});
        s.on("close", () => (client.destroy(), upstream.destroy(), sockets.delete(s)));
      }
      client.pipe(upstream).pipe(client);
    });
    await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
    const proxied = new URL(TEST_DB_URL);
    proxied.hostname = "127.0.0.1";
    proxied.port = String((proxy.address() as net.AddressInfo).port);

    const r = new OutboxRelay(db, redis, proxied.toString(), logger, { pollMs: 60_000, batchSize: 100 });
    const depth = () => redis.llen(keys.queue("default"));
    const waitForDepth = async (n: number, ms: number) => {
      for (const end = Date.now() + ms; Date.now() < end && (await depth()) < n; ) await new Promise((res) => setTimeout(res, 20));
      return depth();
    };
    const submit = () => createJobsRepo(db).create({ type: "noop", queue: "default", payload: {} });
    await r.start();
    try {
      await submit();
      expect(await waitForDepth(1, 2000)).toBe(1);

      down = true;
      for (const s of sockets) s.destroy();
      await submit(); // nobody is listening
      await new Promise((res) => setTimeout(res, 1500)); // longer than the first reconnect attempt
      expect(await depth()).toBe(1);

      down = false;
      expect(await waitForDepth(2, 3000)).toBe(2); // catches up as soon as it is back
      await submit();
      expect(await waitForDepth(3, 1000)).toBe(3); // and NOTIFY works again
    } finally {
      await r.stop();
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => proxy.close(resolve));
    }
  }, 15_000);
});
