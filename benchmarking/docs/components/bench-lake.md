# bench-lake

`tools/bench-lake` is the one reader of the lake's rules and the one writer of the operator's decisions. It is a Rust
library (`bench_lake`) and a command (`bench-lake`). The command's exact output is the contract in
`tools/bench-lake/CANONICAL.md`; its examples are checked by `tests/canonical.rs`.

Related: [lake layout](../data/lake-layout.md), [code repository](../data/code-repository.md),
[repair](../repair/collector-and-data.md).

## 1. Components

```mermaid
flowchart TD
  cli["cli.rs<br/>the command"]
  layout["layout.rs<br/>discovery, ranking"]
  records["records.rs<br/>run records"]
  logs["logs.rs<br/>conversation logs"]
  complete["complete.rs<br/>completeness"]
  results["results.rs<br/>all results at once"]
  code["code.rs<br/>code.git readers"]
  ann["annotations.rs<br/>decision log"]
  cmp["compare.rs<br/>compare with git"]
  absent["absent.rs<br/>typed absence"]
  cli --> layout
  cli --> records
  cli --> logs
  cli --> complete
  cli --> results
  cli --> code
  cli --> ann
  cli --> cmp
  records --> absent
  logs --> absent
  code --> absent
```

### Who uses it

```mermaid
flowchart LR
  bm["benchmarker<br/>runs: records"] --> cmd["bench-lake command"]
  mon["monitor<br/>runs: records"] --> cmd
  py["harness host tools<br/>benchlake.py"] --> cmd
  op["operator<br/>annotate"] --> cmd
  col["dbench collector and ingest"] --> lib["bench_lake library"]
  gal["vidi-gallery"] --> lib
  cmd --> lib
  lib --> lake[("collected, reference")]
  lib --> git[("code.git")]
  lib --> log[("annotations/log.jsonl")]
```

| Consumer | How | Source |
|---|---|---|
| benchmarker | runs `records` (`--lake`, `--bench-lake`) | `tools/benchmarker/server/sources.ts`, `main.ts` |
| monitor | runs `records` | `ops/monitor/monitor.py`, `collect_lake` |
| harness host tools | run `preferred`, `records`, `workspace` | `benchmarks/spec-bench/harness/benchlake.py` |
| dbench | library: preferred copy, decisions, git command, ref names | `tools/dbench/src/ingest/inputs.rs`, `lake_code.rs`, `collector.rs`, `job_inputs.rs` |
| gallery | library | `tools/vidi-gallery/src/runs.rs` |

## 2. Read and write boundaries

| Does | Where |
|---|---|
| Reads | `<state>/collected`, `<state>/reference`, `<state>/code.git`, `<state>/annotations` |
| Writes decisions | `<state>/annotations` only (`annotations.rs`) |
| Creates a working copy | A destination outside both roots (`Lake::workspace`) |
| Writes a report | `compare-git --report <path>` (the program writes it, not the library) |
| Starts processes | `git` only |

Nothing writes into the two lake roots. `tests/readonly.rs` checks it. Symbolic links inside the lake are never
followed (`open_regular`, `read_regular`).

## 3. Command line

```text
bench-lake <STATE_DIR> <question...>
bench-lake --roots <COLLECTED> <REFERENCE> <question...>
```

`--roots` names no annotation store: `annotate` and `annotations` are refused, and every run shows no decisions.

