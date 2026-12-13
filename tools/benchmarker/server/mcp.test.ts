// The MCP endpoint over HTTP: main.ts started in fixture mode (as the end-to-end tests start it), on a free port,
// driven as a client would drive it. The tools' answers are checked against GET /api/state from the same server.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { createServer as listenOn } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BODY_MAX, PROTOCOL_VERSIONS } from "./mcp.ts";
import { LIST_MAX } from "./mcpTools.ts";

const started: Server[] = [];
vi.mock("node:http", async (original) => {
  const real = await original<typeof import("node:http")>();
  // Keep a handle on the server main.ts creates, so the test can stop it.
  return { ...real, default: real, createServer: ((...a: Parameters<typeof real.createServer>) => { const s = real.createServer(...a); started.push(s); return s; }) as typeof real.createServer };
});

const SCRATCH = mkdtempSync(join(tmpdir(), "benchmarker-mcp-"));
const FIXTURE = join(SCRATCH, "fixture.json");
const DIST = join(SCRATCH, "dist");
const HTTP_ACCEPTED = 202;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_ALLOWED = 405;
const HTTP_TOO_LARGE = 413;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
let base = "";

async function freePort(): Promise<number> {
  const probe = listenOn();
  await new Promise<void>((ok) => probe.listen(0, "127.0.0.1", ok));
  const port = (probe.address() as AddressInfo).port;
  await new Promise((ok) => probe.close(ok));
  return port;
}

let nextId = 1;
async function rpc(method: string, params?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: any }> {
  const r = await fetch(`${base}/mcp`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, ...(params === undefined ? {} : { params }) }),
  });
  const text = await r.text();
  return { status: r.status, body: text ? JSON.parse(text) : null };
}
const tool = async (name: string, args: unknown = {}) => (await rpc("tools/call", { name, arguments: args })).body.result;
const get = async (path: string) => (await fetch(base + path)).json() as Promise<any>;

beforeAll(async () => {
  copyFileSync(join(import.meta.dirname, "../e2e/fixture.json"), FIXTURE);
  mkdirSync(DIST, { recursive: true });
  const port = await freePort();
  process.argv = [process.argv[0], "main.ts", "--fixture", FIXTURE, "--port", String(port), "--dist", DIST, "--judge-url", "http://judge.example/review"];
  await import("./main.ts");
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  for (const s of started) await new Promise((ok) => { s.close(ok); s.closeAllConnections(); });
  rmSync(SCRATCH, { recursive: true, force: true });
});

describe("a client's first exchange: initialize, tools/list, one call", () => {
  it("initialize names the server and offers tools only", async () => {
    const { status, body } = await rpc("initialize", { protocolVersion: PROTOCOL_VERSIONS[1], capabilities: {}, clientInfo: { name: "t", version: "0" } });
    expect(status).toBe(200);
    expect(body.result).toMatchObject({ protocolVersion: PROTOCOL_VERSIONS[1], capabilities: { tools: { listChanged: false } }, serverInfo: { name: "dbench-benchmarker" } });
    expect((await rpc("initialize", { protocolVersion: "1999-01-01" })).body.result.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
  });

  it("the initialized notification is accepted with nothing to say", async () => {
    const r = await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
    expect(r.status).toBe(HTTP_ACCEPTED);
  });

  it("tools/list: the four reading tools", async () => {
    const { body } = await rpc("tools/list");
    expect(body.result.tools.map((t: any) => t.name)).toEqual(["list_runs", "run", "series", "compare"]);
  });

  it("a series call: the text table and the JSON, as text and as structured content", async () => {
    const r = await tool("series", { series: "v2" });
    expect(r.isError).toBe(false);
    expect(r.content[0].text).toMatch(/score of record/);
    expect(JSON.parse(r.content[1].text)).toEqual(r.structuredContent);
    expect(r.structuredContent.groups[0]).toMatchObject({ series: "v2", score: { median: 63, n: 3 } });
  });

  it("a refusal is a result the model can read, marked isError", async () => {
    const r = await tool("list_runs", { modle: "x" });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/unknown argument/);
  });
});

