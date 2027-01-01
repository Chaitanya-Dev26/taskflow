import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/api/app.js";
import type { JobDetail, JobRow, JobsRepo, NewJob } from "../../src/db/jobs.js";
import type { QueuesRepo } from "../../src/db/queues.js";
import type { Db } from "../../src/db/pool.js";
import type { SchedulesRepo } from "../../src/db/schedules.js";
import type { TargetsRepo } from "../../src/db/targets.js";
import { createLogger } from "../../src/lib/logger.js";

const KEY = "test-key-123";

function fakeRepo(): JobsRepo & { created: NewJob[] } {
  const created: NewJob[] = [];
  const rows = new Map<string, JobRow>();
  return {
    created,
    async create(job) {
      created.push(job);
      const row: JobRow = {
        id: "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b",
        type: job.type,
        queue: job.queue,
        payload: job.payload,
        state: "queued",
        attempts: 0,
        max_attempts: job.maxAttempts ?? null,
        timeout_s: job.timeoutS ?? null,
        run_at: new Date(),
        idempotency_key: null,
        worker_id: null,
        last_error: null,
        result: null,
        created_at: new Date(),
        started_at: null,
        finished_at: null,
        schedule_id: null,
        target_url: job.targetUrl ?? null,
        callback_url: job.callbackUrl ?? null,
        request_id: job.requestId ?? null,
      };
      rows.set(row.id, row);
      return { job: row, created: true };
    },
    async cancel() {
      return { ok: false, reason: "not_found" };
    },
    async get(id) {
      const row = rows.get(id);
      return row ? ({ ...row, attempts_detail: [], logs: [] } satisfies JobDetail) : null;
    },
    async list() {
      return { items: [...rows.values()], nextCursor: null };
    },
    async count() {
      return rows.size;
    },
    async retry() {
      return { ok: false, reason: "not_found" };
    },
    async replayDead() {
      return [];
    },
    async listWorkers() {
      return [];
    },
  };
}

function app(repo = fakeRepo(), logger = createLogger("test", "silent")) {
  const app = createApp({
    jobs: repo,
    schedules: {} as SchedulesRepo,
    queues: {} as QueuesRepo,
    targets: {} as TargetsRepo,
    db: {} as Db,
    apiKey: KEY,
    logger,
  });
  return { repo, http: request(app) };
}

