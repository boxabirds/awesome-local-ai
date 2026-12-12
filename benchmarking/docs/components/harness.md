# Harness

Code described: checked-out `main`, commit `0c8a7c95c`. Paths are relative to the repository root unless they
start with `~` or `<`.

Related chapters:

- [Scoring](scoring.md): gates, held-out scoring, the score of record, accounting.
- [Agent sandbox](agent-sandbox.md): what the agent can see and reach.
- [Run records](../data/run-records.md): every file a run writes, field by field.
- [Packs and combinations](../data/packs-and-combinations.md): benchmark inputs.
- [Sequences and states](../architecture/seq-story-and-scoring.md).
- [Repair](../repair/harness.md).

## 1. Words used here

| Word | Meaning |
|---|---|
| harness | The Python and shell code in `benchmarks/spec-bench/harness`. |
| `<harness>` | That directory. |
| run | One benchmark of one install on one pack. It has a run id and one run folder. |
| story | One unit of work from the pack's spec. Each story gets a fresh agent session. |
| agent, client | The coding agent program the harness starts: `pi`, `opencode` or `claude` (`clients.CLIENTS`). |
| install id | The name of an installed model and server on a node. Its manifest is `~/.local/share/<install-id>/install.env`. |
| combination | A directory under `combinations/` that describes model, platform and server. |
| pack | A benchmark: a spec, and optionally a held-out test suite. |
| held-out suite | Playwright tests the agent never sees. |
| code root | The tree the running harness is in. |
| results root | The checkout where run folders are written. |
| `<run>` | A run folder, `<results-root>/combinations/<combination>/benchmarks/<pack>/<run-id>/`. |
| work folder | `~/.w/<id>`: the agent's own directory, outside the repository. |
| bench home | `~/.vidi-bench` (or `$VIDI_BENCH_HOME`): harness state hidden from agents. |

## 2. Purpose

The harness takes one job (install id, pack, scope, run id) and, on the node:

1. checks the machine and refuses to start if it is not fit;
2. starts the model server of the install (not for a cloud install);
3. runs a coding agent through the stories, one at a time, inside a sandbox;
4. after each story runs the agent's own checks and the held-out suite;
5. records everything in the run folder;
6. at the end re-scores the final build from a clean install.

It commits and pushes nothing outside the run's own work repository (`test_no_publish.py` enforces this). The
collector takes the run folder to the lake through the node's dbench API.

## 3. Components

```mermaid
flowchart TB
  dbench["dbench serve (runner)"] -->|"bash run.sh"| runsh["run.sh"]
  runsh --> guards["machine_fit.py<br/>preflight.py<br/>installed-config.sh"]
  runsh --> sweep["finalize_pending.py"]
  runsh --> server["model server<br/>(install's launcher)"]
  runsh --> drive["drive.py<br/>story loop"]
  drive --> sbx["sandbox.py<br/>agent-sandbox"]
  sbx --> agent["agent client"]
  agent --> server
  drive --> cont["containment.py"]
  drive --> gates["gates.py<br/>gate and held-out suite"]
  drive --> records[("run folder")]
  drive --> work[("work folder<br/>workspace git repo")]
  runsh --> report["report.py"]
  runsh --> final["finalize.py<br/>rescore.py"]
  final --> records
  dbench -->|"control/skip-story.json"| records
  records -->|"progress.json, job log"| dbench
```

### 3.1 Files in `<harness>`

| File | Responsibility |
|---|---|
| `run.sh` | Entry point of one run (section 5). |
| `drive.py` | Story loop, stop rule, guards, snapshots (section 6). |
| `clients.py` | Per-client config, command line and event reader. |
| `roots.py` | Code root and results root; release identity. |
| `pack.py`, `packdir.py`, `pack-version.sh` | Find and load a pack; name its version. |
| `sandbox.py` | Builds and wraps `agent-sandbox`; environment allow-list. |
| `containment.py` | Linux systemd scopes for the agent. |
| `hostenv.py` | Operating system adapters: power, thermal, memory, GPU, host load. |
| `machine_fit.py` | Wait after a swap or memory guard stop. |
| `preflight.py` | Proves the toolchain works inside the sandbox. |
| `prove_sandbox.py`, `prove-sandbox.sh` | Manual PASS/FAIL proof of the sandbox on a machine. |
| `setup-node.sh`, `allow-bwrap-userns.sh`, `version-at-least.sh` | Machine set-up. |
| `ensure-browser.sh`, `check-browser.sh`, `playwright-platform.sh` | Browsers. |
| `installed-config.sh` | Refuses a stale installed launcher or profile. |
| `config-value.sh`, `host-desc.sh` | Shell helpers for `run.sh`. |
| `identity.py`, `engine_settings.py`, `memory_snapshot.py` | What actually ran. |
| `llama_log.py`, `engine_log.py` | Read model server logs. |
| `progress.py`, `progress_file.py` | Task evidence, `progress.json`, `PROGRESS.md`. |
| `record_event.py` | Writes `run-status.json`. |
| `meter_proxy.py` | Optional request meter (section 9). |
| `credentials.py` | One rule: whether a command-line value that looks like a credential is only a token count. |
| `gates.py`, `heldout.py`, `publicise.py`, `scoring_env.py`, `scoring_tools.py`, `tagsuite.py` | Scoring ([scoring.md](scoring.md)). |
| `finalize.py`, `finalize_pending.py`, `rescore.py` | Score of record. |
| `accounting.py`, `attempts.py`, `conversation.py`, `provenance.py`, `history.py`, `report.py` | Records and reports. |
| `backfill_timing.py`, `backfill_draft.py`, `recount_tokens.py`, `reread_finish.py`, `migrate_rescore_to_record.py` | Repair or backfill old records. |
| `logscan.py`, `peek_audit.py` | Did the agent reach outside its workspace? |
| `benchlake.py` | Ask the `bench-lake` command about the lake. |
| `export_goldens.py` | Parser outputs the Rust ingest tests compare with. |
| `import_run.py` | Continue a run started by Claude Code subagents. |
| `annotate.py`, `annotate.html` | Local error-analysis page (section 14). |
| `claims.py`, `grading_package.py`, `judge.py`, `judge_prep.py`, `judge_collect.py`, `judge-setup.sh`, `judge-submit.sh`, `judge.md` | Optional code-quality judging. Not covered in this chapter beyond section 14. |
| `run-series.sh`, `fetch-work.sh` | Run several runs in order; copy a work folder between machines. |
| `conftest.py`, `lake_testing.py`, `sandbox_testing.py`, `test_*.py`, `fixtures/` | Tests. |

