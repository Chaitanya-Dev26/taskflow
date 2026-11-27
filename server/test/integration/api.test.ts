import { Redis } from "ioredis";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/api/app.js";
import { createJobsRepo } from "../../src/db/jobs.js";
import { createPool } from "../../src/db/pool.js";
import { createLogger } from "../../src/lib/logger.js";
import { TEST_DB_URL, TEST_REDIS_URL, insertJob, resetState, setupTestDb } from "./helpers.js";

const KEY = "integration-key";
let db: ReturnType<typeof createPool>;
let redis: Redis;
let http: ReturnType<typeof request>;

beforeAll(async () => {
  await setupTestDb();
  db = createPool(TEST_DB_URL, 5);
  redis = new Redis(TEST_REDIS_URL);
  http = request(createApp({ jobs: createJobsRepo(db), apiKey: KEY, logger: createLogger("test", "silent") }));
});
afterAll(async () => {
  await db.end();
  await redis.quit();
});
beforeEach(async () => resetState(db, redis));

const get = (path: string) => http.get(path).set("x-api-key", KEY);
const post = (path: string, body: object = {}) => http.post(path).set("x-api-key", KEY).send(body);

describe("GET /v1/jobs", () => {
  it("paginates newest-first with a stable cursor and no duplicates or gaps", async () => {
    for (let i = 0; i < 7; i++) await post("/v1/jobs", { type: "noop", payload: { i } });
    const seen: number[] = [];
    let cursor: string | null = null;
    do {
      const res = await get(`/v1/jobs?limit=3${cursor ? `&cursor=${cursor}` : ""}`);
      expect(res.status).toBe(200);
      seen.push(...res.body.jobs.map((j: { payload: { i: number } }) => j.payload.i));
      cursor = res.body.next_cursor;
    } while (cursor);
    expect(seen).toEqual([6, 5, 4, 3, 2, 1, 0]);
  });

  it("filters by state, type and queue", async () => {
    await insertJob(db, { type: "a", state: "dead" });
    await insertJob(db, { type: "b", state: "dead", queue: "high" });
    await insertJob(db, { type: "a", state: "succeeded" });
    expect((await get("/v1/jobs?state=dead")).body.jobs).toHaveLength(2);
    expect((await get("/v1/jobs?state=dead&type=a")).body.jobs).toHaveLength(1);
    expect((await get("/v1/jobs?queue=high")).body.jobs).toHaveLength(1);
    expect((await get("/v1/jobs?state=bogus")).status).toBe(400);
  });
});

describe("retry + dead letter", () => {
  it("retries a dead job with one extra attempt and writes an outbox row", async () => {
    const id = await insertJob(db, { state: "dead", attempts: 3, max_attempts: 3 });
    const res = await post(`/v1/jobs/${id}/retry`);
    expect(res.status).toBe(202);
    expect(res.body.job).toMatchObject({ state: "queued", attempts: 3, max_attempts: 4 });
    const { rows } = await db.query(`SELECT target FROM outbox WHERE job_id = $1`, [id]);
    expect(rows).toEqual([{ target: "ready" }]);
  });

  it("refuses to retry a job that is not dead (409) and 404s unknown ids", async () => {
    const id = await insertJob(db, { state: "running" });
    const res = await post(`/v1/jobs/${id}/retry`);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain("running");
    expect((await post(`/v1/jobs/00000000-0000-4000-8000-000000000000/retry`)).status).toBe(404);
  });

  it("lists and bulk-replays dead jobs with filters", async () => {
    for (let i = 0; i < 3; i++) await insertJob(db, { type: "email", state: "dead", attempts: 3 });
    await insertJob(db, { type: "report", state: "dead", attempts: 3 });
    expect((await get("/v1/dead-letter")).body.jobs).toHaveLength(4);

    const res = await post("/v1/dead-letter/replay", { type: "email", extra_attempts: 2 });
    expect(res.body).toEqual({ replayed: 3 });
    expect((await get("/v1/dead-letter")).body.jobs).toHaveLength(1);
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM outbox`);
    expect(rows[0].n).toBe(3);
    const q = await db.query(`SELECT DISTINCT max_attempts FROM jobs WHERE type = 'email'`);
    expect(q.rows).toEqual([{ max_attempts: 5 }]);
  });
});

describe("GET /v1/workers", () => {
  it("lists workers with heartbeat age", async () => {
    await db.query(`INSERT INTO workers (id, hostname, pid, queues) VALUES ('w1', 'h', 1, '{default}')`);
    const res = await get("/v1/workers");
    expect(res.status).toBe(200);
    expect(res.body.workers[0]).toMatchObject({ id: "w1", status: "active", jobs_processed: "0" });
    expect(res.body.workers[0].heartbeat_age_s).toBeLessThan(5);
  });
});
