# The collector

Documented from the checked-out `main`, commit `0c8a7c95c`. Paths are relative to the repository root. Source is the
truth. Items marked **[unverified]** could not be confirmed from the code.

Related chapters: [lake layout](../data/lake-layout.md), [code repository](../data/code-repository.md),
[warehouse](warehouse.md), [bench-lake](bench-lake.md), [sequence diagrams](../architecture/seq-collection.md),
[repair](../repair/collector-and-data.md).

## 1. Purpose

The collector is the process on `<collector-host>` that copies what every node has produced into the lake. It pulls.
Nodes push nothing and keep nothing extra. In one loop it:

1. asks each node what changed,
2. pulls the new bytes of each allowed file into `<state>/collected` (or `<state>/reference`),
3. pulls the run's new git commits into `<state>/code.git`,
4. records what it holds in `collection.json` beside each run's files,
5. loads changed stories into the warehouse and updates the analytics file,
6. serves the conversation API (port 7761), and on the same port a read-only MCP endpoint (`/mcp`, section 20) for
   querying runs.

It is started as `dbench collect` or as `dbench-collector`. Both call `collector::cmd_collect`
(`tools/dbench/src/main.rs`, `tools/dbench/src/bin/dbench-collector.rs`). The second name only makes the process easy
to tell apart from a node's `dbench serve`.

## 2. Terms

| Term | Meaning |
|---|---|
| run directory / run id | Repository-relative path of a run: `combinations/<family>/<version>/<variant>/<os>/<machine>/<engine>-<client>/benchmarks/<pack>/<run>`, or `benchmarks/reference/<pack>/<stack>/<run>` |
| copy | One folder in the lake holding one run, from one node |
| record file | A file the harness publishes (scores, summaries, compact log). Class `Record` |
| raw file | A full uncompacted stream or machine reading. Class `Raw` |
| change feed | The node route `GET /v1/changes` |
| point | The cursor the collector keeps per node: how far it has read that node's feed |
| scope mode | `--scopes`: the node is read through the scope routes and the change feed |
| classic mode | Without `--scopes`: every run is described on every pass through `/v1/runs/files` |
| look | One visit to a node or to a run in one pass |

## 3. Components

```mermaid
flowchart LR
  subgraph host["collector host"]
    loop["pass loop<br/>collector.rs"]
    scope["run collector<br/>scope_collect.rs"]
    pull["file transfer<br/>pull_file, pull_blob"]
    code["code puller<br/>lake_code.rs"]
    ing["ingest<br/>ingest/"]
    ana["analytics<br/>analytics/"]
    api["conversation API<br/>conversation_api.rs"]
  end
  node["node<br/>dbench serve"]
  lake[("lake<br/>collected, reference")]
  git[("code.git")]
  wh[("conversations.db")]
  an[("analytics.db")]
  loop -->|"GET /v1/changes, /v1/runs"| node
  loop --> scope
  scope --> pull
  pull -->|"files and events"| node
  pull --> lake
  loop --> code
  code -->|"GET /v1/runs/code"| node
  code --> git
  loop --> ing
  ing --> lake
  ing --> wh
  loop --> ana
  ana --> wh
  ana --> an
  api --> wh
  api --> an
```

### Source map

| File | What it holds |
|---|---|
| `tools/dbench/src/collector.rs` | Pass loop, node looks, points, transfer (`plan`, `pull_file`, `pull_blob`, `pull_planned`), completeness, disk guard, configuration |
| `tools/dbench/src/scope_collect.rs` | Collecting one run through the scope routes: event streams by cursor, files by scope |
| `tools/dbench/src/collect.rs` | The allow-list (collect rules), file listing, manifest types, prefix hash. Shared by node and collector |
| `tools/dbench/src/changes.rs` | The change feed (node side) and its types |
| `tools/dbench/src/scopes/` | Node scope routes: `listing.rs`, `stream.rs`, `file.rs`, `code.rs`, `finality.rs` |
| `tools/dbench/src/lake_code.rs` | The lake's code repository: pull, import, story refs, pending marks |
| `tools/dbench/src/client.rs` | HTTP client (`Api`), node list (`nodes.toml`), timeouts |
| `tools/dbench/src/server.rs` | Node handlers for `/v1/runs`, `/v1/changes`, `/v1/runs/files`, `/v1/runs/file` |
| `tools/dbench/src/store.rs` | Private file and folder creation, atomic writes |
| `tools/dbench/src/profile.rs` | Per-phase timing for the pass log line |
| `tools/dbench/src/ids.rs` | Name validation |
| `tools/dbench/src/mcp/` | The read-only MCP endpoint: `mod.rs` (transport), `tools.rs` (the tools), `sql.rs` (read-only connection and SELECT guard), `records.rs` (summary and re-score read from the lake) |

## 4. Command line

`dbench collect [options]` and `dbench-collector [options]` take the same options (`cli.rs`, `CollectArgs`).

