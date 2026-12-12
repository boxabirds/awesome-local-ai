# The monitor (`ops/monitor`)

Read from the source at commit `0c8a7c95c`. Line numbers are of `ops/monitor/monitor.py` unless another file is named.

## Purpose

The monitor watches the benchmark when no person is looking. It has two programs, scheduled separately.

| Program | What it does | Language model | Interval constant | State on 29 Nov 2026 |
|---|---|---|---|---|
| `monitor.py` (detector) | one pass over the signals; logs what is new; notifies | no | `TICK_S` = 600 s | scheduled on the Linux collector host |
| `triage.py` | gives new log lines to `claude -p`, which writes `ops/anomaly-tracking.md` | yes | `TRIAGE_EVERY_S` = 1800 s | exists, **not scheduled** |

Neither fixes anything. The detector reads; triage records and proposes.

The README in `ops/monitor/` describes a Mac deployment and a restic backup check. Both are out of date for the
Linux deployment (see [differences](#where-the-repository-material-is-out-of-date)).

## Components

```mermaid
flowchart TB
  D[dbench status and nodes] --> T
  B[benchmarker faults and state] --> T
  G[git origin main] --> T
  L[bench-lake records] --> T
  T[monitor.py tick]
  T --> LOG[(monitor-log.jsonl)]
  T --> ST[(monitor-status.json)]
  T --> S[(detector.json)]
  T --> N[macOS notification]
  LOG --> TR[triage.py]
  TR --> A[claude writes anomaly-tracking.md]
  TR --> J[(triage.json)]
  J --> T
```

The tick also reads the old backup's status file and samples memory on a remote Mac over SSH.

## Inputs

| Input | Command or request | Time limit | Source |
|---|---|---|---|
| Jobs | `dbench --json status` | 60 s | `tick`, line 606 |
| Nodes | `dbench --json nodes` | 60 s | line 607 |
| Faults | `GET http://127.0.0.1:7760/api/faults` | 20 s | `fetch_json` |
| Benchmarker freshness | `GET .../api/state` | 20 s | line 619 |
| Commits | `git fetch -q origin main`, `git log`, `git diff --name-only` in this checkout | 120 s fetch | `collect_repo` |
| Harness import | `git archive` into `monitor-state/export`, then `uv run -q python -c 'import drive'` | 300 s | `collect_repo` |
| Run records | `bench-lake <state> records` | 120 s | `collect_lake` |
| Old backup | `BENCH_BACKUP_STATUS` file | | `read_backup_status` |
| Mac memory | `ssh <node> bash -s` (footprint of `mlx-serve`, top processes, swap) | 30 s | `collect_memory` |

The benchmarker address is a constant (`BENCHMARKER`). The detector must run on a host where the benchmarker answers
on loopback port 7760.

## One tick, in order

1. Load `monitor-state/detector.json`. If it is absent (or holds `{}`), this tick is the **baseline**.
2. Run `dbench status` and `nodes`. Output that is not JSON gives `dbench_error`, and node checks are skipped.
3. Node and job detections (`node_detections`).
4. Fault feed and state (`fault_detections`). Any error gives `benchmarker_unreachable`.
5. Commits (`collect_repo`), lake records (`collect_lake`), old backup (`backup_detections`).
6. Keep only ids not in `seen` (`new_only`). On the baseline, replace the whole list with one `baseline` line.
7. Redact node names and home paths.
8. With `--dry-run`: print and stop. Steps 1 to 5 have already run, including `git fetch` and the export folder.
9. Append records to the log. Sample Mac memory. Write the status file.
10. Notify on a change of state; notify once for the urgent records of this tick.
11. Drop `seen` entries older than 14 days. Write `detector.json`.

`detector.json` is written last. If the program stops between steps 9 and 11, the next tick logs the same records
again.

## Detections

Every record has `t` (UTC), `id`, `kind`, `machine`, `urgent`, `detail`. Some also have `job`, `run_dir`, `story`,
`pack`, `combination`, `run`.

**Urgent** means the owner is notified. In the `id` column, `since` is when the condition was first seen (epoch
seconds), `hour` is epoch seconds divided by 3600, `day` is epoch seconds divided by 86400.

### Machines and jobs (`node_detections`)

| Kind | Urgent | Condition and threshold | id |
|---|---|---|---|
| `machine_unreachable` | no | node status not `ok`, or its job list is not a list | `machine_unreachable:<node>:<since>` |
| `machine_unreachable_15m` | **yes** | unreachable for `UNREACHABLE_STOP_S` = 900 s | `machine_unreachable_15m:<node>:<since>` |
| `machine_idle` | no | nothing running, nothing queued (says `(held)` when held) | `machine_idle:<node>:<since>` |
| `queue_not_starting` | **yes** | queued jobs, nothing running for `QUEUE_NOT_STARTING_S` = 900 s, node not held | `queue_not_starting:<node>:<since>` |
| `job_failed` | **yes** | job state changed to `failed` | `job_failed:<node>:<job>` |
| `job_restarted` | no | running with a higher attempt above 1 | `job_restarted:<node>:<job>:<attempt>` |
| `job_cancelled` | no | state changed to `cancelled` | `job_cancelled:<node>:<job>` |
| `unfit_wait` | no | last log line holds `waiting for AC power`, no story running, unchanged `STALL_WARN_S` = 1200 s | `unfit_wait:<node>:<job>:<since>` |
| `unfit_wait_2h` | **yes** | the same for `UNFIT_WAIT_STOP_S` = 7200 s | `unfit_wait_2h:<node>:<job>:<since>` |
| `story_no_progress` | no | nothing changed for 1200 s | `story_no_progress:<node>:<job>:<story>:<since>` |
| `story_stuck` | **yes** | nothing changed for `STALL_STOP_S` = 1800 s | `story_stuck:<node>:<job>:<story>:<since>` |
| `job_log` | no | a new line of the log tail matches `TROUBLE` | `job_log:<node>:<job>:<10 hex of the line>` |
| `pull_failed` | no | the job's `last_pull.ok` is false | `pull_failed:<node>:<job>` |

"Nothing changed" means the same hash of the last three log lines and the running story's id, calls, output tokens
and recent activity (`_progress_key`). Times are measured between ticks, so a threshold fires at the first tick after
it, up to one interval late.

`TROUBLE` matches: `Traceback`, `unfit`, `swap guard`, `memory guard`, `harness_fault`, `rejected`, `pushed=False`,
`interrupted`, `exited [1-9]`, `preflight failed`, `self-test failed`, `no release`, `allow-unreleased`.

A job that waits because the harness exited 75 (machine unfit) goes back to `queued` between tries
(`tools/dbench/src/runner.rs`). By the code, such a node can raise the urgent `queue_not_starting`
**[unverified: not observed]**.

### Fault feed (`fault_detections`)

| Kind | Urgent | Condition | id |
|---|---|---|---|
| `fault.<kind>` | no | a fault id not open at the last tick | the feed's id |
| `fault_cleared` | no | an id that was open is no longer listed | `cleared:<id>:<now>` |
| `benchmarker_stale` | no | `now - updatedAt` over 900 s (a bare number at line 620) | `benchmarker_stale:<hour>` |
| `benchmarker_unreachable` | no | the feed or state could not be read | `benchmarker_unreachable:<hour>` |

`<kind>` is one of `FAULT_KINDS` in `tools/benchmarker/server/faults.ts`: `accounting_failed`,
`accounting_unchecked`, `harness_fault`, `agent_output_skipped`, `credentials_redacted`, `not_scored`,
`rescore_flagged`, `live_record_disagree`, `no_workspace_bundle`, `run_invalid`, `run_ended_early`,
`sandbox_not_enforced`, `job_failed`, `job_cancelled`, `job_restarted`, `machine_unreachable`,
`machine_no_activity`, `machine_idle`, `machine_idle_with_queue`, `fetch_error`, `dbench_error`,
`conversation_missing`, `conversation_incomplete`, `conversation_service_unreachable`.

No fault from the feed is ever urgent, whatever its kind.

A `fault_cleared` line does **not** prove a repair. A restarted benchmarker lists few faults until it has read the
lake, so open faults "clear" and later return without a new line (their ids are still in `seen`). In one real log
read on 29 Nov 2026, 9,478 of 12,757 lines were `fault_cleared`. The cause of that share is **[unverified]**.

`benchmarker_stale` needs `updatedAt` to be non-zero. A benchmarker that never managed a first read reports 0 and
this check stays silent (its `fetch_error` or `dbench_error` fault covers part of that).

### Commits and harness (`collect_repo`, `commit_detections`)

| Kind | Urgent | Condition | id |
|---|---|---|---|
| `git_fetch_failed` | no | `git fetch` fails | `git_fetch_failed:<hour>` |
| `commit_foreign_author` | **yes** | new commit whose author name differs from `git config user.name` | `commit_foreign_author:<sha>` |
| `commit_fixture_path` | **yes** | new commit touching `combinations/kat/` or `/benchmarks/kat/`, subject not starting `Remove` | `commit_fixture_path:<sha>` |
| `harness_import_fails` | **yes** | the harness changed and `import drive` prints `Error` or `Traceback` | `harness_import_fails:<8 hex>` |

The first tick only records the head. The import check pipes through `tail`, so a missing `uv` does not fail it
unless its message contains `Error`.

### Run records (`collect_lake`, `record_detections`)

A run is looked at when the SHA-256 of its `metrics.json`, `finalize.json` and `run-status.json` texts
(`WATCHED_RECORDS`) differs from the last tick. The first tick is the baseline.

| Kind | Urgent | Condition | id |
|---|---|---|---|
| `lake_unreadable` | no | bench-lake fails, a root folder is missing, a folder cannot be listed (`E-LAKE-UNREADABLE`) or a record cannot be read | by cause |
| `story_record` | no | a story record has any flag below | `story_record:<run>:<story>:<status>:<passed>` |
| `server_footprint_rose` | no | model server footprint up more than `LEAK_GB` = 3.0 GB over the previous story on the same server start, previous story not restarted | `server_footprint_rose:<run>:<story>` |
| `run_not_scored` | **only when** `needs_person` | `finalize.json` `rescore` is neither `done` nor absent | `run_not_scored:<run>:<rescore>:<attempts>` |
| `repair_left` | no | `finalize.json` `repair.left` not empty | `repair_left:<run>:<keys>` |
| `run_ended_early` | no | run state `stopped` or `failed` | `run_ended_early:<run>:<at>` |

Story flags (`story_flags`):

| Flag | Condition |
|---|---|
| `PARTIAL(ended_by=...)` | status `PARTIAL` |
| `gate-red-on-DONE` | `DONE` and gate not green |
| `heldout-harness-fault` | `accept.harness_fault` |
| `heldout-ran-no-tests` | not skipped, total 0, runner exit not 0 |
| `heldout-all-failed` | total above 0, passed 0 |
| `accounting-failed` | accounting check false |
| `harness_faults:<steps>` | any |
| `compactions=N` | at least `MANY_COMPACTIONS` = 6 |
| `tool_interruptions=N`, `errors=N`, `toolcall_text=N` | any |
| `nudges=N` | 2 or more |
| `DONE-with-0-commits`, `DONE-with-0-steps-or-tools` | |
| `no-output-tokens` | none |
| `record-not-pushed` | `record.pushed` false or `unpushed` |
| `guard-stop` | aborted for swap or memory |
| `DEGRADED` | degraded conditions |
| `signals:...` | conversation signals |
| `spec-tampered`, `reached-outside-workspace` | |
| `heldout-build-exit=N` | build exit not 0 |

### Old backup (`backup_detections`)

Read from the file of `ops/backup/backup.py`, using `ops/backup/forecast.py`. None is urgent.

| Kind | Condition |
|---|---|
| `backup_stale` | last good backup over `STALE_HOURS` = 36 h (`forecast.py`) |
| `backup_failed` | repository `ok` false |
| `backup_capacity` | under `WARN_DAYS` = 30 days of room |

The deployment of record points `BENCH_BACKUP_STATUS` at a missing file, so these never fire. The detector still
imports `forecast.py`: **removing `ops/backup/` would break the monitor.** The current nightly backup is not watched
by the monitor at all; alert rules do that ([installation, step 15](../install/installation.md#step-15-backups-and-alerts)).

### Baseline

`baseline` (not urgent): `N conditions already present when the monitor started`. Everything present at that tick,
urgent conditions included, is marked as seen and never reported.

## Repetition and memory

- An id is logged once while it stays in `seen`. Entries are removed 14 days after first being seen (a bare number at
  line 655). A condition that still holds is then logged again, including urgent ones with a stable id such as
  `machine_unreachable_15m`.
- Job state changes are compared with the last tick's states. **Defect:** while a node is unreachable its job states
  are dropped (lines 201 to 211). When it returns, every old `failed` job is reported as a new, **urgent**
  `job_failed`, and old cancelled jobs as `job_cancelled`, unless the id is still in `seen`. Jobs that had failed
  before the baseline are not in `seen`. Reproduced on 29 Nov 2026 by calling `node_detections` three times.

## Status file

The state is not remembered from tick to tick. `compute_status` works it out from `triage.json`, in this order:

```mermaid
flowchart TD
  A{has triage ever run?} -->|no| B[detecting only: never run]
  A -->|yes| C{last outcome}
  C -->|usage_limit| D[triage stopped: usage limit]
  C -->|failed| E[detecting only: triage failed]
  C -->|ok| F{older than 5400 s?}
  F -->|yes| G[detecting only: not run since]
  F -->|no| H[ok]
```

`ops/monitor-status.json`, rewritten every tick (`compute_status`). `TRIAGE_LATE_S` = 3 x 1800 = 5400 s.

| Field | Meaning |
|---|---|
| `state` | `ok`, or one of the sentences above ending with `detections are still being logged (N waiting)` |
| `detector_last_run`, `triage_last_run` | UK local time |
| `detector_last_run_utc` | UTC; the field to use for staleness |
| `triage_outcome`, `triage_message` | from `triage.json` |
| `untriaged` | log lines not yet triaged |
| `urgent_untriaged` | of those, urgent ones |
| `log_lines` | length of the log |
| `log`, `anomalies` | file names |

The status says nothing about whether the benchmark is healthy. It says whether detection and triage run. With triage
unscheduled it is never `ok`.

## Files

All paths are inside the checkout that runs the monitor. All but the tracking file are git-ignored
(`ops/.gitignore`).

| Path | Written by | Content |
|---|---|---|
| `ops/monitor-log.jsonl` | detector | one JSON record per line, append only, never rotated |
| `ops/monitor-status.json` | detector | status, above |
| `ops/monitor-state/detector.json` | detector | `head`, `labels` (node name to hardware), `nodes` (job states, progress hashes, `idle_since`, `unreachable_since`), `faults` (open ids), `lake` (content ids), `seen`, `notified` |
| `ops/monitor-state/memory.jsonl` | detector | last `MEMORY_KEPT` = 500 samples plus the new one: `t`, `machine`, `server_footprint`, `swap`, `top_rss_gb` |
| `ops/monitor-state/export/` | detector | scratch copy for the import check |
| `ops/monitor-state/triage.json` | triage | `last_run`, `outcome`, `message`, `exit_code`, `triaged_through` (line count), `commit` |
| `ops/monitor-state/pending.jsonl` | triage | the batch handed to Claude |
| `ops/monitor-state/triage-last-output.txt` | triage | exit code, last 20000 characters of output, last 5000 of errors |
| `ops/monitor-state/triage.lock` | triage | one triage at a time |
| `ops/anomaly-tracking.md` | Claude, committed by triage | the fault log; public |

`triaged_through` counts lines. Truncating or rotating the log without resetting it makes triage skip records.

## Notifications

| When | Text | Source |
|---|---|---|
| The status class changes (the waiting count is ignored) | the new `state` | `notify_on_change` |
| A tick logs urgent records | `N urgent: <kind> (<machine or run>); ...`, cut to 180 characters | `tick` |

Both use `osascript` with the title `Benchmark monitor`. On Linux the call raises and is ignored: **there is no
notification unless the installer adds one** ([installation, step 13](../install/installation.md#step-13-notifications-from-a-linux-host)).
A failed delivery is not retried, because the ids are already in `seen`.

## Privacy

`redact` replaces node names and reported host names with the hardware name (GPU, else CPU, else os and
architecture), and `/Users/<name>` or `/home/<name>` with `~`. It does not remove network addresses or URLs, so a
`detail` may carry them. `detector.json` stores real node names, although the README says names are never stored.
All of these files are git-ignored.

## Triage

`triage.py`:

1. Takes `triage.lock` (`flock`, non-blocking); a second run prints `another triage is running`.
2. Takes log lines from `triaged_through`, at most `MAX_PENDING` = 150, oldest first.
3. Runs `claude -p <prompt> --output-format json --allowedTools ... --permission-mode dontAsk --max-budget-usd 5
   --no-session-persistence`, time limit `CLAUDE_TIMEOUT_S` = 1500 s. The prompt is `triage-prompt.md` with
   `{PENDING}`, `{COUNT}`, `{BENCH_LAKE}`, `{LAKE_STATE}` filled in.
4. Classifies the end: `ok`, `usage_limit` (text matches `USAGE_LIMIT`) or `failed`.
5. On `ok`: advances `triaged_through`, then, unless `--no-push`, runs `tests/privacy-test.sh`, commits
   `ops/anomaly-tracking.md` by path and pushes with `drive.push_with_rebase`.

Exit code 0 on `ok`, 1 otherwise.

**Defect:** `triaged_through` advances before the privacy test and the commit (lines 156 to 158). When the privacy
test fails, the edit is discarded with `git checkout --` and those detections are never triaged again.

### Security boundary

The prompt tells Claude to change one file and nothing else. The tool allow-list (`ALLOWED_TOOLS`) is wider:

| Allowed pattern | What the pattern also matches |
|---|---|
| `Bash(<bench-lake> *)` | `bench-lake <state> annotate ...`, which writes the operator's decision log |
| `Bash(curl -s localhost:7760/api/*)`, same for `127.0.0.1` | a `curl` with further options, such as a `POST` with the `x-benchmarker` header to the job and machine routes |

How Claude Code matches `*` was not tested **[unverified]**. Treat triage as able to change the benchmark until the
patterns are narrowed. It also runs with the repository's push credential.

## Scheduling, concurrency and failure

| Platform | How | Overlap |
|---|---|---|
| macOS | `ops/monitor/install.sh detector\|triage\|all`: LaunchAgents with `StartInterval`, `RunAtLoad`, background priority | launchd does not start a second copy |
| Linux | user timer and oneshot service (no installer here) | systemd does not start a second copy |

The detector has no lock. Do not run it by hand while the timer may fire.

| Failure | Effect |
|---|---|
| `detector.json` is not valid JSON | every tick ends with an error; nothing is written |
| A log line after `triaged_through` is not valid JSON | the tick appends, then fails while counting urgent lines; status and `detector.json` are not written; triage fails too |
| `dbench` missing or timing out | `dbench_error`; node checks skipped; the previous node state is kept |
| Host down | nothing at all. Only an outside check of the status file's age shows it |

Repairs: [repair chapter](../repair/monitor-backups-and-hosts.md#monitor).

## Tests

```bash
cd <repo>/tools && cargo build -p bench-lake       # the tests use the debug binary
cd <repo> && uv run --quiet --with pytest pytest ops/monitor
```

`ops/monitor/test_monitor.py` (59 test functions) runs on recorded inputs in `ops/monitor/fixtures/`. It is the
`monitor tests` check of a harness release (`tools/dbench/checks.toml`). Not run for this manual.

## Where the repository material is out of date

| Statement | Code or deployment |
|---|---|
| README: both parts run "on the Mac that runs the benchmarker" | the detector runs on the Linux collector host |
| README: backup facts come from the restic job | that backup was retired on 29 Nov 2026 |
| README: JSON from `gh` among the inputs; `install.sh` looks for `gh` | `monitor.py` never runs `gh`; the installer's missing-tool check never fires (a missing tool adds `.` to `PATH`) |
| README: `--dry-run` writes nothing | it fetches, and can rebuild `monitor-state/export/` |
| README and docstring: node names are never stored | `detector.json` stores them |
| `anomaly-tracking.md` header: describes a soak test on four machines, last updated 5 Oct | triage has not run since 1 Oct 2026 (status file) |
