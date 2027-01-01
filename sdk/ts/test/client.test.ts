import { describe, expect, it } from "vitest";
import { TaskFlowClient, TaskFlowError, parseDuration, verifySignature } from "../src/index.js";

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: (Response | Error)[]) {
  const calls: Call[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    return next;
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("parseDuration", () => {
  it.each([
    ["500ms", 500], ["30s", 30_000], ["10m", 600_000], ["2h", 7_200_000], ["1d", 86_400_000], ["1.5s", 1500], [250, 250],
  ])("%s -> %d", (input, ms) => expect(parseDuration(input)).toBe(ms));
  it("rejects garbage", () => expect(() => parseDuration("soon")).toThrow(TypeError));
});

describe("verifySignature", () => {
  // Shared cross-language vector (server + worker tests assert the same value).
  const header = "t=1795000000,v1=e7a31cb26c77c039a3e1b17a42141c1c0b207ed1d956422db6a97696acbe2ee5";
  it("accepts the vector and rejects tampering / replay", () => {
    expect(verifySignature("whsec_test_vector", '{"job_id":"abc","n":1}', header, 300, 1795000010)).toBe(true);
    expect(verifySignature("whsec_test_vector", '{"job_id":"abc","n":2}', header, 300, 1795000010)).toBe(false);
    expect(verifySignature("whsec_test_vector", '{"job_id":"abc","n":1}', header, 300, 1795009999)).toBe(false);
    expect(verifySignature("whsec_test_vector", Buffer.from('{"job_id":"abc","n":1}'), header, 300, 1795000010)).toBe(true);
  });
});

describe("TaskFlowClient", () => {
  it("enqueue sends auth, body mapping and an automatic idempotency key", async () => {
    const { impl, calls } = fakeFetch([json(202, { job: { id: "j1", state: "scheduled" } })]);
    const tf = new TaskFlowClient({ baseUrl: "http://tf/", apiKey: "k", fetch: impl });
    const job = await tf.enqueue("send_email", { to: "a@b.c" }, { delay: "10m", queue: "high", callbackUrl: "https://app/cb" });
    expect(job.id).toBe("j1");
    const { url, init } = calls[0]!;
    expect(url).toBe("http://tf/v1/jobs");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("k");
    expect(headers["idempotency-key"]).toMatch(/^sdk:[0-9a-f-]{36}$/);
    expect(JSON.parse(init.body as string)).toEqual({
      type: "send_email", payload: { to: "a@b.c" }, queue: "high", delay_ms: 600_000, callback_url: "https://app/cb",
    });
  });

  it("creates schedules, also for jobs that run in your app", async () => {
    const { impl, calls } = fakeFetch([json(201, { schedule: { id: "s1" } }), json(201, { schedule: { id: "s2" } })]);
    const tf = new TaskFlowClient({ baseUrl: "http://tf", apiKey: "k", fetch: impl });
    const weekly = { name: "weekly", cron: "0 9 * * 1", type: "sales_report" };
    expect((await tf.schedules.create(weekly)).id).toBe("s1");
    await tf.schedules.create({ ...weekly, timezone: "Asia/Kolkata", maxAttempts: 1, timeoutSeconds: 60, targetUrl: "https://app/jobs" });
    const defaults = { name: "weekly", cron_expr: "0 9 * * 1", job_type: "sales_report", payload: {}, timezone: "UTC", queue: "default", enabled: true };
    expect(calls.map((c) => JSON.parse(c.init.body as string))).toEqual([
      defaults,
      { ...defaults, timezone: "Asia/Kolkata", max_attempts: 1, timeout_s: 60, target_url: "https://app/jobs" },
    ]);
  });

  it("retries enqueue on network errors and 5xx with the SAME idempotency key", async () => {
    const { impl, calls } = fakeFetch([new Error("ECONNRESET"), json(503, {}), json(202, { job: { id: "j1" } })]);
    const tf = new TaskFlowClient({ baseUrl: "http://tf", apiKey: "k", fetch: impl });
    await tf.enqueue("x", {}, { idempotencyKey: "order-1" });
    expect(calls).toHaveLength(3);
    const keys = calls.map((c) => (c.init.headers as Record<string, string>)["idempotency-key"]);
    expect(new Set(keys)).toEqual(new Set(["order-1"]));
  });

  it("does not retry non-idempotent calls, and maps API errors to TaskFlowError", async () => {
    const { impl, calls } = fakeFetch([json(409, { error: { code: "invalid_state", message: "job is running" } })]);
    const tf = new TaskFlowClient({ baseUrl: "http://tf", apiKey: "k", fetch: impl });
    const err = await tf.cancel("j1").catch((e) => e);
    expect(err).toBeInstanceOf(TaskFlowError);
    expect(err).toMatchObject({ status: 409, code: "invalid_state", message: "job is running" });
    expect(calls).toHaveLength(1);
  });

  it("waitFor polls until a final state", async () => {
    const { impl, calls } = fakeFetch([
      json(200, { job: { id: "j1", state: "queued" } }),
      json(200, { job: { id: "j1", state: "running" } }),
      json(200, { job: { id: "j1", state: "succeeded", result: { ok: 1 } } }),
    ]);
    const tf = new TaskFlowClient({ baseUrl: "http://tf", apiKey: "k", fetch: impl });
    const job = await tf.waitFor("j1", { pollMs: 1 });
    expect(job.result).toEqual({ ok: 1 });
    expect(calls).toHaveLength(3);
  });
});

// Live test against a running stack (docker compose up). Skipped when the API is unreachable.
const LIVE = process.env.TASKFLOW_URL ?? "http://localhost:8080";
const live = await fetch(`${LIVE}/healthz`).then((r) => r.ok).catch(() => false);
describe.skipIf(!live)("live API", () => {
  it("enqueues a job, waits for it, and dedupes by idempotency key", async () => {
    const tf = new TaskFlowClient({ baseUrl: LIVE, apiKey: process.env.TASKFLOW_API_KEY ?? "dev-secret-key" });
    const key = `sdk-live-${Date.now()}`;
    const a = await tf.enqueue("send_email", { to: "sdk@example.com", latency_s: 0.01 }, { idempotencyKey: key });
    const b = await tf.enqueue("send_email", { to: "sdk@example.com", latency_s: 0.01 }, { idempotencyKey: key });
    expect(b.id).toBe(a.id);
    const done = await tf.waitFor<{ delivered_to: string }>(a.id, { timeoutMs: 15_000 });
    expect(done.state).toBe("succeeded");
    expect(done.result?.delivered_to).toBe("sdk@example.com");
  });
});
