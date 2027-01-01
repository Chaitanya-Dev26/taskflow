import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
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
/** Claude Code doesn't show an answer that is longer than this. */
const LONGEST_ANSWER = 50_000;

let db: ReturnType<typeof createPool>;
let open: (Client | Server)[] = [];
let logged: string[] = [];

beforeAll(async () => {
  await setupTestDb();
  db = createPool(TEST_DB_URL, 5);
});
afterAll(() => db.end());
beforeEach(async () => {
  logged = [];
  await db.query("TRUNCATE jobs, job_attempts, job_logs, workers, outbox, schedules, callbacks RESTART IDENTITY CASCADE");
  await db.query("UPDATE queues SET paused = false");
});
afterEach(async () => {
  await Promise.all(open.reverse().map((thing) => thing.close()));
  open = [];
});

async function start(mcpReadOnly = false): Promise<string> {
  const app = createApp({
    jobs: createJobsRepo(db),
    schedules: createSchedulesRepo(db),
    queues: {} as QueuesRepo, // Redis isn't needed, so agents get answers even when it is down.
    targets: {} as TargetsRepo,
    db,
    apiKey: KEY,
    logger: createLogger("test", "info", { write: (line) => void logged.push(line) }),
    mcpReadOnly,
  });
  const server = await new Promise<Server>((ready) => {
    const s = app.listen(0, "127.0.0.1", () => ready(s));
  });
  open.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
}

/** Connects the way an AI agent does. "legacy" is how agents connected before July 2026. */
async function agent({ readOnly = false, mode = "auto" as "auto" | "legacy" } = {}) {
  const client = new Client({ name: "test", version: "1" }, { versionNegotiation: { mode } });
  const url = new URL(await start(readOnly));
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers: { authorization: `Bearer ${KEY}` } } }));
  open.push(client);
  const ask = async (name: string, args: Record<string, unknown> = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: args });
    const { text } = (content as { text: string }[])[0]!;
    return { text, isError };
  };
  /** The answer as JSON, or the error that the agent reads. */
  const call = async (name: string, args?: Record<string, unknown>) => {
    const { text, isError } = await ask(name, args);
    return isError ? { error: text } : JSON.parse(text);
  };
  return { client, ask, call };
}

const stateOf = async (id: string) => (await db.query("SELECT state FROM jobs WHERE id = $1", [id])).rows[0].state;
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);

describe("connecting", () => {
  it.each([["auto", "2026-07-28"], ["legacy", "2025-11-25"]] as const)("works for %s agents (MCP %s)", async (mode, version) => {
    const { client, call } = await agent({ mode });
    expect(client.getNegotiatedProtocolVersion()).toBe(version);
    expect(client.getInstructions()).toContain("get_overview");
    expect((await client.listTools()).tools).toHaveLength(7);
    expect(await call("list_jobs")).toEqual({ jobs: [] });
  });

  it("needs the API key, in either header", async () => {
    const url = await start();
    const ping = (headers: Record<string, string>) =>
      fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
      }).then((res) => res.status);
    expect(await ping({})).toBe(401);
    expect(await ping({ "x-api-key": "integration-kez" })).toBe(401);
    expect(await ping({ authorization: "Bearer integration-kez" })).toBe(401);
    expect(await ping({ "x-api-key": KEY })).toBe(200);
    expect(await ping({ authorization: `Bearer ${KEY}` })).toBe(200);
  });

  it("says which tools only read, so the agent can ask before the others", async () => {
    const { tools } = await (await agent()).client.listTools();
    const names = (hint: "readOnlyHint" | "destructiveHint") => tools.filter((t) => t.annotations?.[hint]).map((t) => t.name);
    expect(names("readOnlyHint")).toEqual(["get_overview", "list_jobs", "get_job", "list_schedules"]);
    expect(names("destructiveHint")).toEqual(["replay_jobs", "delete_schedule"]);
  });

  it("offers only the reading tools in read-only mode", async () => {
    const { client } = await agent({ readOnly: true });
    const id = await insertJob(db, { state: "dead" });
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(["get_overview", "list_jobs", "get_job", "list_schedules"]);
    await expect(client.callTool({ name: "replay_jobs", arguments: { ids: [id] } })).rejects.toThrow("not found");
    expect(await stateOf(id)).toBe("dead");
  });
});

