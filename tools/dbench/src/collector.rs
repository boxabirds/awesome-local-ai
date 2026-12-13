//! `dbench collect`: the host's loop. Each pass lists every node's runs, pulls the bytes of their
//! collectable files it doesn't hold yet into the lake (`<store>/<node>/<run path>/`; a reference
//! model's run goes to `<reference>/<pack>/<stack>/<run>/`), records what it holds in collection.json
//! beside them, and ingests the stories whose inputs changed. The local file's length is the cursor
//! for a log that grows; a large file is pulled into a dot-partial file and renamed into place when
//! complete. A crash between a write and the record is healed on the next pass.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::cli::CollectArgs;
use crate::client::{Api, Chunk, Ctx, RunRef};
use crate::collect::{check_window, fnv1a64, Class, FileEntry, FileKind, Manifest, RunStatus};
use crate::ids::{valid_id, valid_run_dir};
use crate::profile::Profile;
/// A reference model's run id begins like this; its files go to the reference folder.
use crate::ingest::db::REFERENCE_RUN_PREFIX;
use crate::timefmt::now_secs;

pub const COLLECTION_FILE: &str = "collection.json";
/// A file is fetched again from 0 at most this many times in one pass (a node rewriting it under us).
pub const MAX_REFETCHES_PER_PASS: u32 = 2;
/// Run states (run-status.json) after which nothing more is written.
const SETTLED_STATES: [&str; 3] = ["finished", "failed", "stopped"];
/// Job states after which the harness is gone.
const TERMINAL_JOB_STATES: [&str; 3] = ["done", "failed", "cancelled"];
const NO_API: &str = "none";
/// `benchmarks/reference/<pack>/<stack>/<run>`: the three segments after the prefix.
const REFERENCE_SEGMENTS: usize = 3;
/// A combination run's directory ends `benchmarks/<pack>/<run>`: this many segments from the end.
const BENCHMARKS_FROM_END: usize = 3;
/// `combinations/<...>/benchmarks/<pack>/<run>` has at least this many segments.
const MIN_COMBINATION_RUN_SEGMENTS: usize = 5;
const COMBINATIONS_TOP: &str = "combinations";
const BENCHMARKS_SEGMENT: &str = "benchmarks";
/// Stable codes the collector's reports start with.
pub const E_NODE_UNREACHABLE: &str = "E-NODE-UNREACHABLE";
pub const E_NODE_OLD: &str = "E-NODE-OLD";
pub const E_NOT_A_RUN_PATH: &str = "E-NOT-A-RUN-PATH";
pub const E_REFERENCE_DEST: &str = "E-REFERENCE-DEST";
pub const E_BLOB_SHORT: &str = "E-BLOB-SHORT";
pub const E_REFETCH_LIMIT: &str = "E-REFETCH-LIMIT";
/// Bytes in a gibibyte, for the free-space margin.
pub const BYTES_PER_GIB: u64 = 1024 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct Cadence {
    pub running_poll: Duration,
    pub finished_recheck: Duration,
    pub settle_grace: Duration,
}

/// A large file part-way through its transfer: what the lake holds of it and the identity of the node file it started
/// from. A pass resumes it only while the node file still has that size and mtime.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Partial {
    pub bytes: u64,
    pub node_size: u64,
    pub node_mtime: f64,
}

/// What the lake holds of one file.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Default)]
pub struct Collected {
    pub bytes: u64,
    pub node_size: u64,
    pub node_mtime: f64,
    pub at_eof: bool,
    pub pulled_at: u64,
    #[serde(default)]
    pub refetches: u32,
    /// Set while a blob is being pulled; a note written before blobs existed has none.
    #[serde(default)]
    pub partial: Option<Partial>,
}

/// collection.json: facts about what was collected, never a fault or a reason.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Default)]
pub struct Collection {
    pub node: String,
    pub run: String,
    pub job: Option<String>,
    pub run_status: Option<RunStatus>,
    pub job_state: Option<String>,
    pub complete: bool,
    pub first_collected_at: u64,
    pub collected_at: u64,
    pub settled_at: Option<u64>,
    #[serde(default)]
    pub files: BTreeMap<String, Collected>,
    /// Files the node holds below a tree rule whose names the rules refuse: a count, not a fault.
    #[serde(default)]
    pub unlisted: u64,
    /// For each event stream collected through the scope API, the cursor after the last event the lake holds. Only a
    /// shortcut, trusted while the file's `bytes` still equal its length; otherwise the file is scanned.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub cursors: BTreeMap<String, String>,
    pub dbench_version: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Skip,
    Append { from: u64 },
    Refetch,
    Whole,
    /// A blob: from this offset of its partial file (0 for a fresh start).
    Blob { resume_from: u64 },
}

/// The dot-partial file a blob is pulled into, beside its final name: `a/b/.c.bin.partial` for `a/b/c.bin`.
pub fn partial_name(name: &str) -> String {
    match name.rsplit_once('/') {
        Some((dir, file)) => format!("{dir}/.{file}.partial"),
        None => format!(".{name}.partial"),
    }
}

pub fn partial_path(dest: &Path) -> PathBuf {
    let file = dest.file_name().map(|f| f.to_string_lossy().into_owned()).unwrap_or_default();
    dest.with_file_name(format!(".{file}{}", crate::collect::PARTIAL_SUFFIX))
}

/// What to do about each file the node lists, from what the lake holds (the local length first,
/// the record second).
pub fn plan(manifest: &Manifest, local: &Collection, local_len: impl Fn(&str) -> u64) -> Vec<(FileEntry, Action)> {
    manifest
        .files
        .iter()
        .map(|f| {
            let len = local_len(&f.name);
            let rec = local.files.get(&f.name);
            let action = match f.kind {
                FileKind::Whole => match rec {
                    Some(r) if r.node_size == f.size && r.node_mtime == f.mtime && len == f.size => Action::Skip,
                    _ => Action::Whole,
                },
                FileKind::Append => {
                    if len > f.size {
                        Action::Refetch
                    } else if len == f.size {
                        Action::Skip
                    } else {
                        Action::Append { from: len }
                    }
                }
                FileKind::Blob => match rec {
                    Some(r) if r.partial.is_none() && r.at_eof && r.node_size == f.size && r.node_mtime == f.mtime && len == f.size => Action::Skip,
                    Some(r) => match &r.partial {
                        Some(p) if p.node_size == f.size && p.node_mtime == f.mtime && local_len(&partial_name(&f.name)) >= p.bytes => Action::Blob { resume_from: p.bytes },
                        _ => Action::Blob { resume_from: 0 },
                    },
                    None => Action::Blob { resume_from: 0 },
                },
            };
            (f.clone(), action)
        })
        .collect()
}

/// The run is over on the node: its status is final and its job, if any, has ended.
pub fn settled(m: &Manifest) -> bool {
    let status_final = m.run_status.as_ref().is_some_and(|s| SETTLED_STATES.contains(&s.state.as_str()));
    let job_over = m.job_state.as_deref().is_none_or(|s| TERMINAL_JOB_STATES.contains(&s));
    status_final && job_over
}

/// Whether a run's lake record says every listed file is held to its end and nothing changed since.
pub fn all_at_eof(m: &Manifest, local: &Collection) -> bool {
    m.files
        .iter()
        .all(|f| local.files.get(&f.name).is_some_and(|r| r.at_eof && r.partial.is_none() && r.node_size == f.size && r.node_mtime == f.mtime))
}

/// Whether a run is looked at this pass: always, unless its collection is complete and was checked recently.
pub fn due(c: Option<&Collection>, now: u64, cadence: &Cadence) -> bool {
    match c {
        Some(c) if c.complete => now.saturating_sub(c.collected_at) >= cadence.finished_recheck.as_secs(),
        _ => true,
    }
}

/// Whether a repo-relative path is a run: `combinations/<...>/benchmarks/<pack>/<run>` or
/// `benchmarks/reference/<pack>/<stack>/<run>`, every segment a valid id. `a/b` and `../x` are not.
pub fn is_run_path(run: &str) -> bool {
    if !valid_run_dir(run) {
        return false;
    }
    let segs: Vec<&str> = run.split('/').collect();
    if let Some(rest) = run.strip_prefix(REFERENCE_RUN_PREFIX) {
        return rest.split('/').count() == REFERENCE_SEGMENTS;
    }
    segs.len() >= MIN_COMBINATION_RUN_SEGMENTS && segs[0] == COMBINATIONS_TOP && segs[segs.len() - BENCHMARKS_FROM_END] == BENCHMARKS_SEGMENT
}

/// `<store>/<node>/<run path>`; None for a run path the node should not have sent.
pub fn store_dir(store: &Path, node: &str, run: &str) -> Option<PathBuf> {
    if !is_run_path(run) || !valid_id(node) {
        return None;
    }
    Some(store.join(node).join(run))
}

