import { loadConfig } from "../config.js";
import { createPool } from "../db/pool.js";
import { syncPausedToRedis } from "../db/queues.js";
import { createLogger } from "../lib/logger.js";
import { createRedis } from "../redis/client.js";
import { LuaScript } from "../redis/scripts.js";
import { LeaderElector } from "./leader.js";
import { IntervalLoop } from "./loop.js";
import { Promoter } from "./promoter.js";
import { Reaper } from "./reaper.js";
import { OutboxRelay } from "./relay.js";
import { Scheduler } from "./scheduler.js";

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
const scheduler = new Scheduler(db, logger);

const loops = [
  new IntervalLoop("promoter", config.PROMOTER_INTERVAL_MS, () => promoter.promoteDue(), logger),
  new IntervalLoop("reaper", config.REAPER_INTERVAL_MS, () => reaper.reapDeadWorkers(), logger),
  new IntervalLoop("scheduler", config.SCHEDULER_INTERVAL_MS, () => scheduler.fireDue(), logger),
  new IntervalLoop("queue-sync", 5000, () => syncPausedToRedis(db, redis), logger),
];

const elector = new LeaderElector(config.DATABASE_URL, logger, {
  retryMs: config.LEADER_RETRY_MS,
  healthCheckMs: 5000,
});

let shuttingDown = false;
async function shutdown(signal: string, code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutting down");
  await Promise.all([relay.stop(), ...loops.map((l) => l.stop())]);
  await elector.release();
  await Promise.allSettled([db.end(), redis.quit()]);
  process.exit(code);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

// Crash-only: if leadership is lost, stop immediately and let the orchestrator restart us
// as a standby. Never keep running loops without knowing we are the leader.
await elector.acquire((reason) => void shutdown(`leadership lost: ${reason}`, 1));
if (!shuttingDown) {
  await relay.start();
  loops.forEach((l) => l.start());
  logger.info("coordinator is leader (relay, promoter, reaper, scheduler, queue-sync running)");
}
