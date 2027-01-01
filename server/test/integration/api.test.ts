import { Redis } from "ioredis";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/api/app.js";
import { createJobsRepo } from "../../src/db/jobs.js";
import { createQueuesRepo } from "../../src/db/queues.js";
import { createSchedulesRepo } from "../../src/db/schedules.js";
import { createTargetsRepo } from "../../src/db/targets.js";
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
  http = request(
    createApp({
      jobs: createJobsRepo(db),
      schedules: createSchedulesRepo(db),
      queues: createQueuesRepo(db, redis),
      targets: createTargetsRepo(db),
      db,
      apiKey: KEY,
      logger: createLogger("test", "silent"),
    }),
  );
});
afterAll(async () => {
  await db.end();
  await redis.quit();
});
beforeEach(async () => resetState(db, redis));

export const get = (path: string) => http.get(path).set("x-api-key", KEY);
const post = (path: string, body: object = {}) => http.post(path).set("x-api-key", KEY).send(body);
const patch = (path: string, body: object) => http.patch(path).set("x-api-key", KEY).send(body);
const del = (path: string) => http.delete(path).set("x-api-key", KEY);
const put = (path: string, body: object) => http.put(path).set("x-api-key", KEY).send(body);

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

  it("gives retried and replayed jobs a fresh grace period for finding a capable worker (ISSUE-035)", async () => {
    const one = await insertJob(db, { type: "shop_email", state: "dead", attempts: 1 });
    await insertJob(db, { type: "shop_report", state: "dead", attempts: 1 });
    await db.query(`UPDATE jobs SET unhandled_since = now() - interval '1 day'`);
    await post(`/v1/jobs/${one}/retry`);
    await post("/v1/dead-letter/replay", { type: "shop_report" });
    const { rows } = await db.query(`SELECT state, unhandled_since FROM jobs`);
    expect(rows).toEqual([
      { state: "queued", unhandled_since: null },
      { state: "queued", unhandled_since: null },
    ]);
  });
});

