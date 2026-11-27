import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * TaskFlow request signatures (same scheme for HTTP-target dispatches and result callbacks):
 *
 *   X-TaskFlow-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
 *
 * Receivers recompute the HMAC over the raw body and reject timestamps older than the
 * tolerance (replay protection). Mirrors Stripe's webhook scheme, which many teams know.
 */
export const SIGNATURE_HEADER = "X-TaskFlow-Signature";

export function signatureHeader(secret: string, body: string, nowS = Math.floor(Date.now() / 1000)): string {
  const mac = createHmac("sha256", secret).update(`${nowS}.${body}`).digest("hex");
  return `t=${nowS},v1=${mac}`;
}

export function verifySignature(
  secret: string,
  body: string,
  header: string | undefined | null,
  toleranceS = 300,
  nowS = Math.floor(Date.now() / 1000),
): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=", 2) as [string, string]));
  const t = Number(parts.t);
  if (!Number.isInteger(t) || Math.abs(nowS - t) > toleranceS || !parts.v1) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${body}`).digest();
  const given = Buffer.from(parts.v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
