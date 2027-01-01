import { createHmac } from "node:crypto";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PermanentError, createTaskFlow, type JobInfo } from "../src/index.js";

const SECRET = "test-signing-secret";
const ENV = { TASKFLOW_URL: "http://tf", TASKFLOW_API_KEY: "k", TASKFLOW_SIGNING_SECRET: SECRET, APP_URL: "https://shop.example" };
const setEnv = () => Object.entries(ENV).forEach(([name, value]) => vi.stubEnv(name, value));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const sign = (raw: string, secret = SECRET) => {
  const t = Math.floor(Date.now() / 1000);
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
};
const body = (type: string, payload: unknown = {}) =>
  JSON.stringify({ job_id: "j1", type, queue: "default", attempt: 2, max_attempts: 5, payload });
const request = (raw: string, signature = sign(raw)) =>
  new Request("https://shop.example/api/taskflow", { method: "POST", body: raw, headers: { "x-taskflow-signature": signature } });

const jobs = {
  create_invoice: async ({ orderId }: { orderId: string }, job: JobInfo) => ({ number: `INV-${orderId}`, job }),
  no_result: () => undefined,
  breaks: () => Promise.reject(new Error("mail provider is down")),
  hopeless: () => {
    throw new PermanentError("no such order");
  },
  odd_result: () => ({ amount: 10n }),
};

describe("createTaskFlow: run", () => {
  function captureFetch() {
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ job: { id: "j1" } }), { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    return () => {
      const [url, init] = fetchMock.mock.calls.at(-1)!;
      return { url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) };
    };
  }

  it("sends the job with its key and the app's address", async () => {
    setEnv();
    const sent = captureFetch();
    await createTaskFlow({ jobs }).run("create_invoice", { orderId: "1" }, { key: "pay_1", maxAttempts: 5, delay: "1m" });
    expect(sent().url).toBe("http://tf/v1/jobs");
    expect(sent().headers).toMatchObject({ "x-api-key": "k", "idempotency-key": "create_invoice:pay_1" });
    expect(sent().body).toEqual({
      type: "create_invoice", payload: { orderId: "1" }, max_attempts: 5, delay_ms: 60_000, target_url: "https://shop.example/api/taskflow",
    });
  });

  it("uses options before the environment, and a random key without one", async () => {
    setEnv();
    const sent = captureFetch();
    await createTaskFlow({ jobs, url: "http://other", appUrl: "https://a.example/", path: "/jobs" }).run("no_result", {});
    expect(sent().url).toBe("http://other/v1/jobs");
    expect(sent().body.target_url).toBe("https://a.example/jobs");
    expect(sent().headers["idempotency-key"]).toMatch(/^sdk:/);
  });

  it("names a missing setting, but only when it is used", async () => {
    Object.keys(ENV).forEach((name) => vi.stubEnv(name, ""));
    const taskflow = createTaskFlow({ jobs });
    await expect(taskflow.run("no_result", {})).rejects.toThrow("APP_URL is not set");
    expect(() => taskflow.client).toThrow("TASKFLOW_URL is not set");
  });
});

describe("createTaskFlow: handler", () => {
  const answer = async (raw: string, signature?: string) => {
    setEnv();
    const response = await createTaskFlow({ jobs }).handler(request(raw, signature));
    return [response.status, await response.json()];
  };

  it("runs the job and answers with its result", async () => {
    const job = { id: "j1", type: "create_invoice", attempt: 2, maxAttempts: 5 };
    expect(await answer(body("create_invoice", { orderId: "7" }))).toEqual([200, { number: "INV-7", job }]);
    expect(await answer(body("no_result"))).toEqual([200, null]);
  });

  it("asks for another try when a job breaks, and for none when it can't help", async () => {
    expect(await answer(body("breaks"))).toEqual([500, { error: "mail provider is down" }]);
    expect(await answer(body("hopeless"))).toEqual([422, { error: "no such order" }]);
  });

  it("doesn't run a finished job again because of its result", async () => {
    expect((await answer(body("odd_result")))[0]).toBe(200);
  });

  it("refuses wrong signatures and unknown jobs", async () => {
    const raw = body("no_result");
    expect((await answer(raw, sign(raw, "another secret")))[0]).toBe(401);
    expect((await answer(raw, ""))[0]).toBe(401);
    expect((await answer("not json", ""))[0]).toBe(401);
    expect((await answer(body("nope")))[0]).toBe(404);
    expect((await answer(body("toString")))[0]).toBe(404);
  });
});

describe("createTaskFlow: nodeHandler", () => {
  const post = async (listener: RequestListener, raw: string) => {
    const server = createServer(listener);
    await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
    try {
      const { port } = server.address() as AddressInfo;
      const headers = { "x-taskflow-signature": sign(raw) };
      const response = await fetch(`http://127.0.0.1:${port}/`, { method: "POST", body: raw, headers });
      return [response.status, await response.json()];
    } finally {
      server.close();
    }
  };

  it("runs the job, also with special characters", async () => {
    setEnv();
    const [status, result] = await post(createTaskFlow({ jobs }).nodeHandler, body("create_invoice", { orderId: "₹-नमस्ते" }));
    expect([status, result.number]).toEqual([200, "INV-₹-नमस्ते"]);
  });

  it("explains itself when something else read the request first", async () => {
    setEnv();
    const { nodeHandler } = createTaskFlow({ jobs });
    const [status, result] = await post(async (req, res) => {
      for await (const _ of req);
      await nodeHandler(req, res);
    }, body("no_result"));
    expect([status, result.error]).toEqual([500, expect.stringContaining("before express.json()")]);
  });
});
