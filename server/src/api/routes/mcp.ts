import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { Router } from "express";
import { createMcpServer, type McpDeps } from "../../mcp/server.js";

/**
 * MCP over HTTP, for AI agents, in the newest version and in the ones before it. Every request stands alone,
 * so any API server can answer it and a restart loses nothing.
 *
 * The `Origin` header isn't checked. That protects servers without a key from web pages, and here every
 * request needs the key. A list of allowed origins could only lock an agent out.
 */
export function mcpRouter(deps: McpDeps): Router {
  const handler = toNodeHandler(
    createMcpHandler(() => createMcpServer(deps), {
      maxSubscriptions: 0, // The list of tools never changes, so there is no news to wait for.
      onerror: (err) => deps.logger.warn({ err }, "mcp request failed"),
    }),
  );
  const r = Router();
  r.all("/", (req, res) => handler(req, res, req.body));
  return r;
}
