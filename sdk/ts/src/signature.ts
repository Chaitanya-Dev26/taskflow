import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-taskflow-signature";

/**
 * Verify a request from TaskFlow (an HTTP-target dispatch or a result callback).
 * Pass the RAW request body exactly as received, before JSON parsing.
 *
 * @example Next.js route handler
 *   const raw = await req.text();
 *   if (!verifySignature(process.env.TASKFLOW_TARGET_SECRET!, raw, req.headers.get("x-taskflow-signature")))
 *     return new Response("bad signature", { status: 401 });
 */
export function verifySignature(
  secret: string,
  rawBody: string | Buffer,
  header: string | null | undefined,
  toleranceSeconds = 300,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!header) return false;
  const parts = new Map(header.split(",").map((kv) => kv.split("=", 2) as [string, string]));
  const t = Number(parts.get("t"));
  const v1 = parts.get("v1");
  if (!Number.isInteger(t) || !v1 || Math.abs(nowSeconds - t) > toleranceSeconds) return false;
  const expected = createHmac("sha256", secret).update(`${t}.`).update(rawBody).digest();
  const given = Buffer.from(v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