| Option | Default | Meaning |
|---|---|---|
| `--config <path>` | `~/.config/dbench/nodes.toml` | Node list |
| `--json` | off | With `--once`, print the node summaries as JSON. Ignored by the loop |
| `--store <dir>` | `[collect] store` | The lake's collected folder. Required (here or in the file) |
| `--reference <dir>` | `[collect] reference`, else `reference` beside the store | Where reference-model runs go |
| `--db <file>` | `[collect] db` | The warehouse. Required (here or in the file) |
| `--repo <dir>` | `[collect] repo` | A checkout of this repository. Required unless `--no-ingest`. See note below |
| `--worktree` | off | Ingest reads published records from a tree at `--repo` instead of the lake. For tests |
| `--api <addr>` | `[collect] api`, else `127.0.0.1:7761` | Conversation API address. `none` turns it off |
| `--once` | off | One pass, then exit. Exit code 0 even when a node is unreachable. The API is not served |
| `--node <name>` | all | Only these nodes (repeatable) |
| `--run <dir>` | all | Only these run directories (repeatable). **Do not combine with `--scopes`**, see section 15 |
| `--no-ingest` | off | Pull only |
| `--scopes` | off | Scope mode. Needed for code collection and the change feed |
| `--free-space-margin-gib <n>` | 10 | Pull nothing while the lake's disk has less free than this |
| `--list-rules` | off | Print the collect rules and exit |
| `--running-poll-ms` (hidden) | 10000 | Sleep between passes |
| `--finished-recheck-ms` (hidden) | 3600000 | How often a complete run is looked at again by a full look |
| `--settle-grace-ms` (hidden) | 60000 | Grace before a run is complete (full look without a feed) |

Note on `--repo`: the help text and the error message say the ingest reads `archived.json` markers from it. The code
does not. Decisions come from `<state>/annotations` (`ingest/inputs.rs`, `decisions`). The repository is read only
with `--worktree`. It is still required unless `--no-ingest` (`collector.rs`, `resolve`).

Related commands, documented in [code repository](../data/code-repository.md): `dbench code-import`,
`dbench code-story-refs`. Documented in [warehouse](warehouse.md): `ingest`, `analyse`, `stalls`, `label`.

`--once` text output is one line per node:
`<node> <n> runs, <n> complete, <n> bytes pulled` with ` (unreachable)` appended when the node was not reached. After a
feed look with no changes it shows 0 runs. When the pass holds for disk space it prints only the holding line.

## 5. Configuration and control data

### `~/.config/dbench/nodes.toml` (`client.rs`, `NodesFile`)

```toml
[nodes.<node-name>]
url = "http://<node>:7717"
token = "<bearer token>"

[collect]
store     = "<state>/collected"
db        = "<state>/insights/conversations.db"
repo      = "<repo>"
api       = "127.0.0.1:7761"
reference = "<state>/reference"   # optional
```

| Key | Type | Notes |
|---|---|---|
| `nodes.<name>.url` | string | Trailing `/` is removed |
| `nodes.<name>.token` | string, optional | Sent as `Authorization: Bearer` |
| `<name>` | table key | Becomes the folder name in the lake. Must match `[A-Za-z0-9._-]{1,64}` and not be only dots (`ids::valid_id`), or its runs are reported `E-NOT-A-RUN-PATH` |
| `collect.store` | path | **The state folder is the parent of this path**, taken as written (links are not resolved). Give the path through `<state>`, not the target of the link |
| `collect.db` | path | Warehouse file. `analytics.db` is made beside it |
| `collect.repo` | path | See above |
| `collect.api` | string | Bind address or `none` |
| `collect.reference` | path | Used by the collector. `dbench ingest` ignores it |

The file is read once, at start. **Restart the collector after any change**, including adding a node.

Command line beats the file (`collector.rs`, `resolve`).

### State derived from `store`

`state = parent(store)`. From it come `annotations/`, `points/`, `code.git/` and the default `reference/`.

### Control data (what changes the collector's behaviour at run time)

| Data | Read | Effect |
|---|---|---|
| `<state>/annotations/log.jsonl` | every pass | Archived runs are not pulled. A change in the file's length or mtime makes the next ingest a full one |
| `<state>/points/<node>.json` | every pass, per node | Where the feed look starts. Delete it to force a full look |
| `<state>/code.git/dbench-pending/<node>/<run>` | every pass | Code still owed for that run |
| `<run copy>/collection.json` | every look at a run | What the lake holds. Drives resume and completeness |

### Environment variables

| Variable | Used by | Meaning |
|---|---|---|
| `HOME` | collector | Finds `nodes.toml` |
| `BENCH_LAKE_STATE` | `dbench submit` (not the collector) | State folder for partial reruns (`client.rs`, `Ctx::lake_state_if_any`) |
| `DBENCH_CHANGES_NOW_MS` | node | Test-only clock override for the change feed (`changes.rs`) |
| `VIDI_BENCH_HOME` | node | Bench home holding the egress logs, default `~/.vidi-bench` |
| `PATH` | collector | Must find `git` |

The collector runs `git` with a cleared environment and no user or system git configuration
(`bench-lake/src/code.rs`, `git_command`).

## 6. Timing constants and limits