/// Where a run's files go: `<reference>/<pack>/<stack>/<run>` for a reference model's run (the node is not in the path,
/// because a run name is unique and the note records the node), `<store>/<node>/<run path>` for any other.
pub fn dest_dir(store: &Path, reference: &Path, node: &str, run: &str) -> Option<PathBuf> {
    match run.strip_prefix(REFERENCE_RUN_PREFIX) {
        Some(rest) if is_run_path(run) => {
            let parts: Vec<&str> = rest.split('/').collect();
            Some(reference.join(parts[0]).join(parts[1]).join(parts[2]))
        }
        Some(_) => None,
        None => store_dir(store, node, run),
    }
}

/// Which classes of file a run's destination takes: a reference model's run takes its records only, so the lake never
/// holds its uncompacted transcript.
///
/// A reading of decision 11 (the owner, 10 Oct 2026: reference-model runs live under reference/), raised with the owner and
/// not settled by it: a reference model's compact conversation log is a record file (the design's inventory says
/// 'records, compact logs, bundles') and is collected; its uncompacted transcript, the Raw class, is not. The test this
/// replaces ('the lake holds no Claude transcript') asserted the opposite for both.
pub fn classes_for(run: &str) -> &'static [Class] {
    if run.starts_with(REFERENCE_RUN_PREFIX) {
        &[Class::Record]
    } else {
        &[Class::Record, Class::Raw]
    }
}

pub fn load_collection(dir: &Path) -> Option<Collection> {
    let bytes = std::fs::read(dir.join(COLLECTION_FILE)).ok()?;
    serde_json::from_slice(&bytes).ok()
}

pub fn save_collection(dir: &Path, c: &Collection) -> Result<()> {
    crate::store::create_private_dir_all(dir)?;
    crate::store::write_atomic_private(&dir.join(COLLECTION_FILE), &serde_json::to_vec_pretty(c)?)
}

/// Under the lake's state folder: one point per node, `<state>/points/<node>.json` (story 24, collect.point_store).
pub const POINTS_DIR: &str = "points";
pub const E_POINT_WRITE: &str = "E-POINT-WRITE";

/// How far the collector's last complete look at a node reached, in that node's change feed (changes.rs): the
/// cursor to ask from next, the node's id from the feed, and when it was written (seconds).
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Point {
    pub cursor: String,
    pub node_id: String,
    pub at: u64,
}

/// A node's point, or None when it has none or its file is not a point (a full look follows either way).
pub fn read_point(state: &Path, node: &str) -> Option<Point> {
    let path = point_path(state, node).ok()?;
    serde_json::from_slice(&std::fs::read(path).ok()?).ok()
}

/// `<state>/points/<node>.json`, for a node name that is an id (`ids::valid_id`, the rule nodes.toml names follow).
fn point_path(state: &Path, node: &str) -> std::io::Result<PathBuf> {
    if !valid_id(node) {
        return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, format!("not a node name: {node:?}")));
    }
    Ok(state.join(POINTS_DIR).join(format!("{node}.json")))
}

/// Write a node's point: a temporary file renamed into place, so a crash leaves the old point or the new one. A node
/// name that is not an id is refused before any path is built.
pub fn write_point(state: &Path, node: &str, p: &Point) -> std::io::Result<()> {
    let path = point_path(state, node)?;
    let bytes = serde_json::to_vec_pretty(p).map_err(std::io::Error::other)?;
    crate::store::create_private_dir_all(&state.join(POINTS_DIR)).map_err(std::io::Error::other)?;
    crate::store::write_atomic_private(&path, &bytes).map_err(std::io::Error::other)
}

/// Remove a node's point (a refused cursor); a node with none is not an error.
pub fn remove_point(state: &Path, node: &str) -> std::io::Result<()> {
    match std::fs::remove_file(point_path(state, node)?) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        other => other,
    }
}

fn local_len(path: &Path) -> u64 {
    std::fs::metadata(path).map_or(0, |m| m.len())
}

fn tail_hash(path: &Path, from: u64) -> Result<String> {
    use std::io::{Read, Seek, SeekFrom};
    let (start, end) = check_window(from);
    let mut f = std::fs::File::open(path)?;
    f.seek(SeekFrom::Start(start))?;
    let mut buf = vec![0u8; (end - start) as usize];
    f.read_exact(&mut buf)?;
    Ok(format!("{:016x}", fnv1a64(&buf)))
}

/// The outcome of pulling one file this pass.
#[derive(Debug, Clone, PartialEq)]
pub struct Pulled {
    /// What the lake holds of the file now.
    pub bytes: u64,
    /// What this pull transferred.
    pub pulled: u64,
    pub at_eof: bool,
    pub refetches: u32,
    pub meta: crate::collect::ChunkMeta,
}

/// Pull one file into `dest`: an append-only file from its local length with the prefix check,
/// refetched from 0 when the node says the prefix differs; a whole file replaced atomically.
pub async fn pull_file(api: &Api, run: &RunRef, entry: &FileEntry, action: Action, dest: &Path) -> Result<Pulled> {
    if let Some(dir) = dest.parent() {
        crate::store::create_private_dir_all(dir)?;
    }
    let mut refetches = 0;
    let mut from = match action {
        Action::Append { from } => from,
        Action::Refetch | Action::Whole => 0,
        Action::Skip | Action::Blob { .. } => local_len(dest),
    };
    if matches!(action, Action::Refetch) {
        refetches += 1;
    }
    if matches!(action, Action::Whole) {
        let chunk = api.file_chunk(run, &entry.name, 0, None, None).await?;
        let Some(meta) = chunk.meta.filter(|_| chunk.status.is_success()) else {
            anyhow::bail!("{}: {} {}", entry.name, chunk.status, chunk.error.unwrap_or_default());
        };
        crate::store::write_atomic_private(dest, &chunk.bytes)?;
        return Ok(Pulled { bytes: chunk.bytes.len() as u64, pulled: chunk.bytes.len() as u64, at_eof: meta.eof, refetches, meta });
    }
    let mut pulled = 0;
    let meta = loop {
        let check = if from > 0 { Some(tail_hash(dest, from)?) } else { None };
        let Chunk { status, meta, bytes, error } = api.file_chunk(run, &entry.name, from, check.as_deref(), None).await?;
        if status == reqwest::StatusCode::CONFLICT {
            refetches += 1;
            if refetches > MAX_REFETCHES_PER_PASS {
                anyhow::bail!("{}: {E_REFETCH_LIMIT}: the node's file keeps changing under the read", entry.name);
            }
            crate::store::open_private(dest, false, true)?;
            from = 0;
            continue;
        }
        let Some(meta) = meta.filter(|_| status.is_success()) else {
            anyhow::bail!("{}: {} {}", entry.name, status, error.unwrap_or_default());
        };
        if from == 0 && local_len(dest) > 0 {
            crate::store::open_private(dest, false, true)?;
        }
        let mut f = crate::store::open_private(dest, true, false)?;
        f.write_all(&bytes)?;
        f.sync_data()?;
        from += bytes.len() as u64;
        pulled += bytes.len() as u64;
        // Nothing more came: the node's file ends here (eof), or nothing to wait for and the next pass tries again.
        if meta.eof || bytes.is_empty() {
            break meta;
        }
    };
    Ok(Pulled { bytes: from, pulled, at_eof: meta.eof, refetches, meta })
}

/// Pull a large file into a dot-partial file beside `dest` and rename it into place once its length equals the size the
/// node reported at the end: the final name never holds a half-written file. `resume` is the identity recorded for a
/// partial left by an earlier pass; it is used only when the node's file still has that size and mtime. `progress` is
/// told after every chunk what the partial holds, so the caller can record it and a crash resumes from there.
pub async fn pull_blob(
    api: &Api,
    run: &RunRef,
    entry: &FileEntry,
    dest: &Path,
    resume: Option<&Partial>,
    progress: &mut (dyn FnMut(&Partial) -> Result<()> + Send),
) -> Result<Pulled> {
    if let Some(dir) = dest.parent() {
        crate::store::create_private_dir_all(dir)?;
    }
    let part = partial_path(dest);
    let mut refetches = 0;
    let mut pulled = 0u64;
    let mut from = 0u64;
    let mut mtime_held: Option<f64> = None;
    if let Some(p) = resume.filter(|p| p.node_size == entry.size && p.node_mtime == entry.mtime && local_len(&part) >= p.bytes) {
        let f = std::fs::OpenOptions::new().write(true).open(&part)?;
        f.set_len(p.bytes)?;
        from = p.bytes;
        mtime_held = Some(p.node_mtime);
    } else {
        let _ = std::fs::remove_file(&part);
    }
    loop {
        let chunk = api.file_chunk(run, &entry.name, from, None, mtime_held.filter(|_| from > 0)).await?;
        let discard = |why: &str, refetches: &mut u32| -> Result<()> {
            let _ = std::fs::remove_file(&part);
            *refetches += 1;
            if *refetches > MAX_REFETCHES_PER_PASS {
                anyhow::bail!("{}: {E_REFETCH_LIMIT}: the node's file keeps changing under the read ({why})", entry.name);
            }
            Ok(())
        };
        if chunk.status == reqwest::StatusCode::CONFLICT {
            discard("E-BLOB-CHANGED", &mut refetches)?;
            from = 0;
            mtime_held = None;
            continue;
        }
        let Chunk { status, meta, bytes, error } = chunk;
        let Some(meta) = meta.filter(|_| status.is_success()) else {
            anyhow::bail!("{}: {} {}", entry.name, status, error.unwrap_or_default());
        };
        if from == 0 {
            crate::store::open_private(&part, false, true)?;
            mtime_held = Some(meta.mtime);
        }
        let mut f = crate::store::open_private(&part, true, false)?;
        f.write_all(&bytes)?;
        f.sync_data()?;
        from += bytes.len() as u64;
        pulled += bytes.len() as u64;
        if meta.eof || bytes.is_empty() {
            if from != meta.size {
                discard(E_BLOB_SHORT, &mut refetches)?;
                from = 0;
                mtime_held = None;
                continue;
            }
            std::fs::rename(&part, dest).with_context(|| format!("rename to {}", dest.display()))?;
            return Ok(Pulled { bytes: from, pulled, at_eof: true, refetches, meta });
        }
        // More to come: what the partial holds, so a pass cut short resumes from it. Not for the last chunk, which
        // nothing resumes from: recording it rewrote the run's whole record once per file.
        progress(&Partial { bytes: from, node_size: meta.size, node_mtime: meta.mtime })?;
    }
}

