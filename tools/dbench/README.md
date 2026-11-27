# dbench

Runs and watches benchmark jobs on remote machines. It's a single binary: `dbench serve` runs on each benchmark machine, and the client commands can run on any machine.

## Three layers

| Layer | What it is | dbench's part |
|---|---|---|
| **Configuration under test** | model + inference backend + coding agent (for example pi), installed from a `combinations/…` entry into `~/.local/share/<install-id>/` | none; dbench only reads `install.env` |
| **Benchmark harness** | `<pack>/harness/run.sh <install-id> --run-id R …` (or `benchmarks/spec-bench/harness/run.sh … --pack <pack>` once that exists). It drives the agent story by story, scores each story and records results under `combinations/<COMBINATION>/benchmarks/<pack>/<run-id>/`. Re-running the same run id resumes. | none; dbench runs it as is |
| **dbench** | controls the harness on its machine: a FIFO queue that runs one job at a time, restarts, cancel, recovery after a restart or reboot, status, logs and events | all of it |

Design: `docs/20260924-distributed-bench-design.md` (§3 and §5). dbench is the "benchd + bench CLI" part of that design, built as one binary.

## Build

```sh
cd tools/dbench
cargo build --release                 # for this machine: tools/target/release/dbench (no LTO, incremental: seconds per change)
cargo build --profile dist            # for a bench node: tools/target/dist/dbench (thin LTO, stripped)
cargo test                            # unit tests, plus end-to-end tests against the real binary
cargo clippy -- -D warnings           # kept at zero warnings; both are checks of `dbench harness-release`
./build-linux.sh                      # Linux x86_64 glibc from a Mac, via zig (brew install zig)
                                      # -> tools/target/x86_64-unknown-linux-gnu/dist/dbench
./build-linux.sh aarch64              # Linux arm64 (the DGX Sparks) -> tools/target/aarch64-unknown-linux-gnu/dist/dbench
```

