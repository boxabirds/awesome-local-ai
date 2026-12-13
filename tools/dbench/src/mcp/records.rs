//! What the query tools read from the lake rather than the warehouse: a run's published `summary.md` (its own "new
//! work" and "cumulative" line, and its per-story table), the score of record from its final re-score
//! (`finalize.json`, `rescore/<version>/per-story.md`), and the operator's reason for marking it invalid. The ingest
//! does not hold these figures and is left as it is; each is read here, read-only, from the run's preferred copy.

use bench_lake::{Discovery, Kind, Lake, RunRef};
use serde::Serialize;
use serde_json::Value;
use std::path::{Path, PathBuf};

pub const SUMMARY_FILE: &str = "summary.md";
pub const FINALIZE_FILE: &str = "finalize.json";
pub const RESCORE_DIR: &str = "rescore";
pub const RESCORE_SUMMARY_FILE: &str = "per-story.md";
pub const ACCEPT_SUMMARY_FILE: &str = "accept-summary.json";
/// The table header of a summary's per-story results, as `summarise.py` writes it (a re-score's adds a Flaky column).
const PER_STORY_HEADER: &str = "| Story | New work | Regressions | Repairs | Cumulative |";

/// The lake's two roots, as the collector was given them; the annotation store is beside them (`<state>`).
#[derive(Debug, Clone)]
pub struct LakePaths {
    pub store: PathBuf,
    pub reference: PathBuf,
}

impl LakePaths {
    pub fn state(&self) -> &Path {
        self.store.parent().unwrap_or(Path::new(""))
    }
}

/// "a/b" as the summary prints it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Fraction {
    pub passed: i64,
    pub total: i64,
}

impl Fraction {
    pub fn parse(text: &str) -> Option<Fraction> {
        let (a, b) = text.trim().split_once('/')?;
        Some(Fraction { passed: a.trim().parse().ok()?, total: b.trim().parse().ok()? })
    }

    pub fn pct(&self) -> Option<f64> {
        (self.total > 0).then(|| self.passed as f64 * 100.0 / self.total as f64)
    }

    pub fn text(&self) -> String {
        format!("{}/{}", self.passed, self.total)
    }
}

/// The headline line: `**New work** 66/71, **regressions** 0, **repairs** 0, **cumulative** 70/75.`
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Headline {
    pub new_work: Fraction,
    pub regressions: i64,
    pub repairs: i64,
    pub cumulative: Fraction,
}

/// One row of the per-story table, as written.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct StoryLine {
    pub story: i64,
    pub new_work: String,
    pub regressions: String,
    pub repairs: String,
    pub cumulative: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Summary {
    pub headline: Option<Headline>,
    pub stories: Vec<StoryLine>,
}

/// Read the headline and per-story table from a summary's text. Nothing is worked out: a figure the text lacks is
/// absent here too.
pub fn parse_summary(text: &str) -> Summary {
    let re = regex_lite::Regex::new(
        r"\*\*New work\*\* (\d+)/(\d+), \*\*regressions\*\* (\d+), \*\*repairs\*\* (\d+), \*\*cumulative\*\* (\d+)/(\d+)",
    )
    .expect("headline pattern");
    let headline = re.captures(text).and_then(|c| {
        let n = |i: usize| c.get(i)?.as_str().parse::<i64>().ok();
        Some(Headline {
            new_work: Fraction { passed: n(1)?, total: n(2)? },
            regressions: n(3)?,
            repairs: n(4)?,
            cumulative: Fraction { passed: n(5)?, total: n(6)? },
        })
    });
    let mut stories = Vec::new();
    let mut lines = text.lines().skip_while(|l| !l.starts_with(PER_STORY_HEADER));
    if lines.next().is_some() {
        for line in lines.skip(1) {
            if !line.starts_with('|') {
                break;
            }
            let cells: Vec<&str> = line.trim().trim_matches('|').split('|').map(str::trim).collect();
            let (Some(story), true) = (cells.first().and_then(|s| s.parse::<i64>().ok()), cells.len() >= 5) else { continue };
            stories.push(StoryLine {
                story,
                new_work: cells[1].to_string(),
                regressions: cells[2].to_string(),
                repairs: cells[3].to_string(),
                cumulative: cells[4].to_string(),
            });
        }
    }
    Summary { headline, stories }
}

/// What the lake says about one run beyond the warehouse.
#[derive(Debug, Clone, Default, Serialize)]
pub struct RunRecords {
    /// The copy read (`collected/<node>/<id>`), or None when the lake has no copy.
    pub copy: Option<String>,
    /// summary.md as published; None when there is none.
    pub summary: Option<Summary>,
    /// The score of record (the final re-score); None when the run has not been re-scored.
    pub record: Option<ScoreOfRecord>,
    /// The re-score versions the lake holds.
    pub rescores: Vec<String>,
    /// The operator's reason for marking the run invalid, from the annotation store.
    pub invalid_reason: Option<String>,
    /// Anything that could not be read, in words.
    pub problems: Vec<String>,
}

