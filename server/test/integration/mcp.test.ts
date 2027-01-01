import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/api/app.js";
import { createJobsRepo } from "../../src/db/jobs.js";
import { createPool } from "../../src/db/pool.js";
import type { QueuesRepo } from "../../src/db/queues.js";
import { createSchedulesRepo } from "../../src/db/schedules.js";
import type { TargetsRepo } from "../../src/db/targets.js";
import { createLogger } from "../../src/lib/logger.js";
import { TEST_DB_URL, insertJob, setupTestDb } from "./helpers.js";

const KEY = "integration-key";
const NO_JOB = "6f1c2a8e-3b4d-4e5f-8a9b-000000000000";
let db: ReturnType<typeof createPool>;
let open: (Client | Server)[] = [];

beforeAll(async () => {
  await setupTestDb();
  db = createPool(TEST_DB_URL, 5);
});
afterAll(() => db.end());
beforeEach(() => db.query("TRUNCATE jobs, job_attempts, job_logs, workers, outbox, schedules, callbacks RESTART IDENTITY CASCADE"));
afterEach(async () => {
  await Promise.all(open.reverse().map((thing) => thing.close()));
  open = [];
});

async function start(mcpReadOnly = false): Promise<string> {
  const app = createApp({
    jobs: createJobsRepo(db),
    schedules: createSchedulesRepo(db),
    queues: {} as QueuesRepo,
    targets: {} as TargetsRepo,
    db,
    apiKey: KEY,
    logger: createLogger("test", "silent"),
    mcpReadOnly,
  });
  const server = await new Promise<Server>((ready) => {
    const s = app.listen(0, "127.0.0.1", () => ready(s));
  });
  open.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
}

/** Connects the way an AI agent does. */
async function agent(mcpReadOnly = false) {
  const client = new Client({ name: "test", version: "1" });
  const url = new URL(await start(mcpReadOnly));
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { "x-api-key": KEY } } }));
  open.push(client);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: args });
    const { text } = (content as { text: string }[])[0]!;
    return isError ? { error: text } : JSON.parse(text);
  };
  return { client, call };
}

const stateOf = async (id: string) => (await db.query("SELECT state FROM jobs WHERE id = $1", [id])).rows[0].state;

describe("connecting", () => {
  it("needs the API key, and only answers POST", async () => {
    const url = await start();
    expect((await fetch(url, { method: "POST" })).status).toBe(401);
    expect((await fetch(url, { method: "POST", headers: { "x-api-key": "integration-kez" } })).status).toBe(401);
    expect((await fetch(url, { headers: { "x-api-key": KEY } })).status).toBe(405);
  });

  it("says which tools only look and which change something", async () => {
    const { tools } = await (await agent()).client.listTools();
    const changes = Object.fromEntries(tools.map((t) => [t.name, !t.annotations?.readOnlyHint]));
    expect(changes).toEqual({ list_jobs: false, get_job: false, replay_jobs: true, create_schedule: true });
    expect(tools.find((t) => t.name === "replay_jobs")?.annotations?.destructiveHint).toBe(true);
  });

  it("offers no changes in read-only mode", async () => {
    const { client, call } = await agent(true);
    const id = await insertJob(db, { state: "dead" });
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(["list_jobs", "get_job"]);
    expect(await call("replay_jobs", { ids: [id] })).toEqual({ error: expect.stringContaining("not found") });
    expect(await stateOf(id)).toBe("dead");
  });
});