/// What one pass did for one run.
#[derive(Debug, Clone, Default, Serialize)]
pub struct RunSummary {
    pub run: String,
    pub pulled_files: usize,
    pub pulled_bytes: u64,
    pub complete: bool,
    pub changed: bool,
}

/// Pull what `plan` says for every file of `manifest` that is not up to date, through `run_ref`'s file route, and note it in
/// `local`. The one place a pass turns the node's files into the lake's, for the old routes and the scope routes alike.
pub async fn pull_planned(api: &Api, run_ref: &RunRef, dir: &Path, manifest: &Manifest, local: &mut Collection, now: u64, summary: &mut RunSummary) -> Result<()> {
    for (entry, action) in plan(manifest, local, |name| local_len(&dir.join(name))) {
        let dest = dir.join(&entry.name);
        let pulled = match action {
            Action::Skip => {
                if let Some(r) = local.files.get_mut(&entry.name) {
                    r.node_size = entry.size;
                    r.node_mtime = entry.mtime;
                    r.at_eof = r.bytes >= entry.size;
                }
                continue;
            }
            Action::Blob { resume_from } => {
                let resume = local.files.get(&entry.name).and_then(|r| r.partial.clone()).filter(|p| p.bytes == resume_from);
                let name = entry.name.clone();
                let mut record = |p: &Partial| -> Result<()> {
                    local.files.entry(name.clone()).or_default().partial = Some(p.clone());
                    save_collection(dir, local)
                };
                pull_blob(api, run_ref, &entry, &dest, resume.as_ref(), &mut record).await?
            }
            other => pull_file(api, run_ref, &entry, other, &dest).await?,
        };
        summary.pulled_files += 1;
        summary.pulled_bytes += pulled.pulled;
        summary.changed = true;
        let rec = local.files.entry(entry.name.clone()).or_default();
        *rec = Collected {
            bytes: pulled.bytes,
            node_size: pulled.meta.size,
            node_mtime: pulled.meta.mtime,
            at_eof: pulled.at_eof,
            pulled_at: now,
            refetches: rec.refetches + pulled.refetches,
            partial: None,
        };
    }
    Ok(())
}

/// Move a run's completeness on by one look: `settled` is whether this look found the node's run over and every file held
/// to its end. A run is complete only when a look after the grace finds nothing to pull; a look that pulled anything, or
/// found the run open, starts it over.
pub fn settle(local: &mut Collection, settled: bool, pulled_files: usize, cadence: &Cadence, now: u64) {
    if settled && pulled_files == 0 {
        match local.settled_at {
            None => local.settled_at = Some(now),
            Some(at) if now.saturating_sub(at) >= cadence.settle_grace.as_secs() => local.complete = true,
            Some(_) => {}
        }
    } else {
        local.settled_at = None;
        local.complete = false;
    }
}

/// Completeness when the node's change feed is read (story 24, collect.by_changes): any later write to the run is a
/// change the feed names, which reopens it, so a run is complete as soon as the node says it is final and every file is
/// held: no grace. The grace of `settle` is for a node read without a feed, where a late write could go unseen.
pub fn settle_now(local: &mut Collection, held: bool, now: u64) {
    local.complete = held;
    local.settled_at = held.then_some(now);
}

/// Collect one run of one node into `dir`; the record it leaves says what it holds. Only the classes of file in
/// `classes` are taken (a reference model's run takes its records only).
pub async fn collect_run(api: &Api, node: &str, run: &str, dir: &Path, classes: &[Class], cadence: &Cadence, now: u64) -> Result<RunSummary> {
    let mut local = load_collection(dir).unwrap_or_else(|| Collection {
        node: node.to_string(),
        run: run.to_string(),
        first_collected_at: now,
        dbench_version: crate::VERSION.to_string(),
        ..Default::default()
    });
    let mut summary = RunSummary { run: run.to_string(), ..Default::default() };
    if !due(Some(&local), now, cadence) {
        summary.complete = local.complete;
        return Ok(summary);
    }
    let run_ref = RunRef::Path(run.to_string());
    let mut manifest = api.files(&run_ref).await?;
    manifest.files.retain(|f| crate::collect::parse_name(&f.name).is_some_and(|n| classes.contains(&n.class())));
    let was_complete = local.complete;
    pull_planned(api, &run_ref, dir, &manifest, &mut local, now, &mut summary).await?;
    local.node = node.to_string();
    local.job = manifest.job.clone();
    local.run_status = manifest.run_status.clone();
    local.job_state = manifest.job_state.clone();
    local.unlisted = manifest.unlisted;
    local.collected_at = now;
    local.dbench_version = crate::VERSION.to_string();
    let held = settled(&manifest) && all_at_eof(&manifest, &local);
    settle(&mut local, held, summary.pulled_files, cadence, now);
    summary.complete = local.complete;
    summary.changed |= local.complete != was_complete;
    save_collection(dir, &local)?;
    Ok(summary)
}

/// What one pass did for one node.
#[derive(Debug, Clone, Default, Serialize)]
pub struct NodeSummary {
    pub node: String,
    pub reachable: bool,
    pub runs: Vec<RunSummary>,
    pub problems: Vec<String>,
    /// What the pass did that is not a fault, for its log: a full look, and why (story 24).
    pub notes: Vec<String>,
}

/// What a pass ingests: every candidate when a full ingest is due (the first pass, or the operator's decision log
/// changed, so purges and archives are applied), else only the runs this pass's pulls changed; None when there is nothing
/// to do. A-049: ingesting every run whenever any one had changed re-read all of the lake's records on every pass.
pub fn ingest_selection(full: bool, summaries: &[NodeSummary]) -> Option<crate::ingest::inputs::Selection> {
    if full {
        return Some(crate::ingest::inputs::Selection::default());
    }
    let mut only: Vec<String> = summaries.iter().flat_map(|s| &s.runs).filter(|r| r.changed).map(|r| r.run.clone()).collect();
    only.sort();
    only.dedup();
    (!only.is_empty()).then_some(crate::ingest::inputs::Selection { all: false, only })
}

/// The operator's decision log as it stands (its length and modification time), to tell when a decision was added; None
/// while there is no log.
pub fn decisions_mark(store: &Path) -> Option<(u64, std::time::SystemTime)> {
    let state = store.parent()?;
    let meta = std::fs::metadata(bench_lake::annotations::Store::in_state_dir(state).log_path()).ok()?;
    Some((meta.len(), meta.modified().ok()?))
}

/// Whether a pass pulls this run: never an archived one, even when asked for by name; otherwise every run, or only the
/// ones asked for. A reference model's run is wanted too: its records go to the reference folder.
pub fn wanted(run: &str, only_runs: &[String], archived: &BTreeSet<String>) -> bool {
    !archived.contains(run) && (only_runs.is_empty() || only_runs.iter().any(|r| r == run))
}

/// The archived runs: the operator's decisions in the lake's annotation store (story 23), the same ones the ingest reads.
/// None known (the store can't be read) means none skipped: the ingest, which does not run on an unreadable store,
/// still leaves them out.
fn archived_runs(cfg: &Config) -> BTreeSet<String> {
    match crate::ingest::inputs::decisions(&cfg.store) {
        Ok(decided) => crate::ingest::inputs::archived_of(&decided),
        Err(e) => {
            eprintln!("dbench collect: the archived runs can't be read: {e:#}");
            BTreeSet::new()
        }
    }
}

