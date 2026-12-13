//! The query tools: what each takes, what it reads, and the compact JSON and short text table it answers with.
//! Every figure a run's summary records (new work, cumulative) is read from that summary, never added up from stories.

use super::records::{self, LakePaths, RunRecords};
use super::sql;
use rusqlite::Connection;
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::path::Path;

/// list_runs: the default and largest number of runs listed.
const LIST_DEFAULT: usize = 50;
const LIST_MAX: usize = 500;
const SECONDS_PER_HOUR: f64 = 3600.0;
/// A run name's repeat suffix: `<stem>-r<N>`.
const REPEAT_MARK: &str = "-r";
/// The run state the harness writes when a run has ended normally.
const STATE_FINISHED: &str = "finished";
/// How figures are rounded in answers.
const PCT_DECIMALS: i32 = 1;
const HOURS_DECIMALS: i32 = 2;
const RATE_DECIMALS: i32 = 1;

pub const EFFECTIVE_RATE_NOTE: &str =
    "effective_tok_s = the run's output tokens / its agent seconds (summed over its stories): what the agent got per second of its own time, not the engine's decode speed";
pub const COMPLETE_NOTE: &str = "complete = run state 'finished' and every story the warehouse holds for it has a scored status";
pub const FIGURES_NOTE: &str = "score_of_record is dbench's final re-score (rescore/<version>/stories/<last>/accept-summary.json, the version finalize.json names): the run's score. live is the summary.md line the run printed while it ran, shown beside it and labelled; neither is worked out from stories. A run with no final re-score has no score of record and is left out of the record medians, never filled in with its live figure";

/// A tool's answer: JSON for a program, a short table for a person or a model.
#[derive(Debug)]
pub struct Answer {
    pub json: Value,
    pub text: String,
}

/// A tool's refusal, in words for the caller.
pub type Refusal = String;

