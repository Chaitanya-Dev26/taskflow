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
  ready: async () => {
    await db.query("SELECT 1");
    await redis.ping();
  },
});

const server = app.listen(config.PORT, () => logger.info({ port: config.PORT }, "api listening"));

async function shutdown(signal: string) {
  logger.info({ signal }, "shutting down");
  server.close();
  await Promise.allSettled([db.end(), redis.quit()]);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