describe("list_jobs and get_job", () => {
  it("finds the failed jobs, page by page", async () => {
    const { call } = await agent();
    await insertJob(db, { type: "send_email", state: "succeeded" });
    for (let i = 0; i < 3; i++) await insertJob(db, { type: "create_invoice", state: "dead" });
    const first = await call("list_jobs", { state: "dead", limit: 2 });
    const second = await call("list_jobs", { state: "dead", limit: 2, cursor: first.next_cursor });
    const all = [...first.jobs, ...second.jobs];
    expect(new Set(all.map((j: { id: string }) => j.id)).size).toBe(3);
    expect(all.every((j: { type: string }) => j.type === "create_invoice")).toBe(true);
    expect(second.next_cursor).toBeNull();
  });

  it("shows why a job failed, without addresses, and cuts long texts", async () => {
    const { call } = await agent();
    const id = await insertJob(db, { type: "create_invoice", state: "dead", attempts: 1, worker_id: "w1" });
    await db.query("UPDATE jobs SET payload = $2, target_url = 'https://shop.example/hook?token=secret' WHERE id = $1", [
      id,
      { orderId: "1042", note: "x".repeat(9000) },
    ]);
    await db.query(
      `INSERT INTO job_attempts (job_id, attempt_no, worker_id, started_at, outcome, error) VALUES ($1, 1, 'w1', now(), 'failed', 'GST number missing')`,
      [id],
    );
    const job = await call("get_job", { id });
    expect(job.every_try).toMatchObject([{ try: 1, outcome: "failed", error: "GST number missing" }]);
    expect(job.payload).toMatch(/^\{.*… \(cut\)$/);
    expect(JSON.stringify(job)).not.toContain("secret");
  });

  it("explains mistakes", async () => {
    const { call } = await agent();
    expect(await call("get_job", { id: NO_JOB })).toEqual({ error: `There is no job ${NO_JOB}` });
    expect((await call("get_job", { id: "42" })).error).toContain("id");
    expect((await call("list_jobs", { state: "failed" })).error).toContain("state");
  });
});

describe("replay_jobs", () => {
  it("runs exactly the given jobs again", async () => {
    const { call } = await agent();
    const [dead, other, done] = [
      await insertJob(db, { state: "dead" }),
      await insertJob(db, { state: "dead" }),
      await insertJob(db, { state: "succeeded" }),
    ];
    expect(await call("replay_jobs", { ids: [dead, dead, done, NO_JOB] })).toEqual({
      replayed: 1,
      skipped: [{ id: done, reason: "it is succeeded, not dead" }, { id: NO_JOB, reason: "no such job" }],
    });
    expect([await stateOf(dead), await stateOf(other), await stateOf(done)]).toEqual(["queued", "dead", "succeeded"]);
    expect((await db.query("SELECT job_id FROM outbox")).rows).toEqual([{ job_id: dead }]);
  });

  it("runs all failed jobs of one type again, up to the limit", async () => {
    const { call } = await agent();
    for (let i = 0; i < 3; i++) await insertJob(db, { type: "create_invoice", state: "dead" });
    const email = await insertJob(db, { type: "send_email", state: "dead" });
    expect(await call("replay_jobs", { type: "create_invoice", limit: 2 })).toEqual({ replayed: 2 });
    expect(await call("replay_jobs", { type: "create_invoice" })).toEqual({ replayed: 1 });
    expect(await stateOf(email)).toBe("dead");
  });

  it("never replays everything by accident", async () => {
    const { call } = await agent();
    const id = await insertJob(db, { type: "send_email", state: "dead" });
    expect(await call("replay_jobs")).toEqual({ error: "Give either ids or type" });
    expect(await call("replay_jobs", { ids: [id], type: "send_email" })).toEqual({ error: "Give either ids or type" });
    expect(await stateOf(id)).toBe("dead");
  });
});

describe("create_schedule", () => {
  const monday = { name: "weekly", job_type: "sales_report", cron: "0 9 * * 1", timezone: "Asia/Kolkata" };

  it("creates it and shows the next runs, with a warning for an unknown job", async () => {
    const { call } = await agent();
    const created = await call("create_schedule", { ...monday, payload: { shop: 1 } });
    expect(created.next_runs).toHaveLength(3);
    expect(created.next_runs[0]).toMatch(/T03:30:00/); // 09:00 in India
    expect(created.warning).toContain("No job called sales_report");
    expect((await db.query("SELECT payload, timezone FROM schedules")).rows).toEqual([{ payload: { shop: 1 }, timezone: "Asia/Kolkata" }]);
    await insertJob(db, { type: "sales_report" });
    expect(await call("create_schedule", { ...monday, name: "second" })).not.toHaveProperty("warning");
    expect((await call("create_schedule", monday)).error).toContain("weekly");
  });

  it("explains wrong times and time zones", async () => {
    const { call } = await agent();
    expect((await call("create_schedule", { ...monday, cron: "every monday" })).error).toContain("Invalid cron");
    expect((await call("create_schedule", { ...monday, timezone: "Mumbai" })).error).toContain("Unknown timezone");
  });
});
