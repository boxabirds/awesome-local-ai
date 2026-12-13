# Warehouse, analytics and conversation API

Source: `tools/dbench/src/ingest/`, `analytics/`, `conversation_api.rs`, `stalls.rs`, `label.rs`. Schemas:
[warehouse schema](../data/warehouse-schema.md). Repair: [collector and data](../repair/collector-and-data.md).

Two SQLite files under `<state>/insights/`:

| File | Name in prose | Journal mode | Writer | Readers |
|---|---|---|---|---|
| `conversations.db` | warehouse | WAL | ingest | conversation API, `analyse`, `stalls`, insights scripts |
| `analytics.db` | analytics | delete (rollback) | `analyse` code; `theme*` tables by a Python script | conversation API `/v1/activity`, insights scripts |

The warehouse path is configuration (`[collect] db`). The analytics file the collector writes is always
`analytics.db` beside it.

Keep both on a local disk. SQLite's WAL mode does not work over a network file system.

## 1. Components

```mermaid
flowchart LR
  lake[("lake records<br/>preferred copy")]
  raw[("lake raw logs<br/>copy with most bytes")]
  dec[("annotations")]
  ing["ingest<br/>inputs.rs, mod.rs"]
  par["parsers<br/>events, timing,<br/>llama_log, engine_log"]
  wh[("conversations.db")]
  ana["analytics<br/>context.rs, text.rs"]
  an[("analytics.db")]
  th["themes_to_analytics.py"]
  api["conversation API"]
  bm["benchmarker"]
  lake --> ing
  raw --> ing
  dec --> ing
  ing --> par
  ing --> wh
  wh --> ana
  ana --> an
  wh --> th
  th --> an
  wh --> api
  an --> api
  api --> bm
```

## 2. Ingest

### When it runs

Inside the collector after a pass (`collector.rs`):

| Case | Selection |
|---|---|
| First pass after start, or the decision log's length or mtime changed | Full: every candidate; unchanged ones skipped by digest; purges run |
| Otherwise, some run changed | Only the changed runs |
| Nothing changed, or `--no-ingest` | None |

Or by hand:

```text
dbench ingest --db <file> --repo <dir> --store <dir> [--rebuild | --all] [--only <rel>]... [--profile] [--worktree] [--json] [--schema]
```

| Flag | Meaning |
|---|---|
| `--db` | Warehouse to write (required) |
| `--repo` | Checkout (required by the parser; read only with `--worktree`) |
| `--store` | `<state>/collected` (required). Reference folder is always `reference` beside it |
| `--rebuild` | Build `<db>.new`, then rename over `<db>`. Implies all |
| `--all` | Redo every story in place. Conflicts with `--rebuild` |
| `--only` | A story id `<run>/stories/NN` or a run id (repeatable). Skips the purges |
| `--profile` | Print time per phase |
| `--worktree` | Read published records from the tree at `--repo` |
| `--schema` | Print `schema.sql`. The three required flags must still be given (any values) |

Output: `ingested N of M story runs in R runs (U unchanged), Q requests placed, S s`.

**Two traps.**

- `--rebuild` has no check that the lake was readable. With a missing or empty lake it renames an **empty** database
  over the good one. `--rebuild --only X` produces a database holding only X.
- `--rebuild` renames over the database file without touching an old `<db>-wal` or `<db>-shm`. If another process has
  the old database open or crashed with it, the stale WAL can be applied to the new file and damage it. Stop the
  collector and check that neither file exists first. (This follows from SQLite's documented behaviour; not reproduced
  here.)

### Steps (`inputs.rs`, `run`)

1. Read decisions. An unreadable log stops the ingest.
2. On a full run: delete reference-model rows (`purge_reference`) and archived runs (`purge_runs`).
3. List published record files: for each combination run id, the preferred copy's record-class files, each named by
   SHA-256 (cached by size, mtime, inode).
