import { loadConfig } from "../config.js";
import { createJobsRepo } from "../db/jobs.js";
import { createQueuesRepo } from "../db/queues.js";
import { createSchedulesRepo } from "../db/schedules.js";
import { createTargetsRepo } from "../db/targets.js";
import { createPool } from "../db/pool.js";
import { createLogger } from "../lib/logger.js";
import { initMetrics } from "../lib/metrics.js";
import { createRedis } from "../redis/client.js";
import { createApp } from "./app.js";
import { createDrain } from "./shutdown.js";

/** Shorter than the 10 s that Docker waits before it kills a container. */
const DRAIN_TIMEOUT_MS = 8000;

const config = loadConfig();
const logger = createLogger("api", config.LOG_LEVEL);
initMetrics("api");
const db = createPool(config.DATABASE_URL);
const redis = createRedis(config.REDIS_URL, logger);

const app = createApp({
  jobs: createJobsRepo(db),
  schedules: createSchedulesRepo(db),
  queues: createQueuesRepo(db, redis),
  targets: createTargetsRepo(db),
  db,
  apiKey: config.TASKFLOW_API_KEY,
  logger,
  mcpReadOnly: config.MCP_READ_ONLY,
  ready: async () => {
    await db.query("SELECT 1");
    await redis.ping();
  },
});

const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, "api listening"));

const drain = createDrain(server);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutting down");
  // Requests in progress still need the database, so it is closed only after the last one.
  if (!(await drain(DRAIN_TIMEOUT_MS))) logger.warn("some requests took too long to finish and were cut off");
  await Promise.allSettled([db.end(), redis.quit()]);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