`benchmarks/vidi/harness/` is the old location. The scripts there forward to `<harness>`.

## 4. Two roots and releases

### 4.1 Roots (`roots.py`)

| Root | How it is chosen | What is read or written there |
|---|---|---|
| code root | Three levels above `roots.py`. | Harness scripts, generic prompt template, `EVALUATION-POLICY.md`, `benchmarks/perf`, `tools/agent-sandbox`. |
| results root | `$SPEC_BENCH_RESULTS_ROOT`, else the code root when that is a checkout. | Run folders, `config.sh`, `stack.env`, packs (`benchmarks/<name>`), the private pack checkout beside it. |

`roots.results_root` stops the harness when:

- the variable names something that is not a directory (`... is not a directory: results have nowhere to go`);
- the code is a release (has `RELEASE.json`) and the variable is not set
  (`this is harness release <tag>, which keeps no results of its own ...`).

`python3 <harness>/roots.py results|code|harness-commit|release-tag|release-json` prints one value.

### 4.2 Releases

A release is an annotated tag `harness-v<YYYY.MM.DD>.<n>` on a commit of `origin/main`
(`tools/dbench/src/release.rs`, `harness.rs`).

**Cut a release** (in a checkout of `main`, everything under the checked paths committed, `HEAD` equal to
`origin/main`):

```bash
dbench harness-release --dry-run      # lists the checks and the next tag; runs nothing
dbench harness-release --check-only   # runs every check; tags nothing
dbench harness-release                # runs every check; tags HEAD and pushes the tag only if all pass
```

Flags (`cli.rs` `HarnessReleaseArgs`): `--repo <dir>`, `--check-only`, `--dry-run`, `--log-dir <dir>`.

The checks and the checked paths are data in `tools/dbench/checks.toml`. The `harness` list there names what a
node runs: `benchmarks/spec-bench`, `benchmarks/perf`, `tools/agent-sandbox`. Packs and combination configs are
**not** in a release. They are read from the node's checkout.

**How a node picks a release** (`runner.rs` `choose_harness`):

1. A new job takes the newest release tag merged into `origin/main`, ordered by date and number
   (`harness.rs` `newest`).
2. The node materialises it under `<dbench home>/releases/<tag>/` with `git archive`, writes
   `RELEASE.json` (`tag`, `commit`, `commit_short`) and removes write permission.
3. The job keeps that release for every restart. If the directory is gone and the tag now names another
   commit, the job fails.
4. With no release, the job is refused, unless the node was started with `--allow-unreleased`. Then it runs the
   checkout's own harness and `harness_release` is `null`.
5. The newest 3 release directories are kept (`KEEP_RELEASES`), plus any a running or queued job needs.

**Upgrade.** Cut a release. The next job that starts takes it. A running job does not change.

**Rollback.** Nodes fetch tags with `git fetch --quiet --tags` and no pruning (`harness.rs` `fetch`), so deleting
a tag on `origin` does not remove it from a node. The way back is to revert the change on `main` and cut a new
release.

A release does not carry a combination's launcher or profile. Those reach a node only when its installer is run
again. `run.sh` refuses to start when the installed copy differs from the checkout (`installed-config.sh`).

## 5. `run.sh`

### 5.1 Command

```bash
benchmarks/spec-bench/harness/run.sh <install-id> [--pack benchmarks/<name>] [--client pi|opencode|claude]
    [--scope NAME | --epic NAME] [--run-id ID] [--only 1,2] [--record] [--meter]
    [--from-run NAME --from-code BUNDLE --from-metrics FILE (--only N | --from-story N)]
```

