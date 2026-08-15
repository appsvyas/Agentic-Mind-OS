# Agent OS

## Overview
An "AI company" operating system. Users submit jobs in plain language; a Manager agent (OpenAI via Replit AI integration, model gpt-5.6-terra) analyzes the request, consults the knowledge base, spawns ephemeral worker agents with generated mission prompts, runs each worker's agentic loop (tool creation, tool execution, KB search), terminates them after they report, then writes a plain-language summary and distills a knowledge base entry. Every step across all agents is recorded as an audit trail.

## Architecture
- `artifacts/agent-os` — React + Vite frontend (wouter, TanStack Query via generated hooks from `@workspace/api-client-react`). Pages: dashboard `/`, jobs list, live job view (polls steps every 1.5s while running), tool registry, knowledge base.
- `artifacts/api-server` — Express 5 API implementing `lib/api-spec/openapi.yaml`.
  - `src/lib/engine/` — manager orchestration (`manager.ts`), worker agentic loop (`worker.ts`), sandboxed tool execution via node:vm (`toolRunner.ts`), LLM helpers (`llm.ts`).
  - `src/routes/mcp.ts` — MCP-compatible JSON-RPC endpoint at `POST /api/mcp` (initialize, tools/list, tools/call) exposing the persistent tool registry; deliberately outside the OpenAPI contract.
- `lib/db` — Drizzle schemas: jobs, agents, steps, tools, knowledge_entries.
- Tools created by agents are pure-JS async function bodies executed in a VM sandbox (no network/fs); they persist forever in the registry and survive agent termination.

## Key gotchas
- gpt-5.6-terra requires `reasoning_effort: "none"` when using function tools via the AI integrations proxy.
- api-zod generated code needs zod/v4 import; the codegen script sed-rewrites it (`lib/api-spec/package.json`).
- Endpoints with BOTH path and query params cause an orval TS2308 name collision (`<Op>Params`) — avoid that combination in the OpenAPI spec.

## User preferences
- No monolithic single-file code. Use a package-based structure: frontend and backend live in separate packages/artifacts (as the pnpm workspace already does), with shared code split into workspace libraries. Apply the same separation to any attached/imported repo.