describe("get_overview", () => {
  it("groups failures by their cause, and leaves out old ones", async () => {
    const { call } = await agent();
    for (const order of ["order_1041", "order_1042", "pay_29QQoUBi66xm2f"]) {
      const last_error = `HTTP 500: no GST number for ${order}`;
      await insertJob(db, { type: "create_invoice", state: "dead", last_error, finished_at: hoursAgo(1) });
    }
    await insertJob(db, { type: "create_invoice", state: "dead", last_error: "HTTP 404: no such order", finished_at: hoursAgo(1) });
    await insertJob(db, { type: "create_invoice", state: "dead", last_error: "HTTP 404: no such order", finished_at: hoursAgo(50) });
    const email = { type: "send_email", idempotency_key: "send_email:order_7", last_error: "mail server is down" };
    const waits = await insertJob(db, { ...email, state: "retrying", started_at: hoursAgo(2) });
    const { failures, more_failures } = await call("get_overview");
    expect(failures).toMatchObject([
      { type: "create_invoice", dead: 3, retrying: 0, newest_error: expect.stringContaining("no GST number for") },
      { type: "create_invoice", dead: 1, retrying: 0, newest_error: "HTTP 404: no such order" },
      { type: "send_email", dead: 0, retrying: 1, newest_id: waits, newest_error: "mail server is down", newest_keys: ["send_email:order_7"] },
    ]);
    expect(more_failures).toBe(false);
    expect((await call("get_overview", { hours: 72 })).failures[1].dead).toBe(2);
  });

  it("shows which jobs failed and since when, and whether that job works again", async () => {
    const { call } = await agent();
    const [first, last, success] = [hoursAgo(5), hoursAgo(3), hoursAgo(1)];
    const invoice = { type: "create_invoice", last_error: "HTTP 503" };
    await insertJob(db, { ...invoice, state: "dead", finished_at: first, idempotency_key: "create_invoice:order_1041" });
    await insertJob(db, { ...invoice, state: "dead", finished_at: hoursAgo(4), idempotency_key: "create_invoice:order_1042" });
    const newest_id = await insertJob(db, { ...invoice, state: "dead", finished_at: last, idempotency_key: "sdk:6f1c2a8e" });
    await insertJob(db, { type: "send_email", state: "succeeded", finished_at: success });
    await insertJob(db, { type: "send_email", state: "succeeded", finished_at: hoursAgo(30) });
    const failure = {
      type: "create_invoice", dead: 3, retrying: 0, first_failed_at: first.toISOString(), last_failed_at: last.toISOString(),
      newest_id, newest_error: "HTTP 503", newest_keys: ["create_invoice:order_1042", "create_invoice:order_1041"],
    };
    const last_at = success.toISOString();
    expect(await call("get_overview")).toMatchObject({ succeeded: [{ type: "send_email", jobs: 1, last_at }], failures: [failure] });
    await insertJob(db, { type: "create_invoice", state: "succeeded", finished_at: success });
    expect((await call("get_overview")).failures).toEqual([{ ...failure, last_success_at: last_at }]);
  });

  it("shows why nothing is running", async () => {
    const { call } = await agent();
    await db.query("UPDATE queues SET paused = true WHERE name = 'low'");
    await insertJob(db, { queue: "low", run_at: hoursAgo(1) });
    await insertJob(db, { type: "send_emial", unhandled_since: new Date() });
    await db.query(
      `INSERT INTO workers (id, hostname, pid, queues, status, last_heartbeat_at) VALUES
         ('gone', 'h', 1, '{default}', 'active', now() - interval '1 hour'), ('stopped', 'h', 2, '{default}', 'stopped', now())`,
    );
    const overview = await call("get_overview");
    expect(overview.workers).toEqual({ running: 0, busy: 0 });
    expect(overview.no_worker_can_run).toEqual([{ type: "send_emial", waiting: 1 }]);
    expect(overview.queues).toContainEqual({ name: "low", paused: true, queued: 1, longest_wait_s: 3600 });
    await db.query(`INSERT INTO workers (id, hostname, pid, queues, current_job_id) VALUES ('w1', 'h', 3, '{default}', $1)`, [NO_JOB]);
    expect((await call("get_overview")).workers).toEqual({ running: 1, busy: 1 });
  });
});

