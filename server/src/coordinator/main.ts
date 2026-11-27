import { loadConfig } from "../config.js";
import { createPool } from "../db/pool.js";
import { syncPausedToRedis } from "../db/queues.js";
import { createServer } from "node:http";
import { createLogger } from "../lib/logger.js";
import { initMetrics, isLeader, registry } from "../lib/metrics.js";
import { createRedis } from "../redis/client.js";
import { LuaScript } from "../redis/scripts.js";
import { CallbackDispatcher } from "./callbacks.js";
import { registerStateGauges } from "./gauges.js";
import { LeaderElector } from "./leader.js";
import { RedisRebuilder, StaleQueueReconciler, pruneWorkers } from "./maintenance.js";
import { IntervalLoop } from "./loop.js";
import { Promoter } from "./promoter.js";
import { Reaper } from "./reaper.js";
import { OutboxRelay } from "./relay.js";
import { Scheduler } from "./scheduler.js";

const config = loadConfig();
const logger = createLogger("coordinator", config.LOG_LEVEL);
const db = createPool(config.DATABASE_URL, 5);
const redis = createRedis(config.REDIS_URL, logger);

initMetrics("coordinator");
registerStateGauges(db, redis);
isLeader.set(0);
const metricsServer = createServer(async (req, res) => {
  if (req.url === "/metrics") {
    try {
      const body = await registry.metrics();
      res.writeHead(200, { "content-type": registry.contentType }).end(body);
    } catch (err) {
      res.writeHead(500).end(String(err));
    }
  } else if (req.url === "/healthz") res.writeHead(200).end("ok");
  else res.writeHead(404).end();
});
if (config.COORDINATOR_METRICS_PORT) {
  metricsServer.listen(config.COORDINATOR_METRICS_PORT, () =>
    logger.info({ port: config.COORDINATOR_METRICS_PORT }, "metrics endpoint listening"),
  );
}

const relay = new OutboxRelay(db, redis, config.DATABASE_URL, logger, {
  pollMs: config.RELAY_POLL_MS,
  batchSize: config.RELAY_BATCH_SIZE,
});
const promoter = new Promoter(redis, LuaScript.load(config.LUA_DIR, "promote.lua"));
const reaper = new Reaper(db, redis, logger);
const scheduler = new Scheduler(db, logger);
const rebuilder = new RedisRebuilder(db, redis, logger);
const callbacks = new CallbackDispatcher(db, logger, {
  signingSecret: config.TASKFLOW_SIGNING_SECRET,
  allowPrivate: config.ALLOW_PRIVATE_TARGETS,
  timeoutMs: 5000,
  maxAttempts: config.CALLBACK_MAX_ATTEMPTS,
  batchSize: 50,
});
const reconciler = new StaleQueueReconciler(db, logger, config.RECONCILE_AFTER_S);

const loops = [
  new IntervalLoop("promoter", config.PROMOTER_INTERVAL_MS, () => promoter.promoteDue(), logger),
  new IntervalLoop("reaper", config.REAPER_INTERVAL_MS, () => reaper.reapDeadWorkers(), logger),
  new IntervalLoop("scheduler", config.SCHEDULER_INTERVAL_MS, () => scheduler.fireDue(), logger),
  new IntervalLoop("queue-sync", 5000, () => syncPausedToRedis(db, redis), logger),
  new IntervalLoop("redis-epoch", config.EPOCH_CHECK_MS, () => rebuilder.ensureEpoch(), logger),
  new IntervalLoop("pg-sweep", config.REAPER_INTERVAL_MS, () => reaper.sweepStaleRunning(config.STALE_RUNNING_AFTER_S), logger),
  new IntervalLoop("reconciler", config.RECONCILE_INTERVAL_MS, () => reconciler.reconcile(), logger),
  new IntervalLoop("callbacks", config.CALLBACK_INTERVAL_MS, () => callbacks.deliverDue(), logger),
  new IntervalLoop("worker-prune", 600_000, () => pruneWorkers(db, config.WORKER_RETENTION_H), logger),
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
  metricsServer.close();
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
  logger.info({ loops: loops.length + 1 }, "coordinator is leader; all loops running");
}