| Name | Value | Where |
|---|---|---|
| `DEFAULT_RUNNING_POLL_MS` | 10 s | `cli.rs` |
| `DEFAULT_FINISHED_RECHECK_MS` | 1 h | `cli.rs` |
| `DEFAULT_SETTLE_GRACE_MS` | 60 s | `cli.rs` |
| `DEFAULT_FREE_SPACE_MARGIN_GIB` | 10 | `cli.rs` |
| `CONNECT_TIMEOUT` | 5 s | `client.rs` |
| `REQUEST_TIMEOUT` | 30 s. Used by `/v1/runs`, `/v1/runs/files`, `/v1/changes`, `/v1/runs/scopes` | `client.rs` |
| `CHUNK_TIMEOUT` | 120 s. Used by file chunks, events pages, code bundles | `client.rs` |
| `COLLECT_CHUNK_BYTES` | 4 MiB per file response | `collect.rs` |
| `PREFIX_CHECK_BYTES` | 4096 | `collect.rs` |
| `MAX_REFETCHES_PER_PASS` | 2 | `collector.rs` |
| `PAGE_EVENTS` | 10000 (`stream::MAX_LIMIT`) | `scope_collect.rs` |
| `DEFAULT_LIMIT` (events) | 1000 | `scopes/stream.rs` |
| `HINTS_MAX` | 4096 remembered stream positions on the node | `scopes/stream.rs` |
| `SETTLE_MARGIN_NS` | 2 s | `changes.rs` |
| `LIMIT_DEFAULT` / `LIMIT_MAX` (feed) | 2000 / 5000 | `changes.rs` |
| `MAX_STORY_DIGITS` | 3 | `collect.rs` |
| `MAX_SEGMENT_CHARS` / `MAX_TREE_DEPTH` | 128 / 12 | `collect.rs` |
| `LOG_TOP_PHASES` | 6 | `profile.rs` |
| SQLite busy timeout | 5 s (rusqlite 0.31 default) | library |

## 7. One pass

`collector.rs`, `cmd_collect` and `pass_profiled`.

```mermaid
flowchart TD
  a["start of pass"] --> b["create store folder if missing"]
  b --> c{"free space on the store's disk<br/>at least the margin?"}
  c -->|"no, or unreadable"| h["log holding line<br/>pull and ingest nothing"]
  c -->|yes| d["read archived runs from annotations"]
  d --> e["every node in parallel:<br/>feed look or full look"]
  e --> f["print notes and problems"]
  f --> g{"ingest enabled and<br/>full ingest due or a run changed?"}
  g -->|yes| i["ingest, then analytics"]
  g -->|no| j["end"]
  i --> j
  h --> j
  j --> k["log the pass line<br/>sleep 10 s"]
  k --> a
```

- Nodes run concurrently (`join_all`). Runs inside a node are collected one after another.
- A pass ends only when the slowest node has finished. Ingest waits for it.
- The conversation API runs as a separate task, started before the loop.

### Log lines

All go to standard error. The service writes them to its log file.

| Line | Meaning |
|---|---|
| `dbench collect: pass <s> s: <phase> <s> s (<n>x, <bytes>); ...; unaccounted <s> s \| idle 10 s, busy <n>% of the time` | One per pass, always. No new one means the loop is stuck |
| `dbench collect: full look: <node>: no point` | No point file |
| `dbench collect: full look: <node>: point refused (<message>)` | Node answered 409 |
| `dbench collect: full look: <node>: node software has no /v1/changes` | Node build is older than the feed |
| `dbench collect: <node>: <problem>` | A problem line, see [repair](../repair/collector-and-data.md) |
| `dbench collect: holding: <n> bytes free on the lake's disk, below the margin of <n> bytes (<n> GiB)` | Disk guard |
| `dbench collect: holding: could not read the lake's free space (<error>)` | Disk guard, reading failed |
| `dbench collect: ingested <n> story runs, <n> requests placed (<s> s)` | Ingest wrote something |
| `dbench collect: analysed <n> story runs, <n> calls, <n> thinking blocks (...)` | Analytics wrote something |
| `dbench collect: analytics: <error>` | Analytics failed. Collection continues |
| `dbench collect: the archived runs can't be read: <error>` | Annotation log unreadable. Archived runs are pulled this pass |
| `dbench collect: conversation API on http://<addr>` | API bound |
| `dbench collect: conversation API: <error>` | API could not start or stopped. The loop continues without it |
| `dbench collect: <error>` | The pass failed, usually in ingest |

## 8. Disk guard

`free_bytes`, `space_decision` (`collector.rs`).

- Read once per pass, before anything is pulled, for the disk that holds `store`. A link is followed, so with a lake
  on network storage this is the free space of `<storage>`.
- `free < margin` holds. Exactly at the margin pulls. An unreadable value holds.
- On macOS the value is the volume's capacity "for important usage" (CoreFoundation, opened at first use), with
  `statvfs` as fallback. Elsewhere it is `statvfs` `f_bavail * f_frsize`.
- A hold deletes nothing. Partial files keep their state.
- It does **not** watch the disk that holds the warehouse, `code.git`, `points/` or `annotations/` if that is a
  different disk.

## 9. Which runs a node offers, and which are wanted

Node side (`collect.rs`, `list_runs`, `is_own_run`):

