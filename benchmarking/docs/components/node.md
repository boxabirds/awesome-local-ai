# The node: `dbench serve` and the job lifecycle

Documented from the checked-out `main` at commit `0c8a7c95c`. Paths are relative to the repository root. Where this page
and the code disagree, the code is right.

Companion pages:

- [The command line](dbench-cli.md)
- [Node control data and file layouts](../data/node-control-data.md)
- [Job lifecycle diagrams](../architecture/seq-job-lifecycle.md)
- [Node repair guide](../repair/node.md)
- The collection routes and the change feed: [collector.md](collector.md)

## Terms

| Term | Meaning |
|---|---|
| node | A machine that runs benchmark jobs. It runs one `dbench serve`. |
| job | One request to run the harness: an id, a spec, a state, a log. |
| spec | What to run (install, pack, run id, client and so on). Fixed at submit. |
| attempt | One start of the harness process for a job. |
| harness | `benchmarks/spec-bench/harness` (Python and shell). dbench starts its `run.sh`. |
| run folder | Where the harness writes one run's records, in the node's checkout. |
| checkout | The node's clone of this repository (`--repo`). |
| release | A git tag `harness-v<YYYY.MM.DD>.<n>`. Jobs run the harness of the newest one. |
| dbench home | The node's state folder (`--home`, default `~/.dbench`). Written `<dbench-home>` here. |
| share dir | Where installs keep `<install-id>/install.env` (`--share-dir`, default `~/.local/share`). |

## Purpose

`dbench serve` is a small HTTP server on each node. It does these things:

- keeps a first in, first out queue of jobs and runs one harness at a time;
- chooses which harness release a job runs;
- restarts a failed harness, and stops when a restart cannot help;
- stops every process the harness started when the harness exits;
- survives its own restart and a machine reboot;
- reports status, logs and events;
- serves a run's files and code to the collector (see [collector.md](collector.md)).

It does not score, judge or publish anything. The harness does the benchmarking.

## Components

```mermaid
flowchart TB
    client["dbench CLI, collector, benchmarker"]
    subgraph node["Node"]
        subgraph serve["dbench serve (one process)"]
            api["HTTP API<br>server.rs"]
            table["Job table, queue, hold<br>server.rs Inner"]
            runner["Runner task<br>runner.rs"]
            rel["Release choice<br>harness.rs"]
            prog["Progress and events<br>progress.rs, events.rs"]
        end
        home[("dbench home<br>token, hold.json,<br>jobs, releases")]
        harness["Harness run.sh<br>own process group"]
        repo[("Checkout<br>run folders")]
        share[("Share dir<br>install.env")]
    end
    origin["git remote origin"]
    client -->|"HTTP, port 7717, bearer token"| api
    api --> table
    runner --> table
    runner --> rel
    runner -->|"spawn, signal"| harness
    api --> prog
    table --> home
    rel --> home
    rel -->|"fetch tags"| origin
    harness --> repo
    prog --> repo
    api -->|"skip-story file"| repo
    api --> share
```

## Source map

| File (under `tools/dbench/src/`) | Responsibility |
|---|---|
| `main.rs` | Parses the command line and calls the module for the command. |
| `cli.rs` | Every command and flag. `ServeArgs::resolve` builds `ServerConfig`. |
| `server.rs` | HTTP routes, token, shared job table, startup recovery, shutdown. |
| `runner.rs` | The one runner task: take a job, pull, choose harness, spawn, wait, decide, restart. |
| `job.rs` | `JobSpec`, `JobState`, `Job`, validation, idempotent submit, harness arguments. |
| `job_inputs.rs` | A partial rerun's inputs and the list of invalid runs. |
| `store.rs` | Job files on disk, atomic writes. |
| `recovery.rs` | What to do at server start with a job left `running`. |
| `failure.rs` | Failure signature, repeated failure rule. |
| `harness.rs` | Release tags, materialising a release folder, pruning. |
| `release.rs` | `dbench harness-release`. |
| `control.rs` | Hold file, request bodies, the skip-story file. |
| `progress.rs` | Reads `install.env`, the run folder's progress, the log tail. |
| `events.rs` | Typed events from the job log. |
| `node.rs` | `GET /v1/node`. |
| `sys.rs` | Signals, process table, boot time, random token. |
| `ids.rs` | Allowed names. |
| `timefmt.rs` | UTC time and duration text. |
| `service_unit.rs` | systemd and launchd text. |
| `client.rs` | The CLI's HTTP client and printing. |
| `lib.rs` | Module list and `VERSION`. |
| `profile.rs` | Phase timing for the ingest and collector. Not used by the node. |

## Start and stop

`server::serve` (`server.rs:1142`) does this in order:

1. Creates `<dbench-home>` and `<dbench-home>/jobs` and sets both to mode `0700`.
2. Reads `<dbench-home>/token`, or creates it (`load_or_create_token`, mode `0600`). An empty file stops the start with
   `<path> is empty`.
3. Binds `--bind`. A failure stops the start with `bind <addr>`.
4. Runs recovery over the stored jobs (`server::recover`).
5. Prints `dbench listening on <addr>` on standard output (`LISTENING_PREFIX`).
6. Starts the runner task and serves HTTP.

