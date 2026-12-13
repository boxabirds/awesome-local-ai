//! The collector's read-only MCP endpoint: each tool against a small warehouse and lake built the way the ingest
//! builds them (Db::open, upsert_run, upsert_story, apply_decisions; an annotation store; run folders in the lake),
//! the read-only guard against a real connection, and one end-to-end test with the real `dbench-collector` serving
//! `/mcp` over HTTP.

use bench_lake::annotations::{Kind, Op, Request, Store};
use dbench::ingest::{self, db::Db};
use dbench::mcp::records::LakePaths;
use dbench::mcp::{sql, tools};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, Instant};

static COUNTER: AtomicU32 = AtomicU32::new(0);

const NODE: &str = "box1";
const STACK_A: &str = "kat/1/tiny/linux/box/fast-pi";
const STACK_B: &str = "kat/1/tiny/linux/other/slow-pi";
const SERIES: &str = "v2-s1";
const OTHER_SERIES: &str = "v2-s2";
const INVALID_REASON: &str = "engine crashed in story 2";
const RESCORE_VERSION: &str = "kat-v2";
/// Seconds of agent time per story, and output tokens per story, in the fixture.
const AGENT_S: f64 = 1800.0;
const OUT_TOK: i64 = 90_000;
const STARTED: &str = "2026-12-11T16:05:40Z";
const OWNER_NOTE: &str = "its score of record is the final re-score, by the owner's decision for this run";

fn run_id(stack: &str, run: &str) -> String {
    format!("combinations/{stack}/benchmarks/vidi/{run}")
}

fn summary_md(new_work: &str, cumulative: &str) -> String {
    format!(
        "# Vidi run\n\n## Per story\n\n| Story | New work | Regressions | Repairs | Cumulative |\n|---|---|---|---|---|\n| 1 | 6/6 | 0 | 0 | 6/6 |\n| 2 | {new_work} | 0 | 0 | {cumulative} |\n\n**New work** {new_work}, **regressions** 0, **repairs** 0, **cumulative** {cumulative}.\n"
    )
}

struct Fixture {
    root: PathBuf,
    db: PathBuf,
    lake: LakePaths,
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.root);
    }
}

/// One run: its warehouse rows, and its folder in the lake with a summary (when `summary` is given).
#[allow(clippy::too_many_arguments)]
fn add_run(db: &mut Db, lake: &LakePaths, stack: &str, run: &str, state: &str, statuses: &[Option<&str>], summary: Option<(&str, &str)>, record: Option<&str>) -> String {
    let id = run_id(stack, run);
    let parts = ingest::run_parts(&id).unwrap();
    let run_json = json!({"model_id": "kat-1-tiny", "harness_release": "harness-v2026.12.12.1", "pack_version": RESCORE_VERSION,
        "started_at": STARTED, "reasoning_effort": "low",
        "engine_settings": {"engine": "fast", "context_size": {"value": "unknown", "source": "unknown", "evidence": "no command line"},
            "kv_cache_type": {"value": "q8_0", "source": "command line", "evidence": "--cache-type-k q8_0"},
            "reasoning_effort": {"requested": "low", "engine": {"value": "unknown", "source": "unknown"}, "client": {"value": "not set"}, "effective": {"value": "unknown"}, "matches_request": null},
            "gaps": ["context: not on the engine's command line"]}});
    let status_json = json!({"state": state, "at": "2026-12-11T22:04:43Z"});
    db.upsert_run(&id, &parts, &run_json, &status_json, Some(NODE), 0.0).unwrap();
    for (i, st) in statuses.iter().enumerate() {
        let story = i as i64 + 1;
        let rel = format!("{id}/stories/{story:02}");
        let rec = json!({"status": st, "title": format!("Story {story}"), "accept": {"passed": story * 3, "total": story * 4},
            "time_split": {"wall_s": AGENT_S + 1.0}, "agent": {"seconds": AGENT_S, "tokens": {"output": OUT_TOK}}});
        let sk = db.upsert_story(&rel, &id, story, &parts, &rec, &ingest::events::Rows::default(), "fixture").unwrap();
        for idx in 0..(3 * story) {
            db.conn.execute("insert into calls(sk, idx, think, text, n_tools, sub, think_flags, text_flags, think_full, text_full) values (?1, ?2, 0, 0, 0, 0, '', '', '', '')", rusqlite::params![sk, idx]).unwrap();
        }
        db.conn.execute("insert into compactions(sk, start, end, reason, summary_chars, summary) values (?1, 0, 1, 'full', 10, 's')", [sk]).unwrap();
    }
    let dir = lake.store.join(NODE).join(&id);
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("run.json"), run_json.to_string()).unwrap();
    if let Some((nw, cum)) = summary {
        std::fs::write(dir.join("summary.md"), summary_md(nw, cum)).unwrap();
    }
    if let Some(cum) = record {
        let mut fin = json!({"version": RESCORE_VERSION, "rescore": "done", "score": cum});
        if run.ends_with("-r1") && stack == STACK_A && run.starts_with(SERIES) {
            fin["built_under"] = json!({"note": OWNER_NOTE});
        }
        std::fs::write(dir.join("finalize.json"), fin.to_string()).unwrap();
        let rs = dir.join("rescore").join(RESCORE_VERSION);
        for (story, acc) in [("01", "6/6"), ("02", cum)] {
            let sd = rs.join("stories").join(story);
            std::fs::create_dir_all(&sd).unwrap();
            let (p, t) = acc.split_once('/').unwrap();
            std::fs::write(sd.join("accept-summary.json"), json!({"passed": p.parse::<i64>().unwrap(), "total": t.parse::<i64>().unwrap()}).to_string()).unwrap();
        }
        // A final re-score of the last story only: its "new work" is that story's, not the run's.
        std::fs::write(rs.join("per-story.md"), summary_md("4/4", cum)).unwrap();
        std::fs::write(rs.join("rescore.json"), "{}").unwrap();
    }
    id
}

