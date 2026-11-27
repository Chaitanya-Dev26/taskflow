import express from "express";
import { pinoHttp } from "pino-http";
import type { JobsRepo } from "../db/jobs.js";
import type { QueuesRepo } from "../db/queues.js";
import type { Db } from "../db/pool.js";
import type { SchedulesRepo } from "../db/schedules.js";
import type { TargetsRepo } from "../db/targets.js";
import type { Logger } from "../lib/logger.js";
import { apiKeyAuth } from "./auth.js";
import { errorHandler } from "./errors.js";
import { deadLetterRouter } from "./routes/deadLetter.js";
import { jobsRouter } from "./routes/jobs.js";
import { queuesRouter } from "./routes/queues.js";
import { schedulesRouter } from "./routes/schedules.js";
import { statsRouter } from "./routes/stats.js";
import { targetsRouter } from "./routes/targets.js";
import { workersRouter } from "./routes/workers.js";

export interface AppDeps {
  jobs: JobsRepo;
  schedules: SchedulesRepo;
  queues: QueuesRepo;
  targets: TargetsRepo;
  /** Used for read-only aggregate queries (stats). */
  db: Db;
  apiKey: string;
  logger: Logger;
  /** Readiness probe: resolves if dependencies (PG, Redis) are reachable. */
  ready?: () => Promise<void>;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(pinoHttp({ logger: deps.logger, autoLogging: { ignore: (req) => req.url === "/healthz" } }));

  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.get("/readyz", async (_req, res) => {
    try {
      await deps.ready?.();
      res.json({ status: "ready" });
    } catch (err) {
      res.status(503).json({ status: "not_ready", error: (err as Error).message });
    }
  });

  const v1 = express.Router();
  v1.use(apiKeyAuth(deps.apiKey));
  v1.use("/jobs", jobsRouter(deps.jobs));
  v1.use("/dead-letter", deadLetterRouter(deps.jobs));
  v1.use("/workers", workersRouter(deps.jobs));
  v1.use("/schedules", schedulesRouter(deps.schedules));
  v1.use("/queues", queuesRouter(deps.queues));
  v1.use("/targets", targetsRouter(deps.targets));
  v1.use("/stats", statsRouter(deps.db));
  app.use("/v1", v1);

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "not_found", message: "Route not found" } });
  });
  app.use(errorHandler(deps.logger));
  return app;
}