/// Where a pass puts what it pulls: the lake for a node's runs, the reference folder for a reference model's.
#[derive(Debug, Clone, Copy)]
pub struct Lake<'a> {
    pub store: &'a Path,
    pub reference: &'a Path,
}

pub async fn collect_node(ctx: &Ctx, node: &str, lake: Lake<'_>, only_runs: &[String], archived: &BTreeSet<String>, cadence: &Cadence, now: u64) -> NodeSummary {
    collect_node_with(ctx, node, lake, only_runs, archived, cadence, now, false).await
}

/// `collect_node`, through the scope API when `scopes`. A node without `/v1/runs/scopes` is reported as old, once per run.
///
/// Through the scope API a node is read incrementally (story 24): with a point, the pass asks the node's change feed what
/// changed since and visits only the runs it names, moving the point when every one of them was collected. With no point,
/// a refused one, or a node whose dbench has no feed, it takes a full look as before; for a node with a feed, the feed's
/// head is taken first and kept as the point once every due run was collected, so nothing written during the look is
/// missed.
#[allow(clippy::too_many_arguments)]
pub async fn collect_node_with(ctx: &Ctx, node: &str, lake: Lake<'_>, only_runs: &[String], archived: &BTreeSet<String>, cadence: &Cadence, now: u64, scopes: bool) -> NodeSummary {
    use crate::client::Feed;
    let mut out = NodeSummary { node: node.to_string(), ..Default::default() };
    let api = match ctx.api(node) {
        Ok(a) => a,
        Err(e) => {
            out.problems.push(format!("{E_NODE_UNREACHABLE}: {e:#}"));
            return out;
        }
    };
    if !scopes {
        full_look(&api, node, lake, only_runs, archived, cadence, now, false, false, &mut out).await;
        return out;
    }
    let state = lake.store.parent().unwrap_or(Path::new(""));
    let why = match read_point(state, node) {
        Some(point) => match feed_look(&api, node, lake, only_runs, archived, cadence, now, &point, &mut out).await {
            FeedLook::Done => return out,
            FeedLook::Unreachable => return out,
            FeedLook::Refused(msg) => {
                if let Err(e) = remove_point(state, node) {
                    out.problems.push(format!("{E_POINT_WRITE}: {node}: the refused point could not be removed: {e}"));
                }
                format!("point refused ({msg})")
            }
            FeedLook::Old => FULL_LOOK_OLD.to_string(),
        },
        None => FULL_LOOK_NO_POINT.to_string(),
    };
    let head = if why == FULL_LOOK_OLD {
        None
    } else {
        match api.changes(crate::changes::HEAD, crate::changes::LIMIT_DEFAULT).await {
            Ok(Feed::Page(p)) => Some(p),
            Ok(Feed::Old) => {
                out.notes.push(format!("full look: {node}: {FULL_LOOK_OLD}"));
                None
            }
            Ok(Feed::Refused(msg)) => {
                out.problems.push(format!("{node}: the change feed refused its own head: {msg}"));
                None
            }
            Err(e) => {
                out.problems.push(format!("{E_NODE_UNREACHABLE}: unreachable: {e:#}"));
                return out;
            }
        }
    };
    if head.is_some() || why == FULL_LOOK_OLD {
        out.notes.push(format!("full look: {node}: {why}"));
    }
    let all_held = full_look(&api, node, lake, only_runs, archived, cadence, now, true, head.is_some(), &mut out).await;
    if let (Some(head), true) = (head, all_held) {
        keep_point(state, node, &head.next, &head.node_id, now, &mut out);
    }
    out
}

/// Why a full look was taken, as its log line says it.
const FULL_LOOK_NO_POINT: &str = "no point";
const FULL_LOOK_OLD: &str = "node software has no /v1/changes";

/// How a look through the change feed ended.
enum FeedLook {
    /// Every named run was looked at (the point moved if all were collected).
    Done,
    Refused(String),
    Old,
    Unreachable,
}

/// Ask the node's feed what changed since `point`, page by page, then collect only the runs named, and the code still owed
/// for runs not named. The point moves to the feed's last cursor only when every named run was collected.
#[allow(clippy::too_many_arguments)]
async fn feed_look(api: &Api, node: &str, lake: Lake<'_>, only_runs: &[String], archived: &BTreeSet<String>, cadence: &Cadence, now: u64, point: &Point, out: &mut NodeSummary) -> FeedLook {
    use crate::client::Feed;
    let mut after = point.cursor.clone();
    let mut node_id: String;
    let mut pages = Vec::new();
    loop {
        match api.changes(&after, crate::changes::LIMIT_DEFAULT).await {
            Ok(Feed::Page(page)) => {
                after = page.next.clone();
                node_id = page.node_id.clone();
                let more = page.more;
                pages.push(page);
                if !more {
                    break;
                }
            }
            Ok(Feed::Refused(msg)) => return FeedLook::Refused(msg),
            Ok(Feed::Old) => return FeedLook::Old,
            Err(e) => {
                out.problems.push(format!("{E_NODE_UNREACHABLE}: unreachable: {e:#}"));
                return FeedLook::Unreachable;
            }
        }
    }
    out.reachable = true;
    let named = named_runs(&pages);
    let mut all_held = true;
    for run in named.iter().filter(|r| wanted(r, only_runs, archived)) {
        all_held &= collect_one(api, node, lake, run, cadence, now, crate::scope_collect::Look::Named, true, out).await;
    }
    for run in owed_code(lake, node).into_iter().filter(|r| !named.contains(r) && wanted(r, only_runs, archived)) {
        if let Some(problem) = pull_run_code(api, lake, node, &run).await {
            out.problems.push(problem);
        }
    }
    if all_held {
        let state = lake.store.parent().unwrap_or(Path::new(""));
        keep_point(state, node, &after, &node_id, now, out);
    }
    FeedLook::Done
}

/// The runs a feed look visits: the union of those named by every page's changes and runs, once each, in order.
pub fn named_runs(pages: &[crate::changes::ChangesPage]) -> BTreeSet<String> {
    pages.iter().flat_map(|p| p.changes.iter().map(|c| c.run.clone()).chain(p.runs.iter().map(|r| r.run.clone()))).collect()
}

/// Write the node's point, or say on the pass line why it could not be: the old point stays.
fn keep_point(state: &Path, node: &str, cursor: &str, node_id: &str, now: u64, out: &mut NodeSummary) {
    let p = Point { cursor: cursor.to_string(), node_id: node_id.to_string(), at: now };
    if let Err(e) = write_point(state, node, &p) {
        out.problems.push(format!("{E_POINT_WRITE}: {node}: {e}"));
    }
}

/// The runs of this node whose code is still owed: under its own name, and the reference runs whose lake folder it filled.
fn owed_code(lake: Lake<'_>, node: &str) -> Vec<String> {
    let code = lake.store.parent().unwrap_or(Path::new("")).join(crate::lake_code::CODE_REPO);
    let mut runs = crate::lake_code::pending_runs(&code, node);
    for run in crate::lake_code::pending_runs(&code, crate::lake_code::REFERENCE_NODE) {
        let filled_by_this_node = dest_dir(lake.store, lake.reference, node, &run).and_then(|d| load_collection(&d)).is_some_and(|c| c.node == node);
        if filled_by_this_node {
            runs.push(run);
        }
    }
    runs
}

/// Today's look at every run the node lists, through the scope API when `scopes`; `feed` when the node has a change feed
/// and its head was taken before the look. True when every run looked at was collected.
#[allow(clippy::too_many_arguments)]
async fn full_look(api: &Api, node: &str, lake: Lake<'_>, only_runs: &[String], archived: &BTreeSet<String>, cadence: &Cadence, now: u64, scopes: bool, feed: bool, out: &mut NodeSummary) -> bool {
    let runs = match api.runs().await {
        Ok(r) => r,
        Err(e) => {
            out.problems.push(if e.to_string().contains("404") { format!("{E_NODE_OLD}: needs the new dbench (no /v1/runs)") } else { format!("{E_NODE_UNREACHABLE}: unreachable: {e:#}") });
            return false;
        }
    };
    out.reachable = true;
    let look = crate::scope_collect::Look::Full { feed };
    let mut all_held = true;
    for r in runs {
        if !wanted(&r.run, only_runs, archived) {
            continue;
        }
        all_held &= collect_one(api, node, lake, &r.run, cadence, now, look, scopes, out).await;
    }
    all_held
}