Putting a new build in service is scripted, never done by hand. `ops/dbench/rollout.sh NODE...` builds on this Mac
for each kind of node named and installs it on each one in turn: hold, swap (the old binary kept), restart, wait for
the new build to answer, release. It leaves a hold it did not set, and skips a node that has a job running. Then
`ops/dbench/install.sh` does this Mac (the collector's host) last.

dbench is a member of the `tools/` workspace (`tools/Cargo.toml`, with vidi-gallery): one target directory and
one lock file for the two, and the build profiles are defined there. The Rust version is
pinned in `tools/rust-toolchain.toml` (an exact release, with clippy and the Linux target): rustup installs it the
first time cargo runs under `tools/`, so a new stable release can't fail a commit that passed before. To move to a
newer Rust, change `channel` there and run the checks. Why the two profiles: docs/20261003-rust-build-times.md.

On a Linux box, `cargo build --profile dist` works natively. TLS is rustls, so there's no OpenSSL.

### Coverage (the refactor tool, `ops/refactor/`)

`ops/refactor/refactor.py check-coverage` proves 100% line and branch coverage of the touched Rust functions with
`cargo llvm-cov` (read as lcov). Install it once per machine, together with the nightly toolchain that branch coverage needs:

```sh
cargo install cargo-llvm-cov --locked
rustup toolchain install nightly --profile minimal
rustup component add llvm-tools-preview --toolchain nightly      # the pinned toolchain gets it from tools/rust-toolchain.toml
```

Branch coverage is an unstable llvm feature, so the tool runs `cargo +nightly llvm-cov --lcov --branch`. Without the tool the
check exits 2 with `E-TOOL-MISSING` naming it; it never passes by default.

## Run the server

```sh
dbench serve --bind 100.x.y.z:7717 --repo ~/awesome-local-ai \
  [--home ~/.dbench] [--share-dir ~/.local/share] \
  [--path-prepend ~/.local/bin --path-prepend ~/node20/bin] \
  [--max-restarts 3] [--no-pull] [--allow-unreleased]
```

- On first start it creates `<home>/token` (32 random bytes as hex, mode 0600) and prints where it put it.
- Before each job it runs `git -C <repo> pull --ff-only`, unless `--no-pull` is set. If the pull fails, the job still runs and the failure is recorded in the job. The checkout stays on main: it is where results are written. Since story 23's release (7 November 2026) nothing is committed or pushed there: the collector takes a run's files through this API, and its code through `GET /v1/runs/code`.
- **A job runs the harness of the latest release, not of main** (see "Which harness a job runs" below). With no release there is, the job fails and says how to make one, unless the server was started with `--allow-unreleased`.
- A job runs `bash <run.sh> <install-id> [--pack P] --run-id R [--scope S] [--only 1,2] --client C [--record]`.
  - `<run.sh>` is the release's `benchmarks/spec-bench/harness/run.sh`, and `SPEC_BENCH_RESULTS_ROOT` is set to the repo.
  - The working directory is the repo.
  - The job gets its own process group.
  - PATH is the `--path-prepend` directories, then the server's PATH.
  - Output goes to `<home>/jobs/<id>.log`.
- A non-zero exit is restarted at the front of the queue after 30 s, up to `--max-restarts` times. After that the job is `failed`.
  - Except the same failure twice with no progress: a restart can't get past a broken checkout, a model server that exits at start or a traceback at import, so the job fails at once rather than use up its restarts. Each failure's signature is the exit code plus the attempt's last meaningful log line: the exception line ending a Python traceback, or a `PREFLIGHT FAILED` / `MACHINE UNFIT` / `MISSING RESOURCES` line; else the last line reporting a failure (`failed`, `error:`, `fatal:`, `exited`); else the last line. Only the attempt's last 60 harness lines count, never dbench's own. Times, dates, durations, temp paths, hex addresses, pids and ports are replaced by placeholders (`<time>`, `<tmp>`, `<n>`, `<port>`, …) so they don't make two runs of the same failure look different; story numbers, exit codes and line numbers are kept. If a failure's signature equals the previous failed attempt's and the run has recorded no new story since (finished stories in `progress.json`, else in `metrics.json`), the job is `failed` with reason `the same failure twice with no progress: exit <code>: <line>`, noted in its history. An attempt that recorded a story always gets its restart.
  - Exit 3 (missing resources) fails at once and exit 75 (machine unfit) waits, as below; neither counts here.
- When the harness exits, anything left in its process group is stopped.
  - So is anything else it started that is still running, even in its own session: for example the model server run.sh starts under `setsid`, or pi under bwrap. The server samples the harness's process tree every 3 s while it runs, then sends SIGTERM, and SIGKILL after the cancel grace. The job only reaches its final state, and the next job only starts, once those processes are gone, so a leftover server can't keep holding the GPU.
- Stopping dbench leaves the harness running.
  - On start, a job still marked `running` whose process group is alive (and the machine hasn't rebooted since) is adopted. When it ends, it's requeued to resume.
  - If the harness is gone, the job is requeued as the next attempt, or marked `failed` if it has used all its restarts.

### Linux: systemd user unit

```sh
dbench service-unit --kind systemd --bind 100.x.y.z:7717 --repo ~/awesome-local-ai \
  > ~/.config/systemd/user/dbench.service
systemctl --user daemon-reload && systemctl --user enable --now dbench
sudo loginctl enable-linger $USER    # needs sudo: keeps user services running with nobody logged in, and starts them at boot
```

The unit has `KillMode=process`, so restarting dbench doesn't kill the harness. It also records the PATH of the shell that generated it.

### macOS: launchd agent

On the Mac that runs the collector, `ops/dbench/install.sh` does all of this: it builds dbench, dbench-collector and
bench-lake, swaps the binaries in safely, writes both launchd jobs (the collector as a background process) and restarts
them. The steps below are for any other Mac node.

```sh
dbench service-unit --kind launchd --bind 100.x.y.z:7717 --repo ~/awesome-local-ai \
  > ~/Library/LaunchAgents/com.awesome-local-ai.dbench.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.awesome-local-ai.dbench.plist
```

The plist sets `KeepAlive` and `AbandonProcessGroup`, and records your current PATH. Its log is `<home>/dbench.log`.

## Client setup

Create `~/.config/dbench/nodes.toml`, or pass `--config FILE`:

```toml
# one table per machine; the name is yours (below: node-a is the RTX 4090 machine, node-c the M5 Max, node-d the Strix Halo box)
[nodes.node-a]
url = "http://node-a:7717"
token = "<contents of node-a:~/.dbench/token>"

[nodes.node-c]
url = "http://node-c:7717"
token = "..."
```

### Any number of clients, from any machine

Nothing ties a node to the machine that set it up.
- **State:** all of a node's state (queue, job states, logs, token) lives in the node's `~/.dbench/`.
- **Results:** the harness pushes results to the git remote, not to a client.
- **What a client needs:** a route to the node's address and its token. For example, to add a second client on another Mac (such as the M2):

```sh
cd tools/dbench && cargo build --release          # or copy the binary from another Mac (same target)
mkdir -p ~/.config/dbench && ssh node-a cat .dbench/token    # paste into nodes.toml as above
../target/release/dbench nodes                     # status of every node
../target/release/dbench status node-a vidi-canvas-4090-01
../target/release/dbench logs node-a vidi-canvas-4090-01 -f
git pull                                           # results, as each story is recorded
```

- **Several clients at once:** submits are idempotent by job id, and each node runs its queue in order.
- **Raw HTTP:** the API is plain HTTP+JSON, so `curl -H "Authorization: Bearer $TOKEN" http://node-a:7717/v1/jobs` works without the client.
- **Staying up:** a node's service survives the client going away. On Linux it only runs with no one logged in on the node, and starts at boot, if linger is enabled (see above).

## Security model

- **Trusted network only.** Bind to the Tailscale or LAN address, never `0.0.0.0` on a network you don't control. The API is plain HTTP.
- **The token guards against mistakes; it is not a security boundary.** Every endpoint except `/v1/health` needs `Authorization: Bearer <token>`.
- **The node serves only named files.** `/v1/runs/files` and `/v1/runs/file` serve the allow-listed files of a run directory (the table in `src/collect.rs`: the transcript and conditions of each story, the server and proxy logs, the progress file, the egress log); a request never contributes a path, only a name from that table and a story number.
- **Named jobs only.**
  - A job names an installed combination, a pack directory in the repo, a run id, a scope and a client. All are checked against `[A-Za-z0-9._-]`.
  - The pack must be a relative path with no `..`.
  - The server builds the argv itself and never runs a shell string it was sent. Unknown JSON fields are rejected.
  - A job's `server_env` may set only `GPU_BACKEND` (vulkan|rocm), `SPEC_MTP` (0|1), `SPEC_DRAFT_N_MAX` (1–16), `SPEC_DRAFT_P_MIN` (0–1) and `PROFILE` (a plain name), each value checked. Nothing else (PATH, LD_PRELOAD, …) can be set.
- **What still runs as code:** the harness and a pack's acceptance suite (Playwright). The harness is the latest release's, so it is code that passed every check; but a release is a tag anyone who can push to the repo can make, and the packs and each combination's config are read from the checkout at whatever `git pull` brought in. So anyone who can push to the repo can still run code on the nodes.

## API

| Method and path | What it does |
|---|---|
| `GET /v1/health` | `{"ok":true,"version":…}`. No token needed. |
| `GET /v1/node` | hostname, os, arch, cpus, `total_ram_bytes`, `cpu_brand`, `gpus` (nvidia-smi; on macOS the chip with unified memory), installed `combinations` (INSTALL_ID/COMBINATION/BACKEND), `tools` (node, pi, git, uv versions, using the prepended PATH), `dbench_version`, `repo_head`, `current_job` |
| `PUT /v1/jobs/{id}` | body: `{install_id \| combination, pack, scope?, stories?, run_id, client: "pi"\|"opencode", record, server_env?, from_run?, from_story?}`. `from_run` is a finished run to start from (the harness's partial rerun), named as the lake knows it (a run directory relative to a checkout); it needs `stories` or `from_story`, is part of the job's identity like `server_env`, and a path that is absolute or has `..` is a 400. Since story 23 it comes with `inputs: {code_bundle, metrics}` beside the spec's fields: the run's story refs up to the story before the first to run, as a base64 git bundle, and its `metrics.json`, both taken from the lake by `dbench submit` on the host. They are not part of the job's identity. The node writes them to `<home>/jobs/<id>.inputs/` (owner-only) before queueing and passes them to the harness (`--from-code`, `--from-metrics`); nothing of the reference run is read from the node's checkout. A partial rerun without `inputs`, `inputs` without `from_run`, a bundle that is not base64, or inputs over the job-input limit (32 MiB, `job_inputs::JOB_INPUT_LIMIT_BYTES`) is a 400; an unknown member of `inputs` is a 422. A queued partial rerun whose input files are gone fails before the harness starts. Every job may also carry `invalid_runs`, a list of the run ids marked invalid in the lake's annotation log, which `dbench submit` reads from the lake on the host (none sent when the host has no lake; an unreadable log refuses the submit). Like `inputs` it is outside the job's identity; the node writes it to `<home>/jobs/<id>.inputs/invalid-runs.json` and names it to the harness in `SPEC_BENCH_INVALID_RUNS`, and run.sh's sweeps (`finalize_pending.py --invalid-from`) leave those runs out. A node older than these members refuses the whole request (422): put the new dbench on the nodes before submitting with the new one. `from_story` (a positive number; needs `from_run`, refused with `stories`) runs that story and every later story of the scope, each built on the one before in the new run, starting from the reference run's code as it was before that story; also part of the identity. A node older than this field refuses the whole request (the spec denies unknown fields), so nothing is queued; install the new dbench on a node before submitting such a job. `server_env` is a map set in the harness's environment, and through it the model server's, from the allowed keys above; it is part of the job's identity, so the same id with a different `server_env` is a 409. `combination` is a directory under the node's `<repo>/combinations/` (a leading `combinations/` and trailing `/` are fine); the node reads `INSTALL_ID` from its `config.sh` and stores the job by install id, so both forms name the same job. Returns 201 if created, 200 if the same id and spec already exist, 409 if the id exists with a different spec, and 400 if a name is invalid, the combination isn't a whole directory in the repo or its install is of a different combination, the install is missing, or there's no harness for the pack. |
| `GET /v1/jobs` | all jobs, newest first, each with `progress` |
| `GET /v1/jobs/{id}` | `spec`, `state` (`queued` / `running{pid,pgid,attempt,started_at}` / `done{exit_code}` / `failed{reason,exit_code}` / `cancelled`), `attempt`, `history` (restarts, recoveries, pull failures, skip-story requests, the harness chosen), `last_pull`, `last_failure` (`{signature, stories}` of the last failed attempt that was restarted, which the next failure is compared with), `harness` (the release the job runs, once it has started: `{"kind": "release", "tag", "commit"}`, or `{"kind": "unreleased"}`), and `progress`. `progress` holds `run_dir`, `current_story`, `stories`, `stories_updated_at` and `log_tail` (last 20 lines). `stories` is every story in scope with its status, tasks, baselines and recent activity when the harness writes `progress.json`, and otherwise the finished stories from `metrics.json`; each always has `id`, `passed` and `total` (see below). |
| `POST /v1/hold` | Body `{"reason": "…"}`, required (400 without one). The running job carries on; no queued job starts until a release. Kept in `~/.dbench/hold.json`, so it outlives a restart of the server; `GET /v1/node` shows it as `hold`. |
| `POST /v1/release` | Ends a hold; queued jobs start again. Fine on a node that isn't held. |
| `POST /v1/jobs/{id}/cancel` | Body `{"reason": "…"}`, required (400 without one): kept as the job's `cancel_reason`, in its history and its log. A queued job is cancelled at once (200). A running job gets SIGTERM to its process group and SIGKILL after 20 s (202), then becomes `cancelled`. A finished job returns 409. |
| `POST /v1/jobs/{id}/skip-story` | body: `{story, reason}`. Writes `control/skip-story.json` in the run dir for the harness and returns the job (202); the job keeps running. 404 for an unknown job, 400 for an empty reason, 409 if the job isn't running or `story` isn't the run's `current_story`. |
| `GET /v1/jobs/{id}/log?from=N&follow=1` | the log as plain text from byte N. With `follow=1` it keeps streaming until the job finishes. |
| `GET /v1/jobs/{id}/events` | `{"events":[{line, story, kind, …}]}`. The kinds are `story_start`, `story_continue`, `agent_error`, `nudge`, `agent_done`, `recorded`, `scored`, `hang_interrupt` and `crash`. |
| `GET /v1/runs` | every run directory on the node, newest `run-status.json` first: `[{run, job, run_status: {state, at}, job_state}]`. `run` is repo-relative (`combinations/…/benchmarks/vidi/v2-r1`); `job` is the newest job whose run directory it is, or null for a run with no job (one from before dbench, or whose install is gone). |
| `GET /v1/changes?after=<cursor\|head>&limit=N` | what changed on this node after a cursor (story 24; `src/changes.rs`): `{node_id, changes: [{run, file, size, changed_ms}], runs: [{run, job, job_state, final, changed_ms}], next, more}`. `changes` are the allow-listed files of this node's own runs (the same list as `/v1/runs/files`) whose change time (ctime, which a write and a rename into place both move) is after the cursor; `runs` are the runs whose job changed state, and the runs one of whose folders changed (an entry made, renamed or removed: a renamed folder's files keep their change time, and a run's first records are written before `work_dir.txt` makes it this node's), each run once. Ordered by change time then key, at most `limit` (1 to 5,000, default 2,000), and only up to a horizon 2 s behind the node's clock, so a write made at the moment of a look is listed by the next one. `next` is the cursor to ask from: the last item's place when `more` is true, otherwise the horizon. `after=head` lists nothing and returns the horizon: the point a full look starts from. A cursor is `<node_id>.<ns>[.<key>]`; the node id is made once in `<home>/node-id`. 409 `E-CURSOR-REFUSED` for a cursor from another node or after this node's clock; 400 `E-BAD-CURSOR` or `E-BAD-LIMIT` otherwise. Metadata only: no file is opened, except `run-status.json` and the story records of a run listed in `runs`, to say whether it is final. The collector reads each node through it (below, **Incremental**). |
| `GET /v1/jobs/{id}/files`, `GET /v1/runs/files?run=…` | the files the host may collect from the run: `{run, job, run_status, job_state, files: [{name, kind, size, mtime}], unlisted}`, from `stat` alone. The names are an allow-list (`src/collect.rs`, `dbench collect --list-rules` prints it): the run's whole record, 41 rules (the final score record, the summaries, the re-scores, each story's prompt, held-out results, compact conversation log, artifacts and screenshots, the audits) and the raw streams (`agent-events.jsonl`, `conditions.jsonl`, `server.log`, `proxy.log`, `requests.jsonl`, the egress log found from `work_dir.txt`), plus eight records of an older layout. `kind` is `append` (grows), `whole` (small, one chunk) or `blob` (any size, in chunks). Left out on purpose, and named in the same list with the reason: the agent's `workspace/` (its commits reach the lake through the code route), the old `workspace.bundle`, `control/`, `current_story`, `work_dir.txt`, `.gitignore`, `archived.json` and in-flight temporaries. Only a run this node ran is listed or served (`run.json` and `work_dir.txt`, which git never carries). Links are never followed. `unlisted` counts files below a tree rule whose names the rules refuse (a character outside `[A-Za-z0-9._+@=-]`, a segment over 128 characters, a name deeper than 12 segments): a count, not a fault. Only files that exist are listed. 404 for an unknown job or a path with no `run.json` (`E-RUN-NOT-FOUND`); 400 for a path that isn't a repo-relative run directory (`E-BAD-RUN-ID`); 409 when a job's install no longer resolves (use the path form). |
| `GET /v1/jobs/{id}/file?name=…&from=N&check=H&mtime=M`, `GET /v1/runs/file?run=…&name=…&from=N&check=H&mtime=M` | the bytes of one listed file as `application/octet-stream`, at most 4 MiB per response, from byte `N` and never past the size read at the start; headers `x-dbench-from`, `x-dbench-size`, `x-dbench-mtime`, `x-dbench-eof` (`1` when the response reaches that size). For an append-only file read from past 0, `check` is required: the FNV-1a-64 (16 hex digits) of the last 4096 bytes before `N` as the client holds them. A 409 (`prefix mismatch`, or `file is shorter than from`, with `size`) means the node's file is not what the client has, so the client fetches it from 0 again. A blob is read from any offset up to its size; from past 0 it names `mtime`, the value `x-dbench-mtime` carried on its first chunk: a different one, or an offset past the size, is a 409 `E-BLOB-CHANGED` (with the current `size` and `mtime`), so a partial copy of a rewritten file is never extended. A whole file is read from 0 only (400 otherwise) and refused with 413 `E-WHOLE-TOO-LARGE` over 4 MiB. 404 `E-NAME-NOT-ALLOWED` for a name outside the allow-list (and for every name left out on purpose); 404 `E-OUTSIDE-RUN` for a link, or a path that leaves the run directory; 404 for a file the run doesn't have. The path is built from segments that passed the rules; a request never contributes anything else. |

## Collecting what git does not carry

`dbench collect` is the host's side of the data lake. The lake is meant to hold every file a run leaves: the raw streams git never carried (the full `agent-events.jsonl`, hundreds of MB with every stream delta, the model server's `server.log`, the live `progress.json`, the egress log, `stories/NN/conditions.jsonl`) and the run's records (scores, re-scores, prompts, held-out results, compact conversation logs, audits), which since story 23 reach the lake only this way. A run's code comes through the code route into `<state>/code.git`; a pull that fails, or meets a node without the route, is retried on every pass until it arrives (`<code.git>/dbench-pending/`). After each pull the run's story refs are also set from the commits its `metrics.json` names, because a bundle can leave a story's tag out: git omits a tag whose commit the caller already holds, and the harness tags a story's commit after scoring it. `dbench code-story-refs` does the same over every run in the lake, listing what it would add or move and writing only with `--apply`. The collector pulls them into the lake, keeps the conversation database current, and serves the conversation API the benchmarker reads. `dbench collect --list-rules` prints what is collected and what is left out, with the reason for each.