| Flag | Default | Meaning |
|---|---|---|
| `--pack` | `benchmarks/vidi` | Pack directory. |
| `--client` | `pi` | Agent client. The help text names `pi\|opencode`; `claude` is also accepted. |
| `--scope` | the pack's `default_scope` | A story list `scope/<name>.json`. With neither `--scope` nor `--epic` and no default, every story. |
| `--epic` | none | Stories listed by `spec/epics/<name>.md`. **See the defect in [packs](../data/packs-and-combinations.md#epics): on the vidi pack this selects the wrong stories.** |
| `--run-id` | `YYYYMMDD-HHMM` | Names the run folder. Reusing it resumes the run. |
| `--only` | all | Comma list of story ids. |
| `--record` | off | Write `run-status.json`, and after each story the summary and redacted records. Nothing is committed. |
| `--meter` | off | Put `meter_proxy.py` between agent and server. |
| `--from-run` | none | Partial rerun: name of the reference run. |
| `--from-code` | none | Git bundle of the reference run's story refs. |
| `--from-metrics` | none | The reference run's `metrics.json`. |
| `--from-story` | none | Run story N and every later story of the scope. |

`-h` or `--help` prints the header. An unknown option exits 2.

### 5.2 Environment variables

| Variable | Default | Effect |
|---|---|---|
| `SPEC_BENCH_RESULTS_ROOT` | code root | Where results go (section 4.1). |
| `BENCH_PORT` | 18010 | Model server port. |
| `PROXY_PORT` | 18100 | Meter proxy port. |
| `REASONING_EFFORT` | `low` | Passed to the server launcher. Recorded as `client default` for a cloud install. |
| `BENCH_CONTEXT` | unset | Tokens. Overrides `CONTEXT_LIMIT` for the agent and sets `CTX` for the server. |
| `CLIENT_THINKING` | unset | pi only: effort sent with each request (`off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`). |
| `COMPACT_AT` | unset | pi only: context tokens at which pi compacts. |
| `SPEC_BENCH_POLL_S` | 5 | Seconds between server readiness checks. |
| `SPEC_BENCH_CONDITION_WAIT_LIMIT_S` | 1800 | Seconds a story waits for a fit machine before the run fails (section 6.5). From the release after `harness-v2026.11.08.1`. |
| `SPEC_BENCH_SANDBOX` | `enforced` | `permissive` runs the agent with no sandbox. Refused with `--record`. |
| `SPEC_BENCH_INVALID_RUNS` | unset | File with a JSON list of invalid run ids, given to the sweep. Set by dbench. |
| `MTPLX_MEMORY_LIMIT_BYTES` | unset | Recorded in `run.json` for MTPLX. |
| `OS_RELEASE`, `MEMINFO` | system files | Tests only. |

A dbench job can set only `GPU_BACKEND`, `SPEC_MTP`, `SPEC_DRAFT_N_MAX`, `SPEC_DRAFT_P_MIN` and `PROFILE`
(`tools/dbench/src/job.rs` `SERVER_ENV_KEYS`). `BENCH_CONTEXT`, `CLIENT_THINKING` and `COMPACT_AT` are not in
that list: they apply to a hand-started `run.sh`, or are inherited from the environment of `dbench serve`.

### 5.3 Steps, in order

| # | Step | Failure |
|---|---|---|
| 1 | Find the results root. Parse flags. | exit 1 or 2 |
| 2 | Read `install.env` (`COMBINATION`, `BACKEND`, `RUN_BASE`, `CONFIG_FILE`). | `<id> is not installed` |
| 3 | Read `CONTEXT_LIMIT`, `OUTPUT_LIMIT` from the combination's `config.sh` (or `stack.env`). | exit on a missing file |
| 4 | Local install: `<install-id>-server` must be on `PATH`. | `no <cmd> on PATH` |
| 5 | `installed_config_drift`. | prints the differing files and the installer to run; exit 1 |
| 6 | Load the pack; choose the scope; create the run folder. | `no benchmark pack at <path>` |
| 7 | Set the exit trap. From here a failure is recorded in `run-status.json` (with `--record`). | |
| 8 | `machine_fit.py <run>` | exit 75 while the machine has not recovered |
| 9 | `sandbox.py identity` (builds `agent-sandbox` if needed). | `the agent's sandbox is not available` |
| 10 | Local install: nothing may answer `localhost:$BENCH_PORT/v1/models`. | `port ... already serving` |
| 11 | If the pack has a held-out suite: `npm ci` in it when needed; `ensure-browser.sh` for the suite's browsers and for the agents' browsers. | exit 1 |
| 12 | `preflight.py --client <c> --once`. | `preflight failed` |
| 13 | `scoring_tools.py remember`; `finalize_pending.py --exclude <run>` (sweep of unscored runs). | never fails the run |
| 14 | macOS local install: wait for thermal `nominal`, at most 1800 s. Then carry on. | |
| 15 | Local install: start the server in a new session, output appended to `<run>/server.log`; wait up to 900 s for `/v1/models`. | `server exited; see .../server.log` |
| 16 | With `--meter`: start the proxy; wait up to 60 s. | |
| 17 | Collect host, pack version, client version, `server-health.json`, harness commit, identity, engine settings. | unknown parts are `null` |
| 18 | Append the old `run.json` to `run-history.jsonl`; write `run.json`. Record `started`. | |
| 19 | `drive.py` | its exit code ends the run |
| 20 | `report.py <run>` | ends the run |
| 21 | `finalize.py <run> --pack <pack>` | ignored (`\|\| true`) |
| 22 | Record `finished`; `finalize.py <run> --release-work`; sweep again. | ignored |

The exit trap kills the proxy and the server's process group. If the run did not finish, it records `stopped`
(after SIGINT or SIGTERM) or `failed` (any other non-zero exit) with the last 3 error lines.

### 5.4 Exit codes

| Code | Meaning | What dbench does (`runner.rs` `run_one`) |
|---|---|---|
| 0 | Finished. | Job `done`. |
| 1 | Refusal or crash. Also a story's wait for a fit machine that reached its limit (`CONDITIONS UNFIT: ...`, section 6.5; from the release after `harness-v2026.11.08.1`). | Restart after 30 s, up to 3 restarts. Stops early on the same failure twice with no new recorded story (`the same failure twice with no progress`). |
| 2 | Bad options. | As 1. |
| 3 | Missing resources or scoring interrupted (`drive.EXIT_MISSING_RESOURCES`). | Job `failed` at once. |
| 75 | Machine unfit (`machine_fit.EXIT_MACHINE_UNFIT`). | Wait 300 s, try again, not counted as an attempt. |
| 143 | Stopped by a signal. | As a cancel or restart. |

Note: because step 8 runs after the trap is set, a run waiting for its machine records `failed` with
`exit 75: ...` in `run-status.json` until it resumes.

The restart numbers are the dbench defaults (`DEFAULT_MAX_RESTARTS`, `DEFAULT_RESTART_BACKOFF_MS`,
`DEFAULT_UNFIT_BACKOFF_MS`).

## 6. `drive.py`: the story loop

### 6.1 Command

```bash
uv run drive.py --run-dir <run> --base-url <url> --model-id <id> [options]
uv run drive.py --pack benchmarks/<name> [--scope S | --epic E] --dry-run    # no model, runs nothing
```

| Flag | Default | Meaning |
|---|---|---|
| `--pack` | `benchmarks/vidi` | Pack. |
| `--dry-run` | off | Print pack, scope and first prompt. With `--from-run`, also the base. |
| `--run-dir` | required | Run folder. |
| `--base-url` | required | OpenAI-compatible `/v1` URL on loopback, or `cloud`. |
| `--model-id` | required | Model name given to the client. |
| `--client` | `pi` | `claude`, `opencode`, `pi`. |
| `--server-log` | none | Server's own request log (MTPLX). Fills the `requests` field. |
| `--scope`, `--epic` | pack default | Story selection. |
| `--context-limit` | 131072 | Client context window. |
| `--output-limit` | 32768 | Client output limit. |
| `--compact-at` | none | pi only. |
| `--client-thinking` | none | pi only; another client stops with `--client-thinking applies to pi only`. |
| `--install-env` | none | Install manifest, for the memory snapshot. |
| `--no-condition-wait` | off | Do not wait for power and thermal state (cloud installs). |
| `--condition-wait-limit-s` | 1800, or `$SPEC_BENCH_CONDITION_WAIT_LIMIT_S` | Seconds a story waits for a fit machine before the run fails (section 6.5). From the release after `harness-v2026.11.08.1`. `run.sh` does not pass it: under dbench, set the variable in the node service's environment. |
| `--only` | all | Comma list of story ids. |
| `--from-run`, `--from-code`, `--from-metrics`, `--from-story` | none | Partial rerun (section 11). |
| `--record` | off | Write summary and records in kept form after each story. |

### 6.2 Start of the process

1. Load the pack and scope.
2. Make the work folder `~/.w/<id>` and the link `<bench-home>/work/<long name>`. `<id>` is the first 10 hex
   characters of the SHA-256 of the long name (`work_dir_for`). `VIDI_WORK_ROOT` moves `~/.w`.
3. New run: `setup_workspace` creates a git repository `workspace/` holding `README.md` and a read-only copy of
   the pack's `spec/`, with one harness commit. An existing repository is kept. **Defect:** the `README.md` text
   is fixed to the vidi app (`# vidi6 ... A shared board for thinking together.`) for every pack, so a todoodle
   workspace starts with a README that describes another product.
4. Write `<run>/work_dir.txt`; hash the spec.
5. Build the agent's environment (`agent_env`), client config and sandbox world.
6. Load `metrics.json` (with the held-out detail) and the queue of processed stories.
7. Note the harness provenance.

### 6.3 One story

For each story of the scope not yet in `processed`:

1. Write `current_story`, render `stories/NN/prompt.md`.
2. Link the browser revisions the agent's Playwright will want (section 10).
3. If `stories/NN/agent-events.jsonl` already holds a session, the story is **continued**: same session, same
   `base-commit`, `PROGRESS.md` left as the agent left it. Otherwise a fresh `PROGRESS.md` is committed.
4. If a skip request is already waiting, end the story from its log without starting the agent.
5. Otherwise wait for fit conditions, take a memory snapshot, and start four watchers: `ConditionSampler`,
   `ProgressWatcher`, `SkipWatcher`, containment.
6. `run_story_agent` (the stop rule, section 6.4).
7. If a guard fired: record `machine-unfit.json` and exit 75. Nothing is checkpointed.
8. Kill stray processes. If the agent made no model call and was not skipped: exit 1, not checkpointed.
9. Restore the spec if it changed.
10. Gate, held-out scoring, task evidence.
11. Commit what the agent left (`harness: snapshot after story N (uncommitted agent work)`), tag `story-NN`.
12. Derive statistics, time split, conversation profile.
13. Append to `processed`, save `metrics.json`, write `progress.json`; with `--record` write `summary.md` and
    bring records to kept form.
14. If the gate or scoring reported a harness fault: exit 3 (`stop_if_missing_resources`). The story is already
    recorded.

Steps wrapped in `drive.derived` (browser links, memory snapshot, totals over attempts, skipped output lines,
spec restore, provenance, task evidence, story commit, story tag, server statistics, time split, conversation
profile, lines of code, git log, task table, claimed statuses, stub markers, held-out changes, progress file,
summary, records, reply check) cannot end the run. A fault is stored in the story's `harness_faults` and in
`interventions.md`.

### 6.4 Prompt, stop rule and limits

**Prompt** (`render_prompt`): the pack's template (`prompts/story.md.tmpl`, else the generic one) with
`{{APP_LINE}}`, `{{RULES}}`, `{{ID}}`, `{{TITLE}}`, `{{SPEC_DIR}}`, `{{STORY_DIR}}`, `{{STORIES_SO_FAR}}`,
`{{SCOPE_NOTE}}`, followed by one harness paragraph: the `STORY <n> DONE <hash>` request, the read-only spec and
`PROGRESS.md`, and the port range.

**Finished** (`story_finished`) means all of:

- the last assistant reply has `STORY <n> DONE <hash>` on a line of its own (hash 7 to 40 hex characters);
- the hash is the start of the workspace `HEAD`;
- `git status --porcelain` is empty.

**What happens when a session ends** (`run_story_agent`):

| Condition | Action | Limit |
|---|---|---|
| Error, session known, not stalled | Wait 60 s, fork the session, send `Continue with the task from where you left off.` | 3 (`MAX_AGENT_RESUMES`) |
| Clean stop, finished | Story ends. | |
| Clean stop, reply contains `<tool_call>` | Send the stop message in the same session. | 3 (`MAX_TOOLCALL_TEXT_RESUMES`), not counted as a nudge |
| Clean stop, not finished, message not yet sent | Send the stop message (`STOP_MESSAGE_TMPL`). Console: `agent stopped before the story was finished — message 1 of 1 sent` | 1 (`MAX_NUDGES`) |
| Clean stop, not finished, message already sent | End the story as PARTIAL, `by` = `harness (stop message already sent)`. | |
| The reply check itself failed | Take the story as it stands (`end_reason` `harness-fault`). | |

**Other ways a story ends**

| Limit | Value | Result |
|---|---|---|
| Agent time per story (`MAX_STORY_AGENT_S`) | 4 h, counted over restarts | PARTIAL, `by` = `harness (cap)` |
| Operator skip | `control/skip-story.json` | PARTIAL, `by` = `operator` |
| Identical tool calls in a row (`LOOP_REPEAT_LIMIT`) | 8 | agent process group killed, `stalled` |
| Silent tool call (`TOOL_HANG_S`) | 600 s, checked every 30 s | processes under the workspace and the agent's tool processes are killed; the session continues |

Whenever a skip, cap or message limit ends a story, the record has `status` `PARTIAL` and `ended_by`
`operator`, also when the harness itself ended it. Read `skip.by` or `end_reason` to tell them apart.

### 6.5 Guards

`ConditionSampler` runs every 30 s (`CONDITION_POLL_S`) during a story.

| Guard | Threshold | Action |
|---|---|---|
| Swap growth | more than 4.0 GB over the story's start (`SWAP_ABORT_GROWTH_GB`) | stop the agent, stop the run, exit 75 |
| Free memory | below 8 % (`MEM_FREE_ABORT_PCT`) | same |
| Orphan reaping (Linux scope) | free below 30 % (`MEM_REAP_PCT`) | kill orphans older than 600 s |
| Memory snapshot | free below 20 % at a new low (`MEM_SNAPSHOT_PCT`) | record the 15 largest processes |
| Power | not on AC, or Low Power Mode | story marked `degraded` |
| Thermal | not `nominal` or `unmonitored` | counted in `throttled_share` only |

Before each story, `wait_for_conditions` waits until AC power, no Low Power Mode and a thermal state in
`{nominal, unmonitored}`. On macOS the thermal reading comes from `benchmarks/perf/thermal.py`; a reading of
`unknown` is not fit.

**Power mode (macOS).** `drive.power_mode` reads `pmset -g`, which prints the settings in use for the power source
in use. `powermode` is read first (0 Automatic, 1 Low Power, 2 High Power); where it is absent, `lowpowermode`
(0 or 1). The reading is recorded by name as `power_mode`: `automatic`, `low`, `high`, or `unknown` (no mode
printed, or a value with no name). Only `low` sets `low_power` and holds a story back. Automatic and High Power are
both fit; they are recorded so that results taken in each can be told apart, and `summary.md` names the mode in its
Conditions column. Linux records no `power_mode`: its `low_power` is the platform profile (`hostenv.py`).

**The wait's limit.** A story waits at most `CONDITION_WAIT_LIMIT_S` (1800 s; `SPEC_BENCH_CONDITION_WAIT_LIMIT_S`
or `--condition-wait-limit-s` sets another). Each time the reason changes the job log gets
`waiting for AC power, no Low Power Mode, nominal thermals (at most 1800 s): <reason>; now {...}`, and
`progress.json` shows the story as `waiting` with `waiting_for` (`CONTROL.md`), which `dbench status <node> <job>`
prints. At the limit `drive.py` exits 1 with
`CONDITIONS UNFIT: the run failed after waiting 1800 s for AC power, no Low Power Mode and nominal thermals: <reason>; now {...}`.
dbench treats that as any exit 1 (section 5.4): it restarts the run, and a second failure with the same last line
ends the job as `failed` (`the same failure twice with no progress: exit 1: CONDITIONS UNFIT ...`), so a machine
that stays unfit for the same reason holds a job for about twice the limit. Read from `runner.rs` and `failure.rs`;
**[unverified]** by running it against a node.