- Every directory under `combinations/` holding `config.sh` (up to 8 levels) contributes `benchmarks/<pack>/<run>/`.
- Every install in the share directory whose `install.env` has `RUN_BASE` contributes `<RUN_BASE>/<run>/`.
- A run is listed only if it holds both `run.json` and `work_dir.txt`. Git never carries `work_dir.txt`, so a copy
  of another machine's run that arrived by git is not offered.

Collector side (`collector.rs`, `wanted`, `dest_dir`):

- An archived run is never pulled, even if named with `--run`.
- A run path must be valid. Otherwise `E-NOT-A-RUN-PATH` or, for a reference path, `E-REFERENCE-DEST`. Such a run
  counts as handled, so it does not hold the point back.
- A combination run goes to `<store>/<node>/<run id>/`.
- A reference run goes to `<reference>/<pack>/<stack>/<run>/` and takes record files only (`classes_for`). Its raw
  streams are never pulled. Its code is pulled, under the node segment `reference`.

## 10. Node looks: feed look and full look

`collect_node_with`, `feed_look`, `full_look` (`collector.rs`).

```mermaid
stateDiagram-v2
  [*] --> ReadPoint
  ReadPoint --> FeedLook: point exists
  ReadPoint --> Head: no point
  FeedLook --> Done: pages read, named runs visited
  FeedLook --> Head: 409, point removed
  FeedLook --> OldNode: 404 on changes
  FeedLook --> Unreachable: error
  Head --> FullLook: head cursor received
  Head --> OldNode: 404 on changes
  Head --> Unreachable: error
  OldNode --> FullLook: no head
  FullLook --> Done
  Done --> [*]
  Unreachable --> [*]
```

| | Feed look | Full look with a feed | Full look, old node | Classic mode |
|---|---|---|---|---|
| Runs visited | Those the feed names | All listed runs that are due | Same | All listed runs that are due |
| Point | Moves to the feed's last cursor if every named run was collected | Set to the head taken **before** the look, if every visited run was collected | None | Never read or written |
| Completeness rule | At once (`settle_now`) | At once | Grace (`settle`) | Grace |
| Code pulled | Yes | Yes | Yes | **No** |
| Owed code retried | Yes, also for runs not named | When the run is looked at | Same | No |

- **Due** (`due`): a run that is not complete is always due. A complete run is due when 1 hour has passed since
  `collected_at`.
- **Named** runs: the union of `changes[].run` and `runs[].run` over all pages (`named_runs`).
- A run that fails leaves the point where it was. The next pass reads the feed from the same cursor again.
- If a head request is itself refused, a problem line is printed and the full look runs without storing a point.

## 11. Collect rules

`collect.rs`. The list is closed: a name no rule accepts is never listed and never served. Print it with
`dbench collect --list-rules`. 41 rules (`COLLECTABLE`) and 8 older-layout rules (`LEGACY_RECORDS`). `NN` is 1 to 3
digits.

| Kind | How it moves |
|---|---|
| `append` | Grows. Fetched from the lake file's length, with a prefix check |
| `whole` | Small. Fetched in one response, replaced atomically. Over 4 MiB the node refuses it |
| `blob` | Any size. Chunks into a partial file, renamed when complete |

### Raw files (not collected for reference runs)

| Name | Kind |
|---|---|
| `stories/NN/agent-events.jsonl` | append |
| `stories/NN/conditions.jsonl` | append |
| `server.log`, `proxy.log`, `requests.jsonl` | append |
| `egress.jsonl` (read from `<bench home>/egress/<basename of work_dir.txt>.jsonl`, else from the run directory) | append |

### Record files

| Kind | Names |
|---|---|
| whole | `progress.json`, `metrics.json`, `run.json`, `run-status.json`, `interventions.md`, `run-history.jsonl`, `summary.md`, `summary-detail.md`, `finalize.json`, `server-health.json`, `flow-counts.json`, `machine-unfit.json` |
| whole | `stories/NN/accept-summary.json`, `gate.json`, `base-commit`, `prompt.md`, `accept-final-summary.json` |
| blob | `metrics.subagent.json`, `heldout-detail.json`, `workspace-git-log.txt`, `AUDIT.md`, `audit.jsonl`, `publish-refused.json` |
| blob | `stories/NN/accept.json`, `accept-report.json`, `accept-final.json`, `agent-events.compact.jsonl.gz` |
| blob (tree) | `rescore/V/**`, `rescore-spoiled/V/**`, `superseded/NAME/**`, `base/**`, `stories/NN/artifacts/**`, `stories/NN/screenshots/**`, `stories/NN/pre-suite-fix/**`, `stories/NN/scoring-N/**` |
| legacy whole | `OMITTED.txt`, `README.md`, `stories/NN/gate.original.json` |
| legacy blob | `accept-summary.json`, `accept-final.json`, `accept-final-summary.json` (run level), `prompts/**`, `agent-reports/**` |

### Left out on purpose (`NOT_COLLECTED`)

| Name | Reason |
|---|---|
| `workspace/**` | Commits travel through the code route |
| `workspace.bundle` | Old code carrier |
| `control/**` | Live control files |
| `current_story` | Live marker |
| `work_dir.txt` | A machine path |
| `.gitignore` | Old harness only |
| `archived.json` | A host marker, never a node's |
| `.NAME.PID.tmp`, `.NAME.partial` | In-flight temporaries |