- **Pull and diff.** Each pass asks every node in nodes.toml for its runs (`GET /v1/runs`) and each run's collectable files (`/v1/runs/files`), then pulls the bytes it doesn't hold (`/v1/runs/file`): an append-only file from its local length, with the prefix check; a whole file whole; a blob (the compact logs, the held-out files, every file of a tree rule) in chunks into a dot-partial file beside its final name (`.NAME.partial`), recorded in collection.json after every chunk, renamed into place only when its length equals the size the node reported, so a file is never visible half-written under its real name. A partial is resumed only while the node's file still has the size and mtime it started from; otherwise it is dropped and the file fetched again from 0. The local file's length is the cursor, so a crash between an append and the record is healed on the next pass. The prefix check guards the splice point (the last 4 KiB before the resume offset): a file the node truncated or rewrote there is fetched again from 0. A node that is unreachable (`E-NODE-UNREACHABLE`) or too old (`E-NODE-OLD`) is reported on stderr and left as it was.
- **Incremental (story 24).** With `--scopes` (as the live collector runs) a node is read through its change feed, `GET /v1/changes`. The collector keeps one point per node in the lake, `<state>/points/<node>.json` (`{cursor, node_id, at}`, written to a temporary file and renamed). A pass with a point asks only what changed since it, page by page, and visits only the runs the answer names (their files, streams and code as below); a quiet node costs one small request and starts no load into the warehouse. The point moves to the feed's last cursor only when every named run was collected, so a failed run, a node that drops part-way or a point that can't be written (`E-POINT-WRITE` on the pass line) leaves it where it was and the next pass asks again from it. A run named by the feed is complete as soon as the node says it is final and every file is held: any later write is a change the feed names, which reopens it, so no grace and no timed recheck of finished runs. A run whose code is still owed is retried on every pass even when the feed does not name it. A full look (every run the node lists, as before) is taken when there is no point, when the node refuses the point (409: another node's cursor, or its clock moved back) or when the node's dbench has no `/v1/changes`; the log says which (`full look: <node>: no point | point refused | node software has no /v1/changes`). For a node with a feed the full look is preceded by `after=head`, kept as the point once every due run was collected, so anything written during the look arrives with the next pass; an old node gets a full look every pass and no point.
- **Free space.** A pass first reads the free space of the lake's disk, once. Below `--free-space-margin-gib` (default 10, a proposal) it pulls nothing, writes nothing and deletes nothing, and says so in one line; a partial file keeps its state and resumes when the space is back. A reading that cannot be taken holds too.
- **The lake.** `<store>/<node>/<run path>/` holds byte-for-byte copies, and `collection.json` beside them: what was collected, how many bytes, when, from which node, whether the run is complete, and a count of files the rules refused (`unlisted`). Facts only, never a fault or a reason. Every folder is created 0700 and every file 0600: held-out detail is in it. A run is complete once its `run-status.json` is final, its job (if any) has ended, every file is held to its end, no partial is outstanding, and a look after the settle grace (60 s) pulled nothing (a pass that pulled anything starts the grace over); a complete run is looked at again every hour (a late re-score flips it back).
- **Reference models.** The runs of Opus and Sonnet (`benchmarks/reference/<pack>/<stack>/<run>`) go to `--reference` (default: a `reference` folder beside the lake) as `<reference>/<pack>/<stack>/<run>/`, records and compact logs only; their raw streams are never pulled. `collection.json` there names the full run id and the node.
- **The warehouse.** After each pass the stories whose inputs changed are ingested into `conversations.db`
  (`dbench ingest`, below), with the published records read from the repo's origin/main (fetched every 60 s),
  never the working copy.
- **The API.** `--api` (default 127.0.0.1:7761): `GET /v1/conversations` (the story runs with a stream),
  `GET /v1/conversations/{id}` (its range, counts and latest cursor), `GET /v1/conversations/{id}/events`
  in two forms: `?fromMs=&toMs=&cursor=&limit=` pages a time range in (time, ord) order, contiguous by
  construction, `nextCursor` null when the span is exhausted; `?after=<cursor|0>&limit=` returns everything
  ingested after the cursor whatever its time (a late-placed request has a later ord), with `nextCursor` the
  latest stamp for the next call; `.../calls/{idx}` and `.../tools/{idx}` give one call or tool call in full.
  Every time is integer milliseconds; a story the warehouse doesn't have is 404 `{}`.
- **Rollout.** Nodes need a dbench with the collect endpoints (hold, restart, release); an older node answers
  404 to `/v1/runs` and the collector says it needs the new binary.

```toml
# ~/.config/dbench/nodes.toml
[collect]
store = "/Users/me/expts/awesome-local-ai-bench-private/state/collected"
db = "/Users/me/expts/awesome-local-ai-bench-private/state/insights/conversations.db"
repo = "/Users/me/expts/awesome-local-ai"
api = "127.0.0.1:7761"
```

The collector also builds as its own program, `dbench-collector`, with the same options and the same code as
`dbench collect`. Run it that way as a service, so a process list tells it from a benchmark node's `dbench serve`
(both showed as `dbench` until 30 October 2026).

Deciding that a story is unchanged reads nothing: its digest is made from file stamps (size and mtime) and git ids,
and only a story whose digest moved has its logs read and ingested, complete or not. A run that never completes (its
node gone, the run stopped) is not redone on every pass. Measured on this host's warehouse, 30 October 2026: a pass
with nothing to ingest went from 40.6 s and a 2 GB peak (all 599 stories' logs read, 25 GB, and 14 incomplete
stories rewritten) to 3.5 s and 28 MB.

```sh
dbench-collector                    # the service: for ever, a pass every 10 s, the API served
dbench collect                      # the same, as a dbench command
dbench collect --once --json        # one pass, a summary per node
dbench collect --once --node node-a --run combinations/.../benchmarks/vidi/v2-r1
dbench ingest --db … --repo … --store … --rebuild     # the whole warehouse afresh, renamed over the old
dbench ingest --db … --repo … --store … --only combinations/.../benchmarks/vidi/v2-r1/stories/03
dbench ingest --schema                                # the schema, for SCHEMA.md
```

The ingest's parsers are ports of the harness's own Python ones (benchmarks/spec-bench/harness). Their
output on the fixture logs is held equal by `tests/golden`, written by `export_goldens.py` there; the release
check "ingest goldens current" fails when the Python parsers change until the Rust side is brought up to date.

## CLI examples

```sh
dbench nodes                                   # every node in parallel; unreachable ones say so
dbench submit node-a --id canvas-pi-02 --combination qwen/3.8/27b/ubuntu/nvidia4090/llamacpp-pi \
  --pack benchmarks/vidi --scope canvas --run-id canvas-pi-02 [--client pi] [--stories 1,2] [--no-record]
                                               # or --install-id qwen38-27b: the name the node installed it under
dbench submit node-a --id vidi-4090 --install-id qwen38-27b --pack benchmarks/vidi --run-id canvas-pi --repeat 3
                                               # 3 queued jobs vidi-4090-r1..r3 / runs canvas-pi-r1..r3, run one after
                                               # another; each keeps its own record, resume and status
dbench submit … --repeat 2 --repeat-from 4     # add runs r4, r5 to an existing series
dbench submit node-a --id v2-r3-s2 --combination qwen/3.8/flash-next/ubuntu/strix-halo-128GB/gufo-pi \
  --pack benchmarks/vidi --scope canvas --run-id v2-r3-s2 --stories 2 --repeat 5 \
  --from-run combinations/qwen/3.8/flash-next/ubuntu/strix-halo-128GB/gufo-pi/benchmarks/vidi/v2-r3
                                               # partial rerun: story 2 on v2-r3's code as story 1 left it, five separate runs;
                                               # run on the host: the code and record are read from the lake
                                               # ($BENCH_LAKE_STATE, else beside [collect] store) and sent with each job
dbench submit node-a --id v2-r3-s2on --combination qwen/3.8/flash-next/ubuntu/strix-halo-128GB/gufo-pi \
  --pack benchmarks/vidi --scope canvas --run-id v2-r3-s2on --repeat 3 --from-story 2 \
  --from-run combinations/qwen/3.8/flash-next/ubuntu/strix-halo-128GB/gufo-pi/benchmarks/vidi/v2-r3
                                               # story 2 and every later story on v2-r3's code, three separate runs
dbench submit node-d --id canvas-rocm-01 --install-id qwen38-flash-next-strix --pack benchmarks/vidi \
  --scope canvas --run-id canvas-rocm-01 --server-env GPU_BACKEND=rocm --server-env SPEC_DRAFT_N_MAX=4
                                               # a two-backend build on ROCm, draft depth 4; name the run for it
dbench status                                  # all jobs on all nodes
dbench status node-a                           # one node
dbench status node-a canvas-pi-02              # one job: state, stories, history, log tail
dbench logs node-a canvas-pi-02 -f             # follow; reconnects from the last byte if the connection drops
dbench events node-a canvas-pi-02
dbench cancel node-a canvas-pi-02 --reason "preflight failed; resubmitting after the fix"
                                               # loses no work: see "Cancel and resume" below
dbench hold node-a --reason "restart on the new binary"   # the running job finishes; nothing new starts
dbench release node-a                                       # queued jobs start again
dbench skip-story node-a canvas-pi-02 --story 3 --reason "3h, no commit for 107 min"
                                               # end the running story as PARTIAL; the run goes on
dbench --json status node-a canvas-pi-02       # --json: nodes, submit, status, events, cancel, skip-story
dbench harness-release --check-only            # every check a harness release must pass; no tag (see below)
```

## Stories and tasks in `status`

The harness keeps `progress.json` in the run dir: every story in scope with its status (`pending`, `running`, `DONE`, `PARTIAL`), agent time, calls, output tokens, acceptance result, last commit, its tasks, baselines from earlier runs and its latest activity. The contract, with the full shape, is `benchmarks/spec-bench/harness/CONTROL.md`. dbench serves it as `progress.stories`. Every field is optional, and a field of the wrong type reads as missing. Without a `progress.json` (an older harness), `stories` is the finished stories from `metrics.json` as before.

`dbench status <node> <job>` prints one line per story, for example:

```
    3  running  See other people's edits appear live on the…  agent 3h07m  572 calls  527k tokens  8 compactions  accept 5/7  last commit 1h47m ago  tasks: 2 committed, 1 written, 1 not-started
```

A PARTIAL story also shows its verdict, who ended it and why. Below the list come the task table, baselines and last few activity lines of the running story (or, once nothing runs, of the last one started). Ages are worked out when you run the command. `dbench status` with no job shows the running story's line under each job.

## Ending a story early: `skip-story`

```sh
dbench skip-story <node> <job> --story N --reason "<why>"
```

This ends the running story's work. The harness stops the agent (no resume, no nudge), records the story as PARTIAL with your reason, and the run continues with the next story. The job itself keeps running. Later stories may then build on incomplete work, so use it with care.

- **Checks:** the node refuses (409) unless the job is running and `N` is the run's `current_story`. The error names the current story. The reason can't be empty.
- **What it does:** dbench only writes `<run_dir>/control/skip-story.json` (`{story, reason, by, at}`, atomically). It records the request in the job's history and log, like a cancel. The harness checks for the file every few seconds and renames it to `skip-story-<N>.applied.json` once applied.
- **Timing:** it takes effect within a few seconds. `dbench status` then shows the story as PARTIAL.

## Cancel and resume

dbench has no pause. Cancel and resume is the pause, and it loses no work.

- **Cancel** stops the job's process group. Stories already recorded stay recorded. The story that was running keeps its workspace and its session.
- **Resume** is `dbench submit` with a new job id (say `<id>-again1`) and the same `--run-id`. There is no `dbench start`. The harness resumes at the first unfinished story and continues the agent's own session in that story's workspace ("continuing the agent's own session … after a harness restart"). The story's clock, calls and tokens count the whole story, both attempts.
- **To free a GPU for other work:** `dbench hold <node>`, `dbench cancel <node> <job>`, do the work, then `dbench submit` the `-againN` job and `dbench release <node>`. Waiting for the story to end is not needed.

## Which harness a job runs

Every push to main used to reach the next job within minutes, untested. Now a job runs the harness of the newest release (`harness-v<YYYY.MM.DD>.<n>`, made by `dbench harness-release` only when every check passes), and main can move on without touching running nodes.

- **Finding it.** Before a new job starts, the node fetches main and the tags, and takes the newest `harness-v*` tag that is on `origin/main`. Newest is by the tag's name (date, then that day's number, as numbers: `.2` < `.10` < the next day's `.1`), never by when the tag was made. A tag on a commit main doesn't have is ignored.
- **Materialising it.** Once per tag, under `<home>/releases/<tag>/`: the paths the release itself calls the harness (`harness = [...]` in its `tools/dbench/checks.toml`: `benchmarks/spec-bench`, `benchmarks/perf` and `tools/agent-sandbox`, the agent's sandbox as source: the harness builds it once per change on the node, with cargo, and keeps it under the bench home), taken from the tag with `git archive`, plus `RELEASE.json` (`tag`, `commit`, `commit_short`). The directory has no `.git` and is read-only: nothing can be committed into it or edited in it by accident, and it can't drift from the tag the way a worktree can. The harness reads `RELEASE.json` to record its commit and tag in every run (`run.json`, each story's `provenance`: `harness_commit`, `harness_release`).
- **Running it.** `<release>/benchmarks/spec-bench/harness/run.sh`, with `SPEC_BENCH_RESULTS_ROOT=<repo>`. The harness's code comes from the release; everything else comes from the checkout, which stays on main: run directories and their commits and pushes, other runs' records, the packs (they have their own version tags), and each combination's `config.sh` (it belongs with the install on the node, which is made from the checkout too). `benchmarks/spec-bench/harness/roots.py` is the one place that decides which is which.
- **What the job says.** `GET /v1/jobs/{id}` has `harness`: `{"kind": "release", "tag", "commit"}` or `{"kind": "unreleased"}`; `dbench status <node> <id>` shows it as `harness`, the job's history has a line for it, and the job log names the directory.
- **No release.** The job fails at once, without starting anything, and its reason says how to cut a release. A benchmark number from untested code is worse than no number. For development, `dbench serve --allow-unreleased` runs the checkout's own harness when there is no release (exactly as before releases: no `SPEC_BENCH_RESULTS_ROOT`), and says UNRELEASED in the job's history and log; such runs record `harness_release: null`. With a release on main the flag changes nothing.
- **Restarts keep the release.** The choice is stored in the job when it first starts. A restart after a crash, an unfit machine or a server restart runs the same release even if a newer one exists by then; the next job takes the newer one. If the release's directory is gone it is made again from the tag. If the tag no longer names the commit the job started on (deleted or moved), the job fails rather than change harness part-way through a run. The same goes for the checkout's own harness: a job that started unreleased, or under a dbench from before releases (nothing on record, and it has already started), keeps running the checkout's harness when it restarts, with or without `--allow-unreleased`.
- **Pruning.** When a job starts, release directories are removed except the newest 3 and any that a job which has started and not finished runs from. Anything else in `<home>/releases` that isn't a release directory is left alone.
- **A release that can't be run is refused**, and the job fails saying why: one whose `checks.toml` has no `harness` list, one without `benchmarks/spec-bench/harness/run.sh`, and one without `benchmarks/spec-bench/harness/roots.py` (a harness from before it could be told where results go would ignore `SPEC_BENCH_RESULTS_ROOT` and treat its own directory as the results root).
- **The first release.** A node with this version refuses jobs until main has a release whose `checks.toml` has the `harness` list: cut one (`dbench harness-release`) before restarting nodes on this binary, or start them with `--allow-unreleased` for the meantime.

## Releasing the harness: `harness-release`

A harness release is a git tag, `harness-v<YYYY.MM.DD>.<n>` (UTC date; `n` counts that day's releases from 1), made only after every check has passed on the commit it names.

```sh
dbench harness-release               # run every check; if all pass, tag HEAD (annotated) and push the tag
dbench harness-release --check-only  # run every check and report; tag nothing
dbench harness-release --dry-run     # show the checks and the tag a release would make; run nothing
```

It works on the git repository the current directory is in, or `--repo PATH`. This is not `dbench release <node>`, which ends a hold.

- **The checks are one list:** `tools/dbench/checks.toml` in the repo, read when the command runs. The same file says what a node runs from a release (`harness`, plain paths that must be under the checked `paths`). Each check is a name, a working directory and a command. To add a check, add it there and nowhere else.
- **What counts as a failure:**
  - the command exits non-zero;
  - the command can't be started (the program isn't installed);
  - a file the check `requires` is absent, or its directory is (`missing`);
  - the command exits 0 but its output reports a skip of a test file listed in the check's `no_skips_of` (a skipped test proved nothing). The harness suite may not skip `test_pipeline.py`, which needs node, npm and npx.
- **Every check runs, even after one fails,** so one attempt shows everything that is wrong. Each gets a `PASS` or `FAIL` line with its time. For each failed check the last 40 lines of its output follow, and its full output is kept in the log directory (`--log-dir DIR`, or a temporary directory that is named on failure and removed when everything passes).
- **A release is refused, with nothing tagged, when:**
  - any check fails;
  - HEAD isn't what `origin/main` points at. It fetches first (the branch and the tags), so both a commit that isn't pushed and a checkout that is behind are refused;
  - a file under the checked paths (`paths` in `checks.toml`) has uncommitted changes, staged or not, or is untracked and not ignored. The checks would run with that file, and the tagged commit wouldn't have it. Files elsewhere, such as benchmark results, don't matter;
  - HEAD moved, or a tracked file under the checked paths changed, while the checks ran;
  - the tag can't be pushed. The local tag is then removed.
- **`--check-only` doesn't look at git state:** no fetch, and a dirty tree or an unpushed commit is fine. It exits non-zero if any check fails.
- **What the checks need installed:** uv, node with npm and npx, rustup (cargo and clippy come from `rust-toolchain.toml`), bun with the benchmarker's packages (`bun install` in `tools/benchmarker`), and Playwright's chromium (`bunx playwright install chromium` there). On Linux, bubblewrap (`bwrap`) too: the harness tests that run the agent's sandbox skip without it, and in CI, which sets `SPEC_BENCH_REQUIRE_SANDBOX`, fail without it.


## Not built yet (from the design)

Conditions gate and `blocked` state, memory guard, offline push retry and `unpushed_commits`, previews, rescore, `PUT /v1/binary` self-update, `deploy`, `doctor`, and follow for events.

## Restarting a node's server (a new binary, say)

A server restarted mid-job adopts the running harness but can't learn how it ended, so it requeues the job to
resume; and between two jobs there are only seconds. So: `dbench hold <node> --reason …`, wait until `dbench
nodes` shows no job on it, restart the service (it stays held: the hold is kept on disk), then `dbench release
<node>`.

## When the machine is unfit

The harness's swap and memory guards stop a run before memory pressure can take the machine down. That exit (75)
isn't a crash: dbench waits `--unfit-backoff-ms` (5 minutes) and tries again, without counting a restart, and notes
each wait. The harness decides: run.sh first checks the machine has recovered (machine_fit.py) and exits 75 again,
before loading anything, until it has.