Both paragraphs describe the release after `harness-v2026.11.08.1`. In `harness-v2026.11.08.1` and earlier the wait has no limit and shows only as
one line in the job log, no `power_mode` is recorded, and **every power mode other than 0 is read as Low Power**:
a Mac set to High Power (`powermode 2`) is never fit, and its run waits until cancelled.

On Linux the agent's processes also get `oom_score_adj` 1000 (`hostenv.oom_first`), so the kernel kills them
before the model server.

**Recovery after a guard** (`machine_fit.py`): resume when swap is at most the story's starting swap + 1.0 GB
(`SWAP_RECOVERED_MARGIN_GB`) and free memory at least 30 % (`FREE_RECOVERED_PCT`). The marker
`machine-unfit.json` is then removed.

### 6.6 Containment (Linux, `containment.py`)

Enabled when `systemd-run` exists, cgroup v2 is mounted, `XDG_RUNTIME_DIR` is set, the user manager answers and
a trial scope starts. Otherwise every method does nothing and the story record says `{"enabled": false}`.

- One scope per agent session: `spec-bench-<run>-sNN-<attempt>.scope`, `MemoryMax` = available memory minus
  4 GiB, never under 4 GiB.
- Processes started by an interrupted tool call are killed (start time at or after the call, minus 2 s).
- At story end every process left in the scopes is killed (`cgroup.kill`).
- A cgroup path is used only if it is the current user's own scope for that unit (`check_cgroup`).