/// Collect one run, then its code when the run was looked at or its code is owed. False when the run could not be collected.
#[allow(clippy::too_many_arguments)]
async fn collect_one(api: &Api, node: &str, lake: Lake<'_>, run: &str, cadence: &Cadence, now: u64, look: crate::scope_collect::Look, scopes: bool, out: &mut NodeSummary) -> bool {
    let Some(dir) = dest_dir(lake.store, lake.reference, node, run) else {
        let code = if run.starts_with(REFERENCE_RUN_PREFIX) { E_REFERENCE_DEST } else { E_NOT_A_RUN_PATH };
        out.problems.push(format!("{code}: {run}: not a run path"));
        return true;
    };
    let result = if scopes {
        crate::scope_collect::collect_run_as(api, node, run, &dir, classes_for(run), cadence, now, look).await
    } else {
        collect_run(api, node, run, &dir, classes_for(run), cadence, now).await
    };
    match result {
        Ok(s) => {
            // The run's code follows its files, on the passes that looked at the run (story 23, code.lake_repo), and
            // on every pass while a pull of it has not yet succeeded (lake_code::is_pending).
            if scopes && (!s.complete || s.changed || code_owed(lake, node, run)) {
                if let Some(problem) = pull_run_code(api, lake, node, run).await {
                    out.problems.push(problem);
                }
            }
            out.runs.push(s);
            true
        }
        Err(e) if scopes && e.to_string().contains("404") && !e.to_string().contains("E-RUN-NOT-FOUND") => {
            out.problems.push(format!("{E_NODE_OLD}: {run}: needs the new dbench (no /v1/runs/scopes)"));
            false
        }
        Err(e) => {
            out.problems.push(format!("{run}: {e:#}"));
            false
        }
    }
}

/// Pulls a run's new commits into the lake's code repository (`<state>/code.git`, beside the store). A reference run's
/// refs are under `reference`, as its files are in the reference folder whichever node ran it. Returns the line to log
/// when the code could not be pulled; the run's files are kept either way.
async fn pull_run_code(api: &crate::client::Api, lake: Lake<'_>, node: &str, run: &str) -> Option<String> {
    use crate::lake_code::{self, Pulled};
    let (code, segment) = code_place(lake, node, run);
    let (mut owed, mut problem) = match lake_code::pull_code(api, &code, segment, run).await {
        Ok(Pulled::NothingNew | Pulled::Applied { .. } | Pulled::NoCode(_)) => (false, None),
        Ok(Pulled::EndpointMissing) => {
            (true, Some(format!("{}: {run}: needs the new dbench (no /v1/runs/code)", lake_code::E_CODE_ENDPOINT_MISSING)))
        }
        Err(e) => (true, Some(format!("{run}: code: {e:#}"))),
    };
    // A bundle can leave a story's tag out (lake_code): the record, pulled just before, says where each story ended.
    if let (false, Some(dir)) = (owed, dest_dir(lake.store, lake.reference, node, run)) {
        let (at, segment, name) = (code.clone(), segment.to_string(), run.to_string());
        let set = tokio::task::spawn_blocking(move || lake_code::refs_from_record(&at, &segment, &name, &dir))
            .await
            .map_err(anyhow::Error::from)
            .and_then(|r| r);
        if let Err(e) = set {
            (owed, problem) = (true, Some(format!("{run}: code: story refs: {e:#}")));
        }
    }
    let noted = if owed { lake_code::mark_pending(&code, segment, run) } else { lake_code::clear_pending(&code, segment, run) };
    match (problem, noted) {
        (p, Ok(())) => p,
        (p, Err(e)) => Some(format!("{}{run}: code: the pending note could not be kept: {e:#}", p.map(|p| p + "; ").unwrap_or_default())),
    }
}

/// The lake's code repository and the node segment of a run's refs there: `reference` for a reference run.
fn code_place<'a>(lake: Lake<'_>, node: &'a str, run: &str) -> (PathBuf, &'a str) {
    let code = lake.store.parent().unwrap_or(Path::new("")).join(crate::lake_code::CODE_REPO);
    (code, if run.starts_with(REFERENCE_RUN_PREFIX) { crate::lake_code::REFERENCE_NODE } else { node })
}

/// A pull of the run's code has not yet succeeded.
fn code_owed(lake: Lake<'_>, node: &str, run: &str) -> bool {
    let (code, segment) = code_place(lake, node, run);
    crate::lake_code::is_pending(&code, segment, run)
}

/// The free bytes of the disk that holds `path`, as the system counts them for a write that matters: on macOS the
/// volume's capacity for important usage, which includes space the system frees on demand (local snapshots, caches) and
/// is what Finder shows; statvfs leaves that out, and the collector held for hours at 6 to 9.7 GB while the volume had
/// more (A-049). Elsewhere, and if macOS cannot say, statvfs.
pub fn free_bytes(path: &Path) -> std::io::Result<u64> {
    let plain = statvfs_available(path)?;
    Ok(important_capacity(path).unwrap_or(plain))
}

#[cfg(target_os = "macos")]
mod important {
    //! CoreFoundation's `kCFURLVolumeAvailableCapacityForImportantUsageKey` for a path, through its C interface. The
    //! framework is opened on first use, not linked: a linked CoreFoundation starts in every dbench process, 4.3 MB of
    //! resident memory for commands that never ask for free space.
    use std::ffi::{c_void, CStr};
    use std::sync::OnceLock;
    type CFTypeRef = *const c_void;
    type CFIndex = isize;
    const K_CF_NUMBER_SINT64_TYPE: CFIndex = 4;
    const NOT_A_DIRECTORY: u8 = 0;
    const FRAMEWORK: &CStr = c"/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation";

    type CreateUrl = unsafe extern "C" fn(CFTypeRef, *const u8, CFIndex, u8) -> CFTypeRef;
    type CopyProperty = unsafe extern "C" fn(CFTypeRef, CFTypeRef, *mut CFTypeRef, *mut CFTypeRef) -> u8;
    type NumberValue = unsafe extern "C" fn(CFTypeRef, CFIndex, *mut c_void) -> u8;
    type Release = unsafe extern "C" fn(CFTypeRef);
    type Symbol = *mut c_void;

    struct Cf {
        key: CFTypeRef,
        create_url: CreateUrl,
        copy_property: CopyProperty,
        number_value: NumberValue,
        release: Release,
    }
    // SAFETY: the key is an immutable CFString constant and the rest are function pointers; CoreFoundation's functions
    // used here are safe to call from any thread.
    unsafe impl Send for Cf {}
    unsafe impl Sync for Cf {}

    fn symbol(handle: *mut c_void, name: &CStr) -> Option<*mut c_void> {
        // SAFETY: `handle` is a live dlopen handle and `name` a NUL-terminated symbol name.
        let p = unsafe { libc::dlsym(handle, name.as_ptr()) };
        (!p.is_null()).then_some(p)
    }

    fn open() -> Option<Cf> {
        // SAFETY: a NUL-terminated path to a system framework; the handle is kept for the life of the process.
        let h = unsafe { libc::dlopen(FRAMEWORK.as_ptr(), libc::RTLD_LAZY | libc::RTLD_LOCAL) };
        if h.is_null() {
            return None;
        }
        let key_slot = symbol(h, c"kCFURLVolumeAvailableCapacityForImportantUsageKey")?;
        // SAFETY: each symbol is the CoreFoundation function or constant of that name, with the C signature declared
        // in `Cf`; the constant's symbol is the address of a CFStringRef.
        unsafe {
            Some(Cf {
                key: *(key_slot as *const CFTypeRef),
                create_url: std::mem::transmute::<Symbol, CreateUrl>(symbol(h, c"CFURLCreateFromFileSystemRepresentation")?),
                copy_property: std::mem::transmute::<Symbol, CopyProperty>(symbol(h, c"CFURLCopyResourcePropertyForKey")?),
                number_value: std::mem::transmute::<Symbol, NumberValue>(symbol(h, c"CFNumberGetValue")?),
                release: std::mem::transmute::<Symbol, Release>(symbol(h, c"CFRelease")?),
            })
        }
    }

    pub fn capacity(path: &[u8]) -> Option<u64> {
        static CF: OnceLock<Option<Cf>> = OnceLock::new();
        let cf = CF.get_or_init(open).as_ref()?;
        // SAFETY: the buffer and its length describe `path`, which outlives the call; a null allocator is the default.
        let url = unsafe { (cf.create_url)(std::ptr::null(), path.as_ptr(), path.len() as CFIndex, NOT_A_DIRECTORY) };
        if url.is_null() {
            return None;
        }
        let mut value: CFTypeRef = std::ptr::null();
        // SAFETY: `url` is a live CFURL made above; the key is the framework's constant; `value` receives a retained
        // CFNumber or stays null; a null error pointer asks for no error object.
        let ok = unsafe { (cf.copy_property)(url, cf.key, &mut value, std::ptr::null_mut()) };
        // SAFETY: `url` was created above and is released once.
        unsafe { (cf.release)(url) };
        if ok == 0 || value.is_null() {
            return None;
        }
        let mut n: i64 = 0;
        // SAFETY: `value` is the CFNumber the property call returned, read as a 64-bit integer into `n`.
        let got = unsafe { (cf.number_value)(value, K_CF_NUMBER_SINT64_TYPE, &mut n as *mut i64 as *mut c_void) };
        // SAFETY: `value` was returned retained by a Copy function and is released once.
        unsafe { (cf.release)(value) };
        (got != 0 && n >= 0).then_some(n as u64)
    }
}

