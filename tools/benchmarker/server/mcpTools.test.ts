// The MCP tools against the end-to-end fixture (e2e/fixture.json), built into rows by the same calls the server makes
// (buildFullRows, publicRow). Each figure is checked against the page's own function for it, so a tool that drifted
// from the page would fail here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildFullRows, engineName, publicRow, type DbenchJob, type RunRecord } from "./domain.ts";
import { callTool, LIST_MAX, modelOf, TOOL_NAMES, TOOLS, type McpView } from "./mcpTools.ts";
import { isComplete, summarise } from "../shared/stats.ts";
import type { Row, State } from "../shared/types.ts";

const FIXTURE = JSON.parse(readFileSync(join(import.meta.dirname, "../e2e/fixture.json"), "utf8")) as {
  records: RunRecord[]; jobs: Record<string, DbenchJob[]>; suites: Record<string, string>; flowCounts: Record<string, Record<string, number>>;
};
const NOW = Date.parse("2026-10-01T00:00:00Z") / 1000;
const JUDGE = "http://judge.example/review";
const BASE = "http://bench.example:7760";
const SWIFT = "qwen/3.8-swift-1.5/27b/ubuntu/nvidia4090/llamacpp-pi";
const MLX = "qwen/3.8/flash-next/macos/128GB/mlxserve-pi";
const OPUS = "reference/opus-5.5";
const TOTAL = 75;

function view(): McpView {
  const jobs = structuredClone(FIXTURE.jobs);
  for (const js of Object.values(jobs)) for (const j of js) j.updated_at ??= NOW; // as the server's fixture mode does
  const full = buildFullRows(FIXTURE.records, jobs, FIXTURE.suites, NOW, FIXTURE.flowCounts);
  const state: State = { buildId: "t", now: NOW, updatedAt: NOW, updating: true, suites: FIXTURE.suites, judgeUrl: JUDGE,
    rows: full.filter((f) => !f.record.invalid).map(publicRow), machines: [] };
  return { state, invalid: full.filter((f) => f.record.invalid).map((f) => ({ row: publicRow(f), invalid: f.record.invalid! })) };
}

const V = view();
const call = (name: string, args: unknown = {}) => callTool(V, name, args, BASE)!;
const json = (name: string, args: unknown = {}) => call(name, args).json as any;
const refusal = (name: string, args: unknown) => { try { callTool(V, name, args, BASE); } catch (e) { return (e as Error).message; } return null; };
const key = (r: Pick<Row, "pack" | "stack" | "runId">) => `${r.pack} ${r.stack} ${r.runId}`;
const cloud = (r: Row) => r.stack.startsWith("reference/");

describe("list_runs: the page's rows, cloud and invalid left out unless asked", () => {
  it("by default: every row the page shows except the cloud reference runs, and says what it left out", () => {
    const j = json("list_runs", { limit: LIST_MAX });
    expect(j.runs.map(key).toSorted()).toEqual(V.state.rows.filter((r) => !cloud(r)).map(key).toSorted());
    expect(j.excluded.cloud).toBe(V.state.rows.filter(cloud).length);
    expect(j.excluded.invalid).toBe(1);
    expect(call("list_runs").text).toContain("1 run marked invalid left out");
    expect(call("list_runs").text).toContain("cloud reference runs left out");
  });

  it("include_cloud and valid_only: false: every run, cloud ones and the invalid one marked", () => {
    const j = json("list_runs", { include_cloud: true, valid_only: false, limit: LIST_MAX });
    expect(j.runs).toHaveLength(V.state.rows.length + V.invalid.length);
    expect(j.runs.find((r: any) => r.runId === "v2-r8").invalid.reason).toMatch(/reference build/);
    expect(j.runs.filter((r: any) => r.cloud).map((r: any) => r.stack)).toEqual([OPUS, OPUS]);
    expect(j.excluded).toMatchObject({ cloud: 0, invalid: 0 });
  });

  it("filters: series exactly, engine, model (spaces read as '/'), machine, pack, state and complete", () => {
    const ids = (a: object) => json("list_runs", a).runs.map((r: any) => `${r.runId}@${r.stack}`);
    expect(ids({ series: "v2", engine: "mlxserve" })).toEqual([`v2-r1@${MLX}`]);
    expect(ids({ model: "3.8 flash-next", state: "finished" })).toEqual(expect.arrayContaining([`v2-r1@qwen/3.8/flash-next/ubuntu/strix-halo-128GB/llamacpp-pi`]));
    expect(ids({ series: "v2-r" })).toEqual([]);
    expect(ids({ machine: "node-c" })).toEqual([`v2-r1@${MLX}`]);
    expect(ids({ pack: "todoodle" })).toEqual([]);
    const complete = V.state.rows.filter((r) => isComplete(r) && !cloud(r)).map((r) => `${r.runId}@${r.stack}`);
    expect(ids({ state: "complete" }).toSorted()).toEqual(complete.toSorted());
    expect(ids({ state: "finished", stack: SWIFT })).toContain(`v2-r5@${SWIFT}`);
    expect(ids({ engine: "cloud", include_cloud: true })).toEqual([`v2-r1@${OPUS}`, `run-9@${OPUS}`]);
  });

  it("refuses what it does not take, so a misspelt filter never widens the answer", () => {
    expect(refusal("list_runs", { modle: "qwen" })).toMatch(/unknown argument "modle"/);
    expect(refusal("list_runs", { state: "done" })).toMatch(/state is one of/);
    expect(refusal("list_runs", { limit: LIST_MAX + 1 })).toMatch(/limit is 1 to/);
    expect(refusal("list_runs", { include_cloud: "yes" })).toMatch(/true or false/);
    expect(refusal("list_runs", [])).toMatch(/must be an object/);
  });

  it("a limit cuts the list and says how many more matched", () => {
    const a = call("list_runs", { limit: 2 });
    expect((a.json as any).runs).toHaveLength(2);
    expect(a.text).toMatch(/more matched; raise limit/);
  });
});

