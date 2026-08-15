import { Router, type IRouter, type Request, type Response } from "express";
import { db, toolsTable } from "@workspace/db";
import {
  callRegisteredTool,
  BUILTIN_TOOL_DESCRIPTORS,
} from "../lib/engine/toolRunner";

/**
 * A minimal MCP-compatible JSON-RPC 2.0 endpoint exposing the persistent
 * tool registry to external MCP clients (Streamable HTTP transport, stateless).
 * Supported methods: initialize, tools/list, tools/call, ping.
 * Deliberately kept out of the OpenAPI contract — it is a protocol
 * endpoint, not a REST resource.
 */
const router: IRouter = Router();

// Simple in-memory rate limiter: per-IP sliding window.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const requestLog = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (requestLog.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );
  timestamps.push(now);
  requestLog.set(ip, timestamps);
  if (requestLog.size > 10_000) requestLog.clear();
  return timestamps.length > RATE_LIMIT_MAX_REQUESTS;
}

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

router.post("/mcp", async (req: Request, res: Response): Promise<void> => {
  const ip = req.ip ?? "unknown";
  if (isRateLimited(ip)) {
    res
      .status(429)
      .json(rpcError(null, -32000, "Rate limit exceeded. Try again later."));
    return;
  }

  const body = req.body as {
    jsonrpc?: string;
    id?: unknown;
    method?: string;
    params?: Record<string, unknown>;
  };

  if (!body || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    res.status(400).json(rpcError(body?.id, -32600, "Invalid JSON-RPC request"));
    return;
  }

  const { id, method, params } = body;

  // Notifications (no id) get an empty 202 per Streamable HTTP transport.
  if (id === undefined) {
    res.status(202).end();
    return;
  }

  switch (method) {
    case "initialize": {
      res.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "agent-os-tool-registry", version: "1.0.0" },
        },
      });
      return;
    }
    case "ping": {
      res.json({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    case "tools/list": {
      const tools = await db.select().from(toolsTable);
      res.json({
        jsonrpc: "2.0",
        id,
        result: {
          tools: [
            ...BUILTIN_TOOL_DESCRIPTORS,
            ...tools.map((t) => ({
              name: t.name,
              description: t.description,
              inputSchema: t.inputSchema ?? { type: "object", properties: {} },
            })),
          ],
        },
      });
      return;
    }
    case "tools/call": {
      // Tool execution always requires a bearer token; fail closed if the
      // server is misconfigured without one.
      const expectedToken = process.env.MCP_AUTH_TOKEN;
      if (!expectedToken) {
        res
          .status(503)
          .json(
            rpcError(
              id,
              -32002,
              "Server misconfigured: MCP_AUTH_TOKEN is not set; tools/call is disabled.",
            ),
          );
        return;
      }
      const header = req.headers.authorization ?? "";
      const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
      if (provided !== expectedToken) {
        res
          .status(401)
          .json(
            rpcError(
              id,
              -32001,
              "Unauthorized: tools/call requires a valid bearer token (MCP_AUTH_TOKEN).",
            ),
          );
        return;
      }
      const name = String(params?.name ?? "");
      const rawArgs = params?.arguments ?? {};
      if (typeof rawArgs !== "object" || rawArgs === null || Array.isArray(rawArgs)) {
        res.json(rpcError(id, -32602, "arguments must be a JSON object"));
        return;
      }
      const args = rawArgs as Record<string, unknown>;
      const outcome = await callRegisteredTool(name, args);
      if (!outcome.tool) {
        res.json(rpcError(id, -32602, outcome.output));
        return;
      }
      res.json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: outcome.output }],
          isError: !outcome.ok,
        },
      });
      return;
    }
    default: {
      res.json(rpcError(id, -32601, `Method not found: ${method}`));
      return;
    }
  }
});

export default router;