On `SIGTERM` or `SIGINT` the server exits at once and prints
`dbench: stopping; any running harness keeps running and is adopted on restart` on standard error. It does not signal the
harness. Open log streams are dropped.

There is no lock file. Two servers started on the same `<dbench-home>` with different addresses would each run the queue.
Nothing in the code prevents it.

## HTTP API

Plain HTTP with JSON. Default port 7717 is a convention: the port is whatever `--bind` names.

### Authentication and common replies

- Every route except `GET /v1/health` needs `Authorization: Bearer <token>` (`server::auth`).
- A missing or wrong token gives `401 {"error":"missing or wrong bearer token"}`.
- The token is read once at start. A changed token file needs a restart.
- Errors that dbench makes are `{"error": "<text>"}`.
- Errors made by the web framework (axum) for a bad body are plain text: `400` for broken JSON, `415` for a missing JSON
  content type, `422` for a wrong shape, `413` for an oversized body. These apply to `PUT /v1/jobs/{id}` and
  `POST .../skip-story`, which use the framework's JSON reader. The exact text of these is **[unverified]**.
- `hold`, `cancel` and `move` parse the body themselves and need no content type.

### Route table

| Method and path | Purpose | Detail |
|---|---|---|
| `GET /v1/health` | Is the server up, and which build. | below |
| `GET /v1/node` | Machine facts, installs, tools, current job, hold, queue. | below |
| `POST /v1/hold` | Start no further job. | below |
| `POST /v1/release` | End a hold. | below |
| `GET /v1/jobs` | All jobs, newest first, each with progress. | below |
| `GET /v1/jobs/{id}` | One job with progress. | below |
| `PUT /v1/jobs/{id}` | Submit a job. | below |
| `POST /v1/jobs/{id}/cancel` | Cancel a job. | below |
| `POST /v1/jobs/{id}/move` | Reorder a queued job. | below |
| `POST /v1/jobs/{id}/skip-story` | End the running story as `PARTIAL`. | below |
| `GET /v1/jobs/{id}/log` | The job log. | below |
| `GET /v1/jobs/{id}/events` | Events parsed from the log. | below |
| `GET /v1/jobs/{id}/files` | Collectable files of a job's run. | [collector.md](collector.md) |
| `GET /v1/jobs/{id}/file` | Bytes of one file of a job's run. | [collector.md](collector.md) |
| `GET /v1/runs` | Every run folder this node ran. | [collector.md](collector.md) |
| `GET /v1/changes` | Change feed after a cursor. | [collector.md](collector.md) |
| `GET /v1/runs/files` | Collectable files of a run named by path. | [collector.md](collector.md) |
| `GET /v1/runs/file` | Bytes of one file of a run named by path. | [collector.md](collector.md) |
| `GET /v1/runs/scopes` | What a run has produced, by scope. | [collector.md](collector.md) |
| `GET /v1/runs/scope-file` | One file through the scope rules. | [collector.md](collector.md) |
| `GET /v1/runs/events` | A page of a run's event stream after a cursor. | [collector.md](collector.md) |
| `GET /v1/runs/code` | The run's code as a git bundle. | [collector.md](collector.md) |

### `GET /v1/health`

`200 {"ok": true, "version": "<version>"}`. The version is `<crate version>+<short commit>`, with `-dirty` added when
`tools/dbench` had uncommitted changes at build time (`tools/dbench/build.rs`).

### `GET /v1/node`