Tree names: each segment is 1 to 128 characters of `[A-Za-z0-9._+@=-]`, not `.` or `..`, at most 12 segments. Names
that fail are counted in `unlisted` and not served. Links are never followed or listed.

## 12. Transfer

### Planning (`plan`)

| Kind | Condition | Action |
|---|---|---|
| whole | record's node size and mtime equal the listing, and the local length equals the size | Skip |
| whole | otherwise | Whole |
| append | local length greater than node size | Refetch from 0 |
| append | local length equals node size | Skip |
| append | local length smaller | Append from the local length |
| blob | complete record matching size and mtime, local length equal | Skip |
| blob | partial recorded for the same size and mtime, partial file at least that long | Resume |
| blob | otherwise | Fetch from 0 |

### Append (`pull_file`)

- From past 0 the request carries `check`: the FNV-1a-64 (16 hex digits) of the last 4096 lake bytes before `from`.
- 409 means the node's file differs or is shorter. The lake file is **emptied** and fetched from 0. After 2 such
  refetches in one pass: `E-REFETCH-LIMIT`.
- Each chunk is appended and synced to disk.
- So a node that truncates or rewrites a log causes the lake's copy to be replaced.

### Whole

One request from 0, written to a temporary file and renamed.

### Blob (`pull_blob`)

- Chunks go to `.<name>.partial` beside the final file. After each chunk except the last, `collection.json` records
  `partial {bytes, node_size, node_mtime}`.
- Requests past 0 send the first chunk's `mtime`. 409 `E-BLOB-CHANGED` drops the partial and starts again.
- At end of file the length must equal the node's size, else `E-BLOB-SHORT`, and it starts again.
- More than 2 restarts in a pass: `E-REFETCH-LIMIT`.
- The final name is created only by rename, so it never holds half a file. The last complete copy stays until then.

### Event streams, scope mode only (`pull_stream`)

Streams are `agent` (`stories/NN/agent-events.jsonl`), `conditions` (`stories/NN/conditions.jsonl`) and `egress`
(`egress.jsonl`). In classic mode they are ordinary append files.

- Read by cursor `TS:N`: the time text of the last event, and how many events of the prefix carry exactly that text.
  The time key is `_rx` for `agent` and `t` for the others.
- The cursor stored in `collection.json` is used only while the lake file's length equals the recorded `bytes`.
  Otherwise the file is scanned, and a torn last line is cut off.
- If the lake's first event time differs from the node's `first_ts`, or the lake is later than `last_ts`, the file is
  read again into a partial and renamed over the lake copy. If the node returns no events, the lake copy is removed.
- The read stops at an empty page (`drained`), or after two part-filled pages in a row on a stream that is not final.
- Only complete lines that are JSON objects reach the lake. A last line without a newline and lines that are not
  objects never do. So a stream copy can differ from the node's file in exactly those bytes.
- A page whose events do not move the cursor, or an event holding a line break: `E-BAD-EVENTS`.

## 13. Completeness

`settled`, `all_at_eof`, `settle`, `settle_now` (`collector.rs`); `scopes/finality.rs`.

```mermaid
stateDiagram-v2
  [*] --> Incomplete
  Incomplete --> Grace: held, no feed, pulled nothing
  Grace --> Complete: 60 s later, still held, pulled nothing
  Grace --> Incomplete: pulled something or not held
  Incomplete --> Complete: held, with feed or named
  Complete --> Incomplete: a look finds it changed or open
```

"Held" means:

| Mode | Held when |
|---|---|
| Classic | `run-status.json` state is `finished`, `failed` or `stopped`, the job (if any) is `done`, `failed` or `cancelled`, and every listed file is held to its end with no partial |
| Scope | The node's listing says `final`, every stream returned an empty page with `final: true`, and every listed file is held to its end |

Node finality rule: a run is final when it has no queued or running job **and** either its status is closing or its job
is terminal. A story is final when it has a closing status or the run is final. `egress` follows the run.

## 14. Code bundles, and retries

`pull_run_code` (`collector.rs`), `lake_code.rs`. Details in [code repository](../data/code-repository.md).

- Runs after the run's files, in scope mode, when the run is incomplete, changed, or owed.
- Outcomes: new bundle applied; 204 nothing new; 404 with a body (`NoCode`: the node has no repository for the run),
  which clears any pending mark and **logs nothing**; 404 with an empty body, `E-CODE-ENDPOINT-MISSING`, marked owed;
  any other failure, marked owed.
- After a successful pull, story refs are set from the copy's `metrics.json`.
- A failed code pull never undoes the files already pulled.

## 15. Concurrency, locking, failure handling

| Subject | Behaviour |
|---|---|
| Two collectors on one lake | **No lock.** Nothing prevents it. Both would append to the same files and move the same points. Never run a second one, including `--once` beside the service |
| Warehouse | One writer expected. The API opens it read-only per request (WAL mode) |
| Annotation log | Locked for writes by bench-lake. The collector only reads |
| Unreachable node | Problem line. Point unchanged. Other nodes unaffected |
| One run fails | Problem line. In scope mode the point stays |
| Crash during a blob | Resumes from the recorded partial |
| Crash during a stream | Rescanned. Torn line cut |
| Crash or error after appends, before `collection.json` is saved | See the first limit below |
| Ingest fails | Logged. A full ingest is retried next pass. A partial one is not, see below |

