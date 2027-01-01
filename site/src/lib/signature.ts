/**
 * Signs a request the way TaskFlow does when it calls your app (docs/design.md, section 8):
 * `t=<unix seconds>,v1=<HMAC-SHA256 of "t.body">`. Browsers only offer this on https and localhost.
 */
export async function sign(secret: string, body: string, unixSeconds: number): Promise<string> {
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, bytes.encode(`${unixSeconds}.${body}`));
  const hex = Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `t=${unixSeconds},v1=${hex}`;
}
