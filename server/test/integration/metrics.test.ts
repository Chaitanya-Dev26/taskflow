import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { registerStateGauges } from "../../src/coordinator/gauges.js";
import { OutboxRelay } from "../../src/coordinator/relay.js";
import { createJobsRepo } from "../../src/db/jobs.js";
import { createPool } from "../../src/db/pool.js";
import { createLogger } from "../../src/lib/logger.js";
import { registry, zeroInitCounters } from "../../src/lib/metrics.js";
import { TEST_DB_URL, TEST_REDIS_URL, insertJob, resetState, setupTestDb } from "./helpers.js";

let db: ReturnType<typeof createPool>;
let redis: Redis;

beforeAll(async () => {
  await setupTestDb();
  db = createPool(TEST_DB_URL, 5);
  redis = new Redis(TEST_REDIS_URL);
  registerStateGauges(db, redis);
});
afterAll(async () => {
  await db.end();
  await redis.quit();
});
beforeEach(async () => resetState(db, redis));

const metricValue = (text: string, line: string) => {
  const m = text.split("\n").find((l) => l.startsWith(line));
  return m ? Number(m.slice(m.lastIndexOf(" ") + 1)) : undefined;
};

describe("coordinator state gauges (computed at scrape time)", () => {
  it("report queue depth, delayed set, jobs by state, outbox lag and workers", async () => {
    await redis.lpush("tf:q:high", "a", "b");
    await redis.zadd("tf:delayed", Date.now() + 60_000, "default|c");
    await insertJob(db, { state: "dead" });
    await insertJob(db, { state: "queued" });
    await db.query(`INSERT INTO workers (id, hostname, pid, queues) VALUES ('w1', 'h', 1, '{}')`);
    const { job } = await createJobsRepo(db).create({ type: "noop", queue: "default", payload: {} });
    await db.query(`UPDATE outbox SET created_at = now() - interval '7 seconds' WHERE job_id = $1`, [job.id]);

    const text = await registry.metrics();
    expect(metricValue(text, 'tf_queue_depth{queue="high"}')).toBe(2);
    expect(metricValue(text, "tf_delayed_jobs")).toBe(1);
    expect(metricValue(text, 'tf_jobs{state="dead"}')).toBe(1);
    expect(metricValue(text, 'tf_jobs{state="queued"}')).toBe(2);
    expect(metricValue(text, "tf_outbox_lag_seconds")).toBeGreaterThanOrEqual(7);
    expect(metricValue(text, 'tf_workers{status="active"}')).toBe(1);
  });

  it("counts relayed outbox rows and drops lag to 0 once relayed", async () => {
    const before = metricValue(await registry.metrics(), 'tf_outbox_relayed_total{target="ready"}') ?? 0;
    for (let i = 0; i < 3; i++) await createJobsRepo(db).create({ type: "noop", queue: "default", payload: {} });
    await new OutboxRelay(db, redis, TEST_DB_URL, createLogger("t", "silent"), { pollMs: 50, batchSize: 10 }).drainBatch();
    const text = await registry.metrics();
    expect(metricValue(text, 'tf_outbox_relayed_total{target="ready"}')).toBe(before + 3);
    expect(metricValue(text, "tf_outbox_lag_seconds")).toBe(0);
  });
});

describe("zero-initialised counters (ISSUE-025)", () => {
  it("exports known label combinations at 0 before the first event", async () => {
    zeroInitCounters();
    const text = await registry.metrics();
    for (const line of [
      'tf_recovered_jobs_total{source="pg_sweep",outcome="requeued"}',
      'tf_recovered_jobs_total{source="reaper",outcome="dead"}',
      'tf_callbacks_total{result="failed"}',
      'tf_schedules_fired_total{result="duplicate"}',
    ]) {
      expect(metricValue(text, line)).toBeGreaterThanOrEqual(0);
    }
  });
});
