# The state folder and the lake

Source: `tools/dbench/src/collector.rs`, `collect.rs`, `store.rs`, `lake_code.rs`, `tools/bench-lake/src/layout.rs`,
`annotations.rs`. Related: [collector](../components/collector.md), [code repository](code-repository.md),
[warehouse schema](warehouse-schema.md).

## 1. State folder

`<state>` is the parent of `[collect] store`. In the live install it is `~/dbench-state`; `collected` there is a link
to network storage (`<storage>`).

| Entry | What it is | Written by | Can it be rebuilt? |
|---|---|---|---|
| `collected/` | The lake: pulled run files, one folder per node | collector | Only while the nodes still hold the runs. Otherwise **no** |
| `reference/` | Reference-model runs (records and compact logs) | collector | As above. **No** once the source is gone |
| `code.git/` | All runs' code | collector, `code-import`, `code-story-refs` | Only from node work folders or old bundles |
| `points/` | One feed cursor per node | collector | Yes: delete, a full look follows |
| `annotations/` | The operator's decisions | `bench-lake annotate` | **No.** It is the primary record |
| `insights/` | `conversations.db`, `analytics.db`, theme model | ingest, analytics, scripts | Mostly, see [schema](warehouse-schema.md) |
| `annotate/` | `attempts.json` | `benchmarks/spec-bench/harness/annotate.py` | Not covered here |
| `judging/`, `keys/` | Judge job folders and keys | `judge.py` | Not covered here |
| `recordings/`, `recording-secret` | Gallery recordings | gallery | Not covered here |

The live entries `annotate`, `judging`, `keys`, `recordings` and `recording-secret` belong to other chapters. Where
`insights/` is, depends on `[collect] db`.

## 2. How the pieces relate

```mermaid
flowchart TD
  state["state folder"]
  state --> collected["collected<br/>(may be a link)"]
  state --> reference["reference"]
  state --> code["code.git"]
  state --> points["points"]
  state --> ann["annotations"]
  state --> ins["insights"]
  collected --> nodef["node name folder"]
  nodef --> comb["combinations, nine levels"]
  comb --> run["run copy"]
  reference --> ref["pack, stack, run"]
  run --> note["collection.json"]
  run --> files["run files"]
  ref --> note2["collection.json"]
```

## 3. Lake tree

```text
<state>/collected/<node>/combinations/<family>/<version>/<variant>/<os>/<machine>/<engine>-<client>/
    benchmarks/<pack>/<run>/
        collection.json
        run.json  run-status.json  metrics.json  finalize.json  progress.json  summary.md  ...
        server.log  proxy.log  requests.jsonl  egress.jsonl
        stories/NN/agent-events.jsonl  conditions.jsonl  agent-events.compact.jsonl.gz
        stories/NN/prompt.md  accept.json  accept-summary.json  gate.json  base-commit  ...
        stories/NN/artifacts/  screenshots/  pre-suite-fix/  scoring-N/
        rescore/V/  rescore-spoiled/V/  superseded/NAME/  base/

<state>/reference/<pack>/<stack>/<run>/        same, record files only
```