describe("the tools answer from the page's own rows", () => {
  it("run gives each /api/state row exactly as the page gets it", async () => {
    const state = await get("/api/state");
    expect(state.rows.length).toBeGreaterThan(0);
    for (const row of state.rows) {
      const r = await tool("run", { run: row.runId, stack: row.stack, pack: row.pack });
      expect(r.structuredContent.row, `${row.stack} ${row.runId}`).toEqual(row);
    }
  });

  it("list_runs with the cloud runs is the page's run list, no more and no less", async () => {
    const state = await get("/api/state");
    const r = await tool("list_runs", { include_cloud: true, limit: LIST_MAX });
    const key = (x: any) => `${x.pack} ${x.stack} ${x.runId}`;
    expect(r.structuredContent.runs.map(key).toSorted()).toEqual(state.rows.map(key).toSorted());
    expect(r.structuredContent.excluded.invalid).toBe(1);
  });

  it("links use the address the client reached the server by", async () => {
    const r = await tool("run", { run: "v2-r5" });
    expect(r.structuredContent.links.record.startsWith(`${base}/record/`)).toBe(true);
    expect(r.structuredContent.links.page.startsWith(`${base}/#/vidi/r/`)).toBe(true);
  });
});

describe("read-only: no change is reachable through /mcp", () => {
  it("a tool or method for any change is refused, and the jobs and machines stay as they were", async () => {
    const before = { machines: await get("/api/machines"), rows: (await get("/api/state")).rows };
    for (const name of ["submit", "cancel", "restart", "add_machine", "remove_machine", "jobs", "api/jobs", "query_sql"]) {
      const { body } = await rpc("tools/call", { name, arguments: { node: "node-a", id: "q", runId: "v2-r2" } });
      expect(body.error.code, name).toBe(INVALID_PARAMS);
    }
    for (const method of ["resources/list", "prompts/list", "jobs/submit", "sampling/createMessage"]) {
      expect((await rpc(method)).body.error.code, method).toBe(METHOD_NOT_FOUND);
    }
    // Every tool, with the page's own change header: still only reads.
    for (const [name, args] of [["list_runs", {}], ["run", { run: "v2-r5" }], ["series", { series: "v2" }], ["compare", { series: ["v2", "canvas-gufo"] }]] as const) {
      const { body } = await rpc("tools/call", { name, arguments: args }, { "x-benchmarker": "1" });
      expect(body.result.isError, name).toBe(false);
    }
    expect(await get("/api/machines")).toEqual(before.machines);
    expect((await get("/api/state")).rows).toEqual(before.rows);
  });

  it("GET and DELETE are 405: no session, no event stream", async () => {
    expect((await fetch(`${base}/mcp`)).status).toBe(HTTP_NOT_ALLOWED);
    expect((await fetch(`${base}/mcp`, { method: "DELETE" })).status).toBe(HTTP_NOT_ALLOWED);
  });

  it("a page on another site is refused (its Origin is not this host)", async () => {
    const { status } = await rpc("tools/list", undefined, { Origin: "http://evil.example" });
    expect(status).toBe(HTTP_FORBIDDEN);
  });

  it("refuses a body over the limit, a batch, and what is not JSON", async () => {
    const big = await fetch(`${base}/mcp`, { method: "POST", body: "x".repeat(BODY_MAX + 1) });
    expect(big.status).toBe(HTTP_TOO_LARGE);
    const batch = await fetch(`${base}/mcp`, { method: "POST", body: JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "ping" }]) });
    expect((await batch.json()).error.message).toMatch(/no batches/);
    const junk = await fetch(`${base}/mcp`, { method: "POST", body: "{" });
    expect((await junk.json()).error.message).toBe("not JSON");
  });
});