4. List lake copies (`lake_runs`).
5. **Candidates:** every story with a compact log in the records or a full `agent-events.jsonl` in the lake. Paths
   under `rescore/`, archived runs, and anything outside `combinations/` are excluded. A lake path containing
   `-opencode/` with nothing published under it is merged with the same story under `-pi/` when that has a compact log.
   The merged story then does not find the full log, which sits under the old name (from reading the code).
6. For each story compute the **digest**; skip if equal to `collection.inputs_digest` (unless `--all`).
7. Parse and write the story (section "Writes").
8. Per run: if any story changed, `server.log`'s size or mtime changed, or `--all`, place the server's requests.
9. Recompute every verdict. Apply decisions to every row. Set `meta`.

The digest covers: SHA-256 of `run.json` and `run-status.json`; the full log's size and mtime (or the compact log's
id); the conditions file's stamp; whether server log, proxy log, egress and progress exist; a hash of the story's
record in `metrics.json`; and the completeness flag.

### Inputs of one story

| Input | From |
|---|---|
| Event log | The lake's full log if present (`events_source = full`), else the compact log (`compact`), else `none` |
| Record | `metrics.json` `stories.<n>`, `run.json`, `run-status.json` |
| Machine readings | `stories/NN/conditions.jsonl`, else the record's `conditions.bad_samples` |
| Memory snapshot | The record's `memory_start` |
| Server requests | The copy's `server.log` |
| Completeness, node | `collection.json` of the chosen copy. A story with no lake copy counts as complete |

While a copy is incomplete only complete lines are read. Logs are read a line at a time.

### Parsers

| Parser | Reads | Output |
|---|---|---|
| `events.rs` | pi, opencode, Claude Code event logs (`fmt`) | calls, tools, messages, compactions, flags |
| `timing.rs` | the same lines | sent and first-chunk times, tool kinds, gaps between sessions |
| `llama_log.rs` | llama-server log | requests with an end time; placed in the story whose window holds it and the call with `sent <= end <= call end + 0.5 s` |
| `engine_log.rs` | gufo, mlx-serve, Strata logs | requests with no time; matched to calls by (prompt tokens, generated tokens), in order, within one server run |
| `flags.rs` | text and arguments | behaviour flags |
| `verdict.rs` | records of all runs of a pack | verdict for stories the operator ended early |
| `py.rs` | helpers | Python-equivalent string and rounding rules |

The parsers are ports of the harness's Python. Their equality is checked by goldens (`tests/golden`, written by
`benchmarks/spec-bench/harness/export_goldens.py`; release check "ingest goldens current" in
`tools/dbench/checks.toml`).

Flags:

| Applied to | Flags |
|---|---|
| Thinking and visible text | `cjk`, `eval_aware`, `gives_up`, `question`, `claims_done`, `shortcut`, `blames_env` |
| Tool arguments | `test_skip`, `test_only`, `ts_suppress`, `timeout_raise`, `console_log`, `todo_marker`, `retries`, `no_verify`, `cjk` |
| Tool results | `perm_denied`, `not_found_cmd`, `no_such_file`, `addr_in_use`, `timed_out`, `edit_mismatch`, `ts_error`, `syntax_error`, `module_missing`, `npm_error`, `killed`, `oom`, `no_space`, `crash`, `net_fail`, `tests_failed`, `tests_passed`, `flaky`, `browser_missing`, `sandbox` |

They are regular-expression matches, not judgements.

### Writes

Each step is its own transaction, in this order: run row, story row, replaced child rows (calls, tools, msgs,
compactions, attempts, sessions), conditions, memory, events, collection row. A crash between them leaves the story's
digest unwritten, so it is redone.

Events: a complete story's stream is replaced (`ord` restarts at 0). A growing story only gains rows not present by
(kind, ref_idx, time); existing rows keep their `ord` and are not updated.

### Verdicts

For a story whose record has `skip` (ended by the operator): `red` if the gate is not green; `amber` if an
implementation task is not verified or the held-out pass rate is below the floor; else `green`. The floor is the lowest
pass rate among other runs of the pack that finished that story earlier, were `DONE` with a green gate and no
`harness_fault`; 1.0 if none. `known_good` runs are never baselines. Reference baselines are runs named `run-*`.

