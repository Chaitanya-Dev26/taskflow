import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { HttpError } from "./errors.js";

/** Require `X-API-Key` to match the configured key (constant-time comparison). */
export function apiKeyAuth(expected: string): RequestHandler {
  const expectedBuf = Buffer.from(expected);
  return (req, _res, next) => {
    const provided = req.header("x-api-key");
    const providedBuf = Buffer.from(provided ?? "");
    const ok = providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf);
    if (!ok) return next(new HttpError(401, "unauthorized", "Missing or invalid X-API-Key header"));
    next();
  };
}