/// The score of record: dbench's final re-score of the run, `rescore/<version>/stories/<last>/accept-summary.json`
/// (the cumulative held-out result after the last story), under the version `finalize.json` names. The live figure
/// (summary.md) is what the run saw while it ran; this is what it is scored at.
#[derive(Debug, Clone, Serialize)]
pub struct ScoreOfRecord {
    pub version: String,
    /// The last story re-scored (the highest story folder under the version).
    pub last_story: i64,
    pub cumulative: Fraction,
    /// The re-score's own new-work figure, from its per-story.md line, when there is one.
    pub new_work: Option<Fraction>,
    /// finalize.json's `rescore` (done, flagged, failed, skipped) and `score`, as written.
    pub rescore: Option<String>,
    pub finalize_score: Option<String>,
    /// An owner's decision about how the run is scored, as finalize.json records it (`built_under.note`).
    pub owner_decision: Option<String>,
    /// Where it was read, relative to the run folder.
    pub source: String,
}

/// The highest story folder of a re-score version, as a number.
fn last_rescored_story(dir: &Path) -> Option<i64> {
    std::fs::read_dir(dir)
        .ok()?
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter_map(|e| e.file_name().to_str().and_then(|n| n.parse::<i64>().ok()))
        .max()
}

/// The score of record of one run folder, or why there is none.
fn score_of_record(dir: &Path, run_pack_version: Option<&str>) -> Result<Option<ScoreOfRecord>, String> {
    let finalize = match read_text(dir, FINALIZE_FILE)? {
        Some(t) => Some(serde_json::from_str::<Value>(&t).map_err(|_| "finalize.json is not JSON".to_string())?),
        None => None,
    };
    let fs = |k: &str| finalize.as_ref().and_then(|f| f.get(k)).and_then(Value::as_str).map(String::from);
    // The version finalize.json names; a run finalised before finalize.json existed is re-scored under its own pack.
    let Some(version) = fs("version").or_else(|| run_pack_version.map(String::from)) else { return Ok(None) };
    if !bench_lake::records::is_valid_version(&version) {
        return Err(format!("finalize.json names a version that is not valid: {version:?}"));
    }
    let stories = dir.join(RESCORE_DIR).join(&version).join(bench_lake::records::STORIES_DIR);
    let Some(last) = last_rescored_story(&stories) else { return Ok(None) };
    let story = bench_lake::records::story_dir(last).map_err(String::from)?;
    let source = format!("{RESCORE_DIR}/{version}/{}/{story}/{ACCEPT_SUMMARY_FILE}", bench_lake::records::STORIES_DIR);
    let Some(text) = read_text(dir, &source)? else { return Err(format!("{source} is missing")) };
    let acc: Value = serde_json::from_str(&text).map_err(|_| format!("{source} is not JSON"))?;
    let n = |k: &str| acc.get(k).and_then(Value::as_i64);
    let (Some(passed), Some(total)) = (n("passed"), n("total")) else { return Err(format!("{source} has no passed/total")) };
    let new_work = read_text(dir, &format!("{RESCORE_DIR}/{version}/{RESCORE_SUMMARY_FILE}"))
        .ok()
        .flatten()
        .and_then(|t| parse_summary(&t).headline)
        .map(|h| h.new_work);
    Ok(Some(ScoreOfRecord {
        version,
        last_story: last,
        cumulative: Fraction { passed, total },
        new_work,
        rescore: fs("rescore"),
        finalize_score: fs("score"),
        owner_decision: finalize.as_ref().and_then(|f| f.pointer("/built_under/note")).and_then(Value::as_str).map(String::from),
        source,
    }))
}

/// The copies of one run, without walking the whole lake: `<store>/<node>/<id>` for each node folder, or the one
/// reference folder. The choice among them is bench-lake's (`Lake::preferred`), the same as the ingest's.
fn copies(lake: &LakePaths, id: &str) -> Vec<RunRef> {
    if let Some(rest) = id.strip_prefix(crate::ingest::db::REFERENCE_RUN_PREFIX) {
        let dir = lake.reference.join(rest);
        return if dir.is_dir() {
            vec![RunRef { kind: Kind::Reference, node: None, id: id.to_string(), dir, label: format!("reference/{rest}") }]
        } else {
            Vec::new()
        };
    }
    let Ok(nodes) = std::fs::read_dir(&lake.store) else { return Vec::new() };
    let mut out: Vec<RunRef> = nodes
        .filter_map(Result::ok)
        .filter_map(|e| e.file_name().to_str().map(String::from))
        .filter(|n| bench_lake::layout::is_valid_part(n))
        .filter_map(|node| {
            let dir = lake.store.join(&node).join(id);
            dir.is_dir().then(|| RunRef { kind: Kind::Combination, node: Some(node.clone()), id: id.to_string(), dir, label: format!("collected/{node}/{id}") })
        })
        .collect();
    out.sort_by(|a, b| a.node.cmp(&b.node));
    out
}