/// The volume's capacity for important usage (macOS); None elsewhere, for a missing path, or when the system cannot say.
pub fn important_capacity(path: &Path) -> Option<u64> {
    #[cfg(target_os = "macos")]
    {
        use std::os::unix::ffi::OsStrExt;
        if !path.exists() {
            return None;
        }
        important::capacity(path.as_os_str().as_bytes())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = path;
        None
    }
}

/// The bytes statvfs says an unprivileged process can write on the disk that holds `path`.
pub fn statvfs_available(path: &Path) -> std::io::Result<u64> {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(path.as_os_str().as_bytes()).map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidInput, e))?;
    // SAFETY: an all-zero statvfs is a valid value to pass for the call to fill in.
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    // SAFETY: `c` is a NUL-terminated path that outlives the call, and `s` is a statvfs the call writes into.
    if unsafe { libc::statvfs(c.as_ptr(), &mut s) } != 0 {
        return Err(std::io::Error::last_os_error());
    }
    Ok((s.f_bavail as u64).saturating_mul(s.f_frsize as u64))
}

/// What the pass does about disk space: pull, or hold with a line that says why. Taken once, before any file is pulled.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SpaceDecision {
    Pull,
    Hold(String),
}

/// `free < margin` holds; exactly at the margin pulls. A reading that cannot be taken holds, and never guesses.
pub fn space_decision(free: std::io::Result<u64>, margin_gib: u64) -> SpaceDecision {
    let margin = margin_gib.saturating_mul(BYTES_PER_GIB);
    match free {
        Ok(f) if f >= margin => SpaceDecision::Pull,
        Ok(f) => SpaceDecision::Hold(format!("holding: {f} bytes free on the lake's disk, below the margin of {margin} bytes ({margin_gib} GiB)")),
        Err(e) => SpaceDecision::Hold(format!("holding: could not read the lake's free space ({e})")),
    }
}

/// One pass over the nodes, then the ingest of what changed.
/// One pass: pull from every node, then ingest what changed (`full`: everything, see `ingest_selection`).
pub async fn pass(ctx: &Ctx, cfg: &Config, cadence: &Cadence, full: bool, now: u64) -> Result<Vec<NodeSummary>> {
    pass_profiled(ctx, cfg, cadence, full, now, &mut Profile::default()).await
}

/// One line for the log: how long the pass took, what took it, and how much of the time the collector is busy.
pub fn pass_log_line(profile: &Profile, wall: f64, idle: Duration, top: usize) -> String {
    let idle = idle.as_secs_f64();
    let busy = if wall + idle > 0.0 { wall / (wall + idle) * 100.0 } else { 0.0 };
    format!("dbench collect: pass {} | idle {idle:.0} s, busy {busy:.0}% of the time", profile.line(wall, top))
}

/// `pass`, charging where its time went to `profile`.
pub async fn pass_profiled(ctx: &Ctx, cfg: &Config, cadence: &Cadence, full: bool, now: u64, profile: &mut Profile) -> Result<Vec<NodeSummary>> {
    crate::store::create_private_dir_all(&cfg.store)?;
    let free = profile.time("pass.free_space", || (cfg.free_bytes)(&cfg.store));
    if let SpaceDecision::Hold(line) = space_decision(free, cfg.free_space_margin_gib) {
        eprintln!("dbench collect: {line}");
        return Ok(Vec::new());
    }
    let names: Vec<String> = if cfg.nodes.is_empty() { ctx.nodes.keys().cloned().collect() } else { cfg.nodes.clone() };
    let archived = profile.time("pass.archived", || archived_runs(cfg));
    let lake = Lake { store: &cfg.store, reference: &cfg.reference };
    let futs = names.iter().map(|n| collect_node_with(ctx, n, lake, &cfg.runs, &archived, cadence, now, cfg.scopes));
    let nodes_started = std::time::Instant::now();
    let summaries = futures_util::future::join_all(futs).await;
    profile.record("pass.nodes", nodes_started.elapsed().as_secs_f64(), summaries.iter().flat_map(|s| &s.runs).map(|r| r.pulled_bytes).sum());
    for s in &summaries {
        for n in &s.notes {
            eprintln!("dbench collect: {n}");
        }
        for p in &s.problems {
            eprintln!("dbench collect: {}: {p}", s.node);
        }
    }
    if let Some(repo) = cfg.repo.as_ref().filter(|_| !cfg.no_ingest) {
        if let Some(sel) = ingest_selection(full, &summaries) {
            let store = cfg.store.clone();
            let db_path = cfg.db.clone();
            let repo = repo.clone();
            let reference = cfg.reference.clone();
            let worktree = cfg.worktree;
            let (summary, setup) = tokio::task::spawn_blocking(move || -> Result<(crate::ingest::inputs::Summary, Profile)> {
                let mut setup = Profile::default();
                let published: Box<dyn crate::ingest::inputs::Published> = if worktree {
                    Box::new(crate::ingest::inputs::TreeSource { root: repo })
                } else {
                    Box::new(crate::ingest::inputs::LakeSource::new(&store, &reference))
                };
                if let Some(dir) = db_path.parent() {
                    std::fs::create_dir_all(dir)?;
                }
                let mut db = setup.time("pass.db_open", || crate::ingest::db::Db::open(&db_path))?;
                let summary = crate::ingest::inputs::run(&mut db, published.as_ref(), &store, &sel, now as f64)?;
                Ok((summary, setup))
            })
            .await??;
            profile.merge(&setup);
            profile.merge(&summary.profile);
            if summary.ingested > 0 {
                eprintln!("dbench collect: ingested {} story runs, {} requests placed ({:.1} s)", summary.ingested, summary.requests, summary.seconds);
            }
            // The analytics layer is derived from the warehouse; its failure never stops collection.
            let warehouse = cfg.db.clone();
            let ingested = summary.ingested;
            match tokio::task::spawn_blocking(move || crate::analytics::after_ingest_profiled(&warehouse, ingested, now as f64)).await {
                Ok((line, analysed)) => {
                    profile.merge(&analysed);
                    if let Some(line) = line {
                        eprintln!("dbench collect: {line}");
                    }
                }
                Err(e) => eprintln!("dbench collect: analytics: {e}"),
            }
        }
    }
    Ok(summaries)
}

/// The reads of the free bytes of a path; the one place a pass takes the reading, so a test can set it.
pub type FreeBytes = fn(&Path) -> std::io::Result<u64>;

/// The resolved settings of a collect command.
#[derive(Debug, Clone)]
pub struct Config {
    pub store: PathBuf,
    /// Where a reference model's runs go: `<reference>/<pack>/<stack>/<run>`.
    pub reference: PathBuf,
    pub db: PathBuf,
    pub repo: Option<PathBuf>,
    pub worktree: bool,
    pub api: Option<String>,
    pub nodes: Vec<String>,
    pub runs: Vec<String>,
    pub no_ingest: bool,
    /// Pull through the scope API (`scope_collect`) instead of whole-file ranges.
    pub scopes: bool,
    /// The lake's disk must have at least this many GiB free for a pass to pull anything.
    pub free_space_margin_gib: u64,
    pub free_bytes: FreeBytes,
}

impl Default for Config {
    fn default() -> Config {
        Config {
            store: PathBuf::new(),
            reference: PathBuf::new(),
            db: PathBuf::new(),
            repo: None,
            worktree: false,
            api: None,
            nodes: Vec::new(),
            runs: Vec::new(),
            no_ingest: false,
            scopes: false,
            free_space_margin_gib: crate::cli::DEFAULT_FREE_SPACE_MARGIN_GIB,
            free_bytes,
        }
    }
}

pub fn resolve(ctx: &Ctx, args: &CollectArgs) -> Result<Config> {
    let store = args.store.clone().or_else(|| ctx.collect.store.clone()).context("--store, or [collect] store in nodes.toml: where the lake is")?;
    let db = args.db.clone().or_else(|| ctx.collect.db.clone()).context("--db, or [collect] db in nodes.toml: the conversation database")?;
    let repo = args.repo.clone().or_else(|| ctx.collect.repo.clone());
    anyhow::ensure!(repo.is_some() || args.no_ingest, "--repo, or [collect] repo in nodes.toml: the host checkout, whose archived markers the ingest reads (or --no-ingest)");
    let api = args.api.clone().or_else(|| ctx.collect.api.clone()).unwrap_or_else(|| crate::cli::DEFAULT_API_BIND.to_string());
    let reference = args
        .reference
        .clone()
        .or_else(|| ctx.collect.reference.clone())
        .unwrap_or_else(|| store.parent().unwrap_or(Path::new("")).join(crate::cli::DEFAULT_REFERENCE_DIR));
    Ok(Config {
        store,
        reference,
        db,
        repo,
        worktree: args.worktree,
        api: (api != NO_API).then_some(api),
        nodes: args.nodes.clone(),
        runs: args.runs.clone(),
        no_ingest: args.no_ingest,
        scopes: args.scopes,
        free_space_margin_gib: args.free_space_margin_gib,
        free_bytes,
    })
}