### 6.7 Constants

| Constant | Value | File |
|---|---|---|
| `CONDITION_POLL_S` | 30 s | `drive.py` |
| `CONDITION_WAIT_LIMIT_S` | 1800 s (from the release after `harness-v2026.11.08.1`) | `drive.py` |
| `SKIP_POLL_S` | 5 s | `drive.py` |
| `PROGRESS_POLL_S` | 60 s | `drive.py` |
| `RESUME_BACKOFF_S` | 60 s | `drive.py` |
| `TOOL_HANG_S`, `TOOL_HANG_POLL_S` | 600 s, 30 s | `drive.py` |
| `KILL_GRACE_S` | **2 s**. The name is defined twice (10, then 2); the second wins everywhere. | `drive.py` |
| `ENGINE_PID_TTL_S` | 60 s | `drive.py` |
| `NPM_CI_TIMEOUT_S` | 900 s | `drive.py` |
| `NPM_PACK_SECONDS` | 120 s | `drive.py` |
| `SERVER_READY_TIMEOUT_S` | 900 s | `run.sh` |
| `THERMAL_TIMEOUT_S` | 1800 s | `run.sh` |
| `ERR_FLUSH_S`, `ERR_REASON_LINES` | 0.5 s, 3 | `run.sh` |
| `PORTS_PER_RUN`, `PORT_POOL_FIRST`, `PORT_POOL_SLOTS` | 16, 20000, 600 | `sandbox.py` |
| `PRESSURE_GRACE_S`, `RESERVE_BYTES`, `MIN_MEMORY_MAX` | 600 s, 4 GiB, 4 GiB | `containment.py` |
| `CLIENT_IDLE_TIMEOUT_MS` | 1 h | `clients.py` |

