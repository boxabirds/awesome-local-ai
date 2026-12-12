# The code repository (`code.git`)

Source: `tools/dbench/src/lake_code.rs`, `scopes/code.rs`, `tools/bench-lake/src/code.rs`, `collector.rs`
(`pull_run_code`, `owed_code`).

## 1. Purpose

`<state>/code.git` is one bare git repository that holds every run's code. One object store: what runs share is kept
once. It replaced the per-run `workspace.bundle`.

On a node, a run's code is the agent's own repository at `<work folder>/workspace`; `work_dir.txt` in the run folder
names the work folder. The harness commits each story's end there and tags it `story-NN`.

## 2. Layout

| Ref or path | Meaning |
|---|---|
| `refs/runs/<node>/<run id>/heads/<branch>` | The run's branch heads, per copy |
| `refs/runs/<node>/<run id>/story/NN` | Commit each story ended on (two digits or more) |
| `<node>` = `reference` | Reference runs, whichever node ran them |
| `dbench-pending/<node>/<run id>` | Empty file: code still owed |
| `incoming-<pid>-<n>.bundle` | Temporary |

A ref path is built only from a valid node name and run id (`check_names`).

Created with `git init --quiet --bare --template=` when `HEAD` is missing (`open`).

## 3. How it is filled

```mermaid
flowchart TD
  a["collector, after a run's files"] --> b["send the tips held<br/>GET /v1/runs/code"]
  b -->|"200 bundle"| c["git bundle verify"]
  c --> d["git fetch --atomic<br/>heads and story tags"]
  d --> e["set story refs from metrics.json"]
  e --> f["clear pending mark"]
  b -->|"204"| e
  b -->|"404 with body"| e
  b -->|"404 empty body"| p["mark pending"]
  b -->|"other error"| p
  c -->|"bad bundle"| p
  e -->|"error"| p
  o["dbench code-import"] --> c2["old workspace.bundle files in the lake"]
  r["dbench code-story-refs"] --> e
```

### Node side

`GET /v1/runs/code?run=<id>&have=<commits>`:

- Bundle of `--branches` and `--tags=story-*`, excluding every `have` that is a commit of the repository (4 to 40 hex).
- 204 when nothing is new. 404 `E-CODE-NO-REPO` when `work_dir.txt` is missing, empty, or `<work>/workspace/.git`
  does not exist. A leading `~/` is expanded.
- Written to standard output. Nothing is written on the node.

### Collector side

`pull_code` sends every commit it holds under the run's prefix, writes the reply to a temporary file and calls
`apply_code`: verify, then one atomic fetch with `+refs/heads/*` into `heads/*` and `+refs/tags/story-*` into
`story/*`. A damaged bundle moves no ref. `+` means a rewritten branch overwrites the old ref. Commits that lose their
last ref could later be removed by git's automatic maintenance **[unverified]**.

### Story refs from the record

Git leaves a tag out of a bundle when its commit was excluded as already held, and the harness tags after the collector
may have taken the commit. So after each successful pull `refs_from_record` sets `story/NN` from
`metrics.json` `stories.<n>.commit`, when the commit is in the run's heads. A recorded commit may be 7 to 40
characters; a short one must match exactly one commit.

## 4. Pending retries

- Marked when a pull fails, meets a node without the route, or story refs cannot be set.
- Cleared on success and on `NoCode`.
- Retried: whenever the run is looked at; and on every feed look for owed runs of that node, even if the feed does not
  name them. Reference runs are retried by the node whose name is in the reference copy's `collection.json`.
- Only in scope mode.

A complete, unchanged run is **not** pulled again unless it has a pending mark.

## 5. Commands

### `dbench code-import [--state <dir>] [--json]`

Takes every `workspace.bundle` in the lake into `code.git`, with story refs from the records. Safe to repeat. Lists
problems and exits non-zero if any. It writes refs; heads are overwritten with the bundle's heads, **even if newer
ones are held**, because it compares for difference, not age.

### `dbench code-story-refs [--state <dir>] [--apply] [--json]`

Compares every copy's story refs with its record. Without `--apply` nothing is written. Output lines: `ADD`, `MOVE`,
`CANNOT`, `UNREAD`, then a summary. Only refs are written. Older builds do not have this command.

`--state` defaults to the parent of `[collect] store`.

## 6. Codes

| Code | Meaning |
|---|---|
| `E-CODE-BAD-BUNDLE` | Bundle fails verification or fetch |
| `E-CODE-STORY-MISSING` | `code-import`: the record's commit is absent, or not exactly one of the run's commits |
| `E-CODE-NO-RECORD` | `metrics.json` unreadable or without stories |
| `E-CODE-NOT-A-RUN` | A bundle sits in a folder the lake rejects |
| `E-CODE-ENDPOINT-MISSING` | The node has no code route |
| `E-CODE-BAD-STORY` | A story key that is not a number |
| `E-CODE-NO-REPO` | Node side: no repository for the run |

## 7. Reading it

```sh
git --git-dir <state>/code.git for-each-ref --format='%(refname) %(objectname)' 'refs/runs/<node>/<run id>/'
bench-lake <state> workspace '<node>@<run id>' <story> <empty dir>
```

`workspace` makes a new repository in the destination, fetches only the story ref as `refs/lake/story` and checks it
out detached, with hooks disabled. The destination must be empty or absent and outside both lake roots.

## 8. Rebuild and loss

| Situation | Possible? |
|---|---|
| Node work folder still there | Yes: mark the run pending, the collector pulls it |
| Only an old `workspace.bundle` in the lake | Yes: `dbench code-import` |
| Neither | **No.** Restore `code.git` from backup |
