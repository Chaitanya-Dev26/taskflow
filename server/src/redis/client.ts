import { Redis } from "ioredis";

import type { Logger } from "../lib/logger.js";

/**
 * ioredis reconnects automatically; without an "error" listener it prints every failed
 * reconnect as an "Unhandled error event" stack trace. Route them to the structured logger
 * as warnings instead, at most one line per 5 s while Redis is down.
 */
export function createRedis(url: string, logger?: Logger): Redis {
  const client = new Redis(url, { maxRetriesPerRequest: 3, enableAutoPipelining: true });
  let last = 0;
  client.on("error", (err: Error) => {
    if (Date.now() - last < 5000) return;
    last = Date.now();
    logger?.warn({ err: err.message }, "redis connection error (client will reconnect)");
  });
  return client;
}

export type { Redis };
