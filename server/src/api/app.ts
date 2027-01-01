import { randomUUID } from "node:crypto";
import express from "express";
import { pinoHttp } from "pino-http";
import type { JobsRepo } from "../db/jobs.js";
import type { QueuesRepo } from "../db/queues.js";
import type { Db } from "../db/pool.js";
import type { SchedulesRepo } from "../db/schedules.js";
import type { TargetsRepo } from "../db/targets.js";
import type { Logger } from "../lib/logger.js";
import { httpDuration, registry } from "../lib/metrics.js";
import { apiKeyAuth } from "./auth.js";
import { errorHandler } from "./errors.js";
import { deadLetterRouter } from "./routes/deadLetter.js";
import { jobsRouter } from "./routes/jobs.js";
import { mcpRouter } from "./routes/mcp.js";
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
  /** AI agents may look at jobs but change nothing. */
  mcpReadOnly?: boolean;
  /** Readiness probe: resolves if dependencies (PG, Redis) are reachable. */
  ready?: () => Promise<void>;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  // Request ids: honour a sane incoming X-Request-Id (so a caller's trace id flows through),
  // otherwise generate one. Echoed in the response, written to every log line and stored on
  // the job, so one id links API log → job → worker logs.
  app.use(
    pinoHttp({
      logger: deps.logger,
      genReqId: (req, res) => {
        const incoming = req.headers["x-request-id"];
        const id = typeof incoming === "string" && /^[\w.:-]{1,100}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      customProps: (req) => ({ request_id: req.id }),
      autoLogging: { ignore: (req) => req.url === "/healthz" || req.url === "/metrics" },
    }),
  );
  // Latency histogram, labelled by the ROUTE PATTERN (/v1/jobs/:id), never the raw URL, to
  // keep metric cardinality bounded.
  app.use((req, res, next) => {
    const end = httpDuration.startTimer();
    res.on("finish", () => {
      const route = req.route ? `${req.baseUrl}${req.route.path}` : req.path === "/metrics" ? "/metrics" : "unmatched";
      end({ method: req.method, route, status: String(res.statusCode) });
    });
    next();
  });

  app.get("/metrics", async (_req, res) => {
    res.set("Content-Type", registry.contentType).send(await registry.metrics());
  });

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
  app.use(
    "/mcp",
    apiKeyAuth(deps.apiKey),
    mcpRouter({ jobs: deps.jobs, schedules: deps.schedules, logger: deps.logger, readOnly: deps.mcpReadOnly ?? false }),
  );

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "not_found", message: "Route not found" } });
  });
  app.use(errorHandler(deps.logger));
  return app;
}
