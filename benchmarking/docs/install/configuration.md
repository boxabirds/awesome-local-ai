# Configuration: files, variables, ports, units, secrets

Read from the source at commit `0c8a7c95c`. Placeholders are those of the [installation guide](installation.md#placeholders).

## Configuration files

| File | Where | Read by | Written by |
|---|---|---|---|
| `~/.config/dbench/nodes.toml` | collector host, console | `dbench` client commands, collector, benchmarker | operator; the benchmarker's Machines page |
| `~/.dbench/token` | node | `dbench serve` | `dbench serve` on first start |
| `~/.dbench/hold.json` | node | `dbench serve` | `dbench hold` / `release` (`control.rs`) |
| `~/.dbench/node-id` | node | change feed (`changes.rs`, `NODE_ID_FILE`) | `dbench serve`, once |
| `~/.dbench/claude-oauth-token` | node with a Claude stack | harness (`clients.py`) | `save-claude-token.sh` |
| `~/.local/share/<install-id>/install.env` | node | `dbench serve`, `run.sh`, launchers | combination installer (`lib/launcher.sh`), `install-stack.sh` |
| `combinations/<combination>/config.sh` | node's checkout | `run.sh`, `dbench serve` | repository |
| `benchmarks/reference/<pack>/<stack>/stack.env` | node's checkout | `install-stack.sh`, `run.sh` | repository |
| `benchmarks/<pack>/bench.json` | checkouts | harness, benchmarker, `setup-node.sh` | repository |
| `tools/dbench/checks.toml` | checkout and release tag | `dbench harness-release`, `dbench serve` (the `harness` list) | repository |
| `tools/rust-toolchain.toml`, `tools/Cargo.toml` | checkout | cargo | repository |
| `tools/agent-sandbox/presets.toml` | harness release | agent-sandbox | repository |
| `<bench home>/scoring/scoring-env.json` | node | re-scores (`scoring_tools.py`) | `run.sh` (`scoring_tools.py remember`), mode 600 |
| `~/.config/awesome-local-ai/power.json`, `tapo.env` | any machine with the power collector | power collector | operator |
| `~/.config/bench-backup/config.toml`, `password` | host running the retired backup | `ops/backup/backup.py` | operator |

### nodes.toml

Default path `~/.config/dbench/nodes.toml`; override with `--config FILE` (`dbench`, `dbench-collector`). Parsed by
`tools/dbench/src/client.rs` (`NodesFile`).

| Table and key | Type | Required | Default | Meaning |
|---|---|---|---|---|
| `[nodes.<name>] url` | string | yes | | `http://<node-address>:7717` |
| `[nodes.<name>] token` | string | no in the parser; needed for every route except health | | the node's token |
| `[collect] store` | path | yes for `collect` unless `--store` | | the lake folder (`collected`). Its parent is the state folder |
| `[collect] db` | path | yes unless `--db` | | `conversations.db` |
| `[collect] repo` | path | yes unless `--repo` or `--no-ingest` | | host checkout. Read only with `--worktree` |
| `[collect] api` | string | no | `127.0.0.1:7761` | conversation API bind; `"none"` turns it off |
| `[collect] reference` | path | no | `reference` beside the lake | reference-model runs |

- A node name is 1 or more characters of `A-Za-z0-9._-`, not only dots (`ids.rs`, `valid_id`). The collector uses it
  as a folder name in the lake and for `points/<node>.json`. **Renaming a node starts a new folder and a new full pull.**
- The collector reads the file once, at start (`main.rs`, `Ctx::load`). Restart it after any change.
- Keep the file mode 600.
- **Defect:** the benchmarker's Machines page saves the file with only the `[nodes.*]` tables. Adding or removing a
  machine there **deletes `[collect]`**, comments and any other key (`tools/benchmarker/server/machines.ts`,
  `renderNodes`; `ops.ts`, `writeNodes`). Confirmed on 29 Nov 2026 by passing sample text through `parseNodes` and
  `renderNodes`. The running collector is unaffected until it restarts, then it fails with
  `--store, or [collect] store in nodes.toml: where the lake is`. See
  [repair](../repair/monitor-backups-and-hosts.md#collector-fails-after-a-machine-was-added-or-removed-in-the-benchmarker).
- The benchmarker reads only `url` and `token` lines of the form `key = "value"` (`parseNodes`).

### install.env

Written by `lib/launcher.sh` (combinations) with these keys: `INSTALL_ID`, `COMBINATION`, `DISPLAY_NAME`, `BACKEND`,
`ACCEL`, `ROOT_ENV_VAR`, `MODEL_SUBDIR`, `MODEL_FILE`, `MMPROJ_FILE`, `MTP_FILE`, `MODEL_ALIAS_DEFAULT`,
`MODEL_CACHE_ENV_VAR`, `DEFAULT_PROFILE`, `SAFE_KV_TYPES`, `PROFILE_SCHEMA`, `REASONING_EFFORT_DEFAULT`,
`REASONING_EFFORTS`, `REASONING_BUDGET_DEFAULT`, `PIN_THINKING_MODE`, `PREFIX_CACHE_MEM_DEFAULT`,
`SAMPLING_THINKING`, `SAMPLING_INSTRUCT`, `SPEC_DRAFT_N_MAX`, `SPEC_DRAFT_P_MIN`, `SPEC_BUILTIN`, `IMAGE_MIN_TOKENS`,
`LLAMA_BATCH`, `LLAMA_EXTRA_ARGS`, `SPEC_NGRAM_ARGS`, `GPU_BACKENDS`, `GPU_BACKEND_DEFAULT`, `IDLE_TIMEOUT_DEFAULT`,
`SERVER_START_TIMEOUT_DEFAULT`, `DEFAULT_PORT`, `CLIENT`, `DEFAULT_PROVIDER`, `CONTEXT_LIMIT`, `OUTPUT_LIMIT`,
`SERVER_CMD`, `SESSION_CMD`, plus backend-specific lines. It holds no absolute paths.

A reference stack's `install.env` has `INSTALL_ID`, `COMBINATION` (`reference/<stack>`), `BACKEND`, `MODEL_ID`,
`CLIENT`, `RUN_BASE`, `CONFIG_FILE` (`install-stack.sh`).

### Pack and combination settings

| File | Keys used for operations |
|---|---|
| `bench.json` | `name`, `default_scope`, `pack_ref` (private pack tag), `gate`, `tools` |
| `config.sh` / `stack.env` | `INSTALL_ID`, `CONTEXT_LIMIT`, `OUTPUT_LIMIT` (`run.sh` reads them with `config-value.sh`) |
| `checks.toml` | `paths`, `harness`, `[[check]]` with `name`, `dir`, `command`, `requires`, `no_skips_of`, `failure_marker` |

## Programs: flags and defaults

### dbench serve

Source `tools/dbench/src/cli.rs` (`ServeArgs`).

| Flag | Default | Meaning |
|---|---|---|
| `--bind` | required | listen address and port |
| `--repo` | required | benchmark checkout |
| `--home` | `~/.dbench` | token, jobs, releases, hold |
| `--share-dir` | `~/.local/share` | where installs live |
| `--path-prepend` | none, repeatable | folders put before `PATH` |
| `--max-restarts` | 3 | |
| `--no-pull` | off | skip `git pull --ff-only` and tag fetch |
| `--allow-unreleased` | off | run the checkout's harness when there is no release |
| `--restart-backoff-ms` (hidden) | 30000 | |
| `--unfit-backoff-ms` (hidden) | 300000 | wait after harness exit 75 |
| `--cancel-grace-ms` (hidden) | 20000 | SIGTERM to SIGKILL |
| `--tree-poll-ms` (hidden) | 3000 | process tree sampling |

`dbench service-unit --kind systemd|launchd` takes the same flags and prints a unit. It resolves paths to absolute
ones and records the current `PATH`.

Other fixed values: git pull and fetch time limit 120 s (`runner.rs`, `GIT_PULL_TIMEOUT`); client connect 5 s,
request 30 s, file chunk 120 s (`client.rs`); releases kept 3 (`harness.rs`, `KEEP_RELEASES`).

### dbench collect and dbench-collector

Source `cli.rs` (`CollectArgs`).

| Flag | Default | Meaning |
|---|---|---|
| `--store`, `--db`, `--repo`, `--reference`, `--api` | from `[collect]` | as above |
| `--scopes` | off | change feed and scope routes. The live collector runs with it |
| `--once` | off | one pass, no API, exit 0 even with unreachable nodes |
| `--node`, `--run` | all | limit a pass; repeatable |
| `--no-ingest` | off | pull only |
| `--worktree` | off | tests |
| `--list-rules` | off | print what is collected and exit |
| `--free-space-margin-gib` | 10 | hold below this much free on the lake's disk |
| `--running-poll-ms` (hidden) | 10000 | pause between passes |
| `--finished-recheck-ms` (hidden) | 3600000 | revisit complete runs (full looks) |
| `--settle-grace-ms` (hidden) | 60000 | quiet time before a run is complete without a feed |

Related fixed values: chunk 4 MiB, prefix check 4096 bytes (`collect.rs`); change feed page 2000, maximum 5000
(`changes.rs`).

### Other dbench commands used in operations

| Command | Flags |
|---|---|
| `dbench ingest` | `--db`, `--repo`, `--store` (all required), `--rebuild`, `--all`, `--only`, `--profile`, `--schema`, `--worktree` |
| `dbench analyse` | `--db`, `--out` (required), `--rebuild`, `--all`, `--only` |
| `dbench code-import` | `--state` (default: parent of `[collect] store`) |
| `dbench code-story-refs` | `--state`, `--apply` |
| `dbench harness-release` | `--repo`, `--check-only`, `--dry-run`, `--log-dir` |
| `dbench label` | `--items`, `--labels`, `--decisions`, `--bind` (default `127.0.0.1:7763`) |

### Benchmarker (`bun server/main.ts`)

| Flag | Default |
|---|---|
| `--repo` | three folders above `server/` |
| `--lake` | `<repo>/../<private-repo>/state` |
| `--bench-lake` | `<repo>/tools/target/release/bench-lake` |
| `--private` | `<repo>/../<private-repo>` |
| `--port` | 7760 |
| `--bind` | `127.0.0.1` |
| `--judge-url` | `http://127.0.0.1:7800/review` |
| `--conversations-url` | `http://127.0.0.1:7761` |
| `--dist` | `../dist` from `server/` |
| `--fixture` | none (tests only) |

Intervals (`main.ts`): lake read every 60 s, `dbench status` every 10 s, conversation list every 10 s. It runs
`dbench` and `git` from `PATH`, and reads and writes `~/.config/dbench/nodes.toml`.

### vidi-gallery

| Flag | Default |
|---|---|
| `--repo` | the checkout the binary was built from |
| `--lake` | `<private-repo>/state` |
| `--port` | 7800 (0 lets the system choose) |
| `--bind` | `127.0.0.1` |
| `--blind` | off |

Fixed paths: pack `<private-repo>/packs/vidi`; reviews `<private-repo>/analysis/story-reviews.csv`; recordings
`<private-repo>/state/recordings`; secret `<private-repo>/state/recording-secret`; cache
`~/.cache/awesome-local-ai/vidi-gallery`; judge keys `~/.vidi-bench/keys`.

### bench-lake

`bench-lake <STATE_DIR> <question...>` or `bench-lake --roots <COLLECTED> <REFERENCE> <question...>`. Exit codes: 0
answer, 1 store failure or defect, 2 refused or malformed, 3 not run (`cli.rs`). The only writing command is
`annotate` (below `<state>/annotations`).

### Monitor

`monitor.py [--dry-run]`; `triage.py [--no-push]`. Constants are in the [monitor chapter](../components/monitor.md).

### Build and operations scripts

| Script | Arguments and variables |
|---|---|
| `tools/dbench/build-linux.sh` | `[x86_64\|aarch64]`; `GLIBC` (2.35) |
| `ops/dbench/install.sh` | `[--print]`; `DBENCH_NODE_REPO` (default `~/.spec-bench/awesome-local-ai`); fixed `MAX_RESTARTS` 3, `COLLECTOR_NICE` 10, `THROTTLE_S` 10 |
| `ops/dbench/rollout.sh` | `NODE...`; `DBENCH`, `ROLLOUT_VERSION_POLLS` (60), `ROLLOUT_VERSION_POLL_S` (2) |
| `ops/services/install.sh` | `[benchmarker\|gallery\|all] [--print]` |
| `ops/monitor/install.sh` | `[detector\|triage\|all] [--print]` |
| `setup-node.sh` | `--pack`, `--stack`, `--pack-ref` |
| `run.sh` | `<install-id>`, `--pack`, `--client`, `--scope`, `--epic`, `--run-id`, `--only`, `--record`, `--meter`, `--from-run`, `--from-code`, `--from-metrics`, `--from-story` |
| `power-collector/install.sh` | `--env-file`, `--uninstall` |

## Environment variables

Test-only variables are marked. Anything not listed was not found by searching the Rust tools, `ops/`, and the
harness; model launchers under `lib/` have many more, which are outside this chapter.

| Variable | Default | Read by | Meaning |
|---|---|---|---|
| `HOME` | | all | required by `dbench` |
| `PATH` | | all | service `PATH` decides which `dbench`, `git`, `node`, `uv` are found |
| `USER` | `unknown` | `bench-lake annotate` | author of a decision without `--by` |
| `BENCH_LAKE_STATE` | `dbench`: parent of `[collect] store`; harness and monitor: `<private-repo>/state` | `dbench submit`, `benchlake.py`, `monitor.py` | lake state folder |
| `BENCH_LAKE` | `<repo>/tools/target/release/bench-lake` | `benchlake.py`, `monitor.py` | the command |
| `BENCH_BACKUP_STATUS` | `<private-repo>/state/backups/status.json` | `monitor.py` | retired backup's status file |
| `VIDI_BENCH_HOME` | `~/.vidi-bench` | harness, `dbench serve` | bench home: work links, keys, caches |
| `VIDI_WORK_ROOT` | `~/.w` | `drive.py`, `logscan.py` | where agents' work folders really are |
| `SPEC_BENCH_RESULTS_ROOT` | set by `dbench` for a release | harness `roots.py` | checkout where results are written |
| `SPEC_BENCH_INVALID_RUNS` | set by `dbench` | `run.sh` | JSON list of invalid run ids |
| `SPEC_BENCH_PACK_DIR`, `VIDI_PACK_DIR` | none | `packdir.py` | override a pack's folder |
| `SPEC_BENCH_PACK_NAME` | set by `run.sh` | harness | |
| `SPEC_BENCH_PRIVATE_REPO` | sibling checkout | `heldout.py` | |
| `SPEC_BENCH_SANDBOX` | `enforced` | `sandbox.py`, `run.sh` | `permissive` disables the sandbox; refused with `--record` |
| `SPEC_BENCH_SANDBOX_CACHE` | `<bench home>/agent-sandbox` | `sandbox.py` | built sandbox binaries |
| `AGENT_SANDBOX_BIN` | built from the release | `sandbox.py` | use this binary instead |
| `SPEC_BENCH_SCORING_HOME` | `<bench home>/scoring` | `scoring_tools.py` | tests |
| `SPEC_BENCH_REQUIRE_SANDBOX` | unset | harness tests | fail instead of skip |
| `SPEC_BENCH_POLL_S` | 5 | `run.sh` | server readiness poll |
| `BENCH_PORT` / `PROXY_PORT` | 18010 / 18100 | `run.sh` | model server and meter proxy |
| `BENCH_CONTEXT` | config value | `run.sh` | context override, also exported as `CTX` |
| `CLIENT_THINKING` | unset | `run.sh` | reasoning effort the client sends |
| `REASONING_EFFORT` | `low` | `run.sh` | |
| `ACCEPT_PORT` / `ACCEPT_WORKERS` | 18787 / 1 | `gates.py` | held-out suite |
| `PLAYWRIGHT_HOST_PLATFORM_OVERRIDE` | set on Ubuntu newer than 24.04 | `playwright-platform.sh` | Chromium build to use |
| `XDG_RUNTIME_DIR`, `DBUS_SESSION_BUS_ADDRESS` | from the user session | `containment.py` | without them the agent runs without its own cgroup |
| `CLAUDE_BENCH_TOKEN_FILE` | `~/.dbench/claude-oauth-token` | `clients.py`, setup scripts | |
| `CODEX_HOME` | `~/.codex` | `judge.py` | where `auth.json` is |
| `SERIES_CHILD`, `RUN_SH` | | `run-series.sh` | internal; tests |
| `DBENCH_CHANGES_NOW_MS` | unset | `changes.rs` | tests |

`dbench submit --server-env` may set only `GPU_BACKEND` (`vulkan` or `rocm`), `SPEC_MTP` (0 or 1),
`SPEC_DRAFT_N_MAX` (1 to 16), `SPEC_DRAFT_P_MIN` (0 to 1) and `PROFILE` (`job.rs`).

## Ports

| Port | Program | Bind | Source |
|---|---|---|---|
| 7717 | `dbench serve` | `--bind` | node; token on every route except `/v1/health` |
| 7760 | benchmarker, and its read-only MCP endpoint at `/mcp` | `--bind`, default loopback | no login |
| 7761 | collector's conversation API, and its read-only MCP endpoint at `/mcp` | `[collect] api`, default loopback | no token found in `conversation_api.rs` or `mcp/` |
| 7763 | `dbench label` | loopback | |
| 7769 | benchmarker with a fixture | tests | example in `main.ts` |
| 7800 | gallery | `--bind` | no login |
| 7801 to 7840 | gallery's proxy per opened build | `--bind` | `builds.rs`, `PROXY_BASE`, `MAX_BUILDS` 40 |
| 7851 to 7890 | `wrangler dev` per build | loopback | `UPSTREAM_BASE` |
| 7901 to 7940 | its inspector | loopback | `INSPECTOR_BASE` |
| 19811, 19812 | gallery recordings | | `REC_PORT_BASE` and the next |
| 18010 | benchmarked model server | node | `BENCH_PORT` |
| 18100 | meter proxy | node | `PROXY_PORT` |
| 18787, 18788 | held-out suite and its control server | node | `DEFAULT_ACCEPT_PORT` |
| 18800 and up | re-scores | node | `rescore.py`, `BASE_PORT` |
| 19787 to 19799 | AI judge | | `judge.py`, `JUDGE_PORTS` |
| 20000 to 29599 | agents' own servers: 16 ports per run | node | `sandbox.py`, `PORT_POOL_*` |
| 8765 | `annotate.py` | loopback | |

Port 8787 is treated as the benchmark's own and avoided by the gallery and the judge (comments in `builds.rs`,
`judge.py`).

## Service units

| Unit | Host | Kind | Written by |
|---|---|---|---|
| `dbench.service` | Linux node | systemd user, lingering | `dbench service-unit` |
| `com.awesome-local-ai.dbench` | macOS node | LaunchAgent; log `~/.dbench/dbench.log` | `dbench service-unit`, `ops/dbench/install.sh` |
| `dbench-collector.service` | Linux collector host | systemd system | none here ([template](installation.md#step-9-the-collector)) |
| `benchmarker.service`, `vidi-gallery.service` | Linux collector host | systemd user | none here |
| `dbench-monitor.service`, `.timer` | Linux collector host | systemd user, every 10 min | none here |
| checkout sync service and timer | Linux collector host | systemd user, hourly | none here |
| collection reading timer | Linux collector host | system, every minute | none here |
| nightly pull and offsite timers | storage | system, daily | none here |
| `com.awesome-local-ai.dbench-collect` | macOS collector host (older layout) | LaunchAgent; log `~/.dbench/collect.log` | `ops/dbench/install.sh` |
| `com.awesome-local-ai.benchmarker`, `.gallery` | macOS | LaunchAgents; logs `ops/service-state/<label>.{out,err}.log` | `ops/services/install.sh` |
| `com.awesome-local-ai.monitor-detector`, `.monitor-triage` | macOS | LaunchAgents; logs `ops/monitor-state/<label>.{out,err}.log` | `ops/monitor/install.sh` |
| `com.awesome-local-ai.bench-backup` | macOS (retired) | daily 03:30; log `~/.dbench/bench-backup.log` | `backup.py --print-plist` |
| `com.awesome-local-ai.power-collector`, `awesome-local-ai-power-collector.service` | any | | `power-collector/install.sh` |

No script rotates any of these logs.

## Secrets

Names and places only. Never copy a value into this repository.

| Secret | Where | Mode | Lost: how to replace |
|---|---|---|---|
| Node bearer token | `<node>:~/.dbench/token` | 600 | delete the file and restart the server (it makes a new one), then update every `nodes.toml` |
| Copies of node tokens | `~/.config/dbench/nodes.toml` on collector host and console | keep 600 | copy from the nodes |
| Claude subscription token | `<node>:~/.dbench/claude-oauth-token` | 600 | `save-claude-token.sh` |
| Codex login (judge) | `$CODEX_HOME/auth.json` | 600 | `codex login` |
| Recording secret | `<private-repo>/state/recording-secret` | created with the default file mode; rely on the folder's | cannot be replaced without losing the link to existing recordings |
| Judge keys (which build is which) | `<private-repo>/state/keys/<name>.json` (`judge.py`); `~/.vidi-bench/keys/<name>.json` (`grading_package.py`, `judge_collect.py`, gallery) | | restore from backup; cannot be re-derived |
| Private pack repository key | each node and the collector host, SSH configuration | 600 | make a new read-only key and register it |
| Push credential | where `harness-release` or triage runs | | |
| SSH access between machines | SSH keys or the private network's SSH | | |
| Plug account (power collector) | `~/.config/awesome-local-ai/tapo.env` (`TPLINK_EMAIL`, `TPLINK_PASSWORD`) | 600 | |
| Offsite disk passphrase and key file | owner; storage host | | without both, the disk is unreadable |
| Retired restic password | `~/.config/bench-backup/password` | 600 | without it those repositories are unreadable |

The two judge key locations differ between programs: `judge.py` passes its own `--key` path, while the gallery looks
only in `~/.vidi-bench/keys` (`vidi-gallery/src/main.rs`). Whether any page shows names for `judge.py` packages is
**[unverified]**.