fn fixture() -> Fixture {
    let root = std::env::temp_dir().join(format!("dbench-mcp-{}-{}", std::process::id(), COUNTER.fetch_add(1, Ordering::SeqCst)));
    let _ = std::fs::remove_dir_all(&root);
    let lake = LakePaths { store: root.join("collected"), reference: root.join("reference") };
    std::fs::create_dir_all(&lake.store).unwrap();
    let db_path = root.join("insights/conversations.db");
    std::fs::create_dir_all(db_path.parent().unwrap()).unwrap();
    let mut db = Db::open(&db_path).unwrap();
    let done = [Some("DONE"), Some("DONE")];
    add_run(&mut db, &lake, STACK_A, &format!("{SERIES}-r1"), "finished", &done, Some(("14/16", "18/20")), Some("19/20"));
    add_run(&mut db, &lake, STACK_A, &format!("{SERIES}-r2"), "finished", &[Some("DONE"), Some("PARTIAL")], Some(("12/16", "16/20")), Some("17/20"));
    add_run(&mut db, &lake, STACK_A, &format!("{SERIES}-r3"), "finished", &done, Some(("16/16", "20/20")), Some("20/20"));
    let invalid = add_run(&mut db, &lake, STACK_A, &format!("{SERIES}-r4"), "finished", &done, Some(("0/16", "0/20")), None);
    add_run(&mut db, &lake, STACK_A, &format!("{SERIES}-r5"), "stopped", &[Some("DONE"), None], None, None);
    add_run(&mut db, &lake, STACK_B, &format!("{SERIES}-r1"), "finished", &done, Some(("10/16", "12/20")), None);
    add_run(&mut db, &lake, STACK_A, &format!("{OTHER_SERIES}-r1"), "finished", &done, Some(("8/16", "10/20")), Some("11/20"));
    add_run(&mut db, &lake, STACK_A, &format!("{OTHER_SERIES}-r2"), "finished", &done, None, None);
    let store = Store::in_state_dir(&root);
    store
        .append(&Request { op: Op::Set, kind: Kind::Invalid, run: invalid.clone(), story: None, reason: INVALID_REASON.into(), by: "test".into() }, STARTED)
        .unwrap();
    db.apply_decisions(&store.state().unwrap()).unwrap();
    drop(db);
    Fixture { root, db: db_path, lake }
}

fn conn(f: &Fixture) -> rusqlite::Connection {
    sql::open(&f.db, sql::QUERY_TIMEOUT).unwrap()
}

fn analytics_path(f: &Fixture) -> PathBuf {
    f.db.with_file_name(dbench::analytics::ANALYTICS_FILE)
}

fn call(f: &Fixture, name: &str, args: Value) -> Result<tools::Answer, String> {
    tools::call(&conn(f), Some(&analytics_path(f)), Some(&f.lake), name, &args).expect("a tool of that name")
}

/// Thinking for v2-s1-r1 on STACK_A: call idx i of each story thinks 100 * (i + 1) characters and writes 10 * (i + 1)
/// output tokens; story 2's last call was cut at the reply limit. The other runs think nothing. Then the analytics
/// file is built from the warehouse as the collector builds it.
fn with_analytics(f: &Fixture) {
    let w = rusqlite::Connection::open(&f.db).unwrap();
    w.execute("update calls set out_tok = 10 * (idx + 1), stop = 'toolUse'", []).unwrap();
    let r1 = run_id(STACK_A, &format!("{SERIES}-r1"));
    let sks: Vec<i64> = w.prepare("select sk from stories where run_id = ?1").unwrap().query_map([&r1], |r| r.get(0)).unwrap().map(Result::unwrap).collect();
    for sk in &sks {
        let n: i64 = w.query_row("select count(*) from calls where sk = ?1", [sk], |r| r.get(0)).unwrap();
        for idx in 0..n {
            w.execute("update calls set think = 1, think_full = ?3 where sk = ?1 and idx = ?2", rusqlite::params![sk, idx, "a".repeat(100 * (idx as usize + 1))]).unwrap();
        }
    }
    w.execute("update calls set stop = 'length' where sk = ?1 and idx = 5", [sks[1]]).unwrap();
    drop(w);
    dbench::analytics::run(&f.db, &analytics_path(f), &dbench::analytics::Selection::default(), 0.0).unwrap();
}