pub async fn cmd_collect(ctx: &Ctx, args: &CollectArgs) -> Result<()> {
    if args.list_rules {
        print!("{}", crate::collect::list_rules());
        return Ok(());
    }
    let cfg = resolve(ctx, args)?;
    let cadence = Cadence {
        running_poll: Duration::from_millis(args.running_poll_ms),
        finished_recheck: Duration::from_millis(args.finished_recheck_ms),
        settle_grace: Duration::from_millis(args.settle_grace_ms),
    };
    crate::store::create_private_dir_all(&cfg.store)?;
    if args.once {
        let summaries = pass(ctx, &cfg, &cadence, true, now_secs()).await?;
        if ctx.json {
            println!("{}", serde_json::to_string_pretty(&summaries)?);
        } else {
            for s in &summaries {
                let pulled: u64 = s.runs.iter().map(|r| r.pulled_bytes).sum();
                println!(
                    "{:<12} {} runs, {} complete, {} bytes pulled{}",
                    s.node,
                    s.runs.len(),
                    s.runs.iter().filter(|r| r.complete).count(),
                    pulled,
                    if s.reachable { "" } else { " (unreachable)" }
                );
            }
        }
        return Ok(());
    }
    if let Some(bind) = cfg.api.clone() {
        let shared = crate::conversation_api::Shared::with_lake(cfg.db.clone(), cfg.store.clone(), cfg.reference.clone());
        tokio::spawn(async move {
            if let Err(e) = crate::conversation_api::serve(&bind, shared).await {
                eprintln!("dbench collect: conversation API: {e:#}");
            }
        });
    }
    // A full ingest on the first pass (whatever changed while the collector was stopped) and whenever the operator's
    // decision log changes; otherwise each pass ingests only the runs it pulled something new for.
    let mut ingested_mark: Option<Option<(u64, std::time::SystemTime)>> = None;
    loop {
        let mark = decisions_mark(&cfg.store);
        let full = ingested_mark.as_ref() != Some(&mark);
        let started = std::time::Instant::now();
        let mut profile = Profile::default();
        match pass_profiled(ctx, &cfg, &cadence, full, now_secs(), &mut profile).await {
            Ok(_) if full => ingested_mark = Some(mark),
            Ok(_) => {}
            Err(e) => eprintln!("dbench collect: {e:#}"),
        }
        eprintln!("{}", pass_log_line(&profile, started.elapsed().as_secs_f64(), cadence.running_poll, crate::profile::LOG_TOP_PHASES));
        tokio::time::sleep(cadence.running_poll).await;
    }
}

#[cfg(test)]
#[path = "collector_points_test.rs"]
mod points_tests;

#[cfg(test)]
#[path = "collector_settle_test.rs"]
mod settle_tests;

#[cfg(test)]
mod tests {
    use super::*;
    use crate::collect::{FileEntry, FileKind};

    fn summary_of(node: &str, runs: &[(&str, bool)]) -> NodeSummary {
        NodeSummary {
            node: node.into(),
            reachable: true,
            runs: runs.iter().map(|(r, changed)| RunSummary { run: r.to_string(), changed: *changed, ..Default::default() }).collect(),
            problems: vec![],
            notes: vec![],
        }
    }

    #[test]
    fn a_pass_ingests_only_the_runs_it_changed_and_everything_only_when_a_full_ingest_is_due() {
        // A-049: every pass re-read every run's records (64 runs, about 350 MiB) because any one run had changed.
        let (a, b) = ("combinations/a/benchmarks/vidi/r1", "combinations/a/benchmarks/vidi/r2");
        let quiet = [summary_of("n1", &[(a, false), (b, false)])];
        assert!(ingest_selection(false, &quiet).is_none(), "nothing changed: no ingest");
        let one = [summary_of("n1", &[(a, false), (b, true)]), summary_of("n2", &[(b, true)])];
        let sel = ingest_selection(false, &one).expect("an ingest");
        assert_eq!((sel.all, sel.only), (false, vec![b.to_string()]), "only the changed run, once");
        let full = ingest_selection(true, &quiet).expect("a full ingest");
        assert!(!full.all && full.only.is_empty(), "every candidate, unchanged ones skipped by their digest");
        assert!(ingest_selection(true, &one).unwrap().only.is_empty(), "a full ingest covers the changed runs too");
    }

