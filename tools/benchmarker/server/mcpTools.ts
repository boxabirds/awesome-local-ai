// The MCP endpoint's tools (server/mcp.ts carries them over HTTP): list_runs, run, series and compare, each answering
// with compact JSON and a short text table.
//
// Every figure here is the page's own. The tools are given the rows GET /api/state sends (the same State object,
// built by the same call), and read them only through the functions the page uses: the score of record and a run's
// standing (shared/stats.ts), what the run page leads with and its totals (shared/runView.ts), a series' score
// (shared/stats.ts summarise, the combination page's series), the page's order (shared/runGroups.ts) and its links
// (shared/recordLinks.ts, shared/routes.ts). Nothing is recomputed from records, so a tool and the page cannot
// disagree. The one thing the page never has is a run marked invalid; those come in beside the state, as the faults
// feed has them, and are left out unless asked for.
//
// Read-only by construction: this module is given data, never the server's operations (queueing, stopping, machines).
import type { Row, State } from "../shared/types.ts";
import { RUN_STATUSES } from "../shared/types.ts";
import { isComplete, scoreOfRecord, seriesPrefix, spread, standingOf, summarise, type Spread, type Standing } from "../shared/stats.ts";
import { agentTime, isCloud, leadScore, liveProgress, runTotals, type LeadScore } from "../shared/runView.ts";
import { runOrder } from "../shared/runGroups.ts";
import { judgeLink, recordHref } from "../shared/recordLinks.ts";
import { runHref } from "../shared/routes.ts";
import { engineName, shortStack, type Invalid } from "./domain.ts";

/** A run the operator marked invalid: its row as the page would have shown it, and the mark. */
export interface InvalidRun { row: Row; invalid: Invalid }

/** What the tools read: the page's state, and the runs it leaves out as invalid. */
export interface McpView { state: State; invalid: InvalidRun[] }

/** A tool's answer: JSON for a program, a short table for a person or a model. */
export interface Answer { json: Record<string, unknown>; text: string }

/** Why a call was refused, in words for the caller. */
export class Refusal extends Error {}

/** list_runs: the default and largest number of runs listed. */
export const LIST_DEFAULT = 50;
export const LIST_MAX = 500;
const SECONDS_PER_HOUR = 3600;
const HOURS_DECIMALS = 2;
const RATE_DECIMALS = 1;
const SHARE_DECIMALS = 3;
/** The state filter's word for a complete run (shared/stats.ts isComplete), beside the run statuses. */
const COMPLETE = "complete";
/** "<stack part>@<stem>" narrows one series of compare to the stacks containing that part. */
const STACK_AT = "@";
const CLOUD_ENGINE = "cloud";
const REFERENCE_PREFIX = "reference/";

export const SCORE_NOTE =
  "score.ofRecord is the run's score of record: its final re-score under the pack's current suite (what the page ranks and the series medians use). " +
  "score.live is the whole held-out suite after the last recorded story, as recorded while the run ran (the cumulative figure its summary.md prints); never a substitute. " +
  "score.shown is what the run page leads with: the re-score for a finished run, the live figure only while a run is running or queued.";
const COST_NOTE = "cost is tokens and calls (no money figure is recorded for any run); hours are agent hours over the recorded stories; tokS is output tokens over agent time, decodeTokS the engine's own decode rate where it was timed";

// ---------- the tools' schemas ----------