#[test]
fn list_runs_filters_and_leaves_out_invalid_runs_by_default() {
    let f = fixture();
    let a = call(&f, "list_runs", json!({})).unwrap();
    assert_eq!(a.json["matched"], 7, "{}", a.json);
    let ids: Vec<&str> = a.json["runs"].as_array().unwrap().iter().map(|r| r["run"].as_str().unwrap()).collect();
    assert!(!ids.contains(&"v2-s1-r4"), "an invalid run is left out by default: {ids:?}");
    let all = call(&f, "list_runs", json!({"valid_only": false})).unwrap();
    assert_eq!(all.json["matched"], 8);
    let r4 = all.json["runs"].as_array().unwrap().iter().find(|r| r["run"] == "v2-s1-r4").unwrap();
    assert_eq!((r4["invalid"].clone(), r4["invalid_reason"].clone()), (json!(true), json!(INVALID_REASON)));
    assert!(all.text.contains(INVALID_REASON), "{}", all.text);
    // Each filter narrows.
    assert_eq!(call(&f, "list_runs", json!({"machine": "other"})).unwrap().json["matched"], 1);
    assert_eq!(call(&f, "list_runs", json!({"machine": NODE})).unwrap().json["matched"], 7);
    assert_eq!(call(&f, "list_runs", json!({"engine": "slow"})).unwrap().json["matched"], 1);
    assert_eq!(call(&f, "list_runs", json!({"series": OTHER_SERIES})).unwrap().json["matched"], 2);
    assert_eq!(call(&f, "list_runs", json!({"model": "kat 1"})).unwrap().json["matched"], 7);
    assert_eq!(call(&f, "list_runs", json!({"model": "kat"})).unwrap().json["matched"], 7, "part of the model id");
    assert_eq!(call(&f, "list_runs", json!({"model": "qwen 4"})).unwrap().json["matched"], 0);
    assert_eq!(call(&f, "list_runs", json!({"pack": "todoodle"})).unwrap().json["matched"], 0);
    let complete = call(&f, "list_runs", json!({"complete_only": true})).unwrap();
    assert_eq!(complete.json["matched"], 6, "the stopped run with an unscored story is not complete");
    assert_eq!(call(&f, "list_runs", json!({"limit": 2})).unwrap().json["shown"], 2);
    let r1 = &a.json["runs"].as_array().unwrap().iter().find(|r| r["id"] == run_id(STACK_A, "v2-s1-r1")).unwrap().clone();
    assert_eq!((r1["series"].as_str(), r1["effort"].as_str(), r1["engine"].as_str(), r1["started"].as_str()), (Some(SERIES), Some("low"), Some("fast"), Some(STARTED)));
    // A misspelt filter is refused, not ignored.
    assert!(call(&f, "list_runs", json!({"modle": "kat"})).unwrap_err().contains("unknown argument"));
    assert!(call(&f, "list_runs", json!({"limit": 0})).is_err());
}