| Question | Arguments | Answer |
|---|---|---|
| `runs` | none | Every copy with its decisions, `rejected` folders, `missing_roots` |
| `copies` | `<id>` | Every copy of the id (empty list if none) |
| `preferred` | `<id>` | The copy the ranking picks |
| `record` | `<run> <name> [args]` | `length`, `sha256`, parsed `value` |
| `log` | `<run> <story>` | `form` (`raw` or `compact`), `length`, `lines`, `sha256` |
| `workspace` | `<run> <story> <dest>` | A git checkout of the run's code at the story; `commit` |
| `complete` | `<run>` | `completeness` (`complete`, `incomplete`, `no-note`), `state`, `settled_at`, `collected_at` |
| `records` | none | One entry per run id (preferred copy), documents as text, decisions; archived runs left out |
| `annotate` | `set\|clear <kind> <run> [--story N] --reason TEXT [--by NAME]` | The appended event |
| `annotate import` | `<checkout>` | One-off import of markers from a checkout |
| `annotations` | `[--history]` | Decisions in force, or every event |
| `compare-git` | `<repo> [--rev REV] [--report PATH]` (default `origin/main`) | Differences between the lake and a repository revision |

`<run>` is a run id (preferred copy) or `<node>@<id>` (that copy).

Record names: `run-description`, `status`, `metrics`, `finalize`, `progress`, `collection`, `rescore V`,
`rescore-accept V S`, `accept S`, `prompt S`, `base-commit S`, `gate S`. Stories are 0 to 999.

### Exit codes

| Code | Meaning |
|---|---|
| 0 | A value or an absence was printed |
| 1 | The annotation store could not be read or written; or `compare-git` found a library defect |
| 2 | Refusal (printed on stdout) or malformed question (message on stderr only) |
| 3 | `compare-git` could not look (`bench-lake: not run: <reason>`) |

Every answer is one line of canonical JSON with `"status"`: `found`, `absent` or `refused`.

### Environment

| Variable | Used by | Meaning |
|---|---|---|
| `USER` | `annotate` | Default `by` (else `unknown`) |
| `PATH` | git calls | The only variable passed to git |
| `BENCH_LAKE`, `BENCH_LAKE_STATE` | callers (harness, monitor), not bench-lake itself | Binary and state folder |
| `BENCH_LAKE_HOST_STATE`, `BENCH_LAKE_HOST_REPO` | tests | Run checks against a real lake |

## 4. Discovery

`layout.rs`, `Lake::discover`.

- Collected root: `collected/<node>/combinations/<family>/<version>/<variant>/<os>/<machine>/<engine>-<client>/benchmarks/<pack>/<run>`
  (nine levels below `combinations`).
- Reference root: `reference/<pack>/<stack>/<run>` (three levels).
- Part rule: 1 to 64 characters of `[A-Za-z0-9._-]`, not only dots. Level 7 must be `benchmarks`; level 6 must contain
  `-`.
- A folder at run depth is a run if `collection.json` or `run.json` is a regular file.

| Rejected code | Meaning |
|---|---|
| `E-LAKE-NOT-A-FOLDER` | A file or link where a folder belongs |
| `E-LAKE-STRAY` | Something other than `combinations` inside a node folder |
| `E-LAKE-SHALLOW` | Empty folder above run depth |
| `E-LAKE-BAD-PART` | A name that breaks the rules |
| `E-LAKE-NO-MARKER` | Run-depth folder with neither marker |
| `E-LAKE-UNREADABLE` | Folder cannot be listed |

Note the difference from the node and collector: `collect.rs` allows tree names with `+@=`; a run id part does not.

## 5. Which copy is preferred

`compare_copies` (`layout.rs`), applied in this order; the first difference decides:

1. has a readable `collection.json`;
2. more raw story logs (`stories/<NN>/agent-events.jsonl`) named in its `files`;
3. `complete` is true;
4. more entries in `files`;
5. larger `settled_at`;
6. smaller node name.

The ingest uses this ranking for **record files**, but uses its own rule (most bytes held, then newest
`collected_at`; `ingest/inputs.rs`, `lake_runs`) for the full logs, conditions, server log, completeness and node. The
two rules can pick different copies of the same run.

## 6. Logs

`logs.rs`. The raw `agent-events.jsonl` is used if it is a regular file, else `agent-events.compact.jsonl.gz`
(multi-member gzip). A damaged gzip gives `E-LAKE-MALFORMED`.

## 7. Absence and refusal codes