const FILTERS = {
  model: { type: "string", description: "Part of the model (\"qwen/4\", \"4/35b-a3b\"; spaces read as '/'), or a cloud model (\"opus-5.5\")" },
  engine: { type: "string", description: "Part of the engine name (\"qwen4_fast\", \"llamacpp\"); \"cloud\" for the reference runs" },
  stack: { type: "string", description: "Part of the stack path (<family>/<version>/<variant>/<os>/<hardware>/<engine>-<client>)" },
  machine: { type: "string", description: "Part of the machine the page files the run under (its node), or of its hardware" },
  pack: { type: "string", description: "The benchmark pack, exactly (\"vidi\")" },
  include_cloud: { type: "boolean", default: false, description: "Include the cloud reference runs (Opus, Sonnet), marked cloud" },
  valid_only: { type: "boolean", default: true, description: "Leave out runs the operator marked invalid" },
} as const;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const TOOLS = [
  {
    name: "list_runs",
    title: "List benchmark runs",
    description: `The runs the benchmarker page shows, in its order (in progress, queued, finished, did not finish), one line each: status, score of record, live figure, agent hours, output tokens, calls, tok/s. Filters are case-insensitive parts, except pack and series (exact). Cloud and invalid runs are left out unless asked for; the answer says how many. ${SCORE_NOTE}`,
    inputSchema: { type: "object", additionalProperties: false, properties: {
      ...FILTERS,
      series: { type: "string", description: "A series stem, exactly: runs <stem>-r1, -r2, …" },
      state: { type: "string", enum: [...RUN_STATUSES, COMPLETE], description: "A run status, or \"complete\" (finished, every story recorded, scored of record)" },
      limit: { type: "integer", minimum: 1, maximum: LIST_MAX, default: LIST_DEFAULT },
    } },
    annotations: READ_ONLY,
  },
  {
    name: "run",
    title: "One run, as the page shows it",
    description: `One run: its summary (scores, hours, cost, speed), its row exactly as GET /api/state sends it to the page (every story), and its links (the run page, the record, the summary, the judge page when it can be judged). ${SCORE_NOTE}`,
    inputSchema: { type: "object", additionalProperties: false, required: ["run"], properties: {
      run: { type: "string", description: "The run id (\"v2-q4f031think12k-r1\")" },
      stack: { type: "string", description: "Part of the stack, when the run id is in more than one" },
      pack: { type: "string", description: "The pack, when the run id is in more than one" },
      valid_only: FILTERS.valid_only,
    } },
    annotations: READ_ONLY,
  },
  {
    name: "series",
    title: "A series of repeated runs",
    description: `The runs of one series (run ids <stem>-r1, -r2, …), one group per pack and stack: each run's line, then the median and range of the score of record over the runs of record (the combination page's own series figure), and of agent hours, output tokens, calls and tok/s over the same runs. Lists every run left out of the figures and why (not finished, score pending, partial rerun, invalid, cloud). ${COST_NOTE}.`,
    inputSchema: { type: "object", additionalProperties: false, required: ["series"], properties: {
      series: { type: "string", description: "The series stem (\"v2-q4f031think12k\")" },
      stack: FILTERS.stack, pack: FILTERS.pack, include_cloud: FILTERS.include_cloud, valid_only: FILTERS.valid_only,
    } },
    annotations: READ_ONLY,
  },
  {
    name: "compare",
    title: "Series side by side",
    description: "Two or more series side by side on the same basis as series (score of record median and range; hours, tokens, calls, tok/s). include_cloud adds the cloud reference series of the same pack, marked cloud, as the yardstick.",
    inputSchema: { type: "object", additionalProperties: false, required: ["series"], properties: {
      series: { type: "array", minItems: 2, items: { type: "string" }, description: "Two or more series stems; \"<stack part>@<stem>\" narrows one to the stacks containing that part" },
      pack: FILTERS.pack, include_cloud: FILTERS.include_cloud, valid_only: FILTERS.valid_only,
    } },
    annotations: READ_ONLY,
  },
];

export const TOOL_NAMES = TOOLS.map((t) => t.name);

// ---------- arguments ----------

type Args = Record<string, unknown>;

function argsOf(raw: unknown, tool: (typeof TOOLS)[number]): Args {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) throw new Refusal("arguments must be an object");
  const names = Object.keys(tool.inputSchema.properties);
  // A misspelt filter must not quietly widen the answer.
  const unknown = Object.keys(raw).find((k) => !names.includes(k));
  if (unknown) throw new Refusal(`unknown argument ${JSON.stringify(unknown)}; ${tool.name} takes: ${names.join(", ")}`);
  return raw as Args;
}