#[test]
fn run_summary_reports_the_summary_line_as_written_and_the_score_of_record_beside_it() {
    let f = fixture();
    let a = call(&f, "run_summary", json!({"run": "v2-s2-r1"})).unwrap();
    let j = &a.json;
    // Ambiguous: v2-s1-r1 is on two stacks.
    assert!(call(&f, "run_summary", json!({"run": "v2-s1-r1"})).unwrap_err().contains("names 2 runs"));
    // The score of record is the final re-score's last accept summary; the live line is beside it, labelled.
    assert_eq!((j["score_of_record"]["cumulative"].as_str(), j["score_of_record"]["last_story"].as_i64()), (Some("11/20"), Some(2)));
    assert_eq!(j["score_of_record"]["source"], format!("rescore/{RESCORE_VERSION}/stories/02/accept-summary.json"));
    assert!(j["score_of_record"].get("new_work").is_none(), "a last-story re-score has no run-level new work");
    assert!(!a.text.contains("4/4"), "{}", a.text);
    assert_eq!((j["live"]["new_work"].as_str(), j["live"]["cumulative"].as_str()), (Some("8/16"), Some("10/20")));
    assert_eq!(j["live_differs"], true);
    assert!(a.text.find("Score of record").unwrap() < a.text.find("Live (summary.md").unwrap(), "{}", a.text);
    assert!(a.text.contains("differs from the score of record"), "{}", a.text);
    // The story table's accept is 6/8 at story 2: no figure is worked out from it.
    assert_eq!(j["stories"][1]["accept"], "6/8");
    assert_eq!(j["stories"][1]["live_cumulative"], "10/20", "the live summary's own per-story line");
    assert_eq!((j["stories"][1]["calls"].as_i64(), j["stories"][1]["compactions"].as_i64()), (Some(6), Some(1)));
    assert_eq!(j["agent_hours"], 1.0);
    assert_eq!(j["output_tokens"], 2 * OUT_TOK);
    assert_eq!(j["effective_tok_s"], 50.0, "180000 output tokens / 3600 agent seconds");
    assert_eq!(j["engine_settings"]["context_size"]["value"], "unknown");
    assert_eq!(j["engine_settings"]["kv_cache_type"]["value"], "q8_0");
    assert_eq!(j["engine_settings"]["reasoning_effort"]["requested"], "low");
    assert!(a.text.contains("cumulative 11/20") && a.text.contains("output tokens / agent seconds"), "{}", a.text);
    // An owner's scoring decision is shown, labelled.
    let id = run_id(STACK_A, "v2-s1-r1");
    let r1 = call(&f, "run_summary", json!({"run": id})).unwrap();
    let r = &r1.json;
    assert_eq!((r["live"]["cumulative"].as_str(), r["score_of_record"]["cumulative"].as_str(), r["score_of_record"]["version"].as_str()), (Some("18/20"), Some("19/20"), Some(RESCORE_VERSION)));
    assert_eq!(r["score_of_record"]["owner_decision"], OWNER_NOTE);
    assert!(r1.text.contains(&format!("Owner decision: {OWNER_NOTE}")), "{}", r1.text);
    assert_eq!(r["rescores"], json!([RESCORE_VERSION]));
    // A run whose figures agree says so.
    let r3 = call(&f, "run_summary", json!({"run": run_id(STACK_A, "v2-s1-r3")})).unwrap();
    assert_eq!(r3.json["live_differs"], false);
    assert!(!r3.text.contains("differs"));
    // The invalid flag and the operator's reason.
    let inv = call(&f, "run_summary", json!({"run": run_id(STACK_A, "v2-s1-r4")})).unwrap();
    assert_eq!((inv.json["invalid"].clone(), inv.json["invalid_reason"].clone()), (json!(true), json!(INVALID_REASON)));
    assert!(inv.text.contains("INVALID"));
    // A run without a summary says so; nothing is put in its place.
    let none = call(&f, "run_summary", json!({"run": "v2-s2-r2"})).unwrap();
    assert!(none.json["live"].is_null() && none.json["score_of_record"].is_null());
    assert!(none.text.contains("Score of record: none"), "{}", none.text);
    assert!(none.json["problems"].to_string().contains("no summary.md"), "{}", none.json["problems"]);
    assert!(call(&f, "run_summary", json!({"run": "no-such-run"})).unwrap_err().contains("no run"));
    assert!(call(&f, "run_summary", json!({})).is_err());
}

#[test]
fn series_summary_gives_per_run_rows_medians_and_what_it_left_out_and_why() {
    let f = fixture();
    let a = call(&f, "series_summary", json!({"series": SERIES, "stack": "box/fast"})).unwrap();
    let groups = a.json["groups"].as_array().unwrap();
    assert_eq!(groups.len(), 1);
    let g = &groups[0];
    let runs: Vec<&str> = g["runs"].as_array().unwrap().iter().map(|r| r["run"].as_str().unwrap()).collect();
    assert_eq!(runs, ["v2-s1-r1", "v2-s1-r2", "v2-s1-r3"]);
    let excluded = g["excluded"].as_array().unwrap();
    assert_eq!(excluded.len(), 2, "{excluded:?}");
    assert!(excluded.iter().any(|x| x["run"] == "v2-s1-r4" && x["why"].as_str().unwrap().contains(INVALID_REASON)));
    assert!(excluded.iter().any(|x| x["run"] == "v2-s1-r5" && x["why"].as_str().unwrap().contains("not complete")));
    // Scores of record 19/20, 17/20, 20/20 = 95, 85, 100 %; live 18, 16, 20 /20 = 90, 80, 100 %.
    assert_eq!(g["stats"]["median_cumulative_pct"], 95.0);
    assert_eq!(g["stats"]["range_cumulative_pct"], json!([85.0, 100.0]));
    assert_eq!(g["stats"]["median_live_cumulative_pct"], 90.0);
    assert_eq!(g["stats"]["without_score_of_record"], 0);
    assert_eq!(g["runs"][0]["cumulative"], "19/20");
    assert_eq!(g["runs"][0]["live_cumulative"], "18/20");
    assert_eq!(g["runs"][0]["owner_decision"], OWNER_NOTE);
    assert!(a.json["basis_warning"].is_null());
    assert_eq!(g["stats"]["median_agent_hours"], 1.0);
    assert_eq!(g["stats"]["median_effective_tok_s"], 50.0);
    assert!(a.text.contains("excluded v2-s1-r4") && a.text.contains("| 95.0 | 85.0–100.0 | 90.0 |") && a.text.contains("owner decision on v2-s1-r1"), "{}", a.text);
    // With the defaults turned off, they are counted.
    let wide = call(&f, "series_summary", json!({"series": SERIES, "stack": "box/fast", "valid_only": false, "complete_only": false})).unwrap();
    assert_eq!(wide.json["groups"][0]["runs"].as_array().unwrap().len(), 5);
    // A stem on two stacks gives a group for each, and says so.
    let both = call(&f, "series_summary", json!({"series": SERIES})).unwrap();
    assert_eq!(both.json["groups"].as_array().unwrap().len(), 2);
    assert!(both.text.contains("shared by 2 stacks"));
    assert!(call(&f, "series_summary", json!({"series": "nothing"})).unwrap_err().contains("no runs"));
}