fn read_text(dir: &Path, rel: &str) -> Result<Option<String>, String> {
    match bench_lake::read_regular(dir, Path::new(rel)) {
        Ok(bytes) => String::from_utf8(bytes).map(Some).map_err(|_| format!("{rel} is not UTF-8")),
        Err(bench_lake::FileProblem::Missing) => Ok(None),
        Err(_) => Err(format!("{rel} could not be read")),
    }
}

/// Read one run's lake records. `decisions` is the annotation store's state, read once per call by the caller.
pub fn read_run(lake: &LakePaths, id: &str, decisions: Option<&bench_lake::annotations::State>) -> RunRecords {
    let mut out = RunRecords::default();
    if let Some(d) = decisions {
        out.invalid_reason = d.invalid(id).map(|x| x.reason.clone());
    }
    let found = Discovery { runs: copies(lake, id), ..Default::default() };
    let l = Lake::new(&lake.store, &lake.reference);
    let Some(run) = l.preferred(&found, id) else {
        out.problems.push("the lake holds no copy of this run".into());
        return out;
    };
    out.copy = Some(run.label.clone());
    match read_text(&run.dir, SUMMARY_FILE) {
        Ok(Some(t)) => out.summary = Some(parse_summary(&t)),
        Ok(None) => out.problems.push("no summary.md in the lake's copy".into()),
        Err(e) => out.problems.push(e),
    }
    out.rescores = l.rescore_versions(run).unwrap_or_default();
    let pack_version = read_text(&run.dir, "run.json")
        .ok()
        .flatten()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|v| v.get("pack_version").and_then(Value::as_str).map(String::from));
    match score_of_record(&run.dir, pack_version.as_deref()) {
        Ok(r) => out.record = r,
        Err(e) => out.problems.push(format!("score of record: {e}")),
    }
    out
}

/// The operator's decisions; None (and a problem in words) when the store cannot be read, never an empty set.
pub fn decisions(lake: &LakePaths) -> Result<bench_lake::annotations::State, String> {
    bench_lake::annotations::Store::in_state_dir(lake.state()).state().map_err(|e| format!("the annotation store could not be read: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SUMMARY: &str = "# Vidi run\n\n## Per story\n\n| Story | New work | Regressions | Repairs | Cumulative |\n|---|---|---|---|---|\n| 1 | 6/6 | 0 | 0 | 6/6 |\n| 2 | 8/10 | 1 | 0 | 18/20 |\n\n**New work** 14/16, **regressions** 1, **repairs** 0, **cumulative** 18/20.\n";

    #[test]
    fn the_headline_and_table_are_read_as_written() {
        let s = parse_summary(SUMMARY);
        let h = s.headline.unwrap();
        assert_eq!((h.new_work.text(), h.regressions, h.repairs, h.cumulative.text()), ("14/16".into(), 1, 0, "18/20".into()));
        assert_eq!(s.stories.len(), 2);
        assert_eq!((s.stories[1].story, s.stories[1].new_work.as_str(), s.stories[1].cumulative.as_str()), (2, "8/10", "18/20"));
    }

    #[test]
    fn a_summary_without_the_line_has_no_headline_and_nothing_is_worked_out() {
        let s = parse_summary("| Story | New work | Regressions | Repairs | Cumulative |\n|---|---|---|---|---|\n| 1 | 6/6 | 0 | 0 | 6/6 |\n");
        assert!(s.headline.is_none());
        assert_eq!(s.stories.len(), 1);
        assert_eq!(parse_summary("nothing"), Summary::default());
    }

    #[test]
    fn a_rescore_table_with_a_flaky_column_is_read_too() {
        let t = "| Story | New work | Regressions | Repairs | Cumulative | Flaky |\n|---|---|---|---|---|---|\n| 12 | 5/5 | 0 | 1 | 75/75 | 0 |\n\n**New work** 71/71, **regressions** 1, **repairs** 1, **cumulative** 75/75.";
        let s = parse_summary(t);
        assert_eq!(s.headline.unwrap().cumulative.text(), "75/75");
        assert_eq!(s.stories[0].cumulative, "75/75");
    }
}
