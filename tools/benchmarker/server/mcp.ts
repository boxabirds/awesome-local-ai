// A read-only MCP endpoint on the benchmarker's own server: POST /mcp.
//
// The transport is MCP's Streamable HTTP in its plainest form, the same shape as the collector's endpoint
// (tools/dbench/src/mcp/mod.rs), so one client configuration works for both: each JSON-RPC message is one POST, each
// request is answered with one application/json body, no session, no event stream (GET and DELETE are 405), all of
// which the transport allows. Hand-written rather than built on the TypeScript MCP SDK: four methods over the
// node:http server this app already runs need no dependency, where the SDK brings its own schema library and server
// framework to an app that has three runtime dependencies, all for the page.
//
// Read-only by construction: the handler is given a function that returns the page's state (server/mcpTools.ts); it
// never sees the server's operations, so nothing reachable from here can queue, stop or restart a job or change a
// machine.
import type { IncomingMessage, ServerResponse } from "node:http";
import { callTool, Refusal, TOOLS, type McpView } from "./mcpTools.ts";

export const MCP_PATH = "/mcp";
/** The protocol versions this server speaks, newest first. A client asking for another is offered the newest. */
export const PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
export const SERVER_NAME = "dbench-benchmarker";
/** The largest request body taken. */
export const BODY_MAX = 1 << 20;

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const HTTP_ACCEPTED = 202;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_ALLOWED = 405;
const HTTP_TOO_LARGE = 413;
const HTTP_OK = 200;

const INSTRUCTIONS =
  "Read-only questions about dbench benchmark runs, answered from the same rows the benchmarker page shows. " +
  "Start with list_runs or series. A run's score is its score of record (the final re-score); the live figure is shown beside it, labelled. " +
  "Cloud reference runs and runs marked invalid are left out unless asked for, and every answer says what it left out. " +
  "Nothing here can queue, stop or change anything.";

type Json = Record<string, unknown>;
const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const rpcResult = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });

function send(res: ServerResponse, code: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers });
  res.end(JSON.stringify(body));
}

/** A browser page on another site must not reach this through the user's network (DNS rebinding): an Origin, when
 * sent, must name the host the request was sent to. */
function originAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host ?? "";
  return host !== "" && origin.split("://")[1]?.toLowerCase() === host.toLowerCase();
}

/** The body, or null when it is larger than BODY_MAX. */
async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > BODY_MAX) return null;
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

/** One tool call as MCP carries it: the text table and the compact JSON as text, and the JSON as structured content.
 * A refusal is a result with isError, so the model reads why. */
function toolResult(view: McpView, name: string, args: unknown, base: string | null): Json | null {
  try {
    const a = callTool(view, name, args, base);
    if (!a) return null;
    return { content: [{ type: "text", text: a.text }, { type: "text", text: JSON.stringify(a.json) }], structuredContent: a.json, isError: false };
  } catch (e) {
    const why = e instanceof Refusal ? e.message : `internal error: ${e instanceof Error ? e.message : String(e)}`;
    return { content: [{ type: "text", text: why }], isError: true };
  }
}

function answer(view: () => McpView, method: string, id: unknown, params: Json, base: string | null, version: string): unknown {
  switch (method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return rpcResult(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: SERVER_NAME, title: "dbench benchmark results (read-only)", version },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping": return rpcResult(id, {});
    case "tools/list": return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      const name = params.name;
      if (typeof name !== "string") return rpcError(id, INVALID_PARAMS, "tools/call needs a tool name");
      const r = toolResult(view(), name, params.arguments, base);
      return r ? rpcResult(id, r) : rpcError(id, INVALID_PARAMS, `no tool ${JSON.stringify(name)}`);
    }
    default: return rpcError(id, METHOD_NOT_FOUND, `method ${JSON.stringify(method)} is not offered by this server (tools only)`);
  }
}

/** Answers a request to MCP_PATH. `view` gives the page's state at the time of the call; `version` is the build id. */
export async function handleMcp(req: IncomingMessage, res: ServerResponse, view: () => McpView, version: string): Promise<void> {
  if (req.method !== "POST") {
    res.writeHead(HTTP_NOT_ALLOWED, { Allow: "POST", "Content-Type": "text/plain; charset=utf-8" });
    res.end("this MCP server answers POST only: no session, no event stream");
    return;
  }
  if (!originAllowed(req)) return send(res, HTTP_FORBIDDEN, rpcError(null, INVALID_REQUEST, "Origin does not match the host"));
  const body = await readBody(req);
  if (body === null) return send(res, HTTP_TOO_LARGE, rpcError(null, INVALID_REQUEST, "request too large"));
  let msg: unknown;
  try { msg = JSON.parse(body.toString("utf8")); } catch { return send(res, HTTP_BAD_REQUEST, rpcError(null, PARSE_ERROR, "not JSON")); }
  if (typeof msg !== "object" || msg === null || Array.isArray(msg)) {
    return send(res, HTTP_BAD_REQUEST, rpcError(null, INVALID_REQUEST, "one JSON-RPC message per request (no batches)"));
  }
  const m = msg as Json;
  const hasId = "id" in m && m.id !== null;
  if (m.jsonrpc !== "2.0") return send(res, HTTP_BAD_REQUEST, rpcError(null, INVALID_REQUEST, "not a JSON-RPC 2.0 message"));
  // A notification, or a client's answer to a request this server never sends: accepted, nothing to say.
  if (typeof m.method !== "string" || !hasId) {
    if (typeof m.method === "string" || hasId) { res.writeHead(HTTP_ACCEPTED).end(); return; }
    return send(res, HTTP_BAD_REQUEST, rpcError(null, INVALID_REQUEST, "not a JSON-RPC 2.0 message"));
  }
  const params = typeof m.params === "object" && m.params !== null ? (m.params as Json) : {};
  const base = req.headers.host ? `http://${req.headers.host}` : null;
  send(res, HTTP_OK, answer(view, m.method, m.id, params, base, version));
}
