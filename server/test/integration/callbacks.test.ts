import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CallbackDispatcher } from "../../src/coordinator/callbacks.js";
import { createPool } from "../../src/db/pool.js";
import { createLogger } from "../../src/lib/logger.js";
import { verifySignature } from "../../src/lib/signing.js";
import { TEST_DB_URL, TEST_REDIS_URL, insertJob, resetState, setupTestDb } from "./helpers.js";

let db: ReturnType<typeof createPool>;
let redis: Redis;
let server: Server;
let base: string;
let status = 200;
const received: { body: string; sig: string | undefined }[] = [];
const logger = createLogger("test", "silent");

beforeAll(async () => {
  await setupTestDb();
  db = createPool(TEST_DB_URL, 5);
  redis = new Redis(TEST_REDIS_URL);
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      received.push({ body, sig: req.headers["x-taskflow-signature"] as string | undefined });
      res.writeHead(status).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.close();
  await db.end();
  await redis.quit();
});
beforeEach(async () => {
  await resetState(db, redis);
  await db.query("TRUNCATE callbacks");
  received.length = 0;
  status = 200;
});

const dispatcher = (allowPrivate = true) =>
  new CallbackDispatcher(db, logger, { signingSecret: "cb-secret-1234567", allowPrivate, timeoutMs: 2000, maxAttempts: 3, batchSize: 10 });

async function jobWithCallback(url: string, state = "running") {
  const id = await insertJob(db, { state });
  await db.query(`UPDATE jobs SET callback_url = $2 WHERE id = $1`, [id, url]);
  return id;
}

describe("callback trigger", () => {
  it("enqueues exactly one callback when a job reaches a final state, none otherwise", async () => {
    const id = await jobWithCallback(`${base}/cb`);
    await db.query(`UPDATE jobs SET state = 'retrying' WHERE id = $1`, [id]);
    expect((await db.query(`SELECT count(*)::int AS n FROM callbacks`)).rows[0].n).toBe(0);
    await db.query(`UPDATE jobs SET state = 'succeeded', result = '{"ok":true}' WHERE id = $1`, [id]);
    await db.query(`UPDATE jobs SET last_error = 'x' WHERE id = $1`, [id]); // non-state update
    const { rows } = await db.query(`SELECT final_state FROM callbacks`);
    expect(rows).toEqual([{ final_state: "succeeded" }]);
  });
});

describe("CallbackDispatcher", () => {
  it("delivers a signed callback with the job result", async () => {
    const id = await jobWithCallback(`${base}/cb`);
    await db.query(`UPDATE jobs SET state = 'succeeded', result = '{"invoice":"INV-9"}' WHERE id = $1`, [id]);
    expect(await dispatcher().deliverDue()).toEqual({ delivered: 1, failed: 0 });
    const [req] = received;
    expect(verifySignature("cb-secret-1234567", req!.body, req!.sig)).toBe(true);
    const payload = JSON.parse(req!.body);
    expect(payload).toMatchObject({ event: "job.succeeded", job: { id, state: "succeeded", result: { invoice: "INV-9" } } });
    const { rows } = await db.query(`SELECT delivered_at IS NOT NULL AS done, last_status FROM callbacks`);
    expect(rows[0]).toEqual({ done: true, last_status: 200 });
  });

  it("retries with backoff on 5xx, and gives up after max attempts", async () => {
    status = 503;
    const id = await jobWithCallback(`${base}/cb`);
    await db.query(`UPDATE jobs SET state = 'dead' WHERE id = $1`, [id]);
    for (let i = 0; i < 3; i++) {
      await dispatcher().deliverDue();
      await db.query(`UPDATE callbacks SET next_attempt_at = now()`); // skip the backoff wait
    }
    const { rows } = await db.query(`SELECT attempts, failed_at IS NOT NULL AS failed, last_status FROM callbacks`);
    expect(rows[0]).toEqual({ attempts: 3, failed: true, last_status: 503 });
    expect(received).toHaveLength(3);
  });

  it("refuses private callback URLs when not allowed (permanent failure, no request)", async () => {
    const id = await jobWithCallback(`${base}/cb`);
    await db.query(`UPDATE jobs SET state = 'cancelled' WHERE id = $1`, [id]);
    expect(await dispatcher(false).deliverDue()).toEqual({ delivered: 0, failed: 1 });
    expect(received).toHaveLength(0);
    const { rows } = await db.query(`SELECT last_error FROM callbacks`);
    expect(rows[0].last_error).toContain("private/reserved");
  });
});