    #[test]
    fn the_decision_log_mark_changes_when_a_decision_is_added() {
        use bench_lake::annotations::{Kind, Op, Request, Store};
        let dir = std::env::temp_dir().join(format!("dbench-decisions-mark-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let store = dir.join("collected");
        std::fs::create_dir_all(&store).unwrap();
        let before = decisions_mark(&store);
        let req = Request { op: Op::Set, kind: Kind::Archived, run: "combinations/a/b/c/d/e/f-g/benchmarks/vidi/r1".into(), story: None, reason: "r".into(), by: "t".into() };
        Store::in_state_dir(&dir).append(&req, "2026-11-05T00:00:00Z").unwrap();
        let after = decisions_mark(&store);
        assert_ne!(before, after);
        assert_eq!(decisions_mark(&store), after, "unchanged when nothing is added");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn an_archived_run_is_never_pulled_even_when_asked_for_and_only_runs_still_narrows() {
        let old = "combinations/a/benchmarks/vidi/canvas-01";
        let new = "combinations/a/benchmarks/vidi/v2-r1";
        let archived = std::collections::BTreeSet::from([old.to_string()]);
        assert!(!wanted(old, &[], &archived));
        assert!(wanted(new, &[], &archived));
        assert!(!wanted(old, &[old.to_string()], &archived));
        assert!(wanted(new, &[new.to_string()], &archived));
        assert!(!wanted(new, &["combinations/b/benchmarks/vidi/v2-r1".to_string()], &archived));
    }

    fn manifest(files: &[(&str, FileKind, u64, f64)], state: Option<&str>, job_state: Option<&str>) -> Manifest {
        Manifest {
            run: "combinations/a/b/benchmarks/p/r1".into(),
            job: job_state.map(|_| "j".into()),
            run_status: state.map(|s| RunStatus { state: s.into(), at: None }),
            job_state: job_state.map(String::from),
            files: files.iter().map(|(n, k, s, m)| FileEntry { name: n.to_string(), kind: *k, size: *s, mtime: *m }).collect(),
            unlisted: 0,
        }
    }

    fn cadence() -> Cadence {
        Cadence { running_poll: Duration::from_secs(10), finished_recheck: Duration::from_secs(3600), settle_grace: Duration::from_secs(60) }
    }

    #[test]
    fn plan_skips_unchanged_pulls_growth_refetches_a_shrunk_file_and_rewrites_whole_files() {
        let m = manifest(
            &[("server.log", FileKind::Append, 100, 1.0), ("stories/01/agent-events.jsonl", FileKind::Append, 50, 2.0), ("progress.json", FileKind::Whole, 10, 3.0), ("proxy.log", FileKind::Append, 7, 4.0)],
            Some("started"),
            Some("running"),
        );
        let mut local = Collection::default();
        local.files.insert("progress.json".into(), Collected { bytes: 10, node_size: 10, node_mtime: 3.0, at_eof: true, pulled_at: 1, refetches: 0, partial: None });
        let len = |name: &str| match name {
            "server.log" => 100,
            "stories/01/agent-events.jsonl" => 80,
            "progress.json" => 10,
            _ => 0,
        };
        let got: Vec<(String, Action)> = plan(&m, &local, len).into_iter().map(|(f, a)| (f.name, a)).collect();
        assert_eq!(
            got,
            [
                ("server.log".to_string(), Action::Skip),
                ("stories/01/agent-events.jsonl".to_string(), Action::Refetch),
                ("progress.json".to_string(), Action::Skip),
                ("proxy.log".to_string(), Action::Append { from: 0 }),
            ]
        );
        // The whole file changed on the node: fetched again.
        local.files.get_mut("progress.json").unwrap().node_mtime = 2.5;
        assert_eq!(plan(&m, &local, len)[2].1, Action::Whole);
        // An append-only file that grew: from the local length.
        let grown = |name: &str| if name == "server.log" { 60 } else { len(name) };
        assert_eq!(plan(&m, &local, grown)[0].1, Action::Append { from: 60 });
    }

    #[test]
    fn settled_needs_a_final_run_status_and_a_terminal_or_absent_job() {
        assert!(settled(&manifest(&[], Some("finished"), None)));
        assert!(settled(&manifest(&[], Some("failed"), Some("done"))));
        assert!(settled(&manifest(&[], Some("stopped"), Some("cancelled"))));
        assert!(!settled(&manifest(&[], Some("finished"), Some("running"))));
        assert!(!settled(&manifest(&[], Some("started"), None)));
        assert!(!settled(&manifest(&[], None, Some("done"))));
    }

    #[test]
    fn complete_only_after_every_file_is_at_eof_and_due_follows_the_cadence() {
        let m = manifest(&[("server.log", FileKind::Append, 100, 1.0)], Some("finished"), None);
        let mut local = Collection::default();
        assert!(!all_at_eof(&m, &local));
        local.files.insert("server.log".into(), Collected { bytes: 100, node_size: 100, node_mtime: 1.0, at_eof: true, pulled_at: 1, refetches: 0, partial: None });
        assert!(all_at_eof(&m, &local));
        local.files.get_mut("server.log").unwrap().node_mtime = 2.0;
        assert!(!all_at_eof(&m, &local));
        let c = cadence();
        assert!(due(None, 1000, &c));
        local.complete = false;
        local.collected_at = 999;
        assert!(due(Some(&local), 1000, &c));
        local.complete = true;
        assert!(!due(Some(&local), 1000, &c));
        assert!(due(Some(&local), 999 + 3600, &c));
    }

    #[test]
    fn a_run_path_is_a_reference_run_or_a_combination_run_and_nothing_else() {
        // A combination run: under combinations/, `benchmarks/<pack>/<run>` at its end.
        assert!(is_run_path("combinations/a/b/c/d/benchmarks/p/r1"));
        // The same shape under another top directory, or with something else where `benchmarks` goes.
        assert!(!is_run_path("other/a/b/c/d/benchmarks/p/r1"));
        assert!(!is_run_path("combinations/a/b/c/d/results/p/r1"));
        // Too few segments to hold a combination and its run.
        assert!(!is_run_path("combinations/benchmarks/p/r1"));
        // A reference run has exactly stack, pack and run after the prefix.
        assert!(is_run_path("benchmarks/reference/vidi/opus-5.5/run-3"));
        assert!(!is_run_path("benchmarks/reference/vidi/opus-5.5"));
        assert!(!is_run_path("benchmarks/reference/vidi/opus-5.5/run-3/extra"));
        // Not a valid directory at all.
        assert!(!is_run_path("../x/benchmarks/p/r1"));
        assert!(!is_run_path(""));
    }

    #[test]
    fn store_dir_rejects_a_run_path_the_node_should_not_have_sent() {
        let store = Path::new("/lake");
        assert_eq!(store_dir(store, "node-a", "combinations/a/benchmarks/p/r1"), Some(PathBuf::from("/lake/node-a/combinations/a/benchmarks/p/r1")));
        assert!(store_dir(store, "node-a", "../etc").is_none());
        assert!(store_dir(store, "node-a", "/etc").is_none());
        assert!(store_dir(store, "../x", "combinations/a/benchmarks/p/r1").is_none());
    }

    fn config(repo: Option<PathBuf>, worktree: bool) -> Config {
        Config { store: PathBuf::from("/lake"), db: PathBuf::from("/db"), repo, worktree, api: None, nodes: vec![], runs: vec![], no_ingest: false, ..Default::default() }
    }

    fn scratch(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dbench-collector-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }


    const ARCHIVED_COMBINATION_RUN: &str = "combinations/q/w/v/os/m/llamacpp-pi/benchmarks/vidi/canvas-01";
    const ARCHIVED_REFERENCE_RUN: &str = "benchmarks/reference/vidi/opus-5.5/run-2";
    const INVALID_RUN: &str = "combinations/q/w/v/os/m/llamacpp-pi/benchmarks/vidi/v2-r1";

    /// A lake state whose annotation store archives two runs and marks a third invalid.
    fn decide(state: &Path) {
        use bench_lake::annotations::{Kind, Op, Request, Store};
        let store = Store::in_state_dir(state);
        for (kind, run) in [(Kind::Archived, ARCHIVED_COMBINATION_RUN), (Kind::Archived, ARCHIVED_REFERENCE_RUN), (Kind::Invalid, INVALID_RUN)] {
            let req = Request { op: Op::Set, kind, run: run.to_string(), story: None, reason: "r".into(), by: "t".into() };
            store.append(&req, "2026-11-04T00:00:00Z").unwrap();
        }
    }

    fn config_at(state: &Path) -> Config {
        Config { store: state.join("collected"), ..config(None, false) }
    }

    #[test]
    fn the_archived_runs_are_the_operators_decisions_beside_the_lake_and_an_unreadable_store_means_none_skipped() {
        // No store beside the lake: nothing is known, nothing is skipped.
        let empty = scratch("archived-none");
        assert_eq!(archived_runs(&config_at(&empty)), BTreeSet::new());
        // The store's archived runs, combination and reference alike; an invalid run is not archived. No checkout is read.
        let state = scratch("archived-store");
        decide(&state);
        let both = BTreeSet::from([ARCHIVED_COMBINATION_RUN.to_string(), ARCHIVED_REFERENCE_RUN.to_string()]);
        assert_eq!(archived_runs(&config_at(&state)), both);
        // A store that cannot be read: none known, none skipped (the ingest refuses to run on it, so leaves none in).
        std::fs::write(state.join("annotations/log.jsonl"), "not json\n").unwrap();
        assert_eq!(archived_runs(&config_at(&state)), BTreeSet::new());
        for d in [empty, state] {
            std::fs::remove_dir_all(d).unwrap();
        }
    }

    fn collect_args(extra: &[&str]) -> CollectArgs {
        let mut argv = vec!["dbench", "collect"];
        argv.extend(extra);
        match <crate::cli::Cli as clap::Parser>::try_parse_from(argv).unwrap().cmd {
            crate::cli::Cmd::Collect(a) => a,
            other => panic!("{other:?}"),
        }
    }

    fn ctx_with(collect: crate::client::CollectEntry) -> Ctx {
        Ctx { nodes: BTreeMap::new(), collect, json: false }
    }

    #[test]
    fn collect_settings_come_from_the_command_line_then_nodes_toml_and_the_records_repo_is_required_to_ingest() {
        let file = crate::client::CollectEntry { store: Some("/f/lake".into()), db: Some("/f/db".into()), repo: Some("/f/repo".into()), api: Some("127.0.0.1:9".into()), reference: None };
        let c = resolve(&ctx_with(file.clone()), &collect_args(&[])).unwrap();
        assert_eq!((c.store, c.db, c.repo, c.api), ("/f/lake".into(), "/f/db".into(), Some("/f/repo".into()), Some("127.0.0.1:9".to_string())));
        // The command line wins over the file, and "none" turns the API off.
        let c = resolve(&ctx_with(file), &collect_args(&["--store", "/c/lake", "--db", "/c/db", "--repo", "/c/repo", "--api", "none", "--node", "n1", "--run", "r1", "--worktree"])).unwrap();
        assert_eq!((c.store, c.db, c.repo, c.api, c.nodes, c.runs, c.worktree, c.no_ingest), ("/c/lake".into(), "/c/db".into(), Some("/c/repo".into()), None, vec!["n1".to_string()], vec!["r1".to_string()], true, false));
        // The API defaults to the built-in address.
        let only_paths = crate::client::CollectEntry { store: Some("/f/lake".into()), db: Some("/f/db".into()), repo: Some("/f/repo".into()), api: None, reference: None };
        assert_eq!(resolve(&ctx_with(only_paths), &collect_args(&[])).unwrap().api.as_deref(), Some(crate::cli::DEFAULT_API_BIND));
        // Without a repository there is nothing to ingest from, unless ingest is off.
        let no_repo = crate::client::CollectEntry { store: Some("/f/lake".into()), db: Some("/f/db".into()), repo: None, api: None, reference: None };
        let err = resolve(&ctx_with(no_repo.clone()), &collect_args(&[])).unwrap_err().to_string();
        assert!(err.contains("--repo") && err.contains("--no-ingest"), "{err}");
        assert!(resolve(&ctx_with(no_repo), &collect_args(&["--no-ingest"])).unwrap().no_ingest);
        // The lake and the database are required in either case.
        let err = resolve(&ctx_with(Default::default()), &collect_args(&["--no-ingest"])).unwrap_err().to_string();
        assert!(err.contains("--store"), "{err}");
        let only_store = crate::client::CollectEntry { store: Some("/f/lake".into()), ..Default::default() };
        let err = resolve(&ctx_with(only_store), &collect_args(&["--no-ingest"])).unwrap_err().to_string();
        assert!(err.contains("--db"), "{err}");
    }

    #[test]
    fn collection_json_round_trips_and_has_no_error_field() {
        let mut c = Collection { node: "n".into(), run: "r".into(), complete: true, first_collected_at: 1, collected_at: 2, settled_at: Some(2), dbench_version: "v".into(), ..Default::default() };
        c.files.insert("server.log".into(), Collected { bytes: 3, node_size: 3, node_mtime: 1.5, at_eof: true, pulled_at: 2, refetches: 1, partial: None });
        let text = serde_json::to_string_pretty(&c).unwrap();
        assert!(!text.contains("error") && !text.contains("reason") && !text.contains("problem"), "{text}");
        assert_eq!(serde_json::from_str::<Collection>(&text).unwrap(), c);
    }
}