describe("auth", () => {
  it("rejects requests without an API key", async () => {
    const res = await app().http.post("/v1/jobs").send({ type: "noop" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("unauthorized");
  });

  it("rejects a wrong API key of the same length", async () => {
    const res = await app().http.post("/v1/jobs").set("x-api-key", "test-key-999").send({ type: "noop" });
    expect(res.status).toBe(401);
  });

  it("accepts the key as a bearer token, which some AI agents need", async () => {
    const { http } = app();
    expect((await http.get("/v1/jobs").set("authorization", `Bearer ${KEY}`)).status).toBe(200);
    for (const wrong of ["Bearer test-key-999", `Basic ${KEY}`, "Bearer"]) {
      const res = await http.get("/v1/jobs").set("authorization", wrong);
      expect([res.status, res.headers["www-authenticate"]]).toEqual([401, "Bearer"]);
    }
  });

  it("leaves health endpoints public", async () => {
    const res = await app().http.get("/healthz");
    expect(res.status).toBe(200);
  });
});

describe("logs", () => {
  it("never contain the API key", async () => {
    const lines: string[] = [];
    const { http } = app(fakeRepo(), createLogger("test", "info", { write: (line) => void lines.push(line) }));
    await http.post("/v1/jobs").set("x-api-key", KEY).set("authorization", "Bearer s3cret").send({ type: "noop" });
    expect(lines.join("")).toContain("/v1/jobs");
    expect(lines.join("")).not.toMatch(new RegExp(`${KEY}|s3cret`));
  });
});

describe("POST /v1/jobs", () => {
  it("creates a job with defaults and returns 202 + Location", async () => {
    const { repo, http } = app();
    const res = await http.post("/v1/jobs").set("x-api-key", KEY).send({ type: "send_email", payload: { to: "a@b.c" } });
    expect(res.status).toBe(202);
    expect(res.headers.location).toBe(`/v1/jobs/${res.body.job.id}`);
    expect(repo.created[0]).toMatchObject({ type: "send_email", queue: "default", payload: { to: "a@b.c" } });
    expect(repo.created[0]!.maxAttempts).toBeUndefined();
  });

  it("passes explicit queue / max_attempts / timeout through", async () => {
    const { repo, http } = app();
    await http.post("/v1/jobs").set("x-api-key", KEY).send({ type: "x", queue: "high", max_attempts: 7, timeout_s: 90 });
    expect(repo.created[0]).toMatchObject({ queue: "high", maxAttempts: 7, timeoutS: 90 });
  });

  it.each([
    [{}, "type"],
    [{ type: "has space" }, "type"],
    [{ type: "x", queue: "urgent" }, "queue"],
    [{ type: "x", max_attempts: 0 }, "max_attempts"],
    [{ type: "x", max_attempts: 26 }, "max_attempts"],
    [{ type: "x", timeout_s: 3601 }, "timeout_s"],
    [{ type: "x", payload: [1, 2] }, "payload"],
    [{ type: "x", delay_ms: -1 }, "delay_ms"],
    [{ type: "x", run_at: "tomorrow" }, "run_at"],
    [{ type: "x", delay_ms: 10, run_at: "2030-01-01T00:00:00Z" }, "run_at"],
    [{ type: "x", target_url: "ftp://example.com" }, "target_url"],
    [{ type: "x", callback_url: "not a url" }, "callback_url"],
  ])("rejects invalid body %j", async (body, field) => {
    const res = await app().http.post("/v1/jobs").set("x-api-key", KEY).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(field);
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await app().http.post("/v1/jobs").set("x-api-key", KEY).set("content-type", "application/json").send("{nope");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("invalid_json");
  });
});

describe("GET /v1/jobs/:id", () => {
  it("404s for unknown ids and 400s for non-uuids", async () => {
    const { http } = app();
    expect((await http.get("/v1/jobs/6f1c2a8e-3b4d-4e5f-8a9b-000000000000").set("x-api-key", KEY)).status).toBe(404);
    expect((await http.get("/v1/jobs/not-a-uuid").set("x-api-key", KEY)).status).toBe(400);
  });

  it("returns a created job", async () => {
    const { http } = app();
    const created = await http.post("/v1/jobs").set("x-api-key", KEY).send({ type: "noop" });
    const res = await http.get(`/v1/jobs/${created.body.job.id}`).set("x-api-key", KEY);
    expect(res.status).toBe(200);
    expect(res.body.job.type).toBe("noop");
  });
});

describe("Idempotency-Key header validation", () => {
  it("rejects the reserved sched: prefix and over-long keys", async () => {
    const { http } = app();
    const r1 = await http.post("/v1/jobs").set("x-api-key", KEY).set("idempotency-key", "sched:x").send({ type: "noop" });
    expect(r1.status).toBe(400);
    const r2 = await http.post("/v1/jobs").set("x-api-key", KEY).set("idempotency-key", "k".repeat(201)).send({ type: "noop" });
    expect(r2.status).toBe(400);
  });
});

describe("request ids", () => {
  it("echoes a valid incoming X-Request-Id and stores it on the job", async () => {
    const { repo, http } = app();
    const res = await http.post("/v1/jobs").set("x-api-key", KEY).set("x-request-id", "trace-abc.123").send({ type: "noop" });
    expect(res.headers["x-request-id"]).toBe("trace-abc.123");
    expect(repo.created[0]!.requestId).toBe("trace-abc.123");
  });

  it("replaces an unsafe incoming id with a generated UUID", async () => {
    const res = await app().http.get("/healthz").set("x-request-id", "bad id with spaces <script>");
    expect(res.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("GET /metrics", () => {
  it("exposes Prometheus metrics without the API key, labelled by route pattern", async () => {
    const { http } = app();
    await http.post("/v1/jobs").set("x-api-key", KEY).send({ type: "noop", queue: "high" });
    await http.get("/v1/jobs/6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b").set("x-api-key", KEY);
    const res = await http.get("/metrics");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/tf_jobs_enqueued_total\{queue="high",mode="worker"\} \d+/);
    // route pattern, not the raw id (bounded cardinality)
    expect(res.text).toContain('route="/v1/jobs/:id"');
    expect(res.text).not.toContain("6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b");
  });
});