function str(a: Args, k: string): string | null {
  const v = a[k];
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new Refusal(`${k} must be a string`);
  return v.trim() || null;
}

function bool(a: Args, k: string, dflt: boolean): boolean {
  const v = a[k];
  if (v === undefined || v === null) return dflt;
  if (typeof v !== "boolean") throw new Refusal(`${k} must be true or false`);
  return v;
}

function limitOf(a: Args): number {
  const v = a.limit;
  if (v === undefined || v === null) return LIST_DEFAULT;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > LIST_MAX) throw new Refusal(`limit is 1 to ${LIST_MAX}`);
  return v;
}

// ---------- one run ----------

const part = (hay: string, needle: string | null) => needle === null || hay.toLowerCase().includes(needle.toLowerCase());
/** The model as the stack names it: <family>/<version>/<variant>, or the cloud model's name. */
export const modelOf = (stack: string) => (stack.startsWith(REFERENCE_PREFIX) ? stack.slice(REFERENCE_PREFIX.length) : stack.split("/").slice(0, 3).join("/"));
const engineOf = (row: Pick<Row, "stack">) => (isCloud(row) ? CLOUD_ENGINE : engineName(row.stack));
const round = (x: number | null | undefined, places: number) => (x == null ? null : Number(x.toFixed(places)));

/** The whole held-out suite after the last recorded story that has it: the live figure. */
function liveScore(row: Row): { passed: number; total: number; afterStory: string } | null {
  const last = liveProgress(row).findLast((s) => s.total !== null && s.passed !== null);
  return last ? { passed: last.passed!, total: last.total!, afterStory: last.id } : null;
}

function shownOf(l: LeadScore) {
  return l.kind === "none" ? null : l.kind === "record"
    ? { kind: "record" as const, passed: l.passed, total: l.total, suite: l.version, currentSuite: l.currentSuite }
    : { kind: "live" as const, passed: l.passed, total: l.total, stories: l.stories };
}

const hoursOf = (row: Row) => { const s = agentTime(row).recordedSeconds; return s === null ? null : s / SECONDS_PER_HOUR; };

/** Where the run's pages are: the page itself (when the server's address is known), the record, the summary and the
 * judge page, each as the page links them. */
function linksOf(row: Row, judgeUrl: string, base: string | null) {
  const ended = row.state === "finished" || row.state === "stopped"; // LinksCell's rule for the summary link
  return {
    page: base ? `${base}/${runHref(row.pack, row.stack, row.runId)}` : runHref(row.pack, row.stack, row.runId),
    record: row.dir ? `${base ?? ""}${recordHref(row.dir)}` : null,
    summary: row.dir && ended ? `${base ?? ""}${recordHref(row.dir, "summary.md")}` : null,
    judge: row.judgeReady ? judgeLink(judgeUrl, row) : null,
  };
}

/** One run's line: what the page says of it, in compact form. */
export function runSummary(row: Row, invalid: Invalid | null = null) {
  const rec = scoreOfRecord(row);
  const totals = runTotals(row);
  return {
    pack: row.pack, stack: row.stack, runId: row.runId, series: seriesPrefix(row.runId), label: row.label,
    model: modelOf(row.stack), engine: engineOf(row), machine: row.machine, client: row.client,
    cloud: isCloud(row), invalid: invalid ? { reason: invalid.reason, since: invalid.since } : null,
    status: row.status, statusNote: row.statusNote, standing: standingOf(row), complete: isComplete(row),
    score: {
      ofRecord: rec ? { passed: rec.passed, total: rec.total, suite: row.suite, at: rec.at, flaky: rec.flaky } : null,
      live: liveScore(row),
      shown: shownOf(leadScore(row)),
    },
    stories: { recorded: row.stories.length, working: row.storiesWorking.working, scope: row.storiesWorking.scope },
    hours: round(hoursOf(row), HOURS_DECIMALS),
    cost: { outTokens: totals.outTokens, readTokens: totals.readTokens, calls: totals.calls },
    speed: { tokS: round(totals.tokS, RATE_DECIMALS), decodeTokS: round(totals.decodeTokS, RATE_DECIMALS), prefillTokS: round(totals.prefillTokS, RATE_DECIMALS) },
  };
}
export type RunSummary = ReturnType<typeof runSummary>;