describe("run: the row exactly as the page gets it, its scores labelled, its links", () => {
  it("the row is the /api/state row itself, for every run the page shows", () => {
    for (const r of V.state.rows) {
      expect(json("run", { run: r.runId, stack: r.stack, pack: r.pack }).row).toStrictEqual(r);
    }
  });

  it("a finished run: score of record (the re-score), the live figure beside it, and what the page leads with", () => {
    const j = json("run", { run: "v2-r5" });
    expect(j.run.score.ofRecord).toMatchObject({ passed: 63, total: TOTAL, suite: "vidi-v2.0-pre1" });
    expect(j.run.score.live).toEqual({ passed: 20, total: 20, afterStory: "2" });
    expect(j.run.score.shown).toMatchObject({ kind: "record", passed: 63, total: TOTAL });
    expect(j.run).toMatchObject({ series: "v2", standing: "ofRecord", complete: isComplete(V.state.rows.find((r) => r.runId === "v2-r5")!), engine: "llamacpp", model: "qwen/3.8-swift-1.5/27b", hours: 1.52 });
    expect(j.links.record).toBe(`${BASE}/record/combinations/${SWIFT}/benchmarks/vidi/v2-r5/`);
    expect(j.links.summary).toBe(`${BASE}/record/combinations/${SWIFT}/benchmarks/vidi/v2-r5/summary.md`);
    expect(j.links.page).toBe(`${BASE}/#/vidi/r/${encodeURIComponent(SWIFT)}/v2-r5`);
  });

  it("a running run has no score of record; the page leads with its live figure, labelled live", () => {
    const j = json("run", { run: "v2-r1", stack: SWIFT });
    expect(j.run.score.ofRecord).toBeNull();
    expect(j.run.score.shown).toMatchObject({ kind: "live", passed: 6, total: 6 });
    expect(j.links.summary).toBeNull();
  });

  it("the judge link only for a run that can be judged, built as the page builds it", () => {
    const ready = V.state.rows.find((r) => r.judgeReady);
    const notReady = V.state.rows.find((r) => !r.judgeReady && r.dir)!;
    if (ready) expect(json("run", { run: ready.runId, stack: ready.stack }).links.judge).toContain(`${JUDGE}?setup=`);
    expect(json("run", { run: notReady.runId, stack: notReady.stack }).links.judge).toBeNull();
  });

  it("an invalid run is refused with its mark unless valid_only is false", () => {
    expect(refusal("run", { run: "v2-r8" })).toMatch(/marked invalid \(2026-09-30: read the reference build/);
    expect(json("run", { run: "v2-r8", valid_only: false }).run.invalid.since).toBe("2026-09-30");
  });

  it("an id in several stacks is refused with the stacks; a stack part picks one; an unknown id is refused", () => {
    expect(refusal("run", { run: "v2-r1" })).toMatch(/runs are called "v2-r1": give stack or pack/);
    expect(json("run", { run: "v2-r1", stack: "mlxserve" }).run.stack).toBe(MLX);
    expect(refusal("run", { run: "nope" })).toMatch(/no run "nope"/);
    expect(refusal("run", {})).toMatch(/needs a run id/);
  });
});

describe("series: the combination page's series figure, and what it left out", () => {
  const swift = () => json("series", { series: "v2" }).groups.find((g: any) => g.stack === SWIFT);

  it("the score is the page's own (summarise over the stack's rows), over the runs of record", () => {
    const page = summarise(SWIFT, V.state.rows.filter((r) => r.stack === SWIFT)).series.find((s) => s.prefix === "v2")!;
    const g = swift();
    expect(g.ofRecord.toSorted()).toEqual(page.ofRecord.map((r) => r.runId).toSorted());
    expect(g.score).toMatchObject({ median: page.score!.median, min: page.score!.min, max: page.score!.max, n: page.score!.n, total: page.score!.total });
    expect(g.score).toMatchObject({ median: 63, min: 58, max: 68, n: 3, total: TOTAL });
    expect(g.hours).toEqual({ median: 0.72, min: 0.46, max: 1.52, n: 3 });
    expect(g.outTokens).toEqual({ median: 142000, min: 125000, max: 235000, n: 3 });
  });

  it("names every run left out and why: running, queued, pending, partial rerun, invalid", () => {
    const why = Object.fromEntries(swift().leftOut.map((l: any) => [l.runId, l.why]));
    expect(why).toMatchObject({ "v2-r1": "still running", "v2-r2": "queued", "v2-r7": "finished, score of record pending", "v2-r9": expect.stringMatching(/partial rerun/) });
    expect(why["v2-r8"]).toMatch(/^marked invalid 2026-09-30/);
  });

  it("valid_only: false counts the invalid run in the figures", () => {
    const g = json("series", { series: "v2", valid_only: false }).groups.find((x: any) => x.stack === SWIFT);
    expect(g.ofRecord).toContain("v2-r8");
    expect(g.score).toMatchObject({ n: 4, median: 65.5 });
  });

  it("cloud runs of the stem are left out and counted unless include_cloud", () => {
    const j = json("series", { series: "v2" });
    expect(j.groups.map((g: any) => g.stack)).not.toContain(OPUS);
    expect(j.excluded.cloud).toBe(1);
    const c = json("series", { series: "v2", include_cloud: true }).groups.find((g: any) => g.stack === OPUS);
    expect(c.cloud).toBe(true);
  });

  it("refuses an unknown series and a missing stem", () => {
    expect(refusal("series", { series: "nope" })).toMatch(/no runs of series "nope"/);
    expect(refusal("series", {})).toMatch(/needs a stem/);
  });
});

describe("compare: series side by side on one basis", () => {
  it("each stem's groups as columns; '<stack part>@<stem>' narrows one", () => {
    const j = json("compare", { series: ["llamacpp-pi@v2", "canvas-gufo"] });
    expect(j.columns.map((c: any) => `${c.series} ${c.stack}`)).toEqual([
      `v2 ${SWIFT}`, "v2 qwen/3.8/27b/ubuntu/nvidia4090/llamacpp-pi", "v2 qwen/3.8/flash-next/ubuntu/strix-halo-128GB/llamacpp-pi",
      "canvas-gufo qwen/3.8/flash-next/ubuntu/strix-halo-128GB/gufo-pi",
    ]);
    expect(j.columns[0]).toEqual(json("series", { series: "v2" }).groups.find((g: any) => g.stack === SWIFT));
  });

  it("include_cloud adds the reference series of the same pack, marked cloud; without it the answer says they were left out", () => {
    const j = json("compare", { series: ["v2", "canvas-gufo"], include_cloud: true });
    const ref = j.columns.find((c: any) => c.series === "run-9");
    expect(ref).toMatchObject({ cloud: true, stack: OPUS, score: { median: 74, n: 1 } });
    expect(json("compare", { series: ["v2", "canvas-gufo"] }).notes.join(" ")).toMatch(/cloud reference runs of the same pack left out/);
  });

  it("needs two or more stems", () => {
    expect(refusal("compare", { series: ["v2"] })).toMatch(/two or more/);
    expect(refusal("compare", { series: "v2" })).toMatch(/two or more/);
  });
});

describe("read-only: no tool can change anything", () => {
  it("offers exactly the four reading tools, each marked read-only and not destructive", () => {
    expect(TOOL_NAMES).toEqual(["list_runs", "run", "series", "compare"]);
    for (const t of TOOLS) expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
  });

  it("a tool name for any of the server's changes is no tool at all", () => {
    for (const name of ["submit", "cancel", "restart", "add_machine", "remove_machine", "jobs", "machines", "query_sql"]) {
      expect(callTool(V, name, {}, BASE)).toBeNull();
    }
  });

  it("the MCP modules never import the server's operations", () => {
    for (const f of ["mcp.ts", "mcpTools.ts"]) {
      const src = readFileSync(join(import.meta.dirname, f), "utf8");
      expect(src, f).not.toMatch(/from "\.\/ops\.ts"|from "\.\/machines\.ts"|node:child_process/);
    }
  });

  it("calling every tool leaves the state it was given as it was", () => {
    const before = structuredClone(V);
    for (const t of TOOL_NAMES) callTool(V, t, t === "compare" ? { series: ["v2", "canvas-gufo"] } : t === "run" ? { run: "v2-r5" } : t === "series" ? { series: "v2" } : {}, BASE);
    expect(V).toStrictEqual(before);
  });
});

describe("names", () => {
  it("engine and model from the stack, as the page labels them", () => {
    expect(engineName(SWIFT)).toBe("llamacpp");
    expect(engineName("qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi")).toBe("qwen4_fast-think");
    expect(modelOf(SWIFT)).toBe("qwen/3.8-swift-1.5/27b");
    expect(modelOf(OPUS)).toBe("opus-5.5");
  });
});