### Known defects and limits (from reading the code; not reproduced by running it)

1. **An append file with no up-to-date record stays "not held".** `pull_planned` saves `collection.json` only at the
   end of a run (or during a multi-chunk blob). If a later file fails, earlier appended files are on disk with no
   record, or an old one. Next pass `plan` says Skip (length equals size) and Skip never creates a record or updates
   `bytes`. The run then cannot become complete unless that file grows. Affects every append file in classic mode, and
   `server.log`, `proxy.log`, `requests.jsonl` in scope mode.
2. **`--run` with `--scopes` moves the node's point past other runs' changes.** The point advances when every
   *wanted* run was collected. Both feed looks and full looks do this.
3. **A held pass still counts as the full ingest.** On a disk-space hold `pass_profiled` returns `Ok`, and the loop
   records the full ingest as done.
4. **A failed partial ingest is not retried.** The changed runs are forgotten unless they change again, the decision
   log changes, or the collector restarts.
5. **Any 404 in scope mode is reported as `E-NODE-OLD`** unless the text contains `E-RUN-NOT-FOUND`, for example a
   file that vanished between listing and fetch.
6. `unlisted` is never updated in scope mode.
7. Unarchiving a run does not make the feed name it again. It is collected only after it changes or after a full look.
8. A code pull answered `NoCode` is silent.

## 16. Node routes the collector uses

All need the bearer token. 401 `missing or wrong bearer token` otherwise. Errors are JSON `{"error": "..."}`.
Default port 7717.

| Route (GET) | Parameters | 200 reply | Errors |
|---|---|---|---|
| `/v1/runs` | none | `[{run, job, run_status:{state, at}, job_state}]`, newest status first | |
| `/v1/changes` | `after` = cursor or `head`; `limit` 1 to 5000, default 2000 | `{node_id, changes:[{run, file, size, changed_ms}], runs:[{run, job, job_state, final, changed_ms}], next, more}` | 400 `E-BAD-CURSOR`, `E-BAD-LIMIT`; 409 `E-CURSOR-REFUSED`; 500 |
| `/v1/runs/files` | `run` | `{run, job, run_status, job_state, files:[{name, kind, size, mtime}], unlisted}` | 400 `E-BAD-RUN-ID`; 404 `E-RUN-NOT-FOUND` |
| `/v1/runs/file` | `run`, `name`, `from`, `check`, `mtime` | Bytes, headers `x-dbench-from`, `-size`, `-mtime`, `-eof` | 400 (whole file with `from` not 0; append without `check`); 404 `E-NAME-NOT-ALLOWED`, `E-OUTSIDE-RUN`, `<name> is not on this node`; 409 `prefix mismatch`, `file is shorter than from`, `E-BLOB-CHANGED`; 413 `E-WHOLE-TOO-LARGE`; 500 |
| `/v1/runs/scopes` | `run` | `{run, job, run_state, job_state, final, files:[{name, size, mtime, final}], streams:[{stream, final, first_ts, last_ts}], stories:[{n, state, final, files, streams}]}` | as `/v1/runs/files` |
| `/v1/runs/scope-file` | as `/v1/runs/file` | The same, plus `x-dbench-final: 0` or `1` | as above, plus 400 `name= names the file`, bad `from` |
| `/v1/runs/events` | `run`, `stream` (`agent`, `conditions`, `egress`), `story` (not for egress), `after`, `limit` (default 1000, capped 10000) | `{events:[...], next, final}` | 400 `E-BAD-RUN-ID`, `E-BAD-STREAM`, `E-BAD-CURSOR`; 404 `E-RUN-NOT-FOUND`, `E-OUTSIDE-RUN`; 500 |
| `/v1/runs/code` | `run`, `have` (comma-separated commits) | `application/x-git-bundle`; 204 nothing new | 404 `E-CODE-NO-REPO` or `E-RUN-NOT-FOUND`; 400 `E-BAD-RUN-ID`; 500 |

`/v1/jobs/{id}/files` and `/v1/jobs/{id}/file` serve the same data by job id (409 when the job's run directory no
longer resolves). The collector does not use them. `GET /v1/health` needs no token.

### Change feed rules (`changes.rs`)

