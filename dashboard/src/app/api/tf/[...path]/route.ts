import type { NextRequest } from "next/server";

/**
 * Server-side proxy to the TaskFlow API. The browser only ever talks to /api/tf/*; this
 * handler adds the API key from server-only env vars, so the key never ships to clients.
 * Set DASHBOARD_READ_ONLY=true for a public demo: only GET requests are forwarded.
 */
async function proxy(req: NextRequest, ctx: RouteContext<"/api/tf/[...path]">): Promise<Response> {
  const { path } = await ctx.params;
  const base = (process.env.TASKFLOW_API_URL ?? "http://localhost:8080").replace(/\/+$/, "");
  const apiKey = process.env.TASKFLOW_API_KEY ?? "dev-secret-key";

  if (path[0] !== "v1") return Response.json({ error: { code: "not_found", message: "Unknown path" } }, { status: 404 });
  if (req.method !== "GET" && process.env.DASHBOARD_READ_ONLY === "true") {
    return Response.json({ error: { code: "read_only", message: "This dashboard is read-only (demo mode)" } }, { status: 403 });
  }

  const url = `${base}/${path.map(encodeURIComponent).join("/")}${req.nextUrl.search}`;
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.text();
  try {
    const upstream = await fetch(url, {
      method: req.method,
      headers: { "x-api-key": apiKey, ...(body ? { "content-type": "application/json" } : {}) },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    return new Response(upstream.status === 204 ? null : await upstream.text(), {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" },
    });
  } catch {
    return Response.json({ error: { code: "upstream_unavailable", message: "TaskFlow API is unreachable" } }, { status: 502 });
  }
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as PUT, proxy as DELETE };
