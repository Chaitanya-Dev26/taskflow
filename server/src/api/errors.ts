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

export interface KnownError {
  status: number;
  code: string;
  message: string;
  details?: unknown;
}

/** What the caller is told about a mistake they can fix, or null when the error is TaskFlow's own. */
export function explainError(err: any): KnownError | null {
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return { status: 400, code: "validation_error", message: "Request validation failed", details };
  }
  if (err instanceof CronError) return { status: 400, code: "invalid_cron", message: err.message };
  if (err instanceof IdempotencyConflictError) return { status: 409, code: "idempotency_conflict", message: err.message };
  if (err instanceof ScheduleConflictError) return { status: 409, code: "conflict", message: err.message };
  if (err instanceof HttpError) return { status: err.status, code: err.code, message: err.message, details: err.details };
  // Malformed JSON body from express.json()
  if (err?.type === "entity.parse.failed") return { status: 400, code: "invalid_json", message: "Body is not valid JSON" };
  if (err?.type === "entity.too.large") {
    return { status: 413, code: "payload_too_large", message: "Body is larger than 1 MB" };
  }
  if (isUnstorableText(err)) {
    const message = "Text contains a null character or half of a surrogate pair, which can't be stored";
    return { status: 400, code: "invalid_text", message };
  }
  // Other client mistakes reported by Express and its body parser: bad charset, malformed URL, ...
  if (err?.status >= 400 && err?.status < 500) return { status: err.status, code: "bad_request", message: err.message };
  return null;
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, _req, res, _next) => {
    const known = explainError(err);
    if (!known) logger.error({ err }, "unhandled error");
    const { status, ...error } = known ?? { status: 500, code: "internal_error", message: "Internal server error" };
    res.status(status).json({ error });
  };
}
