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

/** Postgres can't store null characters or lone surrogates (half of an emoji) in text or JSON. */
function isUnstorableText(err: { code?: string; message?: string } | undefined): boolean {
  return err?.code === "22P05" || err?.code === "22021" || (err?.code === "22P02" && /type json/.test(err.message ?? ""));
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
    if (err?.type === "entity.too.large") {
      res.status(413).json({ error: { code: "payload_too_large", message: "Body is larger than 1 MB" } });
      return;
    }
    if (isUnstorableText(err)) {
      const message = "Text contains a null character or half of a surrogate pair, which can't be stored";
      res.status(400).json({ error: { code: "invalid_text", message } });
      return;
    }
    // Other client mistakes reported by Express and its body parser: bad charset, malformed URL, ...
    if (err?.status >= 400 && err?.status < 500) {
      res.status(err.status).json({ error: { code: "bad_request", message: err.message } });
      return;
    }
    logger.error({ err }, "unhandled error");
    res.status(500).json({ error: { code: "internal_error", message: "Internal server error" } });
  };
}
