import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Router } from "express";
import { createMcpServer, type McpDeps } from "../../mcp/tools.js";
import { HttpError } from "../errors.js";

/**
 * MCP over HTTP, for AI agents. Every request stands alone (no sessions), so any API server can
 * answer it and a restart loses nothing.
 */
export function mcpRouter(deps: McpDeps): Router {
  const r = Router();

  r.post("/", async (req, res) => {
    const server = createMcpServer(deps);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => void server.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  // GET would open a stream and DELETE would end a session. There are neither.
  r.all("/", (_req, res) => {
    res.setHeader("Allow", "POST");
    throw new HttpError(405, "method_not_allowed", "Use POST");
  });

  return r;
}