- Ordered by (ctime in ns, key). Only items after the cursor and at or before `now - 2 s`.
- Items: each allowed file of an own run; each folder on the way to a listed file; each run with a job (stamped at the
  end of the job's updated second).
- Cursor: `<node_id>.<ns>[.<key>]`. Node id: hexadecimal, made once in `<node home>/node-id`.
- Refused (409) for another node's id or a time after the node's clock.

## 17. Security boundaries

| Boundary | Protection | Gap |
|---|---|---|
| Collector to node | Bearer token, compared in constant time | Plain HTTP. The network must be private |
| Node file access | Closed allow-list, no links, path built from validated segments | |
| Lake paths | Run ids and node names validated before any path is built | |
| Files in the lake | Folders 0700, files 0600 (`store.rs`). Held-out detail is in them | Permissions on network storage depend on the server's mapping **[unverified]**. `insights/` and its databases use the default umask |
| Tokens | In `nodes.toml` | Protect that file. The collector never writes it |
| Git | No user or system config, empty template directory | Bundles come from nodes and are fed to `git` |
| Conversation API | Loopback by default, read-only | No authentication |
| MCP endpoint (`/mcp`) | Read-only connection, read-only authorizer, SELECT guard, time limit, row caps; an `Origin` header must name the host | No authentication: anyone who can reach the port can read the whole warehouse, as through the conversation API |

## 18. Build, install, upgrade, rollback

Build (Rust version pinned in `tools/rust-toolchain.toml`, 1.98.0):

```sh
cd <repo>/tools
cargo build --release -p dbench -p bench-lake
```

`tools/dbench/build.rs` puts the git commit in the version (`0.1.0+<commit>[-dirty]`), shown by
`dbench --version` and `/v1/health`.

**macOS collector host:** `ops/dbench/install.sh` (`--print` shows the jobs without installing). It builds, refuses if
a job is running on that machine's node, keeps the old binary as `~/.local/bin/<name>.before-<build id>`, installs
`dbench` and `dbench-collector`, and loads two launchd jobs. The collector job is
`com.awesome-local-ai.dbench-collect`: `dbench-collector --scopes`, background priority, log `~/.dbench/collect.log`.

**Linux collector host:** the repository has no install script and no service unit for the collector
(`dbench service-unit` writes only a unit for `dbench serve`). How the deployed Linux service is defined is
**[unverified]**. It must run `dbench-collector --scopes`, with `HOME` set and `git` on `PATH`.

**Order of upgrades:** nodes first (`ops/dbench/rollout.sh <node>...`), then the collector. A collector newer than a
node falls back (full looks) or reports `E-NODE-OLD`.

**Rollback:** stop the service, copy `<name>.before-<build id>` back over `<name>` (as a new file renamed into place on
macOS), start. Lake formats: a note written by a newer collector with fields an older one does not know is still read
(unknown fields are ignored by `serde`) and rewritten without them.

## 19. Tests

```sh
cd <repo>/tools
cargo test -p dbench
```

| Test file (`tools/dbench/tests/` unless noted) | Covers |
|---|---|
| `allow_list.rs`, unit tests in `collect.rs` | Allow-list, every corpus name classified (`fixtures/run-file-names.txt`) |
| `collector_e2e.rs` | Real binaries, two nodes, quiet cost, restart. Env `DBENCH_W1_QUIET_S`, `DBENCH_E2E_COLLECTOR` |
| `collector_lake.rs` | Blob transfer, completeness, reference destination, space decision |
| `collector_changes.rs`, `src/collector_points_test.rs`, `src/collector_settle_test.rs`, `src/changes_test.rs`, `changes.rs` | Feed, points |
| `scope_collect.rs`, `scope_collect_backtest.rs` | Scope collection |
| `scopes_listing.rs`, `scopes_stream.rs`, `scopes_backtest.rs` | Node scope routes |
| `code_pull.rs`, `lake_code.rs`, `own_runs.rs` | Code, own runs |
| `lake_full_record.rs`, `collector_bin.rs`, `server.rs`, `rollout.rs` | Full record, binary, routes, mixed fleet |
| `mcp.rs`, unit tests in `src/mcp/` | MCP tools on a fixture warehouse and lake, the read-only guard, a time-limited query, and the real collector answering `tools/list` and a tool call over HTTP |

Some backtests read a real lake when one is present and are meant to be run on the collector host. The tests were not
run while writing this chapter.

## 20. Read-only MCP endpoint

The collector serves a [Model Context Protocol](https://modelcontextprotocol.io) endpoint on the conversation API's
address: `POST http://<api address>/mcp` (`tools/dbench/src/mcp/`). Any MCP client that can reach the port can ask
questions about runs. It has no option of its own: `--api none` turns it off with the API.

**Transport.** Streamable HTTP, in its plainest form: one JSON-RPC message per POST, each request answered with one
`application/json` body. No session and no event stream (`GET` and `DELETE` answer 405); no batches (400). A
notification is answered 202. Protocol versions `2025-11-25`, `2025-06-18`, `2025-03-26`; a client asking for another
is offered the first. Methods: `initialize`, `ping`, `tools/list`, `tools/call`. It is hand-written on the collector's
axum router, not built on an MCP SDK, so it adds no crates to the build.

**Tools.** Each answers with a short text table and the same figures as compact JSON (also in `structuredContent`).
A refusal is a tool result with `isError: true` and the reason in words.

| Tool | Takes | Answers |
|---|---|---|
| `list_runs` | `model`, `engine`, `machine`, `stack`, `pack`, `series` (run name prefix), `valid_only` (default true), `complete_only` (default false), `limit` (1 to 500, default 50) | Runs newest first: id, series, run, machine, node, engine, model, effort, harness release, state, complete, started, ended, invalid and its reason |
| `run_summary` | `run`: the id, or a run name that only one run has | The score of record, then the live figure (new work, regressions, repairs, cumulative) beside it and whether they differ, each labelled; an owner's scoring decision where one is recorded; per story: status, the live summary's new work and cumulative, the story's accept record, wall and agent seconds, output tokens, calls, compactions; agent hours, output tokens, effective tok/s; `engine_settings` as `run.json` recorded them (`unknown` included); invalid flag and reason |
| `series_summary` | `series` (the stem), the `list_runs` filters, `valid_only` and `complete_only` (both default true) | One group per pack and stack: a row per run (score of record and live figure), then median and range of cumulative % on the score of record, the live median beside it, median agent hours, median effective tok/s, and each run left out with the reason |
| `compare_series` | `series`: two or more stems, each optionally `<stack part>@<stem>`; the same filters | The groups' figures side by side, all on the score of record; a warning names any group with runs that have none |
| `thinking_summary` | `run` (id, or a unique run name) or `series` (stem), `stack` (part), `valid_only` (default true; a series only) | Per run, and pooled per stack for a series: story runs analysed, replies, thinking characters per reply (median, p90; over every reply and over the replies that thought), output tokens per reply (median, p90), replies cut at the reply-token limit (`stop = 'length'`) and their share, replies ending in an error, compactions, and how many stories' thinking text is complete; invalid runs of a series left out and named |
| `query_sql` | `sql`, `database` (`conversations`, the default, or `analytics`), `limit` (1 to 1000, default 100) | Columns and rows of one SELECT |
| `describe_schema` | `database` (as `query_sql`) | Tables, columns, and notes on the columns most questions need |

Definitions the tools use:

- **Series stem:** the run name without a trailing `-r<N>` (`v2-q4f031think12k-r3` belongs to `v2-q4f031think12k`).
  A stem used by several stacks gives a group per stack.
- **Complete:** run state `finished` and every story the warehouse holds for it has a status.
- **Valid:** not marked invalid in the annotation store (`runs.invalid`); the reason is read from the store.
- **Score of record:** dbench's final re-score of the run: `passed/total` of
  `rescore/<version>/stories/<last story>/accept-summary.json`, where `<version>` is the one `finalize.json` names (the
  run's own `pack_version` for a run finalised before `finalize.json` existed). It has no run-level new-work figure:
  a final re-score usually scores only the last story, so its `per-story.md` "new work" is that story's alone; new work
  is shown from the live line, labelled live. An owner's decision about how a run is scored (`finalize.json` `built_under.note`) is shown
  with it, labelled. A run with no final re-score has no score of record: it is left out of the record medians, never
  filled in with its live figure, and a comparison says so.
- **Live figure:** the new-work and cumulative line of the run's `summary.md`, as the run printed it while it ran.
  Shown beside the score of record, labelled, with `live_differs`.
- Both are read from the run's preferred copy in the lake (chosen by bench-lake as the ingest chooses) when the tool is
  called; the warehouse does not hold them and the ingest is unchanged. Neither is ever added up from stories.
- **Effective tok/s** = the run's output tokens / its agent seconds, both summed over its stories: what the agent got
  per second of its own time, not the engine's decode speed.
- **Agent hours** = the stories' agent seconds, summed.
- **Thinking figures** (`thinking_summary`) come from `analytics.db` beside the warehouse ([warehouse](warehouse.md);
  built by the collector after an ingest, or `dbench analyse`): `call_context` (a row per model call: `out_tok`, `stop`)
  and `think_text` (a row per call that thought: `chars`), joined to the run by `analytics_story.run_id`; compactions are
  counted from the warehouse's `compactions`. Thinking is in characters: no thinking-token count per reply is recorded,
  and `out_tok` is the whole reply (thinking, text and tool arguments). A reply cut at the client's reply-token limit has
  `stop = 'length'`; a separate thinking budget is not recorded. p90 is the nearest rank. Reference runs are never
  analysed, so they have no thinking figures.

**Read-only guarantees.** Every tool call opens the warehouse afresh (and `analytics.db`, when the call reads it) with
`mode=ro` and `PRAGMA query_only`, behind a
SQLite authorizer that allows reads, functions, recursive CTEs and the schema-describing pragmas (`table_info` and
similar) and denies everything else. Each call has a 10 s limit inside SQLite (a progress handler interrupts it) and a
30 s limit on the whole answer; at most 2 calls run at once. `query_sql` also checks the text (one statement, beginning
`SELECT` or `WITH`) and asks SQLite whether the prepared statement is read-only; text cells are cut at 2000
characters. The lake and the annotation store are only read. No tool writes, ingests, cancels or holds anything. A call
that needs `analytics.db` when it is not there says so ("has not been built yet") and never creates it.

**Adding it to a client.** Claude Code, at user scope:

```sh
claude mcp add --scope user --transport http dbench http://<collector-host>:7761/mcp
```

Any client that speaks Streamable HTTP takes the same URL. The benchmarker answers the same way on its own port for
the figures its page shows ([benchmarker](benchmarker.md), section 18). To check by hand:

```sh
curl -s http://<collector-host>:7761/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq '.result.tools[].name'
```