describe("GET /v1/jobs/:id", () => {
  it("shows the newest 500 log lines, because the last ones explain a failure (ISSUE-049)", async () => {
    const id = await insertJob(db, { state: "dead" });
    await db.query(`INSERT INTO job_logs (job_id, attempt_no, message) SELECT $1, 1, 'line ' || n FROM generate_series(1, 600) n`, [id]);
    const { logs } = (await get(`/v1/jobs/${id}`)).body.job;
    expect([logs.length, logs[0].message, logs.at(-1).message]).toEqual([500, "line 101", "line 600"]);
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

describe("delayed jobs", () => {
  it("delay_ms creates a scheduled job whose outbox row targets the delayed set", async () => {
    const res = await post("/v1/jobs", { type: "noop", delay_ms: 60_000 });
    expect(res.body.job.state).toBe("scheduled");
    const runAt = new Date(res.body.job.run_at).getTime();
    expect(runAt - Date.now()).toBeGreaterThan(55_000);
    const { rows } = await db.query(`SELECT target FROM outbox WHERE job_id = $1`, [res.body.job.id]);
    expect(rows).toEqual([{ target: "delayed" }]);
  });

  it("run_at in the past just queues the job", async () => {
    const res = await post("/v1/jobs", { type: "noop", run_at: "2020-01-01T00:00:00Z" });
    expect(res.body.job.state).toBe("queued");
  });
});

describe("schedules API", () => {
  const body = { name: "nightly-report", cron_expr: "0 2 * * *", timezone: "Asia/Kolkata", job_type: "generate_report" };

  it("creates, reads, updates, triggers and deletes a schedule", async () => {
    const created = await post("/v1/schedules", body);
    expect(created.status).toBe(201);
    const s = created.body.schedule;
    // 02:00 IST is 20:30 UTC
    expect(new Date(s.next_run_at).getUTCHours()).toBe(20);
    expect(new Date(s.next_run_at).getUTCMinutes()).toBe(30);

    expect((await get(`/v1/schedules/${s.id}`)).body.schedule.name).toBe("nightly-report");
    expect((await get("/v1/schedules")).body.schedules).toHaveLength(1);

    const disabled = await patch(`/v1/schedules/${s.id}`, { enabled: false });
    expect(disabled.body.schedule).toMatchObject({ enabled: false, next_run_at: null });
    const reEnabled = await patch(`/v1/schedules/${s.id}`, { enabled: true, cron_expr: "*/5 * * * *" });
    expect(reEnabled.body.schedule.next_run_at).not.toBeNull();

    const trig = await post(`/v1/schedules/${s.id}/trigger`);
    expect(trig.status).toBe(202);
    expect(trig.body.job).toMatchObject({ type: "generate_report", schedule_id: s.id, state: "queued" });

    expect((await del(`/v1/schedules/${s.id}`)).status).toBe(204);
    expect((await get(`/v1/schedules/${s.id}`)).status).toBe(404);
    // The job created by the trigger survives, detached from the deleted schedule.
    const job = await get(`/v1/jobs/${trig.body.job.id}`);
    expect(job.body.job.schedule_id).toBeNull();
  });

  it("sends its jobs to the app's address (ISSUE-051)", async () => {
    const created = await post("/v1/schedules", { ...body, target_url: "https://shop.example/api/taskflow" });
    const { id, target_url } = created.body.schedule;
    expect(target_url).toBe("https://shop.example/api/taskflow");
    expect((await post(`/v1/schedules/${id}/trigger`)).body.job.target_url).toBe("https://shop.example/api/taskflow");

    expect((await patch(`/v1/schedules/${id}`, { enabled: false })).body.schedule.target_url).toBe(target_url);
    expect((await patch(`/v1/schedules/${id}`, { target_url: null })).body.schedule.target_url).toBeNull();
    expect((await post("/v1/schedules", { ...body, name: "bad", target_url: "shop.example" })).status).toBe(400);
  });

  it("rejects invalid cron (400), unknown timezone (400) and duplicate names (409)", async () => {
    expect((await post("/v1/schedules", { ...body, cron_expr: "61 * * * *" })).body.error.code).toBe("invalid_cron");
    expect((await post("/v1/schedules", { ...body, timezone: "Mars/Olympus" })).status).toBe(400);
    await post("/v1/schedules", body);
    expect((await post("/v1/schedules", body)).status).toBe(409);
  });

  it("rejects invalid cron and timezone on disabled schedules too (ISSUE-041)", async () => {
    const off = { name: "off", cron_expr: "0 9 * * *", job_type: "noop", enabled: false };
    expect((await post("/v1/schedules", { ...off, cron_expr: "not a cron at all" })).status).toBe(400);
    expect((await post("/v1/schedules", { ...off, timezone: "Mars/Base" })).status).toBe(400);

    const created = await post("/v1/schedules", off);
    expect(created.status).toBe(201);
    expect(created.body.schedule.next_run_at).toBeNull();
    const url = `/v1/schedules/${created.body.schedule.id}`;
    expect((await patch(url, { cron_expr: "61 * * * *" })).status).toBe(400);
    expect((await patch(url, { timezone: "Mars/Base" })).status).toBe(400);
    expect((await get(url)).body.schedule).toMatchObject({ cron_expr: "0 9 * * *", timezone: "UTC" });
  });

  it("can still edit a disabled schedule that was saved with an invalid cron before ISSUE-041", async () => {
    const { rows } = await db.query(
      `INSERT INTO schedules (name, cron_expr, timezone, job_type, enabled) VALUES ('legacy', 'nonsense', 'UTC', 'noop', false) RETURNING id`,
    );
    const url = `/v1/schedules/${rows[0].id}`;
    expect((await patch(url, { name: "renamed", enabled: false })).status).toBe(200);
    expect((await patch(url, { enabled: true })).status).toBe(400);
    const fixed = await patch(url, { cron_expr: "0 9 * * *", enabled: true });
    expect(fixed.body.schedule.next_run_at).not.toBeNull();
  });

  it("previews upcoming fire times", async () => {
    const res = await get(`/v1/schedules/preview?cron=${encodeURIComponent("0 9 * * 1-5")}&tz=UTC&count=3`);
    expect(res.status).toBe(200);
    expect(res.body.next).toHaveLength(3);
    for (const t of res.body.next) {
      const d = new Date(t);
      expect(d.getUTCHours()).toBe(9);
      expect([1, 2, 3, 4, 5]).toContain(d.getUTCDay());
    }
  });
});

describe("requests that can never work get a 4xx, so clients don't retry them (ISSUE-040)", () => {
  const raw = (body: string, type = "application/json") =>
    http.post("/v1/jobs").set("x-api-key", KEY).set("content-type", type).send(body);
  const nested = `${"[".repeat(100_000)}${"]".repeat(100_000)}`;

  it.each([
    ["a body over 1 MB", () => raw(JSON.stringify({ type: "noop", payload: { x: "a".repeat(1_100_000) } })), 413, "payload_too_large"],
    ["an unknown charset", () => raw(`{"type":"noop"}`, "application/json; charset=nope"), 415, "bad_request"],
    ["a null character in the payload", () => raw(`{"type":"noop","payload":{"a":"x\\u0000y"}}`), 400, "invalid_text"],
    ["half an emoji in the payload", () => raw(`{"type":"noop","payload":{"a":"\\ud83d"}}`), 400, "invalid_text"],
    ["a payload nested too deeply", () => raw(`{"type":"noop","payload":{"a":${nested}}}`), 400, "validation_error"],
    ["a null character in a name", () => post("/v1/schedules", { name: "a\u0000b", cron_expr: "0 9 * * *", job_type: "noop" }), 400, "invalid_text"],
    ["a malformed URL", () => get("/v1/jobs/%ff"), 400, "bad_request"],
  ])("%s", async (_name, send, status, code) => {
    const res = await send();
    expect({ status: res.status, code: res.body.error?.code }).toEqual({ status, code });
    expect((await db.query(`SELECT count(*)::int AS n FROM jobs`)).rows[0].n).toBe(0);
  });
});

describe("queues API", () => {
  it("reports per-queue stats", async () => {
    await insertJob(db, { queue: "high", state: "queued", run_at: new Date(Date.now() - 5000) });
    await insertJob(db, { queue: "high", state: "dead" });
    await redis.lpush("tf:q:high", "x");
    const res = await get("/v1/queues");
    const high = res.body.queues.find((q: { name: string }) => q.name === "high");
    expect(high).toMatchObject({ paused: false, ready_depth: 1, counts: { queued: 1, dead: 1 } });
    expect(high.oldest_waiting_s).toBeGreaterThan(4);
  });

  it("pause/resume writes Postgres (source of truth) and Redis", async () => {
    expect((await post("/v1/queues/low/pause")).body).toEqual({ queue: "low", paused: true });
    expect(await redis.sismember("tf:paused", "low")).toBe(1);
    const { rows } = await db.query(`SELECT paused FROM queues WHERE name = 'low'`);
    expect(rows[0].paused).toBe(true);
    await post("/v1/queues/low/resume");
    expect(await redis.sismember("tf:paused", "low")).toBe(0);
    expect((await post("/v1/queues/nope/pause")).status).toBe(400);
  });
});

describe("idempotency keys", () => {
  const send = (key: string, body: object) =>
    http.post("/v1/jobs").set("x-api-key", KEY).set("idempotency-key", key).send(body);

  it("returns the original job (200 + Idempotent-Replayed) for a repeated identical request", async () => {
    const first = await send("order-42-email", { type: "send_email", payload: { to: "a@b.c", n: 1 } });
    // Same request, different key order in the JSON: still the same fingerprint.
    const again = await send("order-42-email", { payload: { n: 1, to: "a@b.c" }, type: "send_email" });
    expect(first.status).toBe(202);
    expect(again.status).toBe(200);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(again.body.job.id).toBe(first.body.job.id);
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM outbox`);
    expect(rows[0].n).toBe(1);
  });

  it("rejects reusing a key with a different request (409)", async () => {
    await send("k1", { type: "send_email", payload: { to: "a@b.c" } });
    const res = await send("k1", { type: "send_email", payload: { to: "someone-else@b.c" } });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("idempotency_conflict");
  });

  it("handles concurrent duplicates: exactly one job is created", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => send("race", { type: "noop" })));
    expect(new Set(results.map((r) => r.body.job.id)).size).toBe(1);
    expect(results.filter((r) => r.status === 202)).toHaveLength(1);
  });
});

describe("cancel", () => {
  it("cancels a waiting job; a cancelled job can be retried", async () => {
    const id = (await post("/v1/jobs", { type: "noop", delay_ms: 60_000 })).body.job.id;
    const res = await post(`/v1/jobs/${id}/cancel`);
    expect(res.status).toBe(200);
    expect(res.body.job.state).toBe("cancelled");
    expect((await post(`/v1/jobs/${id}/retry`)).body.job.state).toBe("queued");
  });

  it("refuses to cancel running or finished jobs (409)", async () => {
    const running = await insertJob(db, { state: "running" });
    const done = await insertJob(db, { state: "succeeded" });
    expect((await post(`/v1/jobs/${running}/cancel`)).status).toBe(409);
    expect((await post(`/v1/jobs/${done}/cancel`)).status).toBe(409);
  });
});

describe("targets API (HTTP target mode)", () => {
  beforeEach(async () => {
    await db.query("TRUNCATE targets");
  });

  it("registers a target, shows the secret only once, rotates and deletes it", async () => {
    const created = await put("/v1/targets/make_invoice", { url: "https://shop.example.com/api/jobs/invoice" });
    expect(created.status).toBe(201);
    expect(created.body.target.secret).toMatch(/^tfsec_[0-9a-f]{48}$/);

    const updated = await put("/v1/targets/make_invoice", { url: "https://shop.example.com/v2", timeout_s: 10 });
    expect(updated.status).toBe(200);
    expect(updated.body.target).toMatchObject({ url: "https://shop.example.com/v2", timeout_s: 10 });
    expect(updated.body.target.secret).toBeUndefined();
    expect((await get("/v1/targets")).body.targets[0].secret).toBeUndefined();

    const rotated = await post("/v1/targets/make_invoice/rotate-secret");
    expect(rotated.body.target.secret).not.toBe(created.body.target.secret);
    expect((await del("/v1/targets/make_invoice")).status).toBe(204);
    expect((await del("/v1/targets/make_invoice")).status).toBe(404);
  });

  it("rejects non-http(s) target URLs", async () => {
    expect((await put("/v1/targets/x", { url: "file:///etc/passwd" })).status).toBe(400);
  });

  it("stores target_url and callback_url on submitted jobs", async () => {
    const res = await post("/v1/jobs", {
      type: "make_invoice",
      target_url: "https://shop.example.com/api/jobs/invoice",
      callback_url: "https://shop.example.com/api/taskflow/callback",
    });
    expect(res.body.job).toMatchObject({
      target_url: "https://shop.example.com/api/jobs/invoice",
      callback_url: "https://shop.example.com/api/taskflow/callback",
    });
  });
});

describe("GET /v1/stats", () => {
  it("returns per-minute outcome buckets with percentiles and totals", async () => {
    const id = await insertJob(db, { state: "succeeded", attempts: 1 });
    await db.query(
      `INSERT INTO job_attempts (job_id, attempt_no, worker_id, finished_at, outcome, duration_ms)
       VALUES ($1, 1, 'w', now(), 'succeeded', 40)`,
      [id],
    );
    const lostJob = await insertJob(db, { state: "retrying", attempts: 1 });
    await db.query(
      `INSERT INTO job_attempts (job_id, attempt_no, worker_id, finished_at, outcome, duration_ms)
       VALUES ($1, 1, 'w', now(), 'lost', 65000)`,
      [lostJob],
    );
    const res = await get("/v1/stats?window_min=30");
    expect(res.status).toBe(200);
    expect(res.body.bucket_s).toBe(60);
    expect(res.body.buckets.length).toBeGreaterThanOrEqual(30);
    const last = res.body.buckets.at(-1);
    // The lost attempt counts as an outcome but not toward run-time percentiles.
    expect(last).toMatchObject({ succeeded: 1, lost: 1, p50_ms: 40, p95_ms: 40 });
    expect(res.body.totals_by_state).toEqual({ succeeded: 1, retrying: 1 });
  });
});