#[test]
fn compare_series_puts_two_series_side_by_side() {
    let f = fixture();
    let a = call(&f, "compare_series", json!({"series": [format!("fast@{SERIES}"), OTHER_SERIES]})).unwrap();
    let groups = a.json["groups"].as_array().unwrap();
    assert_eq!(groups.len(), 2);
    assert_eq!((groups[0]["series"].as_str(), groups[1]["series"].as_str()), (Some(SERIES), Some(OTHER_SERIES)));
    assert_eq!(groups[1]["stats"]["median_cumulative_pct"], 55.0, "only r1 has a score of record: 11/20");
    assert_eq!(groups[1]["stats"]["median_live_cumulative_pct"], 50.0);
    assert_eq!(groups[1]["stats"]["runs"], 2);
    assert_eq!(groups[1]["stats"]["with_score_of_record"], 1);
    assert!(a.text.contains("median cum % (record)"), "{}", a.text);
    assert!(a.json["basis_warning"].as_str().unwrap().contains(OTHER_SERIES), "a group without a record for every run is named");
    assert!(call(&f, "compare_series", json!({"series": [SERIES]})).is_err());
}

#[test]
fn query_sql_reads_and_refuses_anything_else() {
    let f = fixture();
    let a = call(&f, "query_sql", json!({"sql": "select run, invalid from runs where run like 'v2-s1-%' order by run, id", "limit": 3})).unwrap();
    assert_eq!(a.json["columns"], json!(["run", "invalid"]));
    assert_eq!((a.json["row_count"].as_i64(), a.json["truncated"].as_bool()), (Some(3), Some(true)));
    let with = call(&f, "query_sql", json!({"sql": "with x(n) as (select 1 union all select n + 1 from x where n < 5) select sum(n) from x"})).unwrap();
    assert_eq!(with.json["rows"], json!([[15]]));
    for bad in [
        "insert into runs(id) values ('x')",
        "update runs set invalid = 0",
        "delete from runs",
        "attach database ':memory:' as m",
        "pragma query_only = 0",
        "pragma writable_schema = 1",
        "select 1; delete from runs",
        "with x as (select 1) delete from runs",
        "with x as (select 1) insert into runs(id) select * from x",
        "create table t(x)",
        "drop table runs",
        "vacuum",
        "begin",
        "select * from pragma_table_info('runs') union select 1, 2, 3, 4, 5, 6 from runs; pragma query_only=0",
    ] {
        let r = call(&f, "query_sql", json!({"sql": bad}));
        assert!(r.is_err(), "{bad} was run");
    }
    // Nothing changed.
    let n = conn(&f).query_row("select count(*) from runs", [], |r| r.get::<_, i64>(0)).unwrap();
    assert_eq!(n, 8);
}