describe("list_jobs and get_job", () => {
  it("finds jobs page by page, without gaps", async () => {
    const { call } = await agent();
    await insertJob(db, { type: "send_email", state: "succeeded" });
    for (let i = 0; i < 3; i++) await insertJob(db, { type: "create_invoice", state: "dead" });
    const first = await call("list_jobs", { state: "dead", limit: 2 });
    const second = await call("list_jobs", { state: "dead", limit: 2, cursor: first.next_cursor });
    expect(new Set([...first.jobs, ...second.jobs].map((j: { id: string }) => j.id)).size).toBe(3);
    expect(second).not.toHaveProperty("next_cursor");
  });

  it("finds the jobs of one order or customer, by name, by error, or by time", async () => {
    const { call } = await agent();
    const invoice = await insertJob(db, {
      type: "create_invoice", state: "dead", idempotency_key: "create_invoice:order_1042", last_error: "HTTP 503: Provider down", finished_at: hoursAgo(5),
    });
    const email = await insertJob(db, {
      type: "send_email", state: "scheduled", idempotency_key: "sdk:6f1c2a8e", payload: { to: "Priya@example.com", order: 1042 },
    });
    const found = async (args: object) => (await call("list_jobs", { ...args })).jobs.map((j: { id: string }) => j.id);
    expect(await found({ search: "1042" })).toEqual([email, invoice]);
    expect(await found({ search: "invoice ORDER_1042" })).toEqual([invoice]);
    expect(await found({ search: "order 1042" })).toEqual([email, invoice]);
    expect(await found({ search: "priya@example.com" })).toEqual([email]);
    expect(await found({ error: "provider DOWN" })).toEqual([invoice]);
    for (const search of ["%", "order%1042", "email\\", "order_1042 order_7"]) expect(await found({ search }), search).toEqual([]);
    expect(await found({ hours: 4 })).toEqual([email]);
    expect(await found({ hours: 6 })).toEqual([email, invoice]);
    const { jobs } = await call("list_jobs");
    expect(jobs.map((j: { key?: string }) => j.key)).toEqual([undefined, "create_invoice:order_1042"]);
  });

  it("shows a job's data, tries and log, but no addresses", async () => {
    const { call } = await agent();
    const id = await insertJob(db, { type: "create_invoice", state: "dead", attempts: 1, payload: { orderId: "1042", note: null }, target_url: "https://shop.example/hook" });
    await db.query(`INSERT INTO job_attempts (job_id, attempt_no, worker_id, outcome, error) VALUES ($1, 1, 'w1', 'failed', 'GST number missing')`, [id]);
    await db.query(`INSERT INTO job_logs (job_id, attempt_no, level, message) VALUES ($1, 1, 'error', 'no number')`, [id]);
    const job = await call("get_job", { id });
    expect(job).toMatchObject({ payload: { orderId: "1042", note: null }, last_tries: [{ try: 1, outcome: "failed", error: "GST number missing" }] });
    expect(job.log).toEqual([expect.stringMatching(/Z try 1 error: no number$/)]);
    expect(JSON.stringify(job)).not.toContain("shop.example");
  });

  it("always gives an answer that an agent can read, and keeps the end of long texts", async () => {
    const { ask } = await agent();
    const long = `${"x".repeat(20_000)} THE END`;
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO jobs (type, state, idempotency_key, payload, result, last_error, finished_at)
       SELECT rpad(t::text, 100, 't'), state, rpad(concat_ws('-', t, n, state), 200, 'k'), $1, $1, $2, now()
         FROM generate_series(1, 30) t, generate_series(1, 6) n, unnest('{dead,succeeded}'::text[]) state
       RETURNING id`,
      [{ long }, long],
    );
    const ids = rows.map((row) => row.id);
    await db.query(`INSERT INTO job_attempts (job_id, attempt_no, worker_id, error) SELECT $1, n, 'w1', $2 FROM generate_series(1, 25) n`, [ids[0], long]);
    await db.query(`INSERT INTO job_logs (job_id, attempt_no, message) SELECT $1, n, $2 FROM generate_series(1, 100) n`, [ids[0], long]);
    for (const [name, args] of [["list_jobs", { limit: 50 }], ["get_job", { id: ids[0] }], ["get_overview", {}]] as const) {
      const { text, isError } = await ask(name, args);
      expect(isError, name).toBeFalsy();
      expect(text.length, name).toBeLessThan(LONGEST_ANSWER);
      expect(text, name).toContain("THE END");
    }
  });

  it("explains mistakes, and never ignores a filter it doesn't know", async () => {
    const { call } = await agent();
    expect(await call("get_job", { id: NO_JOB })).toEqual({ error: `There is no job ${NO_JOB}` });
    expect((await call("get_job", { id: "42" })).error).toContain("Invalid UUID");
    expect((await call("list_jobs", { state: "failed" })).error).toContain('"dead"');
    expect((await call("list_jobs", { since: "today" })).error).toContain("since");
    expect((await call("list_jobs", { search: "\0" })).error).toContain("null character");
  });
});

describe("replay_jobs", () => {
  it("runs exactly the given dead jobs again, once", async () => {
    const { call } = await agent();
    const dead = await insertJob(db, { state: "dead", attempts: 3 });
    const untouched = await insertJob(db, { state: "dead" });
    const done = await insertJob(db, { state: "succeeded" });
    const cancelled = await insertJob(db, { state: "cancelled" });
    const answer = await call("replay_jobs", { ids: [dead, dead, done, cancelled, NO_JOB] });
    expect(answer).toEqual({
      replayed: 1,
      skipped: [{ id: done, state: "succeeded" }, { id: cancelled, state: "cancelled" }, { id: NO_JOB, state: "not found" }],
    });
    expect([await stateOf(dead), await stateOf(untouched), await stateOf(cancelled)]).toEqual(["queued", "dead", "cancelled"]);
    expect((await db.query("SELECT max_attempts FROM jobs WHERE id = $1", [dead])).rows[0].max_attempts).toBe(4);
    expect((await db.query("SELECT job_id FROM outbox")).rows).toEqual([{ job_id: dead }]);
  });

  it("runs the recent failures of one type again, and only those with the given error", async () => {
    const { call } = await agent();
    const job = (cols: object) => insertJob(db, { type: "create_invoice", state: "dead", finished_at: hoursAgo(1), last_error: "HTTP 503", ...cols });
    const recent = await job({});
    const others = [await job({ finished_at: hoursAgo(500) }), await job({ last_error: "HTTP 404" }), await job({ type: "send_email" })];
    expect(await call("replay_jobs", { type: "create_invoice", hours: 24, error: "503" })).toEqual({ replayed: 1, left: 0 });
    expect(await stateOf(recent)).toBe("queued");
    expect(await Promise.all(others.map(stateOf))).toEqual(["dead", "dead", "dead"]);
  });

  it("never replays more than it was asked to", async () => {
    const { call } = await agent();
    const id = await insertJob(db, { type: "send_email", state: "dead", finished_at: new Date() });
    for (const args of [{}, { type: "send_email" }, { hours: 24 }, { ids: [id], type: "send_email", hours: 1 }, { ids: [id], error: "x" }]) {
      expect(await call("replay_jobs", args)).toEqual({ error: "Give either ids, or type together with hours" });
    }
    expect((await call("replay_jobs", { type: "send_email", hours: 24, customer: "7" })).error).toContain("customer");
    expect(await stateOf(id)).toBe("dead");
  });
});

describe("schedules", () => {
  const monday = { name: "weekly", job_type: "sales_report", cron: "0 9 * * 1", timezone: "Asia/Kolkata", payload: { shop: 1 } };

  it("creates one that runs the job the way the app runs it, shows it, and deletes it", async () => {
    const { call } = await agent();
    const target_url = "https://shop.example/api/taskflow";
    await insertJob(db, { type: "sales_report", state: "succeeded", queue: "low", target_url, max_attempts: 1, timeout_s: 600 });
    const created = await call("create_schedule", monday);
    const nineInIndia = expect.stringMatching(/^\d{4}-\d\d-\d\d 09:00:00 GMT\+05:30$/);
    expect(created).toEqual({ created: "weekly", next_runs: [nineInIndia, nineInIndia, nineInIndia] });
    expect((await db.query("SELECT payload, queue, target_url, max_attempts, timeout_s FROM schedules")).rows).toEqual([
      { payload: { shop: 1 }, queue: "low", target_url, max_attempts: 1, timeout_s: 600 },
    ]);
    expect((await call("create_schedule", monday)).error).toContain("already exists");

    const { schedules, total } = await call("list_schedules");
    expect(total).toBe(1);
    expect(schedules).toEqual([{ name: "weekly", job_type: "sales_report", cron: "0 9 * * 1", timezone: "Asia/Kolkata", payload: { shop: 1 }, enabled: true, next_run_at: created.next_runs[0] }]);

    expect((await call("delete_schedule", { name: "weekly" })).deleted.cron).toBe("0 9 * * 1");
    expect(await call("list_schedules")).toEqual({ schedules: [], total: 0 });
    expect((await call("delete_schedule", { name: "weekly" })).error).toContain('no schedule called "weekly"');
  });

  it("leaves tries and time limit to the worker when the job runs on one", async () => {
    const { call } = await agent();
    await insertJob(db, { type: "sales_report", state: "succeeded", max_attempts: 3, timeout_s: 30 });
    await call("create_schedule", monday);
    expect((await db.query("SELECT target_url, max_attempts, timeout_s FROM schedules")).rows).toEqual([{ target_url: null, max_attempts: null, timeout_s: null }]);
  });

  it("doesn't count the extra tries that replays gave a job", async () => {
    const { call } = await agent();
    const report = { type: "sales_report", state: "succeeded", target_url: "https://shop.example/hook" };
    const triesOf = async (name: string) => {
      await call("create_schedule", { ...monday, name });
      return (await db.query("SELECT max_attempts FROM schedules WHERE name = $1", [name])).rows[0].max_attempts;
    };
    await insertJob(db, { ...report, max_attempts: 40 });
    expect(await triesOf("most tries allowed")).toBe(25);
    await insertJob(db, { ...report, max_attempts: 1 });
    await insertJob(db, { ...report, max_attempts: 2 });
    expect(await triesOf("only once")).toBe(1);
  });

  it("explains why a schedule can't work", async () => {
    const { call } = await agent();
    expect((await call("create_schedule", monday)).error).toContain("No job called sales_report has run yet");
    await insertJob(db, { type: "sales_report" });
    expect((await call("create_schedule", { ...monday, cron: "every monday" })).error).toContain("Invalid cron");
    expect((await call("create_schedule", { ...monday, timezone: "Mumbai" })).error).toContain("Unknown timezone");
  });
});

it("logs what an agent changed, without the data of the jobs", async () => {
  const { call } = await agent();
  await insertJob(db, { type: "sales_report", state: "dead", finished_at: new Date() });
  await call("list_jobs");
  await call("replay_jobs", { type: "sales_report", hours: 1 });
  await call("create_schedule", { name: "weekly", job_type: "sales_report", cron: "0 9 * * 1", timezone: "UTC", payload: { card: "4111" } });
  await call("delete_schedule", { name: "weekly" });
  const changes = logged.map((line) => JSON.parse(line)).filter((line) => line.tool);
  expect(changes).toMatchObject([
    { tool: "replay_jobs", input: { type: "sales_report", hours: 1 }, result: { replayed: 1 } },
    { tool: "create_schedule", input: { name: "weekly" } },
    { tool: "delete_schedule", input: { name: "weekly" }, result: { deleted: { cron: "0 9 * * 1" } } },
  ]);
  expect(logged.join("")).not.toMatch(/4111|integration-key/);
});