Scoring constants are in [scoring.md](scoring.md#constants).

### 6.8 Ports

| Port | Use |
|---|---|
| 18010 | model server (`BENCH_PORT`) |
| 18100 | meter proxy |
| 18787 and up | held-out suite app, 2 per worker (`ACCEPT_PORT`) |
| 18800 and up | re-score (`rescore.BASE_PORT`) |
| 19787 | judge's own held-out runs (`judge-setup.sh`) |
| 20000 to 29599 | agent's own servers, a block of 16 chosen by a hash of the work folder id |
| 8765 | `annotate.py` |

Two runs on one node would share 18010 and 18787. dbench runs one job at a time per node (`runner.rs`).

## 7. Clients (`clients.py`)

| | `pi` | `opencode` | `claude` |
|---|---|---|---|
| Config written | `<work>/pi-agent/models.json`, `settings.json`; sessions in `pi-sessions/` | `<work>/agent-home/.config/opencode/opencode.json` | `<work>/claude-config/settings.json` |
| Command | `pi -p --mode json --model local/<id> --no-extensions --no-skills --no-prompt-templates --no-context-files --no-approve --session-dir ... [--thinking L] [--fork S \| --session S] -- <prompt>` | `opencode run --pure --format json --model local/<id> [--session S [--fork]] <prompt>` | `claude -p <prompt> --model <id> --output-format stream-json --verbose --dangerously-skip-permissions [--resume S [--fork-session]]` |
| Extra environment | `PI_CODING_AGENT_DIR`, `PI_OFFLINE=1` | none | `CLAUDE_CONFIG_DIR`, `DISABLE_AUTOUPDATER=1`, `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` |
| Extra network | none | none | `claude` preset |
| Secret | none | none | subscription token |

All three keep reading one JSON event per line. Each line is stored in
`stories/NN/agent-events.jsonl` with an added receive time `_rx`.

### Credentials

- Local model: the clients are given the fixed key `local`.
- Claude: the token is read from `$CLAUDE_BENCH_TOKEN_FILE`, default `~/.dbench/claude-oauth-token`
  (`ClaudeClient.token`). It is passed through a pipe; the agent's environment names only the descriptor
  (`CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR`). Create it with `benchmarks/reference/save-claude-token.sh`
  (mode 600).
- `identity.redact` and `hostenv._clean_command` mask command-line values of flags containing `key`, `token`,
  `secret` or `password` in published records, except token counts (`credentials.is_token_count`).

## 8. Preflight (`preflight.py`)

`uv run preflight.py [--client pi] [--once]`. Exit 0 means ready.

It builds a small Vite, Wrangler and Playwright project in `~/.w/_preflight`, and runs inside the agent's
sandbox:

1. `npm install`;
2. `vite build`;
3. `wrangler dev` answering over HTTP;
4. Chromium loading the page;
5. an isolation script that must print `refused` five times (repository, held-out suite, a canary file in the
   real home, environment variables named like secrets, writing the home);
6. for `claude`: a short session with a small model that must authenticate and must not be able to list the
   suite.

Failures print `PREFLIGHT FAILED: ...`. With `--once` and a release, a pass is remembered in
`~/.w/.preflight-passed/<tag>-<client>` and not repeated. A checkout checks every time. The preflight uses the
default pack (vidi) for the suite path.

## 9. Meter proxy (`meter_proxy.py`)

Off by default. `uv run meter_proxy.py --upstream <url> --port <p> --log <file> [--story-file <f>]`. It listens
on loopback only.

| Route | Methods | Behaviour |
|---|---|---|
| `/{any path}` | GET, POST, PUT, DELETE, OPTIONS | Forwarded to the upstream. Status and body returned. |
| `POST .../chat/completions` | | If streaming, sets `stream_options.include_usage = true`, then writes one JSON line per request to `--log`. |

No upstream timeout. An upstream connection error is not handled by the route; the framework returns an error
**[unverified]** status. The log fields are in [run records](../data/run-records.md#requestsjsonl). `drive.py`
does not read this log; `run.json` `metered` says the proxy was on.

## 10. Browsers

| Cache | Used by | Location |
|---|---|---|
| Suite's browsers | held-out scoring, re-scoring | macOS `~/Library/Caches/ms-playwright`, Linux `~/.cache/ms-playwright` |
| Agents' browsers | the agent, and the gate | `~/.cache/vidi-agent-ms-playwright` (`hostenv.agent_playwright_cache`) |

- `ensure-browser.sh <suite-dir> [browsers-dir]` launches Chromium (`check-browser.sh`) and runs
  `npx playwright install chromium` only if it does not launch.
- Each run has `<work>/browsers/` with a link to each browser of the shared cache (read-only to the agent).
- `link_released_browsers` (once per process) reads `npm pack playwright-core@latest` and
  `link_workspace_browsers` (each story) reads the workspace's `playwright-core`. A wanted Chromium, headless
  shell or ffmpeg revision that is missing is linked to the newest of its kind. Nothing is downloaded.
- `playwright-platform.sh` sets `PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-<arch>` on Ubuntu newer
  than 24.04.

## 11. Partial reruns

A diagnostic run: build story N on another run's code as it was when the story before it ended.

| Form | Stories run |
|---|---|
| `--only N --from-run R` | N only |
| `--from-story N --from-run R` | N and every later story of the scope |

- Inputs are files: `--from-code` (git bundle) and `--from-metrics` (that run's `metrics.json`).
- `known_good_base` takes the commit of the story **processed before** N and copies the earlier processed
  entries with `ended_by` = `known-good base`.
- `setup_workspace_from` fetches every bundle ref, resets to the base commit, deletes other refs and prunes, so
  later work cannot be read.
- If the pack's spec differs from the base's, it is replaced in a harness commit (`spec_updated`).
- `npm ci` is run in the base; then the base is scored into `<run>/base/`.
- With dbench: `dbench submit ... --from-run <lake run id> (--stories N | --from-story N)`. The submitting host
  builds the bundle and record from its lake (limit 32 MiB) and sends them with the job
  (`tools/dbench/src/job_inputs.rs`). The node keeps them in `<jobs>/<id>.inputs/` (`code.bundle`,
  `metrics.json`).

**Defect.** `job_inputs::from_lake` looks for code for story `N - 1`. In the vidi `canvas` scope there is no
story 6, so a dbench partial rerun that starts at story 7 is refused
(`reference run ... has no code for story 6 in the lake`), although `drive.known_good_base` would use story 5.

## 12. Reference runs

A reference stack runs a cloud model through the same harness.

1. `benchmarks/reference/save-claude-token.sh` (once per machine).
2. `benchmarks/reference/install-stack.sh benchmarks/reference/<pack>/<stack>` writes
   `~/.local/share/<INSTALL_ID>/install.env` from `stack.env` (`INSTALL_ID`, `COMBINATION=reference/<stack>`,
   `BACKEND=anthropic`, `MODEL_ID`, `CLIENT`, `RUN_BASE`, `CONFIG_FILE`).
3. Run with `--client claude`. `run.sh` replaces the pack part of `RUN_BASE`, so runs land in
   `benchmarks/reference/<pack being run>/<stack>/<run-id>/`.

For `BACKEND=anthropic`: no server, no port check, `--no-condition-wait`, `base-url` is `cloud`, effort recorded
as `client default`.

`run-series.sh <install-id> --runs a,b [--client C] [--pack P] [--scope S | --epic E] [--background]` runs the
listed runs one after another with `--record` and stops at the first failure. `--status` and `--stop` act on the
background series (`~/.vidi-bench/series.pid`, `series.log`). `--stop` uses `pkill -f` on `harness/run.sh` and
`drive.py --run-dir`, so it also stops other harness runs of that user. Its header says each story is committed
and pushed; the harness no longer does that.

`fetch-work.sh <host> <run-dir>` copies a run's work folder from another machine over ssh (excluding
`node_modules`, `dist`, `.wrangler`) and refuses to overwrite a local one.

`import_run.py --run-dir D --workspace W --transcripts agents.json --session-dir S [--allow P] [--scope canvas]`
brings a subagent-built run under the harness after a peek audit of every story. It saves the original record as
`metrics.subagent.json`.

## 13. Operator control

The contract with dbench is two files in the run folder (`<harness>/CONTROL.md`, `tools/dbench/src/control.rs`).

```bash
dbench status <node> <job>
dbench skip-story <node> <job> --story 3 --reason "<why>"
```

`POST /v1/jobs/{id}/skip-story` body `{"story": n, "reason": "..."}`:

| Reply | When |
|---|---|
| 202 with the job view | written |
| 400 | empty reason |
| 404 | no such job |
| 409 | job not running, run folder cannot be resolved, or story is not the current one |
| 500 | file could not be written |

The harness reads `control/skip-story.json` (`story`, `reason`, `by`, `at`) every 5 s. It replaces `by` with
`operator`. It renames the file to `skip-story-<N>.applied.json` when applied, or
`skip-story-<N>.too-late.json` when the agent had already finished. A file for another story is left in place.

## 14. Supporting tools

All take run folders and are run by hand in `<harness>`.

| Command | Effect | Writes |
|---|---|---|
| `uv run backfill_timing.py [--recompute] <run>...` | Fill attempts, counts, time split, conversation, provenance from logs. | `metrics.json`, `heldout-detail.json` |
| `uv run backfill_draft.py [--dry-run] <run>...` | Fill MTP draft figures. | `metrics.json` |
| `uv run recount_tokens.py <run>... [--client C] [--write]` | Recount `agent.tokens`. | with `--write` |
| `uv run reread_finish.py <run> <story>...` | Re-read a story wrongly recorded PARTIAL. Run with the run stopped. | `metrics.json`, `interventions.md` |
| `python3 provenance.py <run>...` | Backfill per-story provenance. | `metrics.json` |
| `uv run report.py <run>` / `--compare <run>...` | Rewrite `summary.md`; compare runs. | `summary.md`, `summary-detail.md` |
| `python3 history.py <run>` | Print the history section. | nothing |
| `uv run logscan.py <run>... [--json]` | Outside-workspace verdicts. Exit 1 if any reach. | nothing |
| `uv run peek_audit.py --workspace W [--allow P] [--sensitive P] [--json] <transcript>...` | Exit 1 on a peek. | nothing |
| `uv run migrate_rescore_to_record.py --dry-run\|--write [--root D] [--built-under V] [<run>...]` | Write `finalize.json` from an existing final re-score. | with `--write` |

`backfill_draft.py`, `recount_tokens.py` and `backfill_timing.py` need the machine's full event logs.

### `annotate.py`

`uv run annotate.py [--port 8765] [--rebuild] [--no-browser]`. Binds loopback only, no authentication. It reads
the vidi runs from the lake through `bench-lake` (partial reruns left out). It needs the private pack checkout;
it writes labels to `<private-pack-checkout>/analysis/labels.csv` (`attempt`, `verdict`, `notes`, `updated_at`)
and caches attempts in `<private-pack-checkout>/state/annotate/attempts.json`.

| Route | Method | Request | Reply |
|---|---|---|---|
| `/` | GET | | 200, the page (`annotate.html`) |
| `/api/state` | GET | | 200, list of `{id, stack, run, story, verdict, notes}` |
| `/api/attempt/<i>` | GET | index in that list | 200, one attempt. A bad index is not handled (the request fails with a server traceback). |
| `/api/label` | POST | `{attempt, verdict: pass\|fail\|skip\|"", notes}` | 200 the saved row; 400 `{error}` |
| any other | GET, POST | | 404 `{}` |

## 15. Concurrency, retries, locking, failures

| Subject | Mechanism |
|---|---|
| One job per node | dbench runner queue. `run.sh` also refuses a busy model port. The harness has no run lock of its own. |
| Sweep | one at a time per machine (`flock` on `<bench-home>/scoring/sweep.lock`); refuses while another run or re-score process exists. |
| `progress.json` | written to a temporary file and renamed. `metrics.json`, `run.json`, `finalize.json`, `run-status.json` are written in place. |
| Restart mid-story | agent session continued; earlier attempts counted (`attempts.py`); a `harness_attempt` line is added to the log. |
| Run resume | stories in `processed` are skipped. |
| Re-running one finished story | **No repair procedure** inside the same run. Use a partial rerun. |

## 16. Security boundaries

| Boundary | State |
|---|---|
| Agent sessions | Inside `agent-sandbox` ([chapter](agent-sandbox.md)). |
| Gate, held-out scoring, re-score, `npm ci` of agent code | **Outside the sandbox.** `gates._run` and `gates.install` run the workspace's install and scripts, and the app under test, as the harness user, with the harness's whole environment. Code the agent wrote therefore runs with access to the home directory, the results root and the private pack checkout. |
| Claude token | File readable by the harness user; passed to the client by descriptor. |
| Held-out detail | Kept in the run folder. **Git does not ignore it in a new run folder**: the harness no longer writes a per-run `.gitignore`, and the root `.gitignore` has no rule for `accept.json`, `heldout-detail.json` and the rest. Do not `git add` run folders in a bench checkout or a developer checkout. |
| Meter proxy, annotate server | loopback only, no authentication. |

## 17. Build, install, upgrade, tests

**Node set-up** (idempotent; installs nothing system-wide without asking):

```bash
benchmarks/spec-bench/harness/setup-node.sh [--pack benchmarks/<name>] [--stack benchmarks/reference/<pack>/<stack>] [--pack-ref <tag>]
```

It checks git, uv, rsync, node 20 or newer, `sandbox-exec` or bubblewrap 0.6.1 or newer (and that bubblewrap can
create a network namespace), cargo 1.77 or newer, pack tools; clones the private pack repository beside the
results root and **checks out the pack ref in it**; installs the suite and browsers; registers a stack; runs the
preflight. Exit 1 lists every problem.

**Tests.**

```bash
cd benchmarks/spec-bench/harness
uv run --quiet --with pytest --with pytest-cov --with hypothesis --with httpx --with uvicorn --with starlette \
  --with fastapi pytest -q -rs -p no:cacheprovider --cov=drive --cov-branch --cov-fail-under=100 \
  --cov-report=term-missing:skip-covered
uv run --quiet export_goldens.py --check
cd ../../.. && bash tests/run-tests.sh
```

- `drive.py` must stay at 100 % line and branch coverage.
- `test_pipeline.py` and `test_replay_real_logs.py` must not be skipped in a release.
- Tests that need the real sandbox are skipped without `sandbox-exec` or `bwrap`, and fail instead when
  `SPEC_BENCH_REQUIRE_SANDBOX` is set (`conftest.py`).
- `conftest.py` points the private repository and the scoring home at temporary directories.

## 18. Documents that disagree with the code

| Document | Statement | Code |
|---|---|---|
| `harness/CONTROL.md` | `progress.json` and `control/` are ignored by a `.gitignore` in the run folder. | No such file is written now. |
| `harness/CONTROL.md` | `progress.json` is rewritten when the workspace changed. | `ProgressWatcher` rewrites it every 60 s regardless. |
| `harness/CONTROL.md` | does not mention `.too-late.json`. | `drive.main` writes it. |
| `drive.py` module text | OpenCode behind the metering proxy. | pi by default; proxy off. |
| `run.sh` help | `--client pi\|opencode`. | also `claude`. |
| `run-series.sh` header | commits and pushes each story. | nothing is committed. |
| `dbench submit --no-record` help | "Don't commit and push each story". | `--record` commits nothing. |
| `save-claude-token.sh` header | token passed as an environment variable. | passed by file descriptor. |
| `roots.py`, `harness.rs` comments | results are committed and pushed. | they are not. |
| `benchmarks/vidi/README.md` | OpenCode, metering proxy, `pack_ref` `vidi-v2.0-pre1`, public `acceptance/` copy, preflight before every run, a PARTIAL verdict from the harness, each story committed and pushed. | pi, no proxy, `vidi-v2.0-pre2`, that folder is git-ignored, preflight once per release, the verdict is worked out at ingest, nothing is pushed. |
| `benchmarks/spec-bench/README.md` | a partial rerun's reference must be built from the same spec. | `setup_workspace_from` replaces a differing spec and records `spec_updated`. |

More for the record files and policy: [scoring.md](scoring.md#documents-that-disagree-with-the-code).
