import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { IdempotencyConflictError } from "../db/jobs.js";
import { ScheduleConflictError } from "../db/schedules.js";
import { CronError } from "../lib/cron.js";
import type { Logger } from "../lib/logger.js";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, _req, res, _next) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: {
          code: "validation_error",
          message: "Request validation failed",
          details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      });
      return;
    }
    if (err instanceof CronError) {
      res.status(400).json({ error: { code: "invalid_cron", message: err.message } });
      return;
    }
    if (err instanceof IdempotencyConflictError) {
      res.status(409).json({ error: { code: "idempotency_conflict", message: err.message } });
      return;
    }
    if (err instanceof ScheduleConflictError) {
      res.status(409).json({ error: { code: "conflict", message: err.message } });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
      return;
    }
    // Malformed JSON body from express.json()
    if (err?.type === "entity.parse.failed") {
      res.status(400).json({ error: { code: "invalid_json", message: "Body is not valid JSON" } });
      return;
    }
    logger.error({ err }, "unhandled error");
    res.status(500).json({ error: { code: "internal_error", message: "Internal server error" } });
  };
}