| Code | Detail text | When |
|---|---|---|
| `E-LAKE-NO-RUN` | `no run with this id` | Unknown id or node and id |
| `E-LAKE-NOT-COLLECTED` | `no such file` / `no such ref in the lake's code repository` | File or story ref missing |
| `E-LAKE-NOT-A-FILE` | `not a regular file` | Link or folder in the way |
| `E-LAKE-UNREADABLE` | `permission denied` / `io error` | Operating system refused |
| `E-LAKE-MALFORMED` | `not valid JSON`, `not valid UTF-8`, `not valid gzip`, `note is not an object`, `complete is not a boolean` | Unusable content |
| `E-LAKE-BAD-NAME` | `story out of range` / `version not valid` | Impossible argument |
| `E-LAKE-DEST-INSIDE-ROOT` | `destination is inside the lake` | Refusal |
| `E-LAKE-DEST-NOT-EMPTY` | `destination is not empty` | Refusal |
| `E-LAKE-GIT-FAILED` | `git clone failed` / `git checkout failed` | Refusal |

## 8. The operator's decisions

`annotations.rs`. File `<state>/annotations/log.jsonl` (folder 0700, file 0600). Append-only.

Event fields:

| Field | Type | Rule |
|---|---|---|
| `v` | integer | 1 |
| `seq` | integer | 1 on the first line, then +1 on each line |
| `at` | string | UTC `YYYY-MM-DDTHH:MM:SSZ` |
| `by` | string | `--by`, else `USER`, else `unknown`; `import` for imports |
| `op` | `set` / `clear` | |
| `kind` | `invalid` / `archived` / `not_comparable` | |
| `run` | string | A run id (need not be in the lake) |
| `story` | integer or null | 0 to 999 for `not_comparable`, null otherwise |
| `reason` | string | Not empty |

The decision in force for (run, story, kind) is its last event.

| Kind | Effect on the collector and warehouse | Effect on readers |
|---|---|---|
| `invalid` | `runs.invalid` and `stories.invalid` = 1; left out of `stalls`; `dbench submit` tells nodes | shown with the decision |
| `archived` | Not pulled; purged from the warehouse and analytics; never a verdict baseline | left out of `records` |
| `not_comparable` | `stories.not_comparable` = reason | shown per story |

Writes take an exclusive lock on `log.jsonl.lock`, re-read the log, check, append and sync. Refused: unknown kind or
op, bad run id, wrong story, empty reason, `clear` with nothing in force, `set` with the same reason as in force.

**Failure rule:** a log that cannot be read, is not UTF-8, or has one bad line fails every question that reads it,
including `runs` and `records`, and fails the ingest. There is no command that repairs it. See
[repair](../repair/collector-and-data.md#annotation-log-cannot-be-read).

## 9. compare-git

Two comparisons for the preferred copy of every run id the repository tracks: A, library bytes against a direct file
read (a difference is a defect of the library); B, lake record bytes against repository blobs (`differs`,
`lake-absent`, `repository-absent`). Exit 3 is never a pass.

## 10. Build, install, tests

```sh
cd <repo>/tools
cargo build --release -p bench-lake      # tools/target/release/bench-lake
cargo test -p bench-lake
```

Dependencies: `serde_json` (`float_roundtrip`), `flate2`, `sha2`. Callers use the binary where it is built; there is no
separate install step (`ops/dbench/install.sh` builds it). Upgrade by rebuilding; roll back by building the older
commit.

| Test | Covers |
|---|---|
| `discover.rs`, `unit.rs` | Discovery, ranking |
| `records.rs`, `logs.rs`, `complete.rs`, `results.rs` | Readers |
| `annotations.rs` | Decision log |
| `workspace.rs` | Checkouts |
| `command.rs`, `canonical.rs`, `agreement.rs` | Command and contract |
| `readonly.rs` | Nothing is written to the lake |

Fixtures: `tests/fixtures/lake` (built by `make-lake-fixture.sh`). Tests were not run while writing this chapter.
