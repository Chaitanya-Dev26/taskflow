import type { Server, ServerResponse } from "node:http";

/**
 * Lets a server stop without failing the requests it is working on (ISSUE-043).
 *
 * Returns a function that stops accepting connections and resolves once every open request has
 * been answered: `true`, or `false` if that took longer than `timeoutMs` and the remaining
 * connections were cut.
 *
 * `server.close()` alone isn't enough: a busy keep-alive connection would stay open and keep
 * sending requests. Answering with `Connection: close` tells the client to move on.
 */
export function createDrain(server: Server): (timeoutMs: number) => Promise<boolean> {
  const open = new Set<ServerResponse>();
  let draining = false;

  const closeAfterwards = (res: ServerResponse) => {
    if (!res.headersSent) res.setHeader("Connection", "close");
  };
  server.prependListener("request", (_req, res) => {
    if (draining) closeAfterwards(res);
    open.add(res);
    res.once("close", () => open.delete(res));
  });

  return async (timeoutMs) => {
    draining = true;
    open.forEach(closeAfterwards);
    let timer: NodeJS.Timeout | undefined;
    const drained = await Promise.race([
      new Promise<true>((resolve) => server.close(() => resolve(true))),
      new Promise<false>((resolve) => (timer = setTimeout(() => resolve(false), timeoutMs))),
    ]);
    clearTimeout(timer);
    if (!drained) server.closeAllConnections();
    return drained;
  };
}