#[test]
fn the_connection_itself_refuses_writes_even_without_the_text_guard() {
    let f = fixture();
    let c = conn(&f);
    // Past the text guard (straight to SQLite): the authorizer and the read-only open both stand.
    for bad in ["delete from runs", "update runs set invalid = 1", "attach database ':memory:' as m", "pragma query_only = 0"] {
        assert!(c.execute_batch(bad).is_err(), "{bad} ran");
    }
    // Without the authorizer, the read-only open still refuses a write.
    c.authorizer(None::<fn(rusqlite::hooks::AuthContext<'_>) -> rusqlite::hooks::Authorization>);
    assert!(c.execute("delete from runs", []).is_err());
    assert_eq!(c.query_row("select count(*) from runs", [], |r| r.get::<_, i64>(0)).unwrap(), 8);
}

#[test]
fn a_query_past_the_time_limit_is_stopped() {
    let f = fixture();
    let c = sql::open(&f.db, Duration::from_millis(200)).unwrap();
    let started = Instant::now();
    let r = sql::run_select(&c, "with recursive x(n) as (select 1 union all select n + 1 from x) select count(*) from x", 1);
    assert!(r.unwrap_err().contains("limit"), "a runaway query is reported as stopped");
    assert!(started.elapsed() < Duration::from_secs(5));
}

#[test]
fn describe_schema_lists_the_tables_and_notes() {
    let f = fixture();
    let a = call(&f, "describe_schema", json!({})).unwrap();
    let names: Vec<&str> = a.json["tables"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
    for t in ["runs", "stories", "calls", "tools", "events"] {
        assert!(names.contains(&t), "{t} missing: {names:?}");
    }
    assert!(a.text.contains("runs: id,") && a.text.contains("summary.md"), "{}", a.text);
}

#[test]
fn without_a_lake_the_summary_figures_are_reported_missing_not_made_up() {
    let f = fixture();
    let a = tools::call(&conn(&f), None, None, "run_summary", &json!({"run": "v2-s2-r1"})).unwrap().unwrap();
    assert!(a.json["live"].is_null() && a.json["score_of_record"].is_null());
    assert!(a.json["problems"].to_string().contains("no lake"));
}

// ---- end to end: the real collector serving /mcp ----

struct Child(std::process::Child);
impl Drop for Child {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn free_port() -> u16 {
    std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
}

async fn rpc(client: &reqwest::Client, url: &str, body: Value) -> (u16, Value) {
    let r = client
        .post(url)
        .header("accept", "application/json, text/event-stream")
        .header("content-type", "application/json")
        .json(&body)
        .send()
        .await
        .unwrap();
    let code = r.status().as_u16();
    let text = r.text().await.unwrap();
    (code, serde_json::from_str(&text).unwrap_or(Value::String(text)))
}

const START_DEADLINE: Duration = Duration::from_secs(30);
const POLL: Duration = Duration::from_millis(100);

#[tokio::test(flavor = "multi_thread")]
async fn the_collector_serves_mcp_over_http_tools_list_and_a_tool_call() {
    let f = fixture();
    with_analytics(&f);
    let config = f.root.join("nodes.toml");
    std::fs::write(&config, "").unwrap();
    let port = free_port();
    let _child = Child(
        std::process::Command::new(env!("CARGO_BIN_EXE_dbench-collector"))
            .args(["--config", &config.display().to_string(), "--store", &f.lake.store.display().to_string()])
            .args(["--reference", &f.lake.reference.display().to_string(), "--db", &f.db.display().to_string()])
            .args(["--api", &format!("127.0.0.1:{port}"), "--no-ingest", "--free-space-margin-gib", "0"])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .unwrap(),
    );
    let base = format!("http://127.0.0.1:{port}");
    let client = reqwest::Client::new();
    let started = Instant::now();
    while client.get(format!("{base}/v1/health")).send().await.is_err() {
        assert!(started.elapsed() < START_DEADLINE, "the collector did not start serving");
        tokio::time::sleep(POLL).await;
    }
    let url = format!("{base}/mcp");
    let (code, init) = rpc(&client, &url, json!({"jsonrpc": "2.0", "id": 1, "method": "initialize",
        "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "test", "version": "0"}}})).await;
    assert_eq!(code, 200, "{init}");
    assert_eq!(init["result"]["protocolVersion"], "2025-06-18");
    assert_eq!(init["result"]["serverInfo"]["name"], "dbench-collector");
    assert!(init["result"]["capabilities"]["tools"].is_object());
    let (code, _) = rpc(&client, &url, json!({"jsonrpc": "2.0", "method": "notifications/initialized"})).await;
    assert_eq!(code, 202);
    let (_, list) = rpc(&client, &url, json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})).await;
    let names: Vec<&str> = list["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
    assert_eq!(names, ["list_runs", "run_summary", "series_summary", "compare_series", "thinking_summary", "query_sql", "describe_schema"]);
    for t in list["result"]["tools"].as_array().unwrap() {
        assert_eq!(t["inputSchema"]["type"], "object");
        assert_eq!(t["annotations"]["readOnlyHint"], true);
    }
    let (_, got) = rpc(&client, &url, json!({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
        "params": {"name": "series_summary", "arguments": {"series": SERIES, "stack": "fast"}}})).await;
    let r = &got["result"];
    assert_eq!(r["isError"], false, "{got}");
    assert_eq!(r["structuredContent"]["groups"][0]["stats"]["median_cumulative_pct"], 95.0);
    assert!(r["content"][0]["text"].as_str().unwrap().contains("v2-s1-r1"));
    // The thinking analytics beside the warehouse, read over the same endpoint.
    let (_, thought) = rpc(&client, &url, json!({"jsonrpc": "2.0", "id": 10, "method": "tools/call",
        "params": {"name": "thinking_summary", "arguments": {"run": run_id(STACK_A, &format!("{SERIES}-r1"))}}})).await;
    assert_eq!(thought["result"]["isError"], false, "{thought}");
    assert_eq!(thought["result"]["structuredContent"]["groups"][0]["runs"][0]["think_chars_per_reply"]["median"], 300);
    let (_, an) = rpc(&client, &url, json!({"jsonrpc": "2.0", "id": 11, "method": "tools/call",
        "params": {"name": "query_sql", "arguments": {"database": "analytics", "sql": "select count(*) from think_text"}}})).await;
    assert_eq!(an["result"]["structuredContent"]["rows"], json!([[9]]), "{an}");
    // A refused query is a tool error the model can read, not a protocol failure.
    let (_, bad) = rpc(&client, &url, json!({"jsonrpc": "2.0", "id": 4, "method": "tools/call",
        "params": {"name": "query_sql", "arguments": {"sql": "delete from runs"}}})).await;
    assert_eq!(bad["result"]["isError"], true, "{bad}");
    let (_, unknown) = rpc(&client, &url, json!({"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "drop_everything"}})).await;
    assert_eq!(unknown["error"]["code"], -32602);
    let (_, nomethod) = rpc(&client, &url, json!({"jsonrpc": "2.0", "id": 6, "method": "resources/list"})).await;
    assert_eq!(nomethod["error"]["code"], -32601);
    let (code, _) = rpc(&client, &url, json!([{"jsonrpc": "2.0", "id": 7, "method": "ping"}])).await;
    assert_eq!(code, 400, "no batches");
    assert_eq!(client.get(&url).send().await.unwrap().status().as_u16(), 405);
    let foreign = client.post(&url).header("origin", "http://evil.example").json(&json!({"jsonrpc": "2.0", "id": 8, "method": "ping"})).send().await.unwrap();
    assert_eq!(foreign.status().as_u16(), 403);
    let (_, pong) = rpc(&client, &url, json!({"jsonrpc": "2.0", "id": 9, "method": "ping"})).await;
    assert_eq!(pong["result"], json!({}));
    // The warehouse is as it was.
    assert_eq!(conn(&f).query_row("select count(*) from runs", [], |r| r.get::<_, i64>(0)).unwrap(), 8);
}

#[test]
fn a_run_finalised_before_finalize_json_is_scored_by_the_rescore_of_its_own_pack_version() {
    let f = fixture();
    let dir = f.lake.store.join(NODE).join(run_id(STACK_A, "v2-s2-r2"));
    let sd = dir.join("rescore").join(RESCORE_VERSION).join("stories").join("02");
    std::fs::create_dir_all(&sd).unwrap();
    std::fs::write(sd.join("accept-summary.json"), json!({"passed": 13, "total": 20}).to_string()).unwrap();
    let a = call(&f, "run_summary", json!({"run": "v2-s2-r2"})).unwrap();
    assert_eq!(a.json["score_of_record"]["cumulative"], "13/20");
    assert!(a.json["score_of_record"]["rescore"].is_null(), "no finalize.json: its status is not invented");
    // A re-score story without its accept summary is a problem in words, not a figure.
    std::fs::create_dir_all(dir.join("rescore").join(RESCORE_VERSION).join("stories").join("03")).unwrap();
    let b = call(&f, "run_summary", json!({"run": "v2-s2-r2"})).unwrap();
    assert!(b.json["score_of_record"].is_null());
    assert!(b.json["problems"].to_string().contains("accept-summary.json is missing"), "{}", b.json["problems"]);
}

// ---- the thinking analytics ----

#[test]
fn thinking_summary_gives_thinking_per_reply_from_the_analytics() {
    let f = fixture();
    with_analytics(&f);
    let r1 = run_id(STACK_A, &format!("{SERIES}-r1"));
    let a = call(&f, "thinking_summary", json!({"run": r1})).unwrap();
    let j = &a.json["groups"][0]["runs"][0];
    // 9 replies; thinking 100, 200, 300 (story 1) and 100 .. 600 (story 2): median 300, p90 (nearest rank 9 of 9) 600.
    assert_eq!((j["replies"].as_i64(), j["stories_analysed"].as_i64(), j["replies_thinking"].as_i64()), (Some(9), Some(2), Some(9)));
    assert_eq!(j["think_chars_per_reply"], json!({"median": 300, "p90": 600}));
    assert_eq!(j["out_tok_per_reply"], json!({"median": 30, "p90": 60}));
    assert_eq!((j["cut_at_length"].as_i64(), j["cut_at_length_share"].as_f64()), (Some(1), Some(0.111)));
    assert_eq!(j["compactions"], 2, "one per story in the warehouse");
    assert!(a.text.contains("300 / 600") && a.text.contains("in characters"), "{}", a.text);
    // A run that thought nothing: no thinking reply, a median of none per thinking reply, never a made-up figure.
    let quiet = call(&f, "thinking_summary", json!({"run": run_id(STACK_A, &format!("{SERIES}-r3"))})).unwrap();
    let q = &quiet.json["groups"][0]["runs"][0];
    assert_eq!((q["replies_thinking"].as_i64(), q["think_chars_per_reply"]["median"].as_i64()), (Some(0), Some(0)));
    assert!(q["think_chars_per_thinking_reply"]["median"].is_null());
}

#[test]
fn thinking_summary_of_a_series_pools_each_stack_and_leaves_out_invalid_runs() {
    let f = fixture();
    with_analytics(&f);
    let a = call(&f, "thinking_summary", json!({"series": SERIES, "stack": "box/fast"})).unwrap();
    let groups = a.json["groups"].as_array().unwrap();
    assert_eq!(groups.len(), 1);
    let runs: Vec<&str> = groups[0]["runs"].as_array().unwrap().iter().map(|r| r["run"].as_str().unwrap()).collect();
    assert!(!runs.contains(&"v2-s1-r4"), "{runs:?}");
    assert_eq!(runs.len(), 4, "r1, r2, r3 and the stopped r5: {runs:?}");
    assert_eq!(groups[0]["pooled"]["replies"], 36);
    assert_eq!(groups[0]["pooled"]["replies_thinking"], 9);
    assert!(a.json["excluded"].to_string().contains("v2-s1-r4"), "{}", a.json["excluded"]);
    assert!(a.text.contains("excluded v2-s1-r4") && a.text.contains("Pooled per stack"), "{}", a.text);
    let wide = call(&f, "thinking_summary", json!({"series": SERIES, "stack": "box/fast", "valid_only": false})).unwrap();
    assert_eq!(wide.json["groups"][0]["runs"].as_array().unwrap().len(), 5);
    // Both stacks without the filter, one group each.
    assert_eq!(call(&f, "thinking_summary", json!({"series": SERIES})).unwrap().json["groups"].as_array().unwrap().len(), 2);
    assert!(call(&f, "thinking_summary", json!({"series": "nothing"})).unwrap_err().contains("no runs"));
    assert!(call(&f, "thinking_summary", json!({})).unwrap_err().contains("run or series"));
    assert!(call(&f, "thinking_summary", json!({"run": "x", "series": "y"})).unwrap_err().contains("run or series"));
    assert!(call(&f, "thinking_summary", json!({"serie": SERIES})).unwrap_err().contains("unknown argument"));
}

#[test]
fn query_sql_and_describe_schema_read_the_analytics_read_only() {
    let f = fixture();
    with_analytics(&f);
    let a = call(&f, "query_sql", json!({"database": "analytics", "sql": "select count(*) as n, max(chars) as top from think_text"})).unwrap();
    assert_eq!(a.json["rows"], json!([[9, 600]]));
    // The default is still the warehouse.
    assert_eq!(call(&f, "query_sql", json!({"sql": "select count(*) from runs"})).unwrap().json["rows"], json!([[8]]));
    for bad in ["delete from think_text", "update call_context set stop = 'x'", "attach database ':memory:' as m", "pragma query_only = 0", "drop table think_text", "select 1; delete from think_text"] {
        assert!(call(&f, "query_sql", json!({"database": "analytics", "sql": bad})).is_err(), "{bad} was run on the analytics");
    }
    let an = rusqlite::Connection::open(analytics_path(&f)).unwrap();
    assert_eq!(an.query_row("select count(*) from think_text", [], |r| r.get::<_, i64>(0)).unwrap(), 9, "nothing changed");
    // Past the text guard the analytics connection itself refuses a write, as the warehouse's does.
    let ro = tools::open_analytics(Some(&analytics_path(&f))).unwrap();
    assert!(ro.execute_batch("delete from think_text").is_err());
    let d = call(&f, "describe_schema", json!({"database": "analytics"})).unwrap();
    let names: Vec<&str> = d.json["tables"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
    for t in ["analytics_story", "call_context", "think_text"] {
        assert!(names.contains(&t), "{t} missing: {names:?}");
    }
    assert_eq!(d.json["database"], "analytics");
    assert!(d.text.contains("No table holds thinking tokens"), "{}", d.text);
    assert!(call(&f, "query_sql", json!({"database": "lake", "sql": "select 1"})).unwrap_err().contains("not \"lake\""));
}

#[test]
fn without_the_analytics_file_the_tools_say_so() {
    let f = fixture();
    let e = call(&f, "query_sql", json!({"database": "analytics", "sql": "select 1"})).unwrap_err();
    assert!(e.contains("has not been built yet"), "{e}");
    assert!(!analytics_path(&f).exists(), "a read never creates the file");
    assert!(call(&f, "thinking_summary", json!({"run": "v2-s2-r1"})).unwrap_err().contains("has not been built yet"));
    let none = tools::call(&conn(&f), None, None, "describe_schema", &json!({"database": "analytics"})).unwrap().unwrap_err();
    assert!(none.contains("no analytics database"), "{none}");
}
