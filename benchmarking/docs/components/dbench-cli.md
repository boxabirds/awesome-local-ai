# The `dbench` command line (commands that talk to nodes)

Documented from `main` at commit `0c8a7c95c`. Source: `tools/dbench/src/cli.rs` (definitions), `main.rs` (dispatch),
`client.rs` (requests and output).

Companion pages: [node](node.md), [data](../data/node-control-data.md), [repair](../repair/node.md).

## One binary, several roles

| Command | Runs on | Talks to a node | Documented in |
|---|---|---|---|
| `serve` | node | is the node | below and [node.md](node.md) |
| `service-unit` | node | no | below |
| `nodes` | operator console | yes | below |
| `submit` | host with the lake for partial reruns; else any client | yes | below |
| `status` | any client | yes | below |
| `logs` | any client | yes | below |
| `events` | any client | yes | below |
| `hold`, `release` | any client | yes | below |
| `move` | any client | yes | below |
| `cancel` | any client | yes | below |
| `skip-story` | any client | yes | below |
| `harness-release` | a checkout of `main` | no | below |
| `collect` | collector host | yes | [collector.md](collector.md) |
| `ingest`, `analyse`, `stalls` | collector host | no | [warehouse.md](warehouse.md) |
| `code-import`, `code-story-refs` | collector host | no | [collector.md](collector.md) |
| `label` | operator | no (serves its own page) | [warehouse.md](warehouse.md) |

`dbench-collector` is a second binary built from the same package; see [collector.md](collector.md).

`dbench release <node>` ends a hold. `dbench harness-release` makes a release tag. They are different commands.

## Global options

| Option | Meaning |
|---|---|
| `--config <FILE>` | Node list. Default `~/.config/dbench/nodes.toml`. |
| `--json` | Machine-readable output. Ignored by `serve`, `service-unit`, `logs` and `harness-release`. |
| `-h`, `--help` | Help. |
| `-V`, `--version` | `dbench <version>+<commit>[-dirty]`. |

Both global options may come before or after the command.

## Configuration and environment