`200` with `NodeInfo` ([schema](../data/node-control-data.md#node-report)). Built on each request by `node::gather`:

- `<tool> --version` for `node`, `pi`, `git` and `uv`, with the harness `PATH`. A missing or failing tool is `null`.
- `nvidia-smi` for GPUs; on macOS also the chip, with unified memory.
- every `<share-dir>/*/install.env`;
- `git -C <repo> rev-parse HEAD`;
- the current job, the hold and the queue order from memory.

Each probe has `PROBE_TIMEOUT` (10 s). Probes run side by side.

### `POST /v1/hold`

Body `{"reason": "<text>"}`.

| Reply | When |
|---|---|
| `200 {"hold": {reason, by, at}, "current_job": <id or null>}` | Held. `by` is the caller's address. |
| `400` `give a reason (...)` | Missing, empty or unreadable body, or an unknown field. |
| `500` | `hold.json` could not be written. The node is then not held. |

A second hold replaces the first. The running job's log gets a `node held by ...` line.

### `POST /v1/release`

No body. Deletes `hold.json` and clears the hold, then wakes the runner. `200 {"hold": null}`, also when the node was not
held. `500` if the file exists and cannot be removed.

### `GET /v1/jobs` and `GET /v1/jobs/{id}`

Each job is the stored record plus a `progress` object computed on the request. The list is ordered newest first by
`(submitted_at, seq, id)`. `404 {"error":"no job <id>"}` for an unknown id. There is no route that deletes a job.

### `PUT /v1/jobs/{id}`

Body: the job spec fields, plus the optional members `inputs` and `invalid_runs`
([schema](../data/node-control-data.md#submit-body)). Body limit 64 MiB (`SUBMIT_BODY_LIMIT_BYTES`).

The checks run in this order (`server::submit`). The first failure is the reply.

| Step | Check | Failure reply |
|---|---|---|
| 1 | `inputs` has the right shape | `422` `inputs: <detail>` |
| 2 | `invalid_runs` is a list of strings | `422` `invalid_runs: <detail>` |
| 3 | The rest parses as a job spec, with no unknown field | `422` `job spec: <detail>` |
| 4 | The job id is valid | `400` `invalid job id "<id>"` |
| 5 | The spec is valid (`JobSpec::validate`) | `400` with the rule broken |
| 6 | `inputs` agree with `from_run`, decode, and fit 32 MiB | `400` |
| 7 | A `combination` resolves to a folder with `config.sh` that sets a valid `INSTALL_ID` | `400` `no combination ...`, `... is not a combination in ...`, `... has no config.sh; ...`, `... sets no INSTALL_ID`, `...: invalid INSTALL_ID ...` |
| 8 | If that install exists, its `COMBINATION` is the one asked for | `400` `<id> is installed as "<x>", not "<y>"` |
| 9 | A job with this id exists | same spec: `200` and the existing job. Different spec: `409` `job <id> exists with a different spec` |
| 10 | `<share-dir>/<install-id>/install.env` exists | `400` `<id> is not installed (<path> missing)` |
| 11 | The checkout has a harness entry for the pack | `400` `no harness for pack <pack> in <repo>` |
| 12 | Inputs and invalid-run list are written | `500` `storing the job's ...` |
| 13 | Job saved and queued at the back | `201` and the job |

Facts that matter when repairing:

- A submit by `combination` is stored by `install_id`. Both forms of the same job compare equal.
- Resubmitting an existing id never restarts it, whatever its state. A failed job needs a **new job id**.
- A repeat of an existing id does not store new `inputs` or `invalid_runs`.
- `inputs` and `invalid_runs` are not part of the job's identity.
- Step 11 looks in the checkout. The job later runs the release's copy.

### `POST /v1/jobs/{id}/cancel`

Body `{"reason": "<text>"}`, required.

| Job state | Effect | Reply |
|---|---|---|
| unknown | | `404` |
| any, no reason | | `400` |
| `queued` | Marked `cancelled` and removed from the queue. | `200` |
| `running` | `cancel_requested` set; `SIGTERM` to the process group; `SIGKILL` after the cancel grace. The state changes when the harness has gone. | `202` |
| `cancelled`, no stored reason | The reason is added. | `200` |
| `cancelled`, with a reason | Nothing changes; the new reason is ignored. | `200` |
| `done` or `failed` | | `409` `job <id> already finished (<state>)` |

### `POST /v1/jobs/{id}/move`

Body `{}` (or none) for the front of the queue, or `{"before": "<other id>"}`.

| Reply | When |
|---|---|
| `200 {"queue": [ids]}` | Moved. Also when `before` is the job itself (nothing moves). |
| `404` | Unknown job. |
| `409` `job <id> is <state>; only a queued job can be moved` | Not `queued`. |
| `400` `no queued job <b> to move <id> before` | `before` is not in the queue. |

A body that cannot be parsed counts as an empty body, so a misspelt field moves the job to the front
(`server.rs:518`). The order is held in memory only: see [Queue order](#queue-order-hold-and-move).

### `POST /v1/jobs/{id}/skip-story`

Body `{"story": <number>, "reason": "<text>"}`.

| Reply | When |
|---|---|
| `202` and the job | `control/skip-story.json` written in the run folder. |
| `400` `give a reason: it is recorded with the PARTIAL story` | Empty reason. |
| `404` | Unknown job. |
| `409` `job <id> is not running (<state>)` | Not running. |
| `409` `job <id>: <path> not found` or `...: install.env has no COMBINATION` | Run folder cannot be worked out. |
| `409` `story N is not running; the current story is M` | Wrong story. |
| `409` `story N is not running; no story is running right now` | `current_story` empty or missing. |
| `500` `writing <path>: <error>` | File not written. |

`202` means the request is written, not that the harness has acted. See
[the skip diagram](../architecture/seq-job-lifecycle.md#skip-a-story).

### `GET /v1/jobs/{id}/log`

| Query | Meaning |
|---|---|
| `from` | Byte offset to start at. Default 0. |
| `follow` | `1`, `true` or `yes`: keep streaming until the job reaches a final state. |

`200 text/plain`, streamed in chunks of at most 64 KiB (`LOG_CHUNK_BYTES`). A followed stream checks for new bytes every
500 ms (`LOG_FOLLOW_POLL`). It stays open while a job is queued. `404` for an unknown job. A missing log file reads as
empty.

### `GET /v1/jobs/{id}/events`

`200 {"events": [...]}`. The whole log is read and parsed on each call. `404` for an unknown job. The event kinds are in
[the data page](../data/node-control-data.md#events).

## The job lifecycle

States: `queued`, `running`, `done`, `failed`, `cancelled`. The last three are final (`JobState::is_terminal`). The
[state diagram](../architecture/seq-job-lifecycle.md#job-states) shows every transition.

### The runner

One task (`runner::run`) does all the work:

1. First, it supervises each job adopted from a previous server, one at a time.
2. Then it loops: take the next job; if none, or the node is held, sleep until woken (`Notify`).
3. A submit and a release wake it.
4. It runs one attempt (`run_one`), clears the current job, then sleeps for any backoff.

During a backoff the runner starts nothing. A cancel or a new submit does not cut a backoff short. So after a job exits
75, the next job also waits for the unfit backoff, even if the first job is cancelled.

`take_next` pops ids from the front of the queue and skips any that are no longer `queued`.

### Preparing an attempt

While preparing, the job is still `queued` in its record, but `GET /v1/node` shows it as `current_job`.

| Order | Step | Failure |
|---|---|---|
| 1 | Unless `--no-pull`: `git -C <repo> pull --ff-only`, limit 120 s, `GIT_TERMINAL_PROMPT=0`. Result kept in `last_pull`; log line either way. | The job **runs anyway** on the existing checkout. A history note is added. |
| 2 | `<share-dir>/<install-id>/install.env` exists. | `failed`: `<path> missing` |
| 3 | For a partial rerun: both input files exist. | `failed`: `the partial rerun's input <path> is missing` |
| 4 | Choose the harness (below). | `failed` with the reason |
| 5 | Find the entry script in the chosen code. | `failed`: `no harness for pack <pack> in <root>` |
| 6 | Open the job log and copy the handle. | `failed`: `open log: ...` or `duplicate log handle` |
| 7 | Under the lock: if still `queued`, spawn `bash`, count the attempt, save `running`. | `failed`: `spawn bash: ...` |

A failure in steps 2 to 7 is final. No restart is tried.

### The command

Built by `job::harness_args`. dbench never runs a shell string that it received.

```text
bash <entry> <install-id> [--pack <pack>] --run-id <run-id> [--scope <scope>] [--only 1,2]
     [--from-run <run> --from-code <file> --from-metrics <file>] [--from-story N]
     --client <pi|opencode|claude> [--record]
```

- `<entry>` is `benchmarks/spec-bench/harness/run.sh` under the code root, with `--pack`. If that file does not exist, it
  is `<pack>/harness/run.sh` under the code root, without `--pack` (`job::resolve_entry`).
- Code root: the release folder for a release; the checkout for `unreleased`.
- Working folder: the checkout.
- Standard input: none. Standard output and error: appended to `<dbench-home>/jobs/<id>.log`.
- A new process group, so the harness id and group id are the same.

Environment: the server's own environment, then these changes.

| Variable | Value |
|---|---|
| `PATH` | `--path-prepend` folders in order, then the server's `PATH`. |
| `SPEC_BENCH_RESULTS_ROOT` | Removed; then set to the checkout when the job runs a release. |
| `SPEC_BENCH_INVALID_RUNS` | Removed; then set to the job's `invalid-runs.json` when the job has one. |
| `server_env` keys | As given in the spec: `GPU_BACKEND`, `SPEC_MTP`, `SPEC_DRAFT_N_MAX`, `SPEC_DRAFT_P_MIN`, `PROFILE`. |

The log gets `[dbench <time>] attempt <n>: bash <arguments>` before the spawn.

### While the harness runs

The server samples the process table every `--tree-poll-ms` (3 s) with `ps` and remembers every descendant of the harness
(`track_tree`). Some descendants start their own session (a model server under `setsid`, an agent under `bwrap`), so a
group signal would miss them. A process that starts and is orphaned between two samples is missed.

### When the harness exits

1. The exit code is read. A signal gives `128 + signal`. If the wait itself fails the code is `-1`.
2. If the process group still has members: `SIGTERM` to the group, wait up to the cancel grace, `SIGKILL`.
3. Remembered descendants that are still alive (same process id and start time) get the log line
   `stopping processes the harness left running: ...`, then `SIGTERM`, then after the grace `SIGKILL`. dbench does not
   wait to confirm they went after `SIGKILL`.
4. The outcome is decided. The first matching row wins (`runner.rs:575`).

| Order | Condition | New state | Attempt counted | Next |
|---|---|---|---|---|
| 1 | `cancel_requested` | `cancelled` | yes | none |
| 2 | exit 0 | `done` | yes | none |
| 3 | exit 3 (`EXIT_MISSING_RESOURCES`) | `failed`: `missing resources: <why>` | yes | none |
| 4 | exit 75 (`EXIT_MACHINE_UNFIT`) | `queued`, front | no (given back) | wait unfit backoff (300 s) |
| 5 | same failure signature as the last restarted failure, and no new story | `failed`: `the same failure twice with no progress: <signature>` | yes | none |
| 6 | `attempt > max_restarts` | `failed`: `harness exited N on attempt M; all K restarts used` | yes | none |
| 7 | otherwise | `queued`, front | yes | wait restart backoff (30 s) |

With the default `--max-restarts 3`, crashes allow at most four counted attempts. A requeue after an adopted harness ends
can add more. Exit 75 waits are not limited.

The `<why>` for exit 3 is the text after the last `MISSING RESOURCES` line in the last 64 KiB of the log. Without such a
line it is `the harness gave no reason; see the job log`.

### Failure signature

`failure.rs`. Used only to tell a repeated failure from a new one.

1. Take the part of the log after the last `[dbench ...] attempt ` line (last 64 KiB of the log at most).
2. Drop empty lines and every dbench line.
3. Within the last 60 remaining lines (`SIGNATURE_WINDOW_LINES`), pick the last line that ends a Python traceback or
   contains `PREFLIGHT FAILED`, `MACHINE UNFIT` or `MISSING RESOURCES`. Otherwise the last line containing `failed`,
   `error:`, `fatal:` or `exited` (any case). Otherwise the last line.
4. Replace what changes between runs: temporary paths `<tmp>`, dates `<date>`, clock and epoch times `<time>`,
   durations `<dur>`, hex addresses `<addr>`, numbers after `pid`, `pgid`, `process` or `port` `<n>`, ports after a host
   `<port>`. Story numbers, exit codes, line numbers and scores are kept.
5. Cut to 300 characters. The signature is `exit <code>: <line>`, or `exit <code>: (no output from the harness)`.

"Stories recorded" counts stories with status `DONE` or `PARTIAL` in `progress.json`; with no status, those with an
acceptance result in `metrics.json`. A repeat is: same signature and the count has not grown. The mark is stored in
`last_failure` only when the job is restarted.

## Queue order, hold and move

- Submit appends to the back. A restart, a machine-unfit wait and an ended adopted harness put the job at the front.
- `move` changes the order in memory and adds a history note.
- **The order is not saved.** At server start the queue is rebuilt: jobs requeued by recovery first, then the jobs
  already `queued`, each group in `(submitted_at, seq, id)` order (`server.rs:163` to `234`). Any `move` is lost, and so
  is the front position of a job that was waiting for a restart.
- A hold is saved in `hold.json` and survives a restart.
- The hold is checked only when the runner takes a job. A job already taken (preparing or running) carries on.
- A held node still accepts submits, moves and cancels, and still adopts and supervises a running harness.
- An unparsable `hold.json` counts as held. A `hold.json` that cannot be **read** at all counts as **not** held
  (`control.rs:36`).

## Recovery after a restart or a reboot

`server::recover` loads every job file, then `recovery::decide` handles each one.

For a job recorded `running`:

- *alive* means the recorded process id still leads the recorded group, or any process of that group exists;
- *same boot* means the recorded boot time equals the machine's. If either is unknown it counts as the same boot.

| Alive and same boot | `cancel_requested` | `attempt > max` | Result | Note in history |
|---|---|---|---|---|
| yes | any | any | adopt | `server restarted; adopted running harness pid N` |
| no | yes | any | `cancelled` | `harness gone after a cancel; marked cancelled` |
| no | no | yes | `failed` | `harness process gone after an unclean server stop, and all N restarts are used` |
| no | no | no | `queued`, front | `server restarted and the harness was gone (crash or reboot); requeued to resume` |

An adopted harness is not the server's child, so its exit code is unknown. The server polls its group every 2 s
(`ADOPT_POLL`). When it goes, leftovers are stopped, and the job is requeued at the front (or `cancelled` if a cancel
was asked). It is requeued even if it had finished successfully, and even past the restart limit. The harness resumes at
the first unfinished story, so the extra attempt repeats no recorded story. A pending cancel makes the server signal the
adopted group at once.

Recovery does not look for processes left behind by a harness that died while no server was watching. Such a process (for
example a model server) can make the next attempt fail. See [repair](../repair/node.md#leftover-model-server).

The boot time comes from `/proc/stat` `btime` on Linux and `kern.boottime` on macOS, compared for exact equality. If a
clock step changes the reported value, a live harness would be treated as lost and a second one started.
**[unverified]**: whether this happens on a real node.

## Which harness a job runs

Chosen at the first attempt, stored in the job (`harness`), and kept for every restart (`runner::choose_harness`,
`harness.rs`). Diagram: [release selection](../architecture/seq-job-lifecycle.md#harness-release-selection).

The release is pinned to the **job**, not to the run. A new job id with the same run id (the normal way to resume after
a cancel or a failure) takes the newest release at that time. If a release was cut in between, one run then holds
stories from two harness versions. dbench does not refuse this. Each story's record names its release
(`harness_release`). No refusal was found in the harness either **[unverified]**.

| The job already has | Effect |
|---|---|
| a release `{tag, commit}` | Use it. If `releases/<tag>/RELEASE.json` is missing, check the tag still names the commit and make the folder again. Otherwise fail. |
| `unreleased` | Use the checkout's harness. |
| nothing, but `attempt > 0` | A job started by a dbench older than releases: marked `unreleased`. |
| nothing | Pick the newest release (below). |

Picking the newest:

1. Unless `--no-pull`: `git fetch --quiet --tags origin +refs/heads/main:refs/remotes/origin/main`. A failure is logged
   and the local tags are used.
2. `git tag --list 'harness-v*' --merged refs/remotes/origin/main`.
3. Newest by name: year, month, day, number, compared as numbers. Names that do not fit are ignored.
4. Materialise it. A failure here fails the job. No older release is tried.
5. If there is no tag, or git could not list them: fail with `no harness release (...)`, unless `--allow-unreleased`,
   which runs the checkout's harness and logs `UNRELEASED`.

### Materialising (`harness::materialise`)

1. If `releases/<tag>/RELEASE.json` exists with the same tag and commit, use the folder as it is. The other files are not
   checked. If the manifest names another commit, fail.
2. Read `tools/dbench/checks.toml` from the commit. Take its `harness` list (plain paths inside the repository).
3. Remove any `.<tag>.partial`, `.<tag>.tar` and manifest-less `<tag>` folder.
4. `git archive` those paths to `.<tag>.tar`, unpack into `.<tag>.partial`.
5. Require `benchmarks/spec-bench/harness/run.sh` and `.../roots.py`.
6. Write `RELEASE.json`, remove all write permission, rename to `releases/<tag>`.

Every git command here has the 120 s limit.

### Pruning

At each attempt start, release folders are removed except the newest 3 (`KEEP_RELEASES`), the one chosen, and those of
jobs not in a final state. Leftover `.partial` and `.tar` entries are removed. Other names are left alone.

## The contract with the harness

| Direction | Item | Meaning |
|---|---|---|
| dbench to harness | arguments and environment | above |
| dbench to harness | `<run folder>/control/skip-story.json` | End this story as `PARTIAL`. |
| harness to dbench | exit 0 | Job done. |
| harness to dbench | exit 3 | Missing resources; do not restart (`drive.py` `EXIT_MISSING_RESOURCES`). |
| harness to dbench | exit 75 | Machine unfit; wait (`machine_fit.py` `EXIT_MACHINE_UNFIT`). |
| harness to dbench | other exit | Crash; restart rules. |
| harness to dbench | `progress.json`, `metrics.json`, `current_story` | Status. |
| harness to dbench | `run.json`, `work_dir.txt`, `run-status.json` | Which runs this node ran ([collector.md](collector.md)). |
| harness to dbench | log lines | Events. |

The harness side is described in `benchmarks/spec-bench/harness/CONTROL.md`. `run.sh` turns `SIGTERM` into exit 143 and
stops its model server and proxy in its exit trap.

### Where dbench thinks the run folder is

`progress::resolve_run_dir` reads `install.env`:

- with `RUN_BASE` set: `<repo>/<RUN_BASE>/<run-id>`;
- otherwise: `<repo>/combinations/<COMBINATION>/benchmarks/<last part of pack>/<run-id>`.

Two differences from `run.sh`:

- For a `RUN_BASE` under `benchmarks/reference/`, `run.sh` (line 112) replaces the pack part with the pack being run.
  dbench does not. For a reference stack running a pack other than the one it was registered under, dbench looks in the
  wrong folder: no progress, `skip-story` refused, no story count for the repeated-failure rule.
- `run.sh` names the folder after the pack's `name` in `bench.json`. dbench uses the last part of the pack path. They are
  equal for the packs in the repository today.

`run.sh` also reads `install.env` from `~/.local/share` whatever `--share-dir` says (line 75). Keep the default share
dir.

## Progress and events

`progress::compute` runs on every job view: last 20 log lines (from the last 64 KiB), `current_story`, finished stories
from `metrics.json`, then `progress.json` if present, which replaces the story list. Any field of `progress.json` with a
wrong type reads as missing. A file that does not parse sets `progress.error`.

`GET /v1/jobs` does this for every job the node has ever had. The client allows 30 s for the reply.

## Concurrency and failure handling

- One mutex guards the job table, queue, current job and hold (`Shared.inner`). A poisoned lock is reused.
- `Shared::update` changes a job, stamps `updated_at` and saves it under the lock.
- Job files are written to a temporary file, synced, then renamed. The folder is not synced.
- A failed save is only printed (`dbench: saving job <id>: ...`). Memory and disk then differ until the next good save.
- An unreadable job file is skipped at start (`dbench: skipping <path>: ...`). The server then knows nothing about that
  job, including a harness it may have left running.
- The submit check is repeated under the lock, so two identical submits give one job.
- The spawn happens under the lock, so a cancel that has set the state is always seen.

Races found by reading the code (not reproduced):

| Where | What can happen |
|---|---|
| `server.rs:578` to `589` | A cancel reads `queued`, the runner spawns, then the cancel writes `cancelled` without checking again. The harness runs with no signal sent, and its exit later overwrites the state. |
| `runner.rs:419` | `fail` does not check the state, so a job cancelled while preparing can end `failed`. |
| `server.rs:519` to `551` | A job being prepared is still `queued`, so `move` puts it back into the queue while it is current. |

## Security boundaries

- The API is plain HTTP. Bind to a private network address only.
- The token stops mistakes. It is sent in clear text and is not a strong boundary.
- Job names are limited to a small alphabet (`ids.rs`). Paths cannot contain `..` or start with `/`.
- The server builds the argument list itself. Unknown spec fields are refused. Only five environment keys can be set,
  each with checked values.
- Anyone who can push to the repository can run code on a node: release tags, packs and combination configuration come
  from it.
- `<dbench-home>` is `0700`; `token` is `0600`; job inputs are `0700` folders with `0600` files.

## Timing constants and limits

| Name | Value | File |
|---|---|---|
| `DEFAULT_MAX_RESTARTS` | 3 | `cli.rs` |
| `DEFAULT_RESTART_BACKOFF_MS` | 30 000 ms | `cli.rs` |
| `DEFAULT_UNFIT_BACKOFF_MS` | 300 000 ms | `cli.rs` |
| `DEFAULT_CANCEL_GRACE_MS` | 20 000 ms | `cli.rs` |
| `DEFAULT_TREE_POLL_MS` | 3 000 ms | `cli.rs` |
| `GIT_PULL_TIMEOUT` | 120 s | `runner.rs` |
| `ADOPT_POLL` | 2 s | `runner.rs` |
| `KILL_POLL` | 200 ms | `runner.rs` |
| `PULL_DETAIL_MAX_CHARS` | 500 | `runner.rs` |
| `REASON_LOG_TAIL_BYTES` | 64 KiB | `runner.rs` |
| `LOG_FOLLOW_POLL` | 500 ms | `server.rs` |
| `LOG_CHUNK_BYTES` | 64 KiB | `server.rs` |
| `PROBE_TIMEOUT` | 10 s | `node.rs` |
| `LOG_TAIL_LINES`, `LOG_TAIL_BYTES` | 20, 64 KiB | `progress.rs` |
| `KEEP_RELEASES` | 3 | `harness.rs` |
| `SIGNATURE_WINDOW_LINES`, `SIGNATURE_MAX_CHARS` | 60, 300 | `failure.rs` |
| `MAX_ID_LEN`, `MAX_PACK_LEN`, `MAX_RUN_DIR_LEN` | 64, 256, 512 | `ids.rs` |
| `JOB_INPUT_LIMIT_BYTES` | 32 MiB | `job_inputs.rs` |
| `SUBMIT_BODY_LIMIT_BYTES` | 64 MiB | `job_inputs.rs` |
| `SYSTEMD_RESTART_SEC` | 5 s | `service_unit.rs` |

The three backoff, grace and poll flags are hidden from `--help`: `--restart-backoff-ms`, `--unfit-backoff-ms`,
`--cancel-grace-ms`, `--tree-poll-ms`.

## Environment variables of the server

| Variable | Use |
|---|---|
| `HOME` | Required. Base of the default `--home`, `--share-dir` and bench home. |
| `PATH` | Appended after `--path-prepend` for the harness and probes. |
| `VIDI_BENCH_HOME` | The harness's home (default `~/.vidi-bench`), where the node finds egress logs. |
| `DBENCH_CHANGES_NOW_MS` | Test only: sets the change feed's clock. |

All other variables pass through to the harness. `service-unit` writes only `PATH` into the unit, so anything else must be
added to the unit by hand.

## Build

Rust 1.98.0, pinned in `tools/rust-toolchain.toml`. `dbench` is a member of the `tools/` workspace and depends on
`tools/bench-lake`. TLS is rustls; SQLite is bundled.

| Target | Command | Output |
|---|---|---|
| This machine, quick | `cd tools/dbench && cargo build --release` | `tools/target/release/dbench` |
| This machine, for a node | `cd tools/dbench && cargo build --profile dist` | `tools/target/dist/dbench` |
| Linux x86_64 from a Mac | `tools/dbench/build-linux.sh` | `tools/target/x86_64-unknown-linux-gnu/dist/dbench` |
| Linux arm64 from a Mac | `tools/dbench/build-linux.sh aarch64` | `tools/target/aarch64-unknown-linux-gnu/dist/dbench` |

`build-linux.sh` needs `zig`. It targets glibc 2.35; set `GLIBC` to change that. It drops the linker flag
`-Wl,--fix-cortex-a53-843419`, which zig refuses.

## Install a node

Prerequisites on the node: `git`, a checkout of this repository that can fetch from `origin` without a prompt, `bash`,
`tar`, `ps`, `uv`, Node.js, the agent client, a combination installed (so `install.env` and `<install-id>-server`
exist), and on Linux a working `bwrap`. The harness release builds its sandbox with `cargo`.
`benchmarks/spec-bench/harness/setup-node.sh` checks the harness side.

A release whose `checks.toml` has a `harness` list must exist on `origin/main`, or every job fails (or start the server
with `--allow-unreleased`, for development only).

### Linux

`ops/dbench/rollout.sh` expects the binary at `~/.dbench/tools/bin/dbench` and a user unit named `dbench`.

```sh
# on the build machine
ssh <node> mkdir -p .dbench/tools/bin .config/systemd/user
scp tools/target/<arch>-unknown-linux-gnu/dist/dbench <node>:.dbench/tools/bin/dbench
# on the node; run from a shell whose PATH is the one the harness should get
~/.dbench/tools/bin/dbench service-unit --kind systemd --bind <node-address>:7717 --repo <checkout> \
  --path-prepend <tool-folder> > ~/.config/systemd/user/dbench.service
systemctl --user daemon-reload
systemctl --user enable --now dbench
sudo loginctl enable-linger "$USER"     # keeps the service running with nobody logged in
```

The unit has `Restart=always`, `RestartSec=5` and `KillMode=process`, so a restart leaves the harness running. Its log is
in the user journal.

### macOS

The binary is expected at `~/.local/bin/dbench`.

```sh
~/.local/bin/dbench service-unit --kind launchd --bind <node-address>:7717 --repo <checkout> \
  > ~/Library/LaunchAgents/com.awesome-local-ai.dbench.plist
launchctl bootstrap "gui/$(id -u)" ~/Library/LaunchAgents/com.awesome-local-ai.dbench.plist
```

The plist has `RunAtLoad`, `KeepAlive` and `AbandonProcessGroup`. Its log is `<dbench-home>/dbench.log`. dbench never
rotates it.

On the Mac that also runs the collector, use `ops/dbench/install.sh` instead.

### Register the node

Copy the contents of `<dbench-home>/token` into the client's `nodes.toml`
([format](../data/node-control-data.md#nodestoml)). Check with `dbench nodes`: status `ok`, `missing tools: none`, and
the install listed.

## Upgrade

Both scripts live in `ops/dbench/`. Upgrade the nodes first and the collector's Mac last: a newer `submit` can be refused
by an older node.

### `ops/dbench/rollout.sh NODE...`

- Each `NODE` is a name in `nodes.toml` **and** an ssh host name (it is used with `scp` and `ssh`).
- Refuses uncommitted changes under `tools/dbench`. It does not check `tools/bench-lake`, which is also compiled in.
- Refuses the node whose host name is this machine's.
- Skips a node already on the build. Builds once for each os and architecture (`macos/aarch64`, `linux/x86_64`,
  `linux/aarch64`).
- Per node: skip if a job is current; hold (unless held); copy as `<binary>.incoming`; keep the old one as
  `<binary>.before-<build id>`; rename; restart the service; wait for the new version (60 polls of 2 s); release only if
  the script held it.
- Success on the node is the line `ROLLOUT-NODE-OK`, because ssh's exit code is not trusted.
- A failed node stays held and the rollout stops. Exit 3: at least one node was skipped.
- Variables: `DBENCH` (client binary), `ROLLOUT_VERSION_POLLS`, `ROLLOUT_VERSION_POLL_S`.

### `ops/dbench/install.sh [--print]`

- Builds `dbench`, `dbench-collector` and `bench-lake` with `cargo build --release`.
- Finds this Mac's node in `dbench nodes` by host name.
- Refuses when a job on it is `running`. It does not hold the node, and does not see a job that is still preparing.
- Installs `dbench` and `dbench-collector` in `~/.local/bin` (old copy kept, new copy signed, then renamed).
- Rewrites and reloads both launchd jobs. The node job is written with `--home ~/.dbench`, `--share-dir ~/.local/share`,
  `--max-restarts 3` and `--path-prepend` for Node.js and `~/.local/bin`. Any other flag the old job had, such as
  `--no-pull`, is dropped.
- `DBENCH_NODE_REPO` sets the checkout the node runs jobs from (default `~/.spec-bench/awesome-local-ai`).
- `--print` builds and shows both jobs without installing.

## Roll back

There is no rollback script. The old binary is beside the new one.

Linux:

```sh
dbench hold <node> --reason "rollback"          # wait until `dbench nodes` shows no job on it
# on the node
cd ~/.dbench/tools/bin && ls dbench.before-*
cp -p dbench.before-<build id> dbench.incoming && mv -f dbench.incoming dbench
systemctl --user restart dbench
# on the client
dbench nodes && dbench release <node>
```

macOS: the same, in `~/.local/bin`, with `codesign -s - --force dbench.incoming` before the `mv`, and
`launchctl kickstart -k "gui/$(id -u)/com.awesome-local-ai.dbench"` to restart. Never copy over a running macOS binary.

An older binary refuses a stored job whose spec has a field it does not know, and skips that job file. After a rollback,
look for `dbench: skipping` in the service log.

A harness release is rolled back separately: the node always takes the newest tag. Release a newer tag from a commit with
the wanted code. Deleting a tag fails any unfinished job that started on it and has lost its folder. Tags already fetched
by a node stay there until removed on that node.

## Tests

Run from `tools/` (these build into `tools/target` and start real servers on loopback in temporary folders). They were
not run for this document.

| Command | Covers |
|---|---|
| `cd tools && cargo test -p dbench` | All unit and integration tests of dbench. |
| `cargo test -p dbench --test server` | Real `serve` with fake harnesses: submit, restarts, cancel, move, hold, recovery, skip-story, files. |
| `cargo test -p dbench --test harness` | Release selection, materialising, pinning, pruning. |
| `cargo test -p dbench --test release` | `harness-release` against a temporary repository and remote. |
| `cargo test -p dbench --test job_inputs` | Partial rerun inputs from a temporary lake. |
| `cargo test -p dbench --test cli_help` | Help text. |
| `cargo clippy -- -D warnings` (in `tools/dbench`) | Lint, part of the release checks. |
| `bash tests/dbench-rollout-test.sh` | `rollout.sh` with stubs. |
| `bash tests/dbench-install-test.sh` | `install.sh` with stubs. |
| `bash tests/dbench-build-linux-test.sh` | `build-linux.sh` with stubs. |

`tests/rollout.rs` is a collector test about a mixed fleet; it does not test `rollout.sh`.

## Known defects and traps

All found by reading the code. None was reproduced by running a server.

| Item | Where |
|---|---|
| Queue order set by `move` is lost at a server restart. | `server.rs:163`, `234`, `536` |
| A `move` body that does not parse moves the job to the front. | `server.rs:518` |
| `logs -f` prints bytes again after a dropped stream. | `client.rs:373`, `984` ([CLI page](dbench-cli.md#logs)) |
| Reference-stack run folder differs from the harness for other packs. | `progress.rs:484`, `collect.rs:766`, `run.sh:112` |
| `--share-dir` is not passed to the harness. | `run.sh:75` |
| A `hold.json` that cannot be read counts as not held, against its comment. | `control.rs:35` to `37` |
| Three races between cancel or move and the runner. | above |
| An adopted harness that succeeded is run once more. | `runner.rs:200` |
| Resubmitting a run under a new job id can change its harness release part-way. | `runner.rs:317`, `job.rs:325` |