### Reference models

Reference runs are never loaded (published root is `combinations` only) and any such rows are deleted on each full
ingest. Their records are still read for verdict baselines.

## 3. Analytics

```text
dbench analyse --db <warehouse> --out <analytics> [--rebuild | --all] [--only <rel>]... [--json]
```

| Flag | Meaning |
|---|---|
| `--db` | Warehouse, opened read-only |
| `--out` | Analytics file |
| `--rebuild` | Build `<out>.new`, copy the theme tables from the old file, rename over |
| `--all` | Recompute everything in place |
| `--only` | Story or run ids |

Collector hook (`after_ingest_profiled`): runs when something was ingested or `analytics.db` does not exist. An error is
logged and never stops collection.

Each run:

1. **Purge:** delete from all five keyed tables every story the warehouse no longer holds, and every reference story.
   This includes `theme_story` and `theme_share`. A warehouse that lost rows therefore removes their theme rows too.
2. For each non-reference story, digest = `<inputs_digest>|<call count>|v1`. Unchanged stories are skipped.
3. Layer 0 (`context.rs`): one `call_context` row per call.
4. Layer 1 (`text.rs`): one `think_text` row per call with non-blank thinking.

Constants: `ANALYTICS_VERSION` 1, `PREV_WINDOW` 10, `SHINGLE_WORDS` 5, `MIN_LINE_CHARS` 20. Column definitions are in
the [schema chapter](../data/warehouse-schema.md); the code agrees with `docs/designs/thinking-analytics.md` for them.

`attempt` is always null today because ingest never writes `calls.attempt`.

### Themes

`benchmarks/docs/insights/thinking/themes_to_analytics.py` writes `theme`, `theme_story`, `theme_share`. Nothing
schedules it.

```sh
uv run --with scikit-learn --with numpy --with scipy --with joblib \
  python benchmarks/docs/insights/thinking/themes_to_analytics.py --insights <state>/insights
```

`--insights` can also come from `INSIGHTS_DIR`; its built-in default is outside this repository, so pass it. It needs
the model file `<insights>/themes/theme_model_v1.joblib` (or `--model`), which is not in the repository, and the theme
names in `themes_v1.json`. It processes stories with `think_complete = 1` whose stack begins `qwen`.

## 4. Conversation API

Served by the collector loop (`conversation_api.rs`), default `127.0.0.1:7761`. Read-only. No authentication. All
replies carry `Cache-Control: no-store` unless noted. `{id}` is the story id (`<run>/stories/NN`) as **one**
percent-encoded path segment. Times are integer milliseconds.

| Route (GET) | Parameters | 200 reply | Other |
|---|---|---|---|
| `/v1/health` | none | `{ok, version}` (says nothing about the database; no no-store header) | |
| `/v1/conversations` | none | `{ids:[...], complete:[...]}`; empty lists if the database cannot be read | |
| `/v1/conversations/{id}` | | `{id, fmt, complete, node, range:{fromMs,toMs}, latest, events, counts:{calls, toolCalls, msgs, compactions, requests, conditions}}` | 404 `{}` |
| `/v1/conversations/{id}/events` | `fromMs`, `toMs`, `cursor`, `after`, `limit` (1 to 500, default 200) | `{events:[...], nextCursor, range}` | 400 for bad limit or cursor, or an unknown parameter; 404 `{}` |
| `/v1/conversations/{id}/calls/{idx}` | | `{idx, rx, think, text, nTools, outTok, inTok, cacheTok, stop, sub, thinkFlags, textFlags, thinking, text, sent, first, tools:[...]}` (see note) | 404 `{}` |
| `/v1/conversations/{id}/tools/{idx}` | | `{idx, callIdx, id, name, kind, arg, argChars, start, end, error, resChars, sub, argFlags, resFlags, nEdits, oldChars, newChars, passed, failed, flaky, skipped, args, result}` | 404 `{}` |
| `/v1/activity` | none | `{version, themes:[{id,name,definition}], rows:[{rel, stack, run, story, theme, chars, paragraphs}]}`; empty if no analytics | |