| Item | Used by | Meaning |
|---|---|---|
| `~/.config/dbench/nodes.toml` | every command that talks to a node | Node URLs and tokens ([format](../data/node-control-data.md#nodestoml)). |
| `HOME` | all | Required to find the default config. Missing: `HOME is not set`. |
| `BENCH_LAKE_STATE` | `submit` | The lake's state folder. Wins over the parent of `[collect] store`. |

## Exit codes and errors

| Code | Meaning |
|---|---|
| 0 | Success. `nodes` and `status` (without a job id) also exit 0 when nodes are unreachable. |
| 1 | An error. Printed as `Error: ...` on standard error. |
| 2 | Wrong command line (unknown flag, missing argument). |

Common errors:

| Message | Meaning |
|---|---|
| `read <path>` / `parse <path>` | Node list missing or not valid TOML. |
| `no node "<name>" in the config (have: ...)` | Name not in `nodes.toml`. |
| `<node>: <status>: <text>` | The node refused. See the [route table](node.md#http-api). |
| `401 Unauthorized: missing or wrong bearer token` | Token wrong or missing in `nodes.toml`. |

Timeouts (`client.rs`): connect 5 s (`CONNECT_TIMEOUT`); whole request 30 s (`REQUEST_TIMEOUT`), except a followed log
(no limit). `/v1/node` runs tool probes of up to 10 s on the node.

Result messages go to standard error. Tables and JSON go to standard output.

## `serve`

Runs the node server. It does not read `nodes.toml`.

| Flag | Default | Meaning |
|---|---|---|
| `--bind <ADDR:PORT>` | required | Listen address. Use a private network address. |
| `--repo <DIR>` | required | The checkout. Must exist; made canonical. |
| `--home <DIR>` | `~/.dbench` | dbench home. |
| `--share-dir <DIR>` | `~/.local/share` | Where `install.env` files are. |
| `--path-prepend <DIR>` | none | Repeatable. Put before `PATH`. |
| `--max-restarts <N>` | 3 | Restarts per job. |
| `--no-pull` | off | No `git pull` and no tag fetch before a job. |
| `--allow-unreleased` | off | With no release, run the checkout's harness. Development only. |
| `--restart-backoff-ms` | 30000 | Hidden. |
| `--unfit-backoff-ms` | 300000 | Hidden. |
| `--cancel-grace-ms` | 20000 | Hidden. |
| `--tree-poll-ms` | 3000 | Hidden. |

## `service-unit`

Prints a service file on standard output. Writes nothing.

| Flag | Meaning |
|---|---|
| `--kind systemd` or `--kind launchd` | Required. |
| every `serve` flag | Put into the unit (`ServerConfig::to_serve_argv`). Hidden flags only when not default. |

The program in the unit is the binary that ran the command (canonical path). `PATH` in the unit is the `--path-prepend`
folders followed by the `PATH` of the current shell. No other environment variable is captured. The launchd log path is
`<dbench-home>/dbench.log`. The launchd label is `com.awesome-local-ai.dbench`.

## `nodes`

```sh
dbench nodes
```

Asks every node at once (`GET /v1/node`). Columns: `NODE STATUS HOST OS/ARCH RAM GPU JOB`. For each reachable node a
second line lists `installs`, `missing tools` and `repo` (7 characters of the checkout's commit). A held node has a
`HELD by <address>: <reason>` line. An unreachable node shows `unreachable` and the error.

The queue order is shown only with `--json`: each entry is `{url, status: "ok", node: {...}}` or
`{url, status: "unreachable", error}`.

## `submit`

```sh
dbench submit <node> --id <job-id> --combination <path> --pack benchmarks/<pack> --run-id <run-id>
```

| Argument or flag | Default | Meaning |
|---|---|---|
| `<node>` | required | Node name. |
| `--id <ID>` | required | Job id. |
| `--install-id <ID>` | | The install on the node. This or `--combination`, not both. |
| `--combination <PATH>` | | Folder under `combinations/`; the node reads `INSTALL_ID` from its `config.sh`. |
| `--pack <PATH>` | required | Repository-relative pack folder. A trailing `/` is removed. |
| `--scope <NAME>` | none | Passed to the harness. |
| `--stories <1,2,3>` | all | Passed as `--only`. |
| `--run-id <ID>` | required | Run folder name. The same run id resumes a run. |
| `--client pi\|opencode\|claude` | `pi` | Agent client. |
| `--no-record` | off | Do not pass `--record` to the harness. |
| `--server-env KEY=VALUE` | none | Repeatable. Allowed keys below. A repeated key keeps the last value. |
| `--repeat <N>` | 1 | N separate jobs `<id>-r1..` with run ids `<run-id>-r1..`. 0 is refused. |
| `--repeat-from <N>` | 1 | First repeat number. With 1 repeat and a value other than 1, the suffix is added. |
| `--from-run <RUN>` | none | Partial rerun: start from this finished run's code. Run id as the lake names it. |
| `--from-story <N>` | none | With `--from-run`, instead of `--stories`: story N and all later ones. N at least 1. |

The help text says `--no-record` means "Don't commit and push each story". That is out of date: with `--record` the
harness keeps records in the run folder and commits nothing (`benchmarks/spec-bench/harness/run.sh`, line 57).

| `--server-env` key | Allowed values |
|---|---|
| `GPU_BACKEND` | `vulkan`, `rocm` |
| `SPEC_MTP` | `0`, `1` |
| `SPEC_DRAFT_N_MAX` | 1 to 16 |
| `SPEC_DRAFT_P_MIN` | 0 to 1 |
| `PROFILE` | a plain name |

What the command does (`main.rs`):

1. Expands the repeats.
2. If a lake state folder is configured, reads the list of runs marked invalid from the lake's annotation log. A log that
   cannot be read stops the submit: `the runs marked invalid in the lake`. A missing log is an empty list. With no lake
   configured, no list is sent.
3. For each job, checks the spec locally (`Error: job spec`).
4. For a partial rerun, builds the inputs once from the lake: a git bundle of the reference run's story refs up to the
   story before the first one, and its `metrics.json`.
5. Sends `PUT /v1/jobs/{id}`.

Output: `<node>: job <id> queued` (201) or `<node>: job <id> already exists with this spec (no change)` (200), then
`<id>  <state>`. With `--json` the node's reply is printed first.

With `--repeat`, the first failure stops the command. Earlier jobs stay queued; later ones are not sent.

`already exists` for a failed or cancelled job means nothing will run. Submit under a new job id with the same run id to
resume.

The harness accepts one story with `--from-run --stories` (`run.sh`, line 67). The node accepts a list, so such a job is
queued and then fails in the harness.

Lake errors before anything is sent (`job_inputs::from_lake`):

| Message contains | Cause |
|---|---|
| `set BENCH_LAKE_STATE, or [collect] store` | No lake configured on this machine. |
| `story 1 is the first story` | There is no code before story 1. |
| `no such run in the lake at` | Wrong run name or wrong lake. |
| `has no code for story N in the lake` | The lake's code repository lacks that story ref. |
| `has no metrics.json in the lake` | No copy with code also has the record. |
| `git bundle of its code to story N failed` | git error. |
| `over the job-input limit` | Bundle plus record over 32 MiB. |

## `status`

| Form | Shows |
|---|---|
| `dbench status` | Every job on every node. |
| `dbench status <node>` | Every job on one node. |
| `dbench status <node> <id>` | One job in full. |

List columns: `NODE JOB RUN STORY LAST ACCEPT STATE`. A running story gets its own line below.

State text: `queued`, `running (attempt N, pid P, <age>)`, `done (exit 0)`, `failed: <reason>`, `cancelled`. The cancel
reason is not in this text; see `history` or `--json`.

Detail view, in order: `job`, `state`, `spec`, `env`, `from run`, `from story`, `attempts`, `harness`, `git pull`,
`run dir`, `progress` (an error reading the run folder), `current`, the story lines, the detail of the running, current or
last started story (tasks, baselines, 5 activity lines), `history`, and the last log lines.

JSON: with a job id, one job view. Otherwise an object `{<node>: [job views]}` or `{<node>: {"error": ...}}`.

## `logs`

```sh
dbench logs <node> <id> [-f] [--from <byte>]
```

| Flag | Meaning |
|---|---|
| `-f`, `--follow` | Keep following until the job reaches a final state. |
| `--from <N>` | Start at byte N. Default 0. |

Without `-f` the whole reply must arrive within 30 s; use `--from` for a large log.

With `-f`, a dropped stream prints `dbench: log stream dropped (...); reconnecting from byte N` and retries after 2 s.
After 5 drops in one command (the count never resets) it exits with the error. **Defect:** `N` is the offset where the
dropped connection started, not the last byte received, so output is printed again (`client.rs:373` to `379` and
`984` to `993`).

When the job ends: `dbench: job <id> <state>`.

## `events`

```sh
dbench events <node> <id>
```

One line per event: log line number, `story <n or ->`, kind, then `field=value` pairs. `--json` prints the array.

## `hold` and `release`

```sh
dbench hold <node> --reason "<why>"
dbench release <node>
```

`--reason` is required. Output: `<node>: held; <job> carries on, and no new job starts until ...`, or
`<node>: held; nothing is running, ...`. Between a failed attempt and its restart no job is current, so the second message
also appears during a backoff. Release output: `<node>: released; queued jobs start again`.

## `move`

```sh
dbench move <node> <id> [--before <other id>]
```

Moves a queued job to the front, or just before another queued job. Prints the new queue. A running job cannot be moved.
The new order is lost if the node's server restarts.

## `cancel`

```sh
dbench cancel <node> <id> --reason "<why>"
```

`--reason` is required. Output: `<node>: job <id> cancelled` (200) or `... is being stopped (...)` (202). 200 is also the
reply for a job already cancelled.

dbench has no pause. To resume: submit a new job id with the same run id. The harness continues at the first unfinished
story.

## `skip-story`

```sh
dbench skip-story <node> <id> --story <N> --reason "<why>"
```

N must be the running story. Output on 202: `<node>: job <id>: story N will be ended as PARTIAL within a few seconds;
...`. The job keeps running. Later stories may build on incomplete work. `skip-story` cannot be undone.

## `harness-release`

Runs every check in `tools/dbench/checks.toml` and tags `HEAD` only if all pass (`tools/dbench/src/release.rs`). Nodes
run the newest such tag.

| Flag | Meaning |
|---|---|
| `--repo <DIR>` | Checkout to check and tag. Default: the repository of the current folder. |
| `--check-only` | Run the checks; tag nothing; do not look at git state. |
| `--dry-run` | List the checks and the tag that would be made; run nothing, fetch nothing. Not with `--check-only`. |
| `--log-dir <DIR>` | Keep each check's output here. Default: a temporary folder, removed when all pass. |

Order of a full release:

1. `git fetch --quiet --tags origin +refs/heads/main:refs/remotes/origin/main`.
2. Refuse unless `HEAD` equals `origin/main`: `HEAD is not origin/main (A ahead, B behind)`.
3. Refuse if anything under the checked `paths` is changed or untracked.
4. Run every check, even after a failure. One `PASS` or `FAIL` line each.
5. On failure: show marked lines and the last 40 lines of each failed check;
   `not released: N of M checks failed (...)`.
6. Refuse if `HEAD` moved or a tracked checked file changed during the checks.
7. Make the annotated tag `harness-v<UTC date>.<n>`, `n` one more than the day's highest local tag, and push it. If the
   push fails, delete the local tag.

A check fails when the command exits non-zero, cannot start, a `requires` file or its folder is missing, or the output
has a `SKIPPED` line naming a file in `no_skips_of`.

Checks in the list today: harness unit suite; ingest goldens current; rust tests (tools workspace); monitor tests;
power-collector tests; agent-sandbox tests; agent-sandbox clippy; dbench clippy; benchmarker unit tests; benchmarker
end-to-end tests; repo shell tests.

Tools needed: `uv`, Node.js with `npm` and `npx`, `cargo` and `clippy`, `bun` with the benchmarker's packages,
Playwright's Chromium, and on Linux `bwrap` (from the notes in `tools/dbench/README.md`; the exact set was
**[unverified]** by running it).

`checks.toml` fields:

| Key | Meaning |
|---|---|
| `paths` | git glob patterns that must be committed. Not empty. |
| `harness` | Plain paths copied into a node's release folder. Each must be under a `dir/**` entry of `paths`. |
| `[[check]] name` | Unique, not empty. |
| `dir` | Working folder, inside the repository. |
| `command` | Program and arguments, run without a shell. |
| `env` | Extra environment. |
| `requires` | Files that must exist. |
| `no_skips_of` | Test files that must not be skipped. |
| `failure_marker` | Lines to show on failure. |

Unknown keys are refused by `harness-release`. A node reads only `harness`, so a newer list does not stop an older node.
