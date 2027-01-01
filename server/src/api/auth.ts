import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { HttpError } from "./errors.js";

/**
 * Requires the API key, as `X-API-Key` or as `Authorization: Bearer`. The second is the only way some AI
 * agents can send a key. The comparison is constant-time, so it doesn't show how much of a wrong key is right.
 */
export function apiKeyAuth(expected: string): RequestHandler {
  const expectedBuf = Buffer.from(expected);
  return (req, res, next) => {
    const bearer = /^Bearer +(\S+)$/i.exec(req.header("authorization") ?? "")?.[1];
    const providedBuf = Buffer.from(req.header("x-api-key") ?? bearer ?? "");
    if (providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf)) return next();
    res.setHeader("WWW-Authenticate", "Bearer");
    next(new HttpError(401, "unauthorized", "Missing or invalid API key. Send it as X-API-Key or as Authorization: Bearer"));
  };
}