Note: in the call reply the key `text` is written twice in the code, first as the character count and then as the body.
The body wins (`ingest/db.rs`, `Db::call`).

Event object: `{ord, tMs, kind, refIdx, cursor}` plus the payload fields.

Two ways to page:

| Form | Order | End |
|---|---|---|
| `fromMs`, `toMs` (half-open), `cursor` | (time, ord) | `nextCursor` null when a page is short |
| `after=<cursor or 0>` | ord | `nextCursor` is the last event's, or the one sent |

A cursor is `<t_ms>:<ord>`. Any database error is answered as 404 `{}`.

The `/v1/conversations` answer is cached until the length or mtime of the database or its WAL changes.

The same server answers `POST /mcp`, the read-only MCP endpoint described in [the collector](collector.md), section 20.

Consumer: the benchmarker proxies these routes (`tools/benchmarker/server/conversations.ts`, `--conversations-url`).
Whoever can reach the benchmarker can read the conversations through it.

## 5. stalls

`dbench stalls --db <warehouse> [--per-story] [--json]`. Read-only. Prints how held-out results vary with the longest
run of identical consecutive tool calls (bins `1`, `2-4`, `5-9`, `10-19`, `20+`) and with compaction count (`0`, `1`,
`2-3`, `4+`), and a Spearman correlation per stack with at least 5 stories. Excluded: no held-out total, no tool
calls, or run marked invalid.

## 6. label

`dbench label --items <jsonl> --labels <json> --decisions <jsonl> [--bind 127.0.0.1:7763]`. A small local web tool to
check model-made labels. It touches no database.

| File | Fields |
|---|---|
| items (one JSON per line) | `id`, `text`, `label`; optional `context`, `reason`, `blind`, `meta` |
| labels (JSON array) | `id`, `name`, `definition` |
| decisions (appended) | `id`, `label`, `note`, `at`; the last line for an id wins |

| Route | Method | Notes |
|---|---|---|
| `/` | GET | The page (`label.html`) |
| `/api/state` | GET | Labels, items (blind ones hidden until decided), decisions, summary |
| `/api/decision` | POST `{id, label, note}` | New state; 400 for unknown id or label |

Refuses to start on duplicate ids or a label not in the set. No authentication.

## 7. Failure handling and concurrency

- One writer is expected. The collector opens the warehouse for each pass and closes it.
- A manual `ingest` beside the collector competes for the write lock (5 s busy timeout).
- `Db::open` runs the schema script every time, adds columns that older files lack (`HOST_COLUMNS`, `RUN_COLUMNS`) and
  records `schema_version`. The version check cannot fail, because the schema script sets `user_version = 3` just
  before it is read. Do not rely on it to reject a newer or older file.
- Foreign keys are enforced by the bundled SQLite build; the only one declared is `stories.run_id` to `runs.id`.

## 8. Build and tests

Built as part of `dbench`. Tests: `cargo test -p dbench`; relevant files `tests/ingest.rs`, `ingest_lake_source.rs`,
`ingest_memory.rs`, `lake_source_cost.rs`, `analytics.rs`, `analytics_cost.rs`, `stalls.rs`, `label.rs`,
`verdict_backtest.rs` (ignored by default; needs `BENCH_LAKE_STATE`). `tests/warehouse-sql-test.sh` rejects committed
SQL that treats `stories.run` as unique. Not run while writing this chapter.

## 9. Outdated documents

| Document | Says | Code |
|---|---|---|
| `ops/RUNBOOK-lake-warehouse.md`, `tools/dbench/README.md`, the design document | Ingest reads published records from git `origin/main` | Reads them from the lake (`LakeSource`); no git |
| Runbook | Flags are five; `requests.finish/status` empty for Strata | More flags exist; `finish`, `status`, `rounds`, `context_len` are empty for every engine |
| Runbook | `tools.error` is text `'0'`/`'1'` | The column is declared `integer` |
| Runbook | Older warehouse states are in the old backup system | That backup was retired on 29 Nov 2026 |