// ---------- choosing runs ----------

interface Candidate { row: Row; invalid: Invalid | null }

/** Every run known, the page's and the invalid ones, in the page's order. */
function everyRun(view: McpView): Candidate[] {
  const inv = new Map(view.invalid.map((i) => [i.row, i.invalid]));
  return runOrder([...view.state.rows, ...view.invalid.map((i) => i.row)]).map((row) => ({ row, invalid: inv.get(row) ?? null }));
}

interface Excluded { cloud: number; invalid: number; notes: string[] }

/** The runs that pass the filters, and how many were left out as cloud or invalid (counted only among runs the other
 * filters kept, so the count is what the answer would have held). */
function choose(view: McpView, keep: (c: Candidate) => boolean, includeCloud: boolean, validOnly: boolean): { runs: Candidate[]; excluded: Excluded } {
  const matched = everyRun(view).filter(keep);
  const excluded: Excluded = {
    cloud: includeCloud ? 0 : matched.filter((c) => isCloud(c.row) && !(validOnly && c.invalid)).length,
    invalid: validOnly ? matched.filter((c) => c.invalid && (includeCloud || !isCloud(c.row))).length : 0,
    notes: [],
  };
  if (excluded.cloud) excluded.notes.push(`${excluded.cloud} cloud reference run${excluded.cloud === 1 ? "" : "s"} left out (include_cloud: true to add)`);
  if (excluded.invalid) excluded.notes.push(`${excluded.invalid} run${excluded.invalid === 1 ? "" : "s"} marked invalid left out (valid_only: false to add)`);
  return { runs: matched.filter((c) => (includeCloud || !isCloud(c.row)) && !(validOnly && c.invalid)), excluded };
}

function filterOf(a: Args) {
  const model = str(a, "model")?.replace(/\s+/g, "/") ?? null;
  const [engine, stack, machine, pack] = ["engine", "stack", "machine", "pack"].map((k) => str(a, k));
  return ({ row }: Candidate) =>
    part(modelOf(row.stack), model) && part(engineOf(row), engine) && part(row.stack, stack) &&
    (part(row.machine, machine) || (machine !== null && part(row.host, machine))) && (pack === null || row.pack === pack);
}

// ---------- text tables ----------

const cell = (v: unknown) => (v === null || v === undefined ? "—" : String(v));

export function table(head: string[], rows: unknown[][]): string {
  const cells = [head, ...rows.map((r) => r.map(cell))];
  const widths = head.map((_, i) => Math.max(...cells.map((r) => r[i].length)));
  return cells.map((r) => r.map((c, i) => c.padEnd(widths[i])).join("  ").trimEnd()).join("\n");
}

const frac = (s: { passed: number; total: number } | null) => (s ? `${s.passed}/${s.total}` : null);
const RUN_HEAD = ["run", "label", "machine", "status", "of record", "live", "hours", "out tok", "calls", "tok/s"];
const runLine = (r: RunSummary) => [
  `${r.runId}${r.cloud ? " (cloud)" : ""}${r.invalid ? " (invalid)" : ""}`, r.label, r.machine, r.status,
  frac(r.score.ofRecord) ?? (r.standing === "pending" ? "pending" : null), frac(r.score.live), r.hours, r.cost.outTokens, r.cost.calls, r.speed.tokS,
];

// ---------- list_runs ----------

