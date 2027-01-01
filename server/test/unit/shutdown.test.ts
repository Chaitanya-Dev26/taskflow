import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createDrain } from "../../src/api/shutdown.js";

let server: http.Server;
const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
afterEach(() => {
  server.closeAllConnections();
  agent.destroy();
});

/** A server that answers after `delayMs`. */
async function start(delayMs: number) {
  server = http.createServer((_req, res) => void setTimeout(() => res.end("done"), delayMs));
  const drain = createDrain(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const get = () =>
    new Promise<{ body: string; connection?: string }>((resolve, reject) => {
      http
        .get({ host: "127.0.0.1", port, agent }, (res) => {
          let body = "";
          res.on("data", (chunk) => (body += chunk));
          res.on("end", () => resolve({ body, connection: res.headers.connection }));
        })
        .on("error", reject);
    });
  return { drain, get };
}

describe("createDrain (ISSUE-043)", () => {
  it("answers requests in progress, closes their keep-alive connections, then resolves", async () => {
    const { drain, get } = await start(150);
    expect((await get()).connection).toBe("keep-alive");
    const inProgress = get();
    await new Promise((r) => setTimeout(r, 50));

    const started = Date.now();
    expect(await drain(5000)).toBe(true);
    expect(await inProgress).toEqual({ body: "done", connection: "close" });
    expect(Date.now() - started).toBeLessThan(1000); // not the 5 s keep-alive timeout
    await expect(get()).rejects.toMatchObject({ code: "ECONNREFUSED" });
  });

  it("gives up on requests that take longer than the timeout", async () => {
    const { drain, get } = await start(10_000);
    const stuck = get().catch((err: NodeJS.ErrnoException) => err.code);
    await new Promise((r) => setTimeout(r, 50));
    expect(await drain(100)).toBe(false);
    expect(await stuck).toBe("ECONNRESET");
  });
});