The full list of file names is in [collect rules](../components/collector.md#11-collect-rules).

- A combination run has one copy per node that listed it. Normally that is one; older copies from before nodes offered
  only their own runs may exist. [Ranking](../components/bench-lake.md#5-which-copy-is-preferred) picks one.
- A reference run has one folder whichever node ran it. The node is recorded in `collection.json`.
- The collector never removes a run from the lake. It changes existing files only by appending, replacing whole files
  and blobs, emptying and refetching an append file the node rewrote, and replacing or removing a stream copy that no
  longer matches the node.

### Temporary files

| Pattern | Meaning | Safe to remove? |
|---|---|---|
| `.<name>.partial` | A blob or a replacement stream in transfer | With the collector stopped, yes. The transfer starts again |
| `.<name>.<pid>.tmp` | An atomic write in progress | With the collector stopped, yes |
| `code.git/incoming-<pid>-<n>.bundle` | A bundle being applied | With the collector stopped, yes |

### Permissions

Folders the collector creates are 0700, files 0600 (`PRIVATE_DIR_MODE`, `PRIVATE_FILE_MODE`). The annotation folder is
0700 and its files 0600. Existing folders are not changed. How network storage maps these is **[unverified]**.

## 4. collection.json

One per run copy. `collector.rs`, `Collection`. Written atomically. It holds facts only, never an error.

| Field | Type | Meaning |
|---|---|---|
| `node` | string | Node name from `nodes.toml` |
| `run` | string | Run id |
| `job` | string or null | Newest job for the run |
| `run_status` | `{state, at}` or null | From `run-status.json`. In scope mode `at` is always null |
| `job_state` | string or null | `queued`, `running`, `done`, `failed`, `cancelled` |
| `complete` | bool | See [completeness](../components/collector.md#13-completeness) |
| `first_collected_at` | epoch seconds | |
| `collected_at` | epoch seconds | Last look. Drives the hourly recheck |
| `settled_at` | epoch seconds or null | When it was first found held |
| `files` | map name to object | Below |
| `unlisted` | integer | Node files refused by the name rules. Not updated in scope mode |
| `cursors` | map name to string | Scope mode: stream cursor `TS:N`. Omitted when empty |
| `dbench_version` | string | Collector build |

Each `files` entry (`Collected`):

| Field | Type | Meaning |
|---|---|---|
| `bytes` | integer | Length the lake holds |
| `node_size` | integer | Node file size at last pull. For a stream, the lake length |
| `node_mtime` | number | Node mtime, seconds to 3 places. For a stream, 0 |
| `at_eof` | bool | Held to the node's end. For a stream: final and drained |
| `pulled_at` | epoch seconds | Last time bytes arrived |
| `refetches` | integer | Times started again (cumulative) |
| `partial` | `{bytes, node_size, node_mtime}` or null | A blob in transfer |

**Do not delete `collection.json` alone.** A new note gets no entry for append files that are already complete on disk,
so the run can then never become complete. See
[repair](../repair/collector-and-data.md#run-never-becomes-complete).

## 5. Points

`<state>/points/<node>.json` (`collector.rs`, `Point`).

| Field | Meaning |
|---|---|
| `cursor` | `<node_id>.<ns>[.<key>]`, the next `after=` value |
| `node_id` | The node's id from the feed |
| `at` | When written, epoch seconds |

Written by temporary file and rename. A missing or unreadable point means a full look.

On the node, the matching identity is `<node home>/node-id`.

## 6. Annotations

`<state>/annotations/log.jsonl` and `log.jsonl.lock`. Format in
[bench-lake](../components/bench-lake.md#8-the-operators-decisions).

## 7. Who reads and writes what

| Path | Collector | Ingest | bench-lake | benchmarker | gallery | monitor |
|---|---|---|---|---|---|---|
| `collected`, `reference` | read, write | read | read | through bench-lake | read | through bench-lake |
| `code.git` | read, write | | read | **[unverified]** | read | |
| `points` | read, write | | | | | |
| `annotations` | read | read | read, write | through bench-lake | read | through bench-lake |
| `conversations.db` | write | write | | through the API | | |

## 8. Recovery value

| Lost | Effect | Recovery |
|---|---|---|
| `points/` | One full look per node | Automatic |
| One `collection.json` | Run may stick at incomplete; ranking treats the copy as having no note | Move the whole run copy aside and let it be pulled again (node must still have it) |
| A run copy | Pulled again if the node still lists it and the run is not archived | Delete that node's point |
| The whole lake | Only runs still on nodes come back | Restore from backup first |
| `annotations/` | Archived runs come back; invalid and not-comparable marks vanish | Restore from backup only. `annotate import` recreates only decisions that exist as markers in a checkout |

The deployment of record has a nightly backup that pulls the host's state to `<storage>`. Its script is not part of
this repository, so what it includes is **[unverified]**.
