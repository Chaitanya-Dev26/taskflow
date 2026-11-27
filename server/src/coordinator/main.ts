import { loadConfig } from "../config.js";
import { createPool } from "../db/pool.js";
import { createLogger } from "../lib/logger.js";
import { createRedis } from "../redis/client.js";
import { LuaScript } from "../redis/scripts.js";
import { IntervalLoop } from "./loop.js";
import { Promoter } from "./promoter.js";
import { Reaper } from "./reaper.js";
import { OutboxRelay } from "./relay.js";

const config = loadConfig();
const logger = createLogger("coordinator", config.LOG_LEVEL);
const db = createPool(config.DATABASE_URL, 5);
const redis = createRedis(config.REDIS_URL);

const relay = new OutboxRelay(db, redis, config.DATABASE_URL, logger, {
  pollMs: config.RELAY_POLL_MS,
  batchSize: config.RELAY_BATCH_SIZE,
});
const promoter = new Promoter(redis, LuaScript.load(config.LUA_DIR, "promote.lua"));
const reaper = new Reaper(db, redis, logger);

const loops = [
  new IntervalLoop("promoter", config.PROMOTER_INTERVAL_MS, () => promoter.promoteDue(), logger),
  new IntervalLoop("reaper", config.REAPER_INTERVAL_MS, () => reaper.reapDeadWorkers(), logger),
];

await relay.start();
loops.forEach((l) => l.start());
logger.info("coordinator started (relay, promoter, reaper)");

async function shutdown(signal: string) {
  logger.info({ signal }, "shutting down");
  await Promise.all([relay.stop(), ...loops.map((l) => l.stop())]);
  await Promise.allSettled([db.end(), redis.quit()]);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