pub fn definitions() -> Value {
    let run_filters = json!({
        "model": {"type": "string", "description": "Model family (\"qwen 4\"), family and variant (\"qwen 4 35b-a3b\"), or part of the model id"},
        "engine": {"type": "string", "description": "Part of the engine name (\"qwen4_fast\", \"llamacpp\", \"mtplx\")"},
        "machine": {"type": "string", "description": "Part of the hardware class (\"nvidia4090\", \"dgx-spark\") or a node name"},
        "stack": {"type": "string", "description": "Part of the stack path (<family>/<version>/<variant>/<os>/<machine>/<engine>-<client>)"},
        "pack": {"type": "string", "description": "Benchmark pack, exactly (\"vidi\")"},
        "valid_only": {"type": "boolean", "default": true, "description": "Leave out runs the operator marked invalid"},
        "complete_only": {"type": "boolean", "description": "Only finished runs whose stories are all scored"}
    });
    let mut list_props = run_filters.as_object().unwrap().clone();
    list_props.insert("series".into(), json!({"type": "string", "description": "Run name prefix (\"v2-q4f031think12k\")"}));
    list_props.insert("limit".into(), json!({"type": "integer", "minimum": 1, "maximum": LIST_MAX, "default": LIST_DEFAULT}));
    let mut series_props = run_filters.as_object().unwrap().clone();
    series_props.insert("series".into(), json!({"type": "string", "description": "The series stem: run names <stem>-r1, -r2, … (and <stem> itself)"}));
    series_props.insert("complete_only".into(), json!({"type": "boolean", "default": true, "description": "Only finished runs whose stories are all scored"}));
    let mut compare_props = run_filters.as_object().unwrap().clone();
    compare_props.insert("series".into(), json!({"type": "array", "minItems": 2, "items": {"type": "string"},
        "description": "Two or more series stems; \"<stack part>@<stem>\" narrows one to a stack"}));
    compare_props.insert("complete_only".into(), json!({"type": "boolean", "default": true}));
    json!([
        {
            "name": "list_runs",
            "title": "List benchmark runs",
            "description": "List dbench runs in the conversation warehouse, newest first, with series, machine, engine, model, effort, harness release, state, start and end, and the invalid flag and reason. Filters are case-insensitive. Read-only.",
            "inputSchema": {"type": "object", "properties": list_props, "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        },
        {
            "name": "run_summary",
            "title": "One run's results",
            "description": format!("One run: its score of record (dbench's final re-score), with the live figure its summary.md printed beside it when they differ, both labelled and neither recomputed; an owner's scoring decision where one is recorded; a per-story table (passed/total, wall, compactions, calls), agent hours, output tokens, effective tok/s, engine settings as recorded (\"unknown\" where the harness could not read them), and the invalid flag and reason. {EFFECTIVE_RATE_NOTE}."),
            "inputSchema": {"type": "object", "properties": {
                "run": {"type": "string", "description": "The run id (its directory), or its run name (\"v2-q4f031think12k-r1\") when that is unique"}
            }, "required": ["run"], "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        },
        {
            "name": "series_summary",
            "title": "A series of repeated runs",
            "description": "The runs of one series (run names sharing a stem, e.g. v2-q4f031think12k-r1..r5), one group per pack and stack: per-run rows, then the median and range of cumulative % on the score of record (final re-score), the live median beside it, median agent hours and median effective tok/s. Valid, complete runs only by default; lists what it left out and why.",
            "inputSchema": {"type": "object", "properties": series_props, "required": ["series"], "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        },
        {
            "name": "compare_series",
            "title": "Series side by side",
            "description": "Two or more series side by side, every one on the same basis (score of record; live beside it), with the same columns and defaults as series_summary.",
            "inputSchema": {"type": "object", "properties": compare_props, "required": ["series"], "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        },
        {
            "name": "thinking_summary",
            "title": "How a run or series thought",
            "description": format!("Thinking per reply for one run, or for every run of a series (one group per stack, its runs pooled), from the thinking analytics (analytics.db, built beside the warehouse by `dbench analyse`): replies, thinking characters per reply (median, p90; over every reply, and over the replies that thought), output tokens per reply (median, p90), replies cut at the reply-token limit (stop = 'length') and their share, compactions. {THINKING_NOTE}. Invalid runs are left out of a series by default, and the answer names them."),
            "inputSchema": {"type": "object", "properties": {
                "run": {"type": "string", "description": "One run: its id, or its run name when that is unique"},
                "series": {"type": "string", "description": "A series stem: every run <stem>-r<N>"},
                "stack": {"type": "string", "description": "Part of the stack path, to narrow a series"},
                "valid_only": {"type": "boolean", "default": true, "description": "Leave runs the operator marked invalid out of a series"}
            }, "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        },
        {
            "name": "query_sql",
            "title": "Read-only SQL",
            "description": format!("Run one SELECT (or WITH … SELECT) against a read-only database (SQLite): the conversation warehouse (database \"conversations\", the default) or the thinking analytics (database \"analytics\": per-call context and thinking-text features, keyed by the story run's rel). Anything else is refused: writes, ATTACH, PRAGMA, several statements. At most {} rows (default {}), {} s limit, long texts cut at {} characters. Use describe_schema first.", sql::ROWS_MAX, sql::ROWS_DEFAULT, sql::QUERY_TIMEOUT.as_secs(), sql::CELL_CHARS_MAX),
            "inputSchema": {"type": "object", "properties": {
                "sql": {"type": "string"},
                "database": database_prop(),
                "limit": {"type": "integer", "minimum": 1, "maximum": sql::ROWS_MAX, "default": sql::ROWS_DEFAULT}
            }, "required": ["sql"], "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        },
        {
            "name": "describe_schema",
            "title": "Tables and columns",
            "description": "List a database's tables and their columns (the conversation warehouse by default, or the thinking analytics), with notes on the ones most questions need.",
            "inputSchema": {"type": "object", "properties": {"database": database_prop()}, "additionalProperties": false},
            "annotations": {"readOnlyHint": true, "openWorldHint": false}
        }
    ])
}

/// The databases query_sql and describe_schema read: the warehouse (the default) and the thinking analytics beside it.
const DB_CONVERSATIONS: &str = "conversations";
const DB_ANALYTICS: &str = "analytics";

fn database_prop() -> Value {
    json!({"type": "string", "enum": [DB_CONVERSATIONS, DB_ANALYTICS], "default": DB_CONVERSATIONS,
        "description": "conversations: the warehouse (runs, stories, calls, tools, …); analytics: analytics.db (analytics_story, call_context, think_text, theme tables)"})
}

/// The analytics file, opened as the warehouse is: `mode=ro`, `query_only`, the read-only authorizer and the time limit.
pub fn open_analytics(path: Option<&Path>) -> Result<Connection, Refusal> {
    let Some(p) = path else { return Err("no analytics database is configured for this server".into()) };
    if !p.exists() {
        return Err(format!("the thinking analytics ({}) has not been built yet: the collector builds it after an ingest, or `dbench analyse`", crate::analytics::ANALYTICS_FILE));
    }
    sql::open(p, sql::QUERY_TIMEOUT).map_err(|e| format!("the analytics database could not be opened read-only: {e:#}"))
}

/// The connection a query_sql or describe_schema call reads: the warehouse, or the analytics file opened for it.
enum Db<'a> {
    Borrowed(&'a Connection),
    Opened(Connection),
}

impl Db<'_> {
    fn conn(&self) -> &Connection {
        match self {
            Db::Borrowed(c) => c,
            Db::Opened(c) => c,
        }
    }
}

fn database<'a>(a: &Map<String, Value>, conn: &'a Connection, analytics: Option<&Path>) -> Result<(Db<'a>, &'static str), Refusal> {
    match opt_str(a, "database")?.as_deref() {
        None | Some(DB_CONVERSATIONS) => Ok((Db::Borrowed(conn), DB_CONVERSATIONS)),
        Some(DB_ANALYTICS) => Ok((Db::Opened(open_analytics(analytics)?), DB_ANALYTICS)),
        Some(other) => Err(format!("database is {DB_CONVERSATIONS:?} or {DB_ANALYTICS:?}, not {other:?}")),
    }
}

// ---- arguments ----

fn args_object(args: &Value) -> Result<&Map<String, Value>, Refusal> {
    match args {
        Value::Object(m) => Ok(m),
        Value::Null => {
            static EMPTY: std::sync::OnceLock<Map<String, Value>> = std::sync::OnceLock::new();
            Ok(EMPTY.get_or_init(Map::new))
        }
        _ => Err("arguments must be an object".into()),
    }
}

/// Refuse a name the tool does not take: a misspelt filter must not quietly widen the answer.
fn known(args: &Map<String, Value>, names: &[&str]) -> Result<(), Refusal> {
    match args.keys().find(|k| !names.contains(&k.as_str())) {
        Some(k) => Err(format!("unknown argument {k:?}; this tool takes: {}", names.join(", "))),
        None => Ok(()),
    }
}

fn opt_str(args: &Map<String, Value>, k: &str) -> Result<Option<String>, Refusal> {
    match args.get(k) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(s)) if s.trim().is_empty() => Ok(None),
        Some(Value::String(s)) => Ok(Some(s.trim().to_string())),
        Some(_) => Err(format!("{k} must be a string")),
    }
}

fn opt_bool(args: &Map<String, Value>, k: &str, default: bool) -> Result<bool, Refusal> {
    match args.get(k) {
        None | Some(Value::Null) => Ok(default),
        Some(Value::Bool(b)) => Ok(*b),
        Some(_) => Err(format!("{k} must be true or false")),
    }
}

fn opt_limit(args: &Map<String, Value>, default: usize, max: usize) -> Result<usize, Refusal> {
    match args.get("limit") {
        None | Some(Value::Null) => Ok(default),
        Some(v) => match v.as_u64() {
            Some(n) if n >= 1 && n as usize <= max => Ok(n as usize),
            _ => Err(format!("limit is 1..={max}")),
        },
    }
}

#[derive(Debug, Default, Clone)]
pub struct Filters {
    model: Option<String>,
    engine: Option<String>,
    machine: Option<String>,
    stack: Option<String>,
    pack: Option<String>,
    series: Option<String>,
    valid_only: bool,
    complete_only: bool,
}

const FILTER_NAMES: [&str; 7] = ["model", "engine", "machine", "stack", "pack", "valid_only", "complete_only"];

fn filters(args: &Map<String, Value>, complete_default: bool) -> Result<Filters, Refusal> {
    Ok(Filters {
        model: opt_str(args, "model")?,
        engine: opt_str(args, "engine")?,
        machine: opt_str(args, "machine")?,
        stack: opt_str(args, "stack")?,
        pack: opt_str(args, "pack")?,
        series: None,
        valid_only: opt_bool(args, "valid_only", true)?,
        complete_only: opt_bool(args, "complete_only", complete_default)?,
    })
}

// ---- runs as the warehouse holds them ----

#[derive(Debug, Clone)]
pub struct RunRow {
    pub id: String,
    pub pack: String,
    pub stack: String,
    pub family: String,
    pub variant: String,
    pub engine: String,
    pub machine: String,
    pub node: Option<String>,
    pub run: String,
    pub model_id: Option<String>,
    pub harness_release: Option<String>,
    pub state: Option<String>,
    pub started_at: Option<f64>,
    pub ended_at: Option<f64>,
    pub invalid: bool,
    pub effort: Option<String>,
    pub stories: i64,
    pub unscored: i64,
    pub agent_seconds: Option<f64>,
    pub out_tok: Option<i64>,
}

impl RunRow {
    pub fn complete(&self) -> bool {
        self.state.as_deref() == Some(STATE_FINISHED) && self.stories > 0 && self.unscored == 0
    }

    fn model(&self) -> String {
        format!("{} {}", self.family, self.variant)
    }

    fn matches(&self, f: &Filters) -> bool {
        let has = |hay: &str, needle: &Option<String>| needle.as_ref().is_none_or(|n| hay.to_lowercase().contains(&n.to_lowercase()));
        let model_ok = f.model.as_ref().is_none_or(|m| {
            let m = m.to_lowercase();
            self.family.to_lowercase() == m
                || self.model().to_lowercase() == m
                || self.model_id.as_deref().is_some_and(|id| id.to_lowercase().contains(&m))
        });
        let machine_ok = f.machine.as_ref().is_none_or(|m| {
            self.machine.to_lowercase().contains(&m.to_lowercase()) || self.node.as_deref().is_some_and(|n| n.eq_ignore_ascii_case(m))
        });
        model_ok
            && machine_ok
            && has(&self.engine, &f.engine)
            && has(&self.stack, &f.stack)
            && f.pack.as_ref().is_none_or(|p| self.pack.eq_ignore_ascii_case(p))
            && f.series.as_ref().is_none_or(|s| self.run.starts_with(s.as_str()))
            && (!f.valid_only || !self.invalid)
            && (!f.complete_only || self.complete())
    }

    /// Agent hours: the stories' own agent seconds, summed.
    pub fn agent_hours(&self) -> Option<f64> {
        self.agent_seconds.map(|s| s / SECONDS_PER_HOUR)
    }

    pub fn effective_tok_s(&self) -> Option<f64> {
        match (self.out_tok, self.agent_seconds) {
            (Some(t), Some(s)) if s > 0.0 => Some(t as f64 / s),
            _ => None,
        }
    }
}

const RUNS_SQL: &str = "select r.id, r.pack, r.stack, r.family, r.variant, r.engine, r.machine, r.node, r.run, r.model_id, r.harness_release,
        r.state, r.started_at, r.ended_at, coalesce(r.invalid, 0), json_extract(r.run_json, '$.reasoning_effort'),
        (select count(*) from stories s where s.run_id = r.id),
        (select count(*) from stories s where s.run_id = r.id and s.status is null),
        (select sum(s.agent_seconds) from stories s where s.run_id = r.id),
        (select sum(s.out_tok) from stories s where s.run_id = r.id)
     from runs r";

pub fn all_runs(conn: &Connection) -> Result<Vec<RunRow>, Refusal> {
    let mut q = conn.prepare(&format!("{RUNS_SQL} order by r.started_at desc, r.id")).map_err(|e| sql::sql_error(&e))?;
    let rows = q
        .query_map([], |r| {
            Ok(RunRow {
                id: r.get(0)?,
                pack: r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                stack: r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                family: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                variant: r.get::<_, Option<String>>(4)?.unwrap_or_default(),
                engine: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
                machine: r.get::<_, Option<String>>(6)?.unwrap_or_default(),
                node: r.get(7)?,
                run: r.get::<_, Option<String>>(8)?.unwrap_or_default(),
                model_id: r.get(9)?,
                harness_release: r.get(10)?,
                state: r.get(11)?,
                started_at: r.get(12)?,
                ended_at: r.get(13)?,
                invalid: r.get::<_, i64>(14)? != 0,
                effort: r.get(15)?,
                stories: r.get(16)?,
                unscored: r.get(17)?,
                agent_seconds: r.get(18)?,
                out_tok: r.get(19)?,
            })
        })
        .and_then(|rows| rows.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(|e| sql::sql_error(&e))?;
    Ok(rows)
}

fn utc(t: Option<f64>) -> Value {
    t.map(|s| json!(bench_lake::annotations::utc_text(s as u64))).unwrap_or(Value::Null)
}

fn round(x: Option<f64>, decimals: i32) -> Value {
    let f = 10f64.powi(decimals);
    x.map(|v| json!((v * f).round() / f)).unwrap_or(Value::Null)
}

/// A figure to the whole unit: seconds, characters, tokens.
fn whole(x: Option<f64>) -> Value {
    x.map(|v| json!(v.round() as i64)).unwrap_or(Value::Null)
}

fn or_dash(v: &Value) -> String {
    match v {
        Value::Null => "—".into(),
        Value::String(s) => s.clone(),
        v => v.to_string(),
    }
}

/// A text table: a header row and rows, `|`-separated.
fn table(head: &[&str], rows: &[Vec<String>]) -> String {
    let mut out = format!("| {} |\n|{}|\n", head.join(" | "), head.iter().map(|_| "---").collect::<Vec<_>>().join("|"));
    for r in rows {
        out.push_str(&format!("| {} |\n", r.join(" | ")));
    }
    out
}

// ---- list_runs ----

pub fn list_runs(conn: &Connection, lake: Option<&LakePaths>, args: &Value) -> Result<Answer, Refusal> {
    let a = args_object(args)?;
    let mut names: Vec<&str> = FILTER_NAMES.to_vec();
    names.extend(["series", "limit"]);
    known(a, &names)?;
    let mut f = filters(a, false)?;
    f.series = opt_str(a, "series")?;
    let limit = opt_limit(a, LIST_DEFAULT, LIST_MAX)?;
    let all = all_runs(conn)?;
    let matched: Vec<&RunRow> = all.iter().filter(|r| r.matches(&f)).collect();
    let decided = lake.map(records::decisions);
    let mut problems = Vec::new();
    if let Some(Err(e)) = &decided {
        problems.push(e.clone());
    }
    let state = decided.as_ref().and_then(|d| d.as_ref().ok());
    let runs: Vec<Value> = matched
        .iter()
        .take(limit)
        .map(|r| {
            json!({
                "id": r.id, "series": series_stem(&r.run), "run": r.run, "pack": r.pack, "machine": r.machine, "node": r.node,
                "engine": r.engine, "model": r.model(), "model_id": r.model_id, "effort": r.effort, "harness_release": r.harness_release,
                "state": r.state, "complete": r.complete(), "started": utc(r.started_at), "ended": utc(r.ended_at),
                "invalid": r.invalid, "invalid_reason": state.and_then(|s| s.invalid(&r.id)).map(|d| d.reason.clone()),
            })
        })
        .collect();
    let rows: Vec<Vec<String>> = runs
        .iter()
        .map(|v| {
            ["run", "machine", "engine", "model", "effort", "state", "started"]
                .iter()
                .map(|k| or_dash(&v[*k]))
                .chain(std::iter::once(if v["invalid"] == true { format!("invalid: {}", or_dash(&v["invalid_reason"])) } else { String::new() }))
                .collect()
        })
        .collect();
    let mut text = format!("{} of {} matching runs (newest first).\n", runs.len(), matched.len());
    text.push_str(&table(&["run", "machine", "engine", "model", "effort", "state", "started", "invalid"], &rows));
    Ok(Answer {
        json: json!({ "matched": matched.len(), "shown": runs.len(), "runs": runs, "notes": [COMPLETE_NOTE], "problems": problems }),
        text,
    })
}

// ---- run_summary ----

/// A run named by its id, or by its run name or the end of its id when only one run has it.
pub fn find_run<'a>(all: &'a [RunRow], spec: &str) -> Result<&'a RunRow, Refusal> {
    if let Some(r) = all.iter().find(|r| r.id == spec) {
        return Ok(r);
    }
    let found: Vec<&RunRow> = all.iter().filter(|r| r.run == spec || r.id.ends_with(&format!("/{spec}"))).collect();
    match found.as_slice() {
        [one] => Ok(one),
        [] => Err(format!("no run {spec:?} in the warehouse (list_runs finds runs)")),
        many => Err(format!(
            "{spec:?} names {} runs; give the run id: {}",
            many.len(),
            many.iter().map(|r| r.id.as_str()).collect::<Vec<_>>().join(", ")
        )),
    }
}

/// Engine settings as run.json recorded them, each as its value (and where the harness read it).
fn engine_settings(run_json: &Value) -> Value {
    let Some(es) = run_json.get("engine_settings").and_then(Value::as_object) else {
        return json!("not recorded (run.json has no engine_settings)");
    };
    let mut out = Map::new();
    for (k, v) in es {
        let shown = match v {
            Value::Object(o) if o.contains_key("value") => json!({"value": o["value"], "source": o.get("source").cloned().unwrap_or(Value::Null)}),
            Value::Object(o) if k == "reasoning_effort" => {
                let pick = |side: &str| o.get(side).map(|s| s.get("value").cloned().unwrap_or_else(|| s.clone())).unwrap_or(Value::Null);
                json!({"requested": o.get("requested").cloned().unwrap_or(Value::Null), "engine": pick("engine"), "client": pick("client"),
                       "effective": pick("effective"), "matches_request": o.get("matches_request").cloned().unwrap_or(Value::Null)})
            }
            other => other.clone(),
        };
        out.insert(k.clone(), shown);
    }
    Value::Object(out)
}

pub fn run_summary(conn: &Connection, lake: Option<&LakePaths>, args: &Value) -> Result<Answer, Refusal> {
    let a = args_object(args)?;
    known(a, &["run"])?;
    let spec = opt_str(a, "run")?.ok_or("run is required")?;
    let all = all_runs(conn)?;
    let r = find_run(&all, &spec)?;
    let run_json: Value = conn
        .query_row("select run_json from runs where id = ?1", [&r.id], |x| x.get::<_, Option<String>>(0))
        .map_err(|e| sql::sql_error(&e))?
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or(Value::Null);
    let (recs, problems) = lake_records(lake, &r.id);
    let mut q = conn
        .prepare(
            "select s.story, s.title, s.status, s.passed, s.total, s.wall, s.agent_seconds, s.out_tok, s.not_comparable,
                (select count(*) from calls c where c.sk = s.sk), (select count(*) from compactions k where k.sk = s.sk)
             from stories s where s.run_id = ?1 order by s.story",
        )
        .map_err(|e| sql::sql_error(&e))?;
    let lines: BTreeMap<i64, &records::StoryLine> =
        recs.summary.iter().flat_map(|s| s.stories.iter()).map(|l| (l.story, l)).collect();
    let stories: Vec<Value> = q
        .query_map([&r.id], |x| {
            Ok((
                x.get::<_, i64>(0)?,
                x.get::<_, Option<String>>(1)?,
                x.get::<_, Option<String>>(2)?,
                x.get::<_, Option<i64>>(3)?,
                x.get::<_, Option<i64>>(4)?,
                x.get::<_, Option<f64>>(5)?,
                x.get::<_, Option<f64>>(6)?,
                x.get::<_, Option<i64>>(7)?,
                x.get::<_, Option<String>>(8)?,
                x.get::<_, i64>(9)?,
                x.get::<_, i64>(10)?,
            ))
        })
        .and_then(|rows| rows.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(|e| sql::sql_error(&e))?
        .into_iter()
        .map(|(story, title, status, passed, total, wall, agent_s, out_tok, nc, calls, compactions)| {
            let line = lines.get(&story);
            json!({
                "story": story, "title": title, "status": status,
                "accept": match (passed, total) { (Some(p), Some(t)) => json!(format!("{p}/{t}")), _ => Value::Null },
                "live_new_work": line.map(|l| l.new_work.clone()), "live_cumulative": line.map(|l| l.cumulative.clone()),
                "wall_s": whole(wall), "agent_s": whole(agent_s), "out_tok": out_tok, "calls": calls, "compactions": compactions,
                "not_comparable": nc,
            })
        })
        .collect();
    let scores = scores_json(&recs);
    let json = json!({
        "id": r.id, "series": series_stem(&r.run), "pack": r.pack, "stack": r.stack, "machine": r.machine, "node": r.node,
        "engine": r.engine, "model": r.model(), "model_id": r.model_id, "effort": r.effort, "harness_release": r.harness_release,
        "pack_version": run_json.get("pack_version"), "state": r.state, "complete": r.complete(),
        "started": utc(r.started_at), "ended": utc(r.ended_at),
        "invalid": r.invalid, "invalid_reason": recs.invalid_reason,
        "score_of_record": scores["score_of_record"], "live": scores["live"], "live_differs": scores["live_differs"],
        "rescores": recs.rescores, "lake_copy": recs.copy,
        "agent_hours": round(r.agent_hours(), HOURS_DECIMALS), "output_tokens": r.out_tok,
        "effective_tok_s": round(r.effective_tok_s(), RATE_DECIMALS),
        "engine_settings": engine_settings(&run_json),
        "gaps": run_json.pointer("/engine_settings/gaps").cloned().unwrap_or(Value::Null),
        "stories": stories,
        "notes": [EFFECTIVE_RATE_NOTE, FIGURES_NOTE, COMPLETE_NOTE],
        "problems": problems,
    });
    let mut text = format!(
        "{}\n{} on {} ({}), {}, effort {}, {}; {}{}\n",
        r.id,
        r.model(),
        r.machine,
        r.node.as_deref().unwrap_or("—"),
        r.engine,
        r.effort.as_deref().unwrap_or("—"),
        r.harness_release.as_deref().unwrap_or("—"),
        r.state.as_deref().unwrap_or("—"),
        if r.invalid { format!(", INVALID: {}", json["invalid_reason"].as_str().unwrap_or("reason not read")) } else { String::new() }
    );
    text.push_str(&scores_text(&scores));
    text.push_str(&format!(
        "Agent hours {}, output tokens {}, effective tok/s {} (output tokens / agent seconds).\n",
        or_dash(&json["agent_hours"]),
        or_dash(&json!(r.out_tok)),
        or_dash(&json["effective_tok_s"])
    ));
    let rows: Vec<Vec<String>> = stories
        .iter()
        .map(|s| ["story", "status", "live_new_work", "live_cumulative", "accept", "wall_s", "calls", "compactions"].iter().map(|k| or_dash(&s[*k])).collect())
        .collect();
    text.push_str("Per story (new work and cumulative: the live summary's table; accept: the story's own record):\n");
    text.push_str(&table(&["story", "status", "live new work", "live cumulative", "accept", "wall s", "calls", "compactions"], &rows));
    Ok(Answer { json, text })
}

/// The score of record and the live figure of one run, labelled, and whether they differ.
fn scores_json(recs: &RunRecords) -> Value {
    let live = recs.summary.as_ref().and_then(|s| s.headline.clone());
    let rec = recs.record.as_ref();
    json!({
        "score_of_record": rec.map(|x| json!({
            "basis": "final re-score", "cumulative": x.cumulative.text(), "cumulative_pct": round(x.cumulative.pct(), PCT_DECIMALS),
            "version": x.version, "last_story": x.last_story,
            "rescore": x.rescore, "finalize_score": x.finalize_score, "owner_decision": x.owner_decision, "source": x.source,
        })),
        "live": live.as_ref().map(|h| json!({
            "basis": "live (summary.md, as the run printed it)", "new_work": h.new_work.text(), "regressions": h.regressions,
            "repairs": h.repairs, "cumulative": h.cumulative.text(), "cumulative_pct": round(h.cumulative.pct(), PCT_DECIMALS),
        })),
        "live_differs": match (rec, &live) { (Some(x), Some(h)) => json!(x.cumulative != h.cumulative), _ => Value::Null },
    })
}

/// The two figures in words, the score of record first.
fn scores_text(s: &Value) -> String {
    let mut out = String::new();
    let rec = &s["score_of_record"];
    if rec.is_null() {
        out.push_str("Score of record: none (no final re-score in the lake).\n");
    } else {
        out.push_str(&format!(
            "Score of record (final re-score, {}, after story {}): cumulative {} ({} %).\n",
            or_dash(&rec["version"]),
            or_dash(&rec["last_story"]),
            or_dash(&rec["cumulative"]),
            or_dash(&rec["cumulative_pct"])
        ));
        if let Some(d) = rec["owner_decision"].as_str() {
            out.push_str(&format!("Owner decision: {d}.\n"));
        }
    }
    let live = &s["live"];
    if live.is_null() {
        out.push_str("Live (summary.md): no new-work/cumulative line.\n");
    } else {
        out.push_str(&format!(
            "Live (summary.md, as the run printed it): new work {}, regressions {}, repairs {}, cumulative {}{}.\n",
            or_dash(&live["new_work"]),
            or_dash(&live["regressions"]),
            or_dash(&live["repairs"]),
            or_dash(&live["cumulative"]),
            if s["live_differs"] == true { " (differs from the score of record)" } else { "" }
        ));
    }
    out
}

fn lake_records(lake: Option<&LakePaths>, id: &str) -> (RunRecords, Vec<String>) {
    match lake {
        None => (RunRecords::default(), vec!["no lake configured: summary figures cannot be read".into()]),
        Some(l) => {
            let mut problems = Vec::new();
            let decided = records::decisions(l).map_err(|e| problems.push(e)).ok();
            let recs = records::read_run(l, id, decided.as_ref());
            problems.extend(recs.problems.iter().cloned());
            (recs, problems)
        }
    }
}

// ---- series ----

/// A run name's series stem: the name without a trailing `-r<N>`.
pub fn series_stem(run: &str) -> String {
    match run.rfind(REPEAT_MARK) {
        Some(i) if run.len() > i + REPEAT_MARK.len() && run[i + REPEAT_MARK.len()..].bytes().all(|b| b.is_ascii_digit()) => run[..i].to_string(),
        _ => run.to_string(),
    }
}

/// One series group's figures: per run, then medians and ranges.
struct Group {
    pack: String,
    stack: String,
    stem: String,
    rows: Vec<Value>,
    excluded: Vec<Value>,
}

fn median(mut xs: Vec<f64>) -> Option<f64> {
    if xs.is_empty() {
        return None;
    }
    xs.sort_by(|a, b| a.total_cmp(b));
    let n = xs.len();
    Some(if n % 2 == 1 { xs[n / 2] } else { (xs[n / 2 - 1] + xs[n / 2]) / 2.0 })
}

fn stats(g: &Group) -> Value {
    let col = |k: &str| g.rows.iter().filter_map(|r| r[k].as_f64()).collect::<Vec<f64>>();
    let range = |xs: &[f64]| if xs.is_empty() { Value::Null } else { json!([xs.iter().cloned().fold(f64::INFINITY, f64::min), xs.iter().cloned().fold(f64::NEG_INFINITY, f64::max)]) };
    let (rec, live) = (col("cumulative_pct"), col("live_cumulative_pct"));
    json!({
        "runs": g.rows.len(),
        "with_score_of_record": rec.len(),
        "without_score_of_record": g.rows.len() - rec.len(),
        "median_cumulative_pct": round(median(rec.clone()), PCT_DECIMALS),
        "range_cumulative_pct": range(&rec),
        "median_live_cumulative_pct": round(median(live.clone()), PCT_DECIMALS),
        "range_live_cumulative_pct": range(&live),
        "median_agent_hours": round(median(col("agent_hours")), HOURS_DECIMALS),
        "median_effective_tok_s": round(median(col("effective_tok_s")), RATE_DECIMALS),
        "basis": "median_cumulative_pct and its range: scores of record (final re-scores) only; median_live_cumulative_pct: the live summary lines, labelled",
    })
}

fn series_groups(conn: &Connection, lake: Option<&LakePaths>, spec: &str, f: &Filters, problems: &mut Vec<String>) -> Result<Vec<Group>, Refusal> {
    let (stack_part, stem) = match spec.split_once('@') {
        Some((s, stem)) => (Some(s.trim().to_string()), stem.trim().to_string()),
        None => (None, spec.trim().to_string()),
    };
    if stem.is_empty() {
        return Err("a series needs a stem".into());
    }
    let all = all_runs(conn)?;
    let base = Filters { valid_only: false, complete_only: false, stack: stack_part.or(f.stack.clone()), ..f.clone() };
    let decided = lake.and_then(|l| records::decisions(l).map_err(|e| problems.push(e)).ok());
    let mut groups: BTreeMap<(String, String), Group> = BTreeMap::new();
    let mut in_series: Vec<&RunRow> = all.iter().filter(|r| series_stem(&r.run) == stem && r.matches(&base)).collect();
    in_series.sort_by(|a, b| a.run.cmp(&b.run).then(a.id.cmp(&b.id)));
    for r in in_series {
        let g = groups.entry((r.pack.clone(), r.stack.clone())).or_insert_with(|| Group {
            pack: r.pack.clone(),
            stack: r.stack.clone(),
            stem: stem.clone(),
            rows: Vec::new(),
            excluded: Vec::new(),
        });
        let recs = match lake {
            Some(l) => records::read_run(l, &r.id, decided.as_ref()),
            None => RunRecords::default(),
        };
        let mut why = Vec::new();
        if f.valid_only && r.invalid {
            why.push(format!("invalid: {}", recs.invalid_reason.clone().unwrap_or_else(|| "reason not read".into())));
        }
        if f.complete_only && !r.complete() {
            why.push(format!("not complete (state {}, {} of {} stories unscored)", r.state.as_deref().unwrap_or("none"), r.unscored, r.stories));
        }
        if !why.is_empty() {
            g.excluded.push(json!({"run": r.run, "id": r.id, "why": why.join("; ")}));
            continue;
        }
        let h = recs.summary.as_ref().and_then(|s| s.headline.clone());
        let rec = recs.record.as_ref();
        let mut row = json!({
            "run": r.run, "id": r.id, "node": r.node, "harness_release": r.harness_release, "state": r.state, "invalid": r.invalid,
            "cumulative": rec.map(|x| x.cumulative.text()), "cumulative_pct": round(rec.and_then(|x| x.cumulative.pct()), PCT_DECIMALS),
            "record_version": rec.map(|x| x.version.clone()),
            "owner_decision": rec.and_then(|x| x.owner_decision.clone()),
            "live_new_work": h.as_ref().map(|h| h.new_work.text()), "live_cumulative": h.as_ref().map(|h| h.cumulative.text()),
            "live_cumulative_pct": round(h.as_ref().and_then(|h| h.cumulative.pct()), PCT_DECIMALS),
            "live_differs": match (rec, &h) { (Some(x), Some(h)) => json!(x.cumulative != h.cumulative), _ => Value::Null },
            "agent_hours": round(r.agent_hours(), HOURS_DECIMALS), "output_tokens": r.out_tok,
            "effective_tok_s": round(r.effective_tok_s(), RATE_DECIMALS),
        });
        let mut notes = Vec::new();
        if rec.is_none() {
            notes.push("no score of record (no final re-score in the lake): left out of the record median".to_string());
        }
        if h.is_none() {
            notes.push("no live summary line".to_string());
        }
        notes.extend(recs.problems.iter().cloned());
        if !notes.is_empty() {
            row["note"] = json!(notes.join("; "));
        }
        g.rows.push(row);
    }
    if groups.is_empty() {
        return Err(format!("no runs in series {spec:?} (with the filters given)"));
    }
    Ok(groups.into_values().collect())
}

fn group_json(g: &Group) -> Value {
    json!({"series": g.stem, "pack": g.pack, "stack": g.stack, "stats": stats(g), "runs": g.rows, "excluded": g.excluded})
}

fn stats_row(g: &Group) -> Vec<String> {
    let s = stats(g);
    let range = |k: &str| match s[k].as_array() {
        Some(a) => format!("{}–{}", a[0], a[1]),
        None => "—".into(),
    };
    vec![
        g.stem.clone(),
        g.stack.clone(),
        format!("{} ({} with record)", s["runs"], s["with_score_of_record"]),
        or_dash(&s["median_cumulative_pct"]),
        range("range_cumulative_pct"),
        or_dash(&s["median_live_cumulative_pct"]),
        or_dash(&s["median_agent_hours"]),
        or_dash(&s["median_effective_tok_s"]),
        format!("{}", g.excluded.len()),
    ]
}

const STATS_HEAD: [&str; 9] = ["series", "stack", "runs", "median cum % (record)", "range cum % (record)", "median cum % (live)", "median agent h", "median eff tok/s", "excluded"];

/// A comparison is on one basis: say so when a group has runs without a score of record.
fn basis_warning(groups: &[Group]) -> Option<String> {
    let short: Vec<String> = groups
        .iter()
        .filter(|g| g.rows.iter().any(|r| r["cumulative_pct"].is_null()))
        .map(|g| format!("{} ({})", g.stem, g.stack))
        .collect();
    (!short.is_empty()).then(|| format!("Not every run has a score of record in: {}. Their record medians count only the runs that do; the live column is not a substitute.", short.join(", ")))
}

fn series_args(a: &Map<String, Value>) -> Result<Filters, Refusal> {
    let mut names: Vec<&str> = FILTER_NAMES.to_vec();
    names.push("series");
    known(a, &names)?;
    filters(a, true)
}

fn defaults_note(f: &Filters) -> String {
    format!(
        "runs counted: {}{}",
        if f.valid_only { "valid" } else { "valid and invalid" },
        if f.complete_only { ", complete" } else { ", complete or not" }
    )
}

pub fn series_summary(conn: &Connection, lake: Option<&LakePaths>, args: &Value) -> Result<Answer, Refusal> {
    let a = args_object(args)?;
    let f = series_args(a)?;
    let spec = opt_str(a, "series")?.ok_or("series is required")?;
    let mut problems = Vec::new();
    let groups = series_groups(conn, lake, &spec, &f, &mut problems)?;
    let mut text = String::new();
    for g in &groups {
        text.push_str(&format!("Series {} — {} ({}); {}.\n", g.stem, g.stack, g.pack, defaults_note(&f)));
        let rows: Vec<Vec<String>> = g
            .rows
            .iter()
            .map(|r| ["run", "cumulative", "live_cumulative", "live_new_work", "agent_hours", "effective_tok_s", "harness_release"].iter().map(|k| or_dash(&r[*k])).collect())
            .collect();
        text.push_str(&table(&["run", "cum (record)", "cum (live)", "new work (live)", "agent h", "eff tok/s", "harness"], &rows));
        for r in &g.rows {
            if let Some(d) = r["owner_decision"].as_str() {
                text.push_str(&format!("owner decision on {}: {d}\n", or_dash(&r["run"])));
            }
        }
        text.push_str(&table(&STATS_HEAD, &[stats_row(g)]));
        for x in &g.excluded {
            text.push_str(&format!("excluded {}: {}\n", or_dash(&x["run"]), or_dash(&x["why"])));
        }
    }
    let warning = basis_warning(&groups);
    if let Some(w) = &warning {
        text.push_str(&format!("{w}\n"));
    }
    if groups.len() > 1 {
        text.push_str(&format!("The stem is shared by {} stacks; give \"<stack part>@<stem>\" or a stack filter for one.\n", groups.len()));
    }
    Ok(Answer {
        json: json!({"groups": groups.iter().map(group_json).collect::<Vec<_>>(), "counted": defaults_note(&f), "basis_warning": warning,
                     "notes": [FIGURES_NOTE, EFFECTIVE_RATE_NOTE, COMPLETE_NOTE, "medians of an even count are the mean of the middle two"],
                     "problems": problems}),
        text,
    })
}

pub fn compare_series(conn: &Connection, lake: Option<&LakePaths>, args: &Value) -> Result<Answer, Refusal> {
    let a = args_object(args)?;
    let f = series_args(a)?;
    let specs: Vec<String> = match a.get("series") {
        Some(Value::Array(xs)) => xs.iter().map(|x| x.as_str().map(String::from).ok_or("series is a list of strings")).collect::<Result<_, _>>()?,
        _ => return Err("series is a list of two or more stems".into()),
    };
    if specs.len() < 2 {
        return Err("compare_series needs two or more series".into());
    }
    let mut problems = Vec::new();
    let mut all = Vec::new();
    for s in &specs {
        all.extend(series_groups(conn, lake, s, &f, &mut problems)?);
    }
    problems.sort();
    problems.dedup();
    let rows: Vec<Vec<String>> = all.iter().map(stats_row).collect();
    let mut text = format!("{} series groups; {}; cumulative on the score of record (final re-score), live beside it.\n", all.len(), defaults_note(&f));
    text.push_str(&table(&STATS_HEAD, &rows));
    let warning = basis_warning(&all);
    if let Some(w) = &warning {
        text.push_str(&format!("{w}\n"));
    }
    Ok(Answer {
        json: json!({"groups": all.iter().map(group_json).collect::<Vec<_>>(), "counted": defaults_note(&f), "basis_warning": warning,
                     "notes": [FIGURES_NOTE, EFFECTIVE_RATE_NOTE, COMPLETE_NOTE], "problems": problems}),
        text,
    })
}

// ---- SQL ----

pub fn query_sql(conn: &Connection, analytics: Option<&Path>, args: &Value) -> Result<Answer, Refusal> {
    let a = args_object(args)?;
    known(a, &["sql", "database", "limit"])?;
    let text_sql = opt_str(a, "sql")?.ok_or("sql is required")?;
    let cap = opt_limit(a, sql::ROWS_DEFAULT, sql::ROWS_MAX)?;
    let (db, _) = database(a, conn, analytics)?;
    let got = sql::run_select(db.conn(), &text_sql, cap)?;
    let shown: Vec<Vec<String>> = got.rows.iter().map(|r| r.iter().map(|c| or_dash(c).replace('\n', " ").replace('|', "\\|")).collect()).collect();
    let heads: Vec<&str> = got.columns.iter().map(String::as_str).collect();
    let mut text = format!("{} rows{}.\n", got.rows.len(), if got.truncated { format!(", cut at the cap of {cap}") } else { String::new() });
    text.push_str(&table(&heads, &shown));
    Ok(Answer {
        json: json!({"columns": got.columns, "rows": got.rows, "row_count": got.rows.len(), "truncated": got.truncated}),
        text,
    })
}

/// Notes on the columns most questions need, beside describe_schema's list.
const SCHEMA_NOTES: [&str; 8] = [
    "runs: one row per run; id is the run directory; run is its name (<series stem>-r<N>); machine is the hardware class, node the dbench node; invalid = 1 when the operator marked it invalid; run_json is run.json verbatim (json_extract(run_json, '$.reasoning_effort'), '$.engine_settings').",
    "stories: one row per story run (sk); passed/total are that story's accept record: cumulative held-out tests at that point; agent_seconds, out_tok per story; not_comparable is the operator's reason when set.",
    "Neither table holds a run's summary line (new work, cumulative): run_summary and series_summary read it from the run's summary.md.",
    "calls, tools, msgs, compactions: per story (sk); calls.out_tok per model call; tools.name, tools.error per tool call.",
    "requests: one row per engine request (run_id, sk, call_idx), with prefill and decode timing where the engine logs it.",
    "conditions: the harness's 30 s machine readings while a story ran.",
    "events: the time-ordered stream the conversation API pages over (large: filter by sk).",
    "Times are epoch seconds (real) unless the column says _ms.",
];

/// Notes on the analytics tables, beside describe_schema's list for database "analytics".
const ANALYTICS_SCHEMA_NOTES: [&str; 6] = [
    "analytics_story: one row per story run analysed (rel = <run dir>/stories/NN; run_id = the warehouse's runs.id); n_calls, think_chars; think_complete = 1 when the thinking text the warehouse holds equals the harness's own count. Reference (cloud) runs are never analysed.",
    "call_context: one row per model call (rel, idx): where it sits (frac, t_s), its tokens (in_tok, cache_tok, out_tok: the whole reply, thinking included), stop (the client's stop reason; 'length' = cut at the reply-token limit), compactions_before, what the previous tools did.",
    "think_text: one row per call that thought (rel, idx): chars, words, lines, repetition (repeat5, max_line_repeat), hedges (n_wait, n_hmm, n_actually, n_but_wait, …), overlap with the prompt and the previous thinking.",
    "theme, theme_story, theme_share: the themes of thinking, written by the insights scripts (version, theme id), chars per theme per story run.",
    "No table holds thinking tokens per call: thinking is measured in characters; out_tok is the whole reply.",
    "Join to the warehouse by run_id (runs.id) or rel (stories.rel); the two files cannot be joined in one query here (ATTACH is refused).",
];

pub fn describe_schema(conn: &Connection, analytics: Option<&Path>, args: &Value) -> Result<Answer, Refusal> {
    let a = args_object(args)?;
    known(a, &["database"])?;
    let (db, which) = database(a, conn, analytics)?;
    let notes: &[&str] = if which == DB_ANALYTICS { &ANALYTICS_SCHEMA_NOTES } else { &SCHEMA_NOTES };
    let tables = sql::schema(db.conn())?;
    let mut text = String::new();
    for (name, kind, cols) in &tables {
        text.push_str(&format!("{name}{}: {}\n", if kind == "view" { " (view)" } else { "" }, cols.iter().map(|(c, _)| c.as_str()).collect::<Vec<_>>().join(", ")));
    }
    text.push('\n');
    for n in notes {
        text.push_str(&format!("- {n}\n"));
    }
    Ok(Answer {
        json: json!({
            "tables": tables.iter().map(|(name, kind, cols)| json!({"name": name, "kind": kind,
                "columns": cols.iter().map(|(c, t)| json!({"name": c, "type": t})).collect::<Vec<_>>()})).collect::<Vec<_>>(),
            "database": which,
            "notes": notes,
        }),
        text,
    })
}

/// Run a tool by name on an open read-only connection to the warehouse. `analytics` is where the analytics file is
/// (beside the warehouse); a tool that reads it opens it read-only for the call.
pub fn call(conn: &Connection, analytics: Option<&Path>, lake: Option<&LakePaths>, name: &str, args: &Value) -> Option<Result<Answer, Refusal>> {
    Some(match name {
        "list_runs" => list_runs(conn, lake, args),
        "run_summary" => run_summary(conn, lake, args),
        "series_summary" => series_summary(conn, lake, args),
        "compare_series" => compare_series(conn, lake, args),
        "thinking_summary" => thinking_summary(conn, analytics, args),
        "query_sql" => query_sql(conn, analytics, args),
        "describe_schema" => describe_schema(conn, analytics, args),
        _ => return None,
    })
}

// ---- thinking ----

pub const THINKING_NOTE: &str = "Thinking is measured in characters (analytics think_text.chars): no thinking-token count per reply is recorded. out_tok per reply is the whole reply (thinking, text and tool arguments). A reply cut at the reply-token limit has stop = 'length'; a separate thinking budget, where an engine has one, is not recorded";
/// The upper quantile reported beside the median.
const P90: f64 = 0.9;
const SHARE_DECIMALS: i32 = 3;
const STOP_LENGTH: &str = "length";
const STOP_ERROR: &str = "error";

/// One model call as the thinking figures need it.
struct Reply {
    think_chars: f64,
    out_tok: Option<f64>,
    stop: Option<String>,
}

/// What analytics.db (and the warehouse's compactions) hold for a set of runs.
#[derive(Default)]
struct Thought {
    stories: i64,
    complete: i64,
    profiled: i64,
    compactions: i64,
    replies: Vec<Reply>,
}

impl Thought {
    fn add(&mut self, o: Thought) {
        self.stories += o.stories;
        self.complete += o.complete;
        self.profiled += o.profiled;
        self.compactions += o.compactions;
        self.replies.extend(o.replies);
    }
}

/// The nearest-rank quantile: the smallest value with at least `q` of the values at or below it.
fn quantile(mut xs: Vec<f64>, q: f64) -> Option<f64> {
    if xs.is_empty() {
        return None;
    }
    xs.sort_by(|a, b| a.total_cmp(b));
    let rank = (q * xs.len() as f64).ceil() as usize;
    Some(xs[rank.clamp(1, xs.len()) - 1])
}

fn med_p90(xs: Vec<f64>) -> Value {
    json!({"median": whole(median(xs.clone())), "p90": whole(quantile(xs, P90))})
}

fn read_thought(an: &Connection, wh: &Connection, run_id: &str) -> Result<Thought, Refusal> {
    let (stories, complete, profiled): (i64, i64, i64) = an
        .query_row(
            "select count(*), coalesce(sum(think_complete = 1), 0), coalesce(sum(think_complete is not null), 0) from analytics_story where run_id = ?1",
            [run_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(|e| sql::sql_error(&e))?;
    let mut q = an
        .prepare(
            "select coalesce(t.chars, 0), c.out_tok, c.stop from call_context c join analytics_story s on s.rel = c.rel
             left join think_text t on t.rel = c.rel and t.idx = c.idx where s.run_id = ?1 order by c.rel, c.idx",
        )
        .map_err(|e| sql::sql_error(&e))?;
    let replies = q
        .query_map([run_id], |r| Ok(Reply { think_chars: r.get::<_, i64>(0)? as f64, out_tok: r.get::<_, Option<i64>>(1)?.map(|x| x as f64), stop: r.get(2)? }))
        .and_then(|rows| rows.collect::<rusqlite::Result<Vec<_>>>())
        .map_err(|e| sql::sql_error(&e))?;
    let compactions: i64 = wh
        .query_row("select count(*) from compactions where sk in (select sk from stories where run_id = ?1)", [run_id], |r| r.get(0))
        .map_err(|e| sql::sql_error(&e))?;
    Ok(Thought { stories, complete, profiled, compactions, replies })
}

fn thought_json(t: &Thought) -> Value {
    let n = t.replies.len();
    let thinking: Vec<f64> = t.replies.iter().map(|r| r.think_chars).filter(|c| *c > 0.0).collect();
    let cut = t.replies.iter().filter(|r| r.stop.as_deref() == Some(STOP_LENGTH)).count();
    let errors = t.replies.iter().filter(|r| r.stop.as_deref() == Some(STOP_ERROR)).count();
    json!({
        "stories_analysed": t.stories,
        "replies": n,
        "think_chars_per_reply": med_p90(t.replies.iter().map(|r| r.think_chars).collect()),
        "replies_thinking": thinking.len(),
        "think_chars_per_thinking_reply": med_p90(thinking),
        "out_tok_per_reply": med_p90(t.replies.iter().filter_map(|r| r.out_tok).collect()),
        "cut_at_length": cut,
        "cut_at_length_share": round((n > 0).then(|| cut as f64 / n as f64), SHARE_DECIMALS),
        "replies_ending_in_error": errors,
        "compactions": t.compactions,
        "thinking_text_complete": format!("{} of {} stories", t.complete, t.profiled),
    })
}

fn thought_row(label: &str, j: &Value) -> Vec<String> {
    let mp = |k: &str| format!("{} / {}", or_dash(&j[k]["median"]), or_dash(&j[k]["p90"]));
    vec![
        label.to_string(),
        or_dash(&j["stories_analysed"]),
        or_dash(&j["replies"]),
        mp("think_chars_per_reply"),
        or_dash(&j["replies_thinking"]),
        mp("think_chars_per_thinking_reply"),
        mp("out_tok_per_reply"),
        format!("{} ({})", or_dash(&j["cut_at_length"]), or_dash(&j["cut_at_length_share"])),
        or_dash(&j["compactions"]),
    ]
}

const THOUGHT_HEAD: [&str; 9] = ["run", "stories", "replies", "think chars/reply med / p90", "thinking replies", "chars/thinking reply med / p90", "out tok/reply med / p90", "cut at length (share)", "compactions"];

pub fn thinking_summary(conn: &Connection, analytics: Option<&Path>, args: &Value) -> Result<Answer, Refusal> {
    let a = args_object(args)?;
    known(a, &["run", "series", "stack", "valid_only"])?;
    let (run, series, stack) = (opt_str(a, "run")?, opt_str(a, "series")?, opt_str(a, "stack")?);
    let valid_only = opt_bool(a, "valid_only", true)?;
    let all = all_runs(conn)?;
    let chosen: Vec<&RunRow> = match (&run, &series) {
        (Some(r), None) => vec![find_run(&all, r)?],
        (None, Some(s)) => all
            .iter()
            .filter(|r| series_stem(&r.run) == *s && stack.as_ref().is_none_or(|p| r.stack.to_lowercase().contains(&p.to_lowercase())))
            .collect(),
        _ => return Err("give run or series (one of them)".into()),
    };
    if chosen.is_empty() {
        return Err(format!("no runs of series {:?}{}", series.unwrap_or_default(), if stack.is_some() { " on that stack" } else { "" }));
    }
    let an = open_analytics(analytics)?;
    // A named run is always answered (its invalid mark shown); a series leaves invalid runs out unless asked.
    let mut excluded = Vec::new();
    let mut groups: BTreeMap<(String, String), (Vec<Value>, Thought)> = BTreeMap::new();
    let mut text_rows = Vec::new();
    for r in &chosen {
        if series.is_some() && valid_only && r.invalid {
            excluded.push(json!({"run": r.run, "stack": r.stack, "why": "marked invalid (valid_only: false counts it)"}));
            continue;
        }
        let t = read_thought(&an, conn, &r.id)?;
        let mut j = thought_json(&t);
        j["run"] = json!(r.run);
        j["id"] = json!(r.id);
        j["invalid"] = json!(r.invalid);
        if t.stories == 0 {
            j["note"] = json!(if r.stack.starts_with(crate::analytics::REFERENCE_STACK_PREFIX) {
                "a reference (cloud) run: never analysed"
            } else {
                "not in the analytics yet: the collector analyses a run after it ingests it"
            });
        }
        text_rows.push(thought_row(&format!("{}{}", r.run, if r.invalid { " (invalid)" } else { "" }), &j));
        let g = groups.entry((r.pack.clone(), r.stack.clone())).or_default();
        g.0.push(j);
        g.1.add(t);
    }
    let group_json: Vec<Value> = groups
        .iter()
        .map(|((pack, stack), (runs, t))| {
            let mut pooled = thought_json(t);
            pooled["runs"] = json!(runs.len());
            json!({"pack": pack, "stack": stack, "pooled": pooled, "runs": runs})
        })
        .collect();
    let mut text = format!("Thinking per reply, {} run{}; figures in characters. {THINKING_NOTE}.\n", text_rows.len(), if text_rows.len() == 1 { "" } else { "s" });
    text.push_str(&table(&THOUGHT_HEAD, &text_rows));
    if series.is_some() {
        let pooled: Vec<Vec<String>> = group_json.iter().map(|g| thought_row(&format!("all of {}", g["stack"].as_str().unwrap_or("")), &g["pooled"])).collect();
        text.push_str(&format!("\nPooled per stack (every reply of its runs):\n{}", table(&THOUGHT_HEAD, &pooled)));
    }
    for x in &excluded {
        text.push_str(&format!("excluded {}: {}\n", or_dash(&x["run"]), or_dash(&x["why"])));
    }
    Ok(Answer { json: json!({"groups": group_json, "excluded": excluded, "notes": [THINKING_NOTE]}), text })
}

#[cfg(test)]
mod tests {
    use super::records::Fraction;
    use super::*;

    #[test]
    fn a_series_stem_drops_only_a_trailing_repeat_number() {
        assert_eq!(series_stem("v2-q4f031think12k-r5"), "v2-q4f031think12k");
        assert_eq!(series_stem("v2-r12"), "v2");
        assert_eq!(series_stem("strata-s2on-r1"), "strata-s2on");
        assert_eq!(series_stem("v2-rerun"), "v2-rerun");
        assert_eq!(series_stem("run-1"), "run-1");
        assert_eq!(series_stem("x-r"), "x-r");
    }

    #[test]
    fn the_median_of_an_even_count_is_the_mean_of_the_middle_two() {
        assert_eq!(median(vec![3.0, 1.0, 2.0]), Some(2.0));
        assert_eq!(median(vec![4.0, 1.0, 2.0, 3.0]), Some(2.5));
        assert_eq!(median(vec![]), None);
    }

    #[test]
    fn the_p90_is_the_nearest_rank() {
        let xs: Vec<f64> = (1..=10).map(f64::from).collect();
        assert_eq!(quantile(xs.clone(), P90), Some(9.0));
        assert_eq!(quantile(vec![5.0], P90), Some(5.0));
        assert_eq!(quantile((1..=9).map(f64::from).collect(), P90), Some(9.0));
        assert_eq!(quantile(vec![], P90), None);
    }

    #[test]
    fn a_fraction_gives_its_percentage() {
        assert_eq!(Fraction { passed: 70, total: 75 }.pct().map(|p| (p * 10.0).round() / 10.0), Some(93.3));
        assert_eq!(Fraction { passed: 0, total: 0 }.pct(), None);
    }
}
