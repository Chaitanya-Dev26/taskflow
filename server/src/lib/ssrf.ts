import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/**
 * SSRF guard for outbound requests TaskFlow makes on users' behalf (callbacks; the Python
 * worker has the same guard for HTTP targets). Blocks loopback, private, link-local
 * (incl. cloud metadata 169.254.169.254), CGNAT, multicast and reserved ranges unless
 * explicitly allowed (local development).
 *
 * Known limit (documented): resolve-then-connect has a DNS-rebinding window; pinning the
 * resolved IP for the connection would close it.
 */
const blocked = new BlockList();
const NAT64 = "64:ff9b::"; // on IPv6-only networks, 64:ff9b::a.b.c.d reaches the IPv4 address a.b.c.d
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(net, prefix, "ipv4");
  blocked.addSubnet(NAT64 + net, 96 + prefix, "ipv6");
}
for (const [net, prefix] of [
  ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
  // Other ways to embed an IPv4 address (ISSUE-044): IPv4-compatible (incl. `::`), local NAT64,
  // Teredo and 6to4. No public endpoint needs them, so they are blocked entirely.
  ["::", 96], ["64:ff9b:1::", 48], ["2001::", 32], ["2002::", 16],
] as const) blocked.addSubnet(net, prefix, "ipv6");

export class UnsafeUrlError extends Error {}

export function isBlockedAddress(ip: string): boolean {
  const v4mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4mapped) return blocked.check(v4mapped[1]!, "ipv4");
  return blocked.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");
}

export async function assertSafeUrl(raw: string, allowPrivate: boolean): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError(`Invalid URL: ${raw}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new UnsafeUrlError("Only http(s) URLs are allowed");
  if (allowPrivate) return url;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  for (const { address } of addrs) {
    if (isBlockedAddress(address)) throw new UnsafeUrlError(`Refusing to call private/reserved address ${address}`);
  }
  return url;
}
