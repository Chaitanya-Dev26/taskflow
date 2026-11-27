import { loadConfig } from "../config.js";
import { createPool } from "../db/pool.js";
import { createLogger } from "../lib/logger.js";
import { createRedis } from "../redis/client.js";
import { OutboxRelay } from "./relay.js";

const config = loadConfig();
const logger = createLogger("coordinator", config.LOG_LEVEL);
const db = createPool(config.DATABASE_URL, 5);
const redis = createRedis(config.REDIS_URL);

const relay = new OutboxRelay(db, redis, config.DATABASE_URL, logger, {
  pollMs: config.RELAY_POLL_MS,
  batchSize: config.RELAY_BATCH_SIZE,
});

await relay.start();
logger.info("coordinator started (outbox relay running)");

async function shutdown(signal: string) {
  logger.info({ signal }, "shutting down");
  await relay.stop();
  await Promise.allSettled([db.end(), redis.quit()]);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