export function listRuns(view: McpView, raw: unknown): Answer {
  const a = argsOf(raw, TOOLS[0]);
  const series = str(a, "series");
  const state = str(a, "state");
  if (state !== null && state !== COMPLETE && !(RUN_STATUSES as string[]).includes(state)) throw new Refusal(`state is one of: ${[...RUN_STATUSES, COMPLETE].join(", ")}`);
  const limit = limitOf(a);
  const base = filterOf(a);
  const keep = (c: Candidate) => base(c) && (series === null || seriesPrefix(c.row.runId) === series)
    && (state === null || (state === COMPLETE ? isComplete(c.row) : c.row.status === state));
  const { runs, excluded } = choose(view, keep, bool(a, "include_cloud", false), bool(a, "valid_only", true));
  const shown = runs.slice(0, limit).map((c) => runSummary(c.row, c.invalid));
  if (runs.length > limit) excluded.notes.push(`${runs.length - limit} more matched; raise limit (at most ${LIST_MAX}) or narrow the filters`);
  if (state === null) excluded.notes.push("runs of every status are listed: state narrows to one (\"complete\": finished, every story recorded, scored of record)");
  const json = { runs: shown, matched: runs.length, excluded, scoreNote: SCORE_NOTE };
  return { json, text: [table(RUN_HEAD, shown.map(runLine)), ...excluded.notes.map((n) => `· ${n}`)].join("\n") };
}

// ---------- run ----------

export function runTool(view: McpView, raw: unknown, base: string | null): Answer {
  const a = argsOf(raw, TOOLS[1]);
  const id = str(a, "run");
  if (!id) throw new Refusal("run needs a run id");
  const [stack, pack] = [str(a, "stack"), str(a, "pack")];
  const found = everyRun(view).filter(({ row }) => row.runId === id && part(row.stack, stack) && (pack === null || row.pack === pack));
  if (!found.length) throw new Refusal(`no run ${JSON.stringify(id)}${stack || pack ? " with those filters" : ""} among the runs the benchmarker knows`);
  if (found.length > 1) throw new Refusal(`${found.length} runs are called ${JSON.stringify(id)}: give stack or pack. ${found.map((c) => `${c.row.pack} ${c.row.stack}`).join("; ")}`);
  const { row, invalid } = found[0];
  if (invalid && bool(a, "valid_only", true)) {
    throw new Refusal(`${id} is marked invalid (${invalid.since}: ${invalid.reason}); the page does not show it. valid_only: false shows it.`);
  }
  const summary = runSummary(row, invalid);
  const links = linksOf(row, view.state.judgeUrl, base);
  const stories = row.stories.toSorted((x, y) => Number(x.id) - Number(y.id)).map((s) => [
    s.id, s.title, s.status, s.passed === null ? null : `${s.passed}/${s.total}`, s.ownPassed === null ? null : `${s.ownPassed}/${s.ownTotal}`,
    round(s.usage?.agentSeconds == null ? null : s.usage.agentSeconds / SECONDS_PER_HOUR, HOURS_DECIMALS), s.usage?.outTokens ?? null, s.usage?.calls ?? null,
  ]);
  const text = [
    table(RUN_HEAD, [runLine(summary)]), "",
    table(["story", "title", "status", "suite so far", "own", "hours", "out tok", "calls"], stories), "",
    ...Object.entries(links).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
  ].join("\n");
  return { json: { run: summary, links, row, scoreNote: SCORE_NOTE }, text };
}

// ---------- series ----------

/** Why a run is not in a series' figures, in words. */
const STANDING_WHY: Record<Exclude<Standing, "ofRecord">, string> = {
  running: "still running", queued: "queued", pending: "finished, score of record pending",
  "partial rerun": "a partial rerun: diagnostic, never counted with full runs", failed: "failed", stopped: "stopped before it finished",
  cancelled: "cancelled", unknown: "in an unknown state",
};

const spreadOf = (rows: Row[], f: (r: Row) => number | null): Spread | null => spread(rows.map(f).filter((x): x is number => x !== null));
const rounded = (s: Spread | null, places: number) => (s ? { median: round(s.median, places)!, min: round(s.min, places)!, max: round(s.max, places)!, n: s.n } : null);

/** One series of one combination: its runs, its figures over the runs of record, and what was left out and why. */
function seriesGroup(stem: string, pack: string, stack: string, members: Candidate[], countInvalid: boolean) {
  const counted = (c: Candidate) => countInvalid || !c.invalid;
  const valid = members.filter(counted).map((c) => c.row);
  // The combination page's own figure for this series: summarise over the series' runs gives exactly its one series.
  const page = summarise(stack, valid).series.find((s) => s.prefix === stem) ?? null;
  const ofRecord = page?.ofRecord ?? [];
  const sc = page?.score ?? null;
  const left = members.filter((c) => !ofRecord.includes(c.row)).map((c) => ({
    runId: c.row.runId,
    why: !counted(c) ? `marked invalid ${c.invalid!.since}: ${c.invalid!.reason}` : STANDING_WHY[standingOf(c.row) as Exclude<Standing, "ofRecord">],
  }));
  return {
    pack, stack, series: stem, label: members[0].row.label, cloud: isCloud(members[0].row),
    runs: members.map((c) => runSummary(c.row, c.invalid)),
    ofRecord: ofRecord.map((r) => r.runId),
    score: sc ? { median: sc.median, min: sc.min, max: sc.max, n: sc.n, total: sc.total, meanShare: round(sc.mean, SHARE_DECIMALS) } : null,
    hours: rounded(spreadOf(ofRecord, hoursOf), HOURS_DECIMALS),
    outTokens: rounded(spreadOf(ofRecord, (r) => r.usage.outTokens), 0),
    readTokens: rounded(spreadOf(ofRecord, (r) => r.usage.readTokens), 0),
    calls: rounded(spreadOf(ofRecord, (r) => r.usage.calls), 0),
    tokS: rounded(spreadOf(ofRecord, (r) => r.usage.tokS), RATE_DECIMALS),
    decodeTokS: rounded(spreadOf(ofRecord, (r) => r.usage.decodeTokS), RATE_DECIMALS),
    leftOut: left,
  };
}
export type SeriesGroup = ReturnType<typeof seriesGroup>;

/** Every (pack, stack) group of one stem's runs among the candidates. */
function groupsOf(stem: string, cands: Candidate[], countInvalid: boolean): SeriesGroup[] {
  const by = new Map<string, Candidate[]>();
  for (const c of cands.filter((c) => seriesPrefix(c.row.runId) === stem)) {
    const k = `${c.row.pack}\u0000${c.row.stack}`;
    by.set(k, [...(by.get(k) ?? []), c]);
  }
  return [...by.entries()].map(([k, members]) => { const [pack, stack] = k.split("\u0000"); return seriesGroup(stem, pack, stack, members, countInvalid); });
}

const spreadText = (s: { median: number; min: number; max: number } | null) => (s ? `${s.median} (${s.min}–${s.max})` : null);
const GROUP_HEAD = ["series", "label", "n", "score of record", "of", "hours", "out tok", "calls", "tok/s", "left out"];
const groupLine = (g: SeriesGroup) => [
  `${g.series}${g.cloud ? " (cloud)" : ""}`, g.label, g.score?.n ?? 0, spreadText(g.score), g.score?.total, spreadText(g.hours), spreadText(g.outTokens), spreadText(g.calls), spreadText(g.tokS), g.leftOut.length,
];

function leftOutText(groups: SeriesGroup[]): string[] {
  return groups.flatMap((g) => g.leftOut.map((l) => `· left out of ${g.label} ${g.series}: ${l.runId}, ${l.why}`));
}

export function seriesTool(view: McpView, raw: unknown): Answer {
  const a = argsOf(raw, TOOLS[2]);
  const stem = str(a, "series");
  if (!stem) throw new Refusal("series needs a stem");
  const includeCloud = bool(a, "include_cloud", false);
  // Invalid runs are always gathered so the answer can name them; valid_only decides whether they count.
  const validOnly = bool(a, "valid_only", true);
  const base = filterOf(a);
  const { runs, excluded } = choose(view, (c) => base(c) && seriesPrefix(c.row.runId) === stem, includeCloud, false);
  const groups = groupsOf(stem, runs, !validOnly);
  if (!groups.length && !excluded.cloud) throw new Refusal(`no runs of series ${JSON.stringify(stem)}${a.stack || a.pack ? " with those filters" : ""}`);
  const json = { series: stem, groups, excluded, scoreNote: SCORE_NOTE, costNote: COST_NOTE };
  const text = [
    table(GROUP_HEAD, groups.map(groupLine)), "",
    table(RUN_HEAD, groups.flatMap((g) => g.runs.map(runLine))),
    ...leftOutText(groups), ...excluded.notes.map((n) => `· ${n}`),
  ].join("\n");
  return { json, text };
}

// ---------- compare ----------

export function compareTool(view: McpView, raw: unknown): Answer {
  const a = argsOf(raw, TOOLS[3]);
  const items = a.series;
  if (!Array.isArray(items) || items.length < 2 || items.some((s) => typeof s !== "string" || !s.trim())) throw new Refusal("series must be two or more stems");
  const includeCloud = bool(a, "include_cloud", false);
  const validOnly = bool(a, "valid_only", true);
  const pack = str(a, "pack");
  const inPack = (c: Candidate) => pack === null || c.row.pack === pack;
  const notes: string[] = [];
  const columns: SeriesGroup[] = [];
  for (const item of items as string[]) {
    const at = item.lastIndexOf(STACK_AT);
    const [stackPart, stem] = at >= 0 ? [item.slice(0, at).trim(), item.slice(at + 1).trim()] : [null, item.trim()];
    const { runs, excluded } = choose(view, (c) => inPack(c) && part(c.row.stack, stackPart) && seriesPrefix(c.row.runId) === stem, includeCloud, false);
    const gs = groupsOf(stem, runs, !validOnly);
    if (!gs.length) notes.push(`no runs of series ${JSON.stringify(item)}${excluded.cloud ? ` but ${excluded.cloud} cloud runs (include_cloud: true)` : ""}`);
    columns.push(...gs);
  }
  if (includeCloud) {
    // The yardstick: every cloud reference series in the packs compared, marked cloud.
    const packs = new Set(columns.map((g) => g.pack));
    const have = (c: Candidate) => columns.some((g) => g.pack === c.row.pack && g.stack === c.row.stack && g.series === seriesPrefix(c.row.runId));
    const cloud = everyRun(view).filter((c) => isCloud(c.row) && packs.has(c.row.pack) && !have(c));
    for (const stem of new Set(cloud.map((c) => seriesPrefix(c.row.runId)))) {
      columns.push(...groupsOf(stem, cloud, !validOnly));
    }
  } else {
    const packs = new Set(columns.map((g) => g.pack));
    const refs = view.state.rows.filter((r) => isCloud(r) && packs.has(r.pack)).length;
    if (refs) notes.push(`${refs} cloud reference runs of the same pack left out; include_cloud: true adds their series, marked cloud`);
  }
  const json = { columns, notes, scoreNote: SCORE_NOTE, costNote: COST_NOTE };
  const text = [table(GROUP_HEAD, columns.map(groupLine)), ...leftOutText(columns), ...notes.map((n) => `· ${n}`)].join("\n");
  return { json, text };
}

// ---------- dispatch ----------

/** Runs one tool; null when there is no such tool. A Refusal is the caller's to read. */
export function callTool(view: McpView, name: string, args: unknown, base: string | null): Answer | null {
  switch (name) {
    case "list_runs": return listRuns(view, args);
    case "run": return runTool(view, args, base);
    case "series": return seriesTool(view, args);
    case "compare": return compareTool(view, args);
    default: return null;
  }
}
