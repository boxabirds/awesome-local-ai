# Run records: every file a run writes

Code described: checked-out `main`, commit `0c8a7c95c`. Writers are files in `benchmarks/spec-bench/harness`
unless a longer path is given. Words are defined in [harness.md](../components/harness.md#1-words-used-here).

Related: [scoring](../components/scoring.md), [sequences and states](../architecture/seq-story-and-scoring.md),
[repair](../repair/harness.md). `benchmarks/spec-bench/TELEMETRY.md` explains the measurements in more words;
where it differs from this page, see [the list](../components/scoring.md#documents-that-disagree-with-the-code).

## 1. Where things are

```text
<results-root>/combinations/<combination>/benchmarks/<pack>/<run-id>/     <run> (local installs)
<results-root>/benchmarks/reference/<pack>/<stack>/<run-id>/              <run> (reference stacks)
~/.w/<id>/                                                                <work>
~/.vidi-bench/                                                            <bench home>
```

Git status of a new run folder: the harness commits nothing and writes no `.gitignore`. The root `.gitignore`
ignores only `*.log` among these files. Held-out detail therefore appears as untracked, not ignored.

## 2. Entities

```mermaid
erDiagram
  RUN ||--|| RUN_JSON : "run.json"
  RUN ||--o{ START : "run-history.jsonl"
  RUN ||--o| RUN_STATUS : "run-status.json"
  RUN ||--|| METRICS : "metrics.json"
  RUN ||--o| FINALIZE : "finalize.json"
  METRICS ||--o{ PROCESSED : "processed[]"
  METRICS ||--o{ STORY : "stories{}"
  STORY ||--o{ ATTEMPT : "agent.attempts[]"
  STORY ||--|| STORY_DIR : "stories/NN/"
  STORY_DIR ||--|| GATE : "gate.json"
  STORY_DIR ||--|| ACCEPT : "accept.json"
  ACCEPT ||--o{ TEST : "tests[]"
  RUN ||--o{ RESCORE : "rescore/version/"
  RESCORE ||--o{ RESULT : "results[]"
  FINALIZE }o--|| RESCORE : "score of record"
```

## 3. File list

"Public" means it may be published. "Collected" is the dbench collector's allow-list
(`tools/dbench/src/collect.rs` `COLLECTABLE`, `NOT_COLLECTED`).

### 3.1 In the run folder

| File | Written by | When | Public | Collected |
|---|---|---|---|---|
| `run.json` | `run.sh` | each start, before the story loop | yes | yes |
| `run-history.jsonl` | `run.sh` | each start after the first: the old `run.json` as one line | yes | yes |
| `run-status.json` | `record_event.py` | `started`, `finished`, `failed`, `stopped`; only with `--record` | yes | yes |
| `server.log` | `run.sh` (server output) | appended while the server runs | no | yes |
| `server-health.json` | `run.sh` | each start of a local install: reply of `/health` | yes | yes |
| `proxy.log`, `requests.jsonl` | `run.sh`, `meter_proxy.py` | only with `--meter` | `requests.jsonl` has no content, but see section 9 | yes |
| `work_dir.txt` | `drive.py` (and `import_run.py`) | each start | no | no |
| `current_story` | `drive.py` | story id while a story runs; empty between | no | no |
| `progress.json` | `drive.py` (`progress.write_progress`) | start, every 60 s in a story, story end | no | yes |
| `control/skip-story.json` | `dbench serve` | operator request | no | no |
| `control/skip-story-N.applied.json` | `drive.py` | request applied | no | no |
| `control/skip-story-N.too-late.json` | `drive.py` | request arrived as the agent finished | no | no |
| `machine-unfit.json` | `machine_fit.record_unfit`; removed by `machine_fit.py` | guard stop | no | yes |
| `metrics.json` | `drive.py`; later `finalize.py`, backfill tools | after each story | yes (counts only) | yes |
| `heldout-detail.json` | `heldout.save_metrics` | with `metrics.json` | **no** | yes |
| `interventions.md` | `drive.log_intervention`, `ToolHangGuard`, `reread_finish.py` | each intervention | yes | yes |
| `summary.md` | `report.write_summary` | each story with `--record`; end of run | yes | yes |
| `summary-detail.md` | `report.write_summary` | same | **no** | yes |
| `workspace-git-log.txt` | `drive.write_workspace_git_log` | each story end | yes | yes |
| `finalize.json` | `finalize.py` | end of run and sweeps | yes | yes |
| `base/accept.json` (+ summary, report, artefacts) | `drive.py` | partial rerun, before the first story | summary only | yes |
| `rescore/<version>/...` | `rescore.py` | final re-score | counts only | yes |
| `rescore-spoiled/<version>-<UTC>/...` | `finalize.set_aside` | spoiled, flagged or stale re-score | counts only | yes |
| `metrics.subagent.json` | `import_run.py` | import | | yes |

### 3.2 Per story, `stories/NN/`

| File | Written by | When | Public | Collected |
|---|---|---|---|---|
| `prompt.md` | `drive.py` | story start | yes | yes |
| `base-commit` | `drive.py` | story start; kept over restarts | yes | yes |
| `agent-events.jsonl` | `drive.run_agent` | live | no | yes |
| `conditions.jsonl` | `drive.ConditionSampler` | every 30 s | no | yes |
| `gate.json` | `drive.py`, `gates.py` | story end | yes | yes |
| `accept.json` | `heldout.write_accept` | story end | **no** | yes |
| `accept-summary.json` | same | story end | yes | yes |
| `accept-report.json` | the Playwright suite | story end | **no** | yes |
| `artifacts/` (with `servers.pids`), `screenshots/` | the suite | story end | **no** | yes |

`scoring-2/`, `scoring-3/` appear under `rescore/<version>/stories/NN/`.

### 3.3 Files only older runs have

| File | Note |
|---|---|
| `workspace.bundle` | run's git history before the harness kept the repository; `finalize.py` still reads it |
| `stories/NN/agent-events.compact.jsonl.gz` | published form of the log; read by backfill tools and `logscan` |
| `.gitignore` | written by an older harness |
| `publish-refused.json` | old publish gate |
| `accept-final.json`, `accept-final-summary.json` | hand-made final results |
| `AUDIT.md`, `audit.jsonl` | hand audits; private |
| `flow-counts.json` | on the collector's list; nothing in the harness writes it |

## 4. `run.json`

One JSON object, written by `run.sh`.

| Field | Meaning |
|---|---|
| `install_id`, `combination`, `model_id` | from `install.env` and the server |
| `pack`, `scope` | pack name; scope name or `epic:<name>`, empty for all |
| `metered` | 0 or 1 |
| `reasoning_effort` | `REASONING_EFFORT`, or `client default` for a cloud install |
| `client_thinking` | pi `--thinking`, else empty |
| `known_good_from` | partial rerun's reference run, else empty |
| `context_limit`, `output_limit` | tokens; 0 for a reference stack |
| `backend_version`, `mtplx_memory_limit_bytes` | MTPLX only, else empty |
| `compact_at` | number or `client default` |
| `client`, `client_version`, `backend`, `host` | `host` is hardware, never a host name |
| `harness_commit`, `harness_release` | short commit; release tag or `null` |
| `pack_version` | `pack-version.sh`: tag, `tag+commit`, `...-dirty`, commit, or `unversioned` |
| `started_at` | UTC, this start |
| `sandbox` | `{mode, version, platform, policy_hash}` or `{mode: "permissive"}` |
| `identity` | `identity.py`: `backend`, `install_manifest`, `server_command`, `engine_version`, `listener_command`, `container {runtime,name,image}`, `model_files[] {role,name,bytes,revision,sha256}`, `drivers`, `os`; or `{error}`; or `null` |
| `engine_settings` | `engine_settings.py`: `engine`, `engine_version`, `thinking_mode`, `thinking_budget`, `context_size`, `kv_cache_type`, `speculative`, `temperature`, `top_p`, `top_k`, `min_p`, `quantisation`, `expert_cache` (Strata), `engine_build` (qwen4_fast), `reasoning_effort {requested,engine,client,effective,matches_request}`, `gaps[]`. Each setting is `{value, source, evidence}`. `source`: `command line`, `model file name`, `model config`, `client`, `engine startup`, `not set`, `unknown` |

A key `invalid` is read by the sweep and the migration tool. The harness never writes it.

## 5. `run-status.json`

| Field | Values |
|---|---|
| `state` | `started`, `finished`, `failed`, `stopped` |
| `reason` | up to 300 characters. For `failed`/`stopped`: `exit N: <last 3 error lines>` |
| `at` | UTC |
| `host` | hardware description |

## 6. `metrics.json`

Public form in `metrics.json`; full form = `metrics.json` merged with `heldout-detail.json`
(`heldout.load_metrics`).

### 6.1 Top level

| Field | Meaning |
|---|---|
| `pack`, `scope`, `model_id`, `client`, `compact_at`, `client_thinking` | latest start |
| `known_good` | partial rerun: `from_run`, `commit`, `story`, `spec_updated`, `spec_commit`, `continues` |
| `processed` | list of processed stories in order (6.2) |
| `stories` | object keyed by story id as text (`"7"`) (6.3) |
| `imported_from` | `claude-code-subagent` for an imported run |

### 6.2 `processed[]` entry (also a finished row of `progress.json`)

| Field | Meaning |
|---|---|
| `id`, `title` | story |
| `status` | `DONE`, `PARTIAL` |
| `ended_by` | `agent`, `operator`, `known-good base` |
| `started_at`, `ended_at`, `agent_minutes`, `calls`, `output_tokens`, `compactions`, `last_commit_at` | effort |
| `accept` | own story's `{passed,total[,on_partial_passed,on_partial_total]}` or `null` |
| `partial_base` | earlier PARTIAL story ids |
| `tasks` | task table (6.6) |
| `reason`, `by`, `requested_at` | only when ended early |

### 6.3 `stories["N"]`

| Field | Type, meaning |
|---|---|
| `title` | text |
| `status` | `DONE`, `PARTIAL` |
| `ended_by` | `agent`; `operator` for **every** early end, including the harness's cap and stop-message limit |
| `end_reason` | see 8.2 |
| `started`, `agent_finished`, `finished` | epoch seconds |
| `first_started` | restarted stories only |
| `continued_session` | session id resumed after a restart |
| `conditions_start` | `{ac, low_power, power_mode, thermal}`; `power_mode` on macOS only, from the release after `harness-v2026.11.08.1` |
| `conditions` | 6.4 |
| `engine_settings` | the start's settings plus `server_started_at`, or `null` |
| `memory_start` | `{at, resident_mib, model_bytes, ...engine's own fields}`; also `footprint_categories_mib` or `process_split_mib`; fresh stories only |
| `containment` | `{enabled:false}` or `{enabled, units, memory_max_gb, memory_peak_gb, left_at_story_end, reaped[{pid,comm,age_s,rss_gb,rule}]}`; `rule` is `interrupted` or `memory pressure` |
| `agent` | 6.5 |
| `agent_commits` | commits since the story started |
| `skipped_output` | `{count, samples[]}`: output lines that were JSON but not objects |
| `spec_tampered`, `spec_changed_files` | only if the spec differed |
| `provenance` | `harness_commit`, `harness_dirty`, `harness_release`, `pack_version`, `source` (`drive` or `run-history`), `started_under`, `run_started_at` (backfill) |
| `gate` | as `gate.json` |
| `accept` | `accept.json` without `tests`; public file keeps counts only |
| `commit` | workspace commit recorded for the story |
| `requests` | MTPLX server log: `requests`, `prompt_tokens`, `completion_tokens`, `cached_tokens`, `ttft_median_s`, `prefill_tok_s_median`, `decode_tok_s_median`, `max_context`, `decode_by_context`; `{}` or `{requests:0}` otherwise |
| `time_split` | 6.7 |
| `conversation` | 6.8 |
| `loc` | `{files, lines}` under `src` and `tests` |
| `partial_base`, `tasks` | as above |
| `tasks_claimed` | `{file: read\|missing\|unparseable, tasks: {"N": status}}` |
| `stub_markers`, `partial_heldout_changes` | only when built on a PARTIAL story; the second is `{story: {fixed, regressed}}`, counts in public |
| `skip` | early end: `story`, `reason`, `by` (`operator`, `harness (cap)`, `harness (stop message already sent)`), `at` |
| `harness_faults` | `[{step, error, where}]` |
| `outside_workspace` | added by finalize: `{version, ok, log{file,format,calls}, truncated, reaches[{route,target,calls,example}]}` |
| `tokens_recounted`, `imported` | repair and import tools |

### 6.4 `conditions`

| Field | Meaning |
|---|---|
| `samples`, `degraded`, `throttled_share`, `bad_samples[]` | power and thermal |
| `swap_start_gb`, `swap_max_gb`, `aborted_swap`, `aborted_memory`, `free_min_pct` | guards |
| `memory_snapshot` | `{t, free_pct, total_rss_gb, processes[], by_program[]}` or `null` |
| `server_footprint_max_gb`, `server_footprint_peak_gb` | model server |
| `gpu` | `samples`, `busy_mean_pct`, `sclk_min_busy_mhz`, `sclk_max_mhz`, `power_mean_w`, `power_max_w`, `temp_max_c`, `gtt_max_gb` or `vram_max_gb`, `throttled_samples`; or `null` |
| `host` | `samples`, `cpu_busy_pct`, `load1_max`, `psi_*_pct_max`, `major_faults_per_s_max`, `cache_gb`, `top_comm`; or `null` |

A story ended by a skip before a restart has only `samples` 0 and the abort flags false.

Each line of `conditions.jsonl`: `t`, `ac`, `low_power`, `power_mode`, `thermal`, `swap_gb`, `free_pct`,
`footprint_gb`, `footprint_peak_gb`, `gpu`, `host`. `power_mode` is written from the release after `harness-v2026.11.08.1`; it is `null` on Linux. The
warehouse's `conditions` table has no column for it: read it from the lake's file.

### 6.5 `agent`

| Field | Meaning |
|---|---|
| `seconds`, `steps`, `tool_calls`, `compactions`, `tool_interruptions` | totals |
| `tokens` | `input`, `output`, `reasoning`, `cache_read`, `cache_write` |
| `exit`, `stalled`, `finished`, `ended_in_error`, `ended_by_operator` | last attempt |
| `resumes`, `nudges`, `toolcall_text_resumes`, `errors[]`, `sessions[]` | |
| `interventions` | `{total, stop_message, toolcall_text_resumes, error_resumes}` |
| `reconstructed_from_log` | skip placed before a restart |
| `restarted`, `harness_attempts`, `attempts[]` | each: `attempt`, `source` (`log`, `harness`), `started`, `ended`, `seconds`, counts, `tokens`, `sessions`, `time_split` |

### 6.6 Task row

`n`, `title`, `type`, `implements[]`, `tcs[]`, `status` (`not-started`, `written`, `committed`, `verified`),
`found`, `total` (`null` for tasks with no TC ids).

### 6.7 `time_split`

| Field | Meaning |
|---|---|
| `wall_s`, `tools_s`, `compaction_s`, `between_sessions_s`, `other_s`, `suspended_s`, `compactions` | seconds, count |
| `tools_by_kind` | `e2e`, `unit`, `build`, `bash`, a tool's name, `background` |
| `model` | `null` or `source`, `requests`, `prefill_s`, `prefill_tokens`, `prefill_tok_s`, `decode_s`, `decode_tokens`, `decode_tok_s`, `cached_tokens`, `draft_acceptance`, `mean_accepted_len` |
| `accounting` | `version`, `ok`, `problems[]`, `abandoned_calls`, `interrupted_tools[{kind,seconds,ended_by,attempt?}]`, `interrupted_compactions`, `silent_alive_s` |
| `attempts`, `backfilled` | summed splits; filled later |

`time_split_covers: "last attempt"` on the story means an old restarted story could not be recomputed.

`ended_by` values: `the agent's next step`, `its session's end`, `the hang guard`, `a harness restart`,
`the next session's start`, `the window's end`.

### 6.8 `conversation`

`version`, `calls`, `tool_calls`, `thinking_visible`, `thinking_chars`, `thinking_median`,
`thinking_median_before`, `thinking_median_after`, `largest_thinking`, `text_chars`, `tool_arg_chars`,
`thinking_tokens`, `thinking_estimated_tokens`, `largest_thinking_estimated`, `context_start`, `context_end`,
`largest_context_jump`, `tools_by_name`, `tool_errors`, `longest_tool {seconds,name,gist}`, `signals[]`,
`subagent_calls`. `null` when no timed model call.

## 7. Scoring files

### `gate.json`

`steps` (object: `install`, each gate step, `browser_install`; each `{cmd, exit, seconds, tail, passed, failed}`
or `{exit: "missing"}`), `all_green`, `harness_fault`, or `error` (`no package.json`).

### `accept.json`

| Field | Meaning |
|---|---|
| `skipped` | pack has no suite |
| `build_exit`, `build_tail` | `build_tail` only when the build failed |
| `runner_exit`, `runner_tail` | tail only when no tests were read |
| `passed`, `total` | skipped tests excluded |
| `on_partial {passed,total}`, `by_story {"NN": {passed,total}}` | |
| `setup_fallbacks {tests, by_owner}` | |
| `harness_fault` | text or `null` |
| `tests[]` | `file`, `title`, `line`, `status`, `error`, `on_partial`, `setup_fallbacks`; after repeats `statuses` |
| `environment` | `node`, `npm`, `playwright`, `chromium`, `os`, `arch`, `workers`, `install_command` (re-score) |
| re-score only | `install {ok,command,fallback,error}`, `scorings`, `scores`, `flaky`, `flaky_passing`, `flaky_failing`, `passing_sampled`, `sample_seed` |

### `rescore.json`

`pack_version`, `suite_commit`, `harness_commit`, `host`, `held_out_workers`, `host_limits {cores, memory_gb,
free_gb}`, `finished_at`, `environment`, `passing_sample {fraction, min}`, `results[]`: `story`, `commit`,
`passed`, `total`, `fallbacks`, `scores`, `flaky`, `flaky_failing`, `flaky_passing`, `passing_sampled`,
`harness_fault`, `build_exit`, `environment`, `seconds`.

`rescore/<version>/` also holds `per-story.md`, `metrics.json`, `heldout-detail.json` and `stories/NN/`.

`set-aside.json`: `reason`, `at`.

### `finalize.json`

| Field | Meaning |
|---|---|
| `version`, `pack_ref`, `at` | suite version scored under |
| `code` | `repository` or `workspace.bundle`; older records `bundle` |
| `rescore` | `done`, `failed`, `flagged`; older records `skipped` |
| `reason`, `reason_kind` | [table](../components/scoring.md#outcomes). Older records say `no_bundle`. |
| `score` | `passed/total`, only when done |
| `guard` | `story`, `record`, `live`, `live_version`, `comparable`, `difference`, `threshold`, `failures`, `one_signature`, `live_same_signature`, `flagged` |
| `outside_workspace` | `ok`, `reached[]`, `unjudged[]`, `error` |
| `repair` | `repaired[]`, `left{}`, `accounting_version`, `harness_commit`, `at`, `error` |
| `needs_person`, `retries_exhausted`, `attempts`, `max_attempts`, `last_attempt_at`, `history[{at,rescore,reason_kind,reason}]` | retry state |
| `migrated {at,from,rescored_at,note}`, `built_under` | migration tool only |

## 8. All status and kind values

### 8.1 States

| Field | Values |
|---|---|
| story `status` | `pending`, `waiting` and `running` (progress only; `waiting` from the release after `harness-v2026.11.08.1`), `DONE`, `PARTIAL` |
| `ended_by` | `agent`, `operator`, `known-good base` |
| task `status` | `not-started`, `written`, `committed`, `verified` |
| claimed task | `todo`, `doing`, `done`, `blocked`, or the agent's own words |
| `run-status.state` | `started`, `finished`, `failed`, `stopped` |
| `finalize.rescore` | `done`, `failed`, `flagged` |
| `outside_workspace.ok` | `true`, `false`, `null` (not judged) |
| thermal | `nominal`, `moderate`, `heavy`, `trapping`, `sleeping`, `unknown`, `raw:N` (macOS); `nominal`, `throttled`, `unmonitored` (Linux) |
| `power_mode` | `automatic`, `low`, `high`, `unknown` (macOS); not recorded on Linux. A record without it was made by `harness-v2026.11.08.1` or earlier, whose `low_power` was true for every mode but Automatic |

### 8.2 `end_reason`

| Value | Meaning |
|---|---|
| `agent-finished` | verified DONE line at the first stop |
| `stop-message-then-finished` | verified DONE line after the message |
| `stop-message-exhausted` | stopped twice without one |
| `cap-time` | 4 h of agent time |
| `operator-skip` | `dbench skip-story` |
| `engine-fault-gave-up` | errors past 3 resumes, or no session |
| `stalled` | loop detector |
| `harness-fault` | the reply check failed |

### 8.3 `finalize.reason_kind`

`scored`, `flagged`, `scoring_spoiled`, `tool_missing`, `install_failed`, `rescore_failed`, `harness_failed`,
`out_of_time`, `build_fails_from_clean_clone`, `no_code`, `nothing_to_score`, `suite_tag_missing`,
`suite_not_in_tag`, `suite_not_in_git`, `suite_fetch_failed`, `suite_unavailable`, `suite_install_failed`.

## 9. Other records

### `progress.json`

`{updated_at, scope, stories[]}`. Rows: `{id, status: "pending"}`; the running row `{id, title, status:
"running", started_at, tasks, partial_base, agent_minutes, calls, output_tokens, compactions,
recent_activity[], last_commit_at, last_task_change_at}`; or a `processed` entry. Written atomically.

### `control/skip-story.json`

`{story, reason, by, at}`. `by` is the caller's address; it never reaches public records.

### `machine-unfit.json`

`at`, `story`, `reason`, `swap_start_gb`, `swap_max_gb`, `free_min_pct`.

### `interventions.md`

A header, then one line per event: `- <UTC> <text>`. `history.py` reads it.

### `agent-events.jsonl`

The client's own JSON lines, each object line prefixed with `"_rx": <epoch>`. The harness adds
`{"_rx", "type": "harness_attempt", "attempt", "harness_commit", "pack_version"}` and
`{"_rx", "type": "harness_tool_interrupted"}`. Lines that are not JSON stay as they arrived.

### `server.log`

Server output, appended. Each start begins `=== server start <epoch> ===` (`llama_log.start_marker`).

With `--record`, `drive.make_publishable` replaces the home path with `~` in every text file of the run except the
lake-only and local-only ones. This includes `server.log` and `requests.jsonl`, rewritten whole while they may
still be open for appending. Lines appended between the read and the write could be lost
**[possible defect, read from the code, not reproduced]**.

### `requests.jsonl`

`ts`, `story`, `status`, `stream`, `n_messages`, `prompt_chars`, `n_tools`, `max_tokens`, `ttft_s`, `total_s`,
`decode_s`, `decode_tok_s`, `chunks`, `content_chars`, `reasoning_chars`, `tool_call_deltas`, `finish_reason`,
`prompt_tokens`, `completion_tokens`, `cached_tokens`, `reasoning_tokens`, `usage_present`.

## 10. Outside the run folder

### Work folder `~/.w/<id>/`

| Path | Content | After `--release-work` |
|---|---|---|
| `workspace/` (`.git`, `spec/`, `PROGRESS.md`, app) | the agent's repository. Branch `main`; tags `story-NN`. | only `.git` (score not `done`: all but `node_modules`) |
| `agent-home/`, `tmp/`, `browsers/` | agent's home, temp, browser links | removed |
| `pi-agent/`, `pi-sessions/`, `claude-config/` | client state | removed |

### Bench home

| Path | Writer | Content |
|---|---|---|
| `work/<long name>` | `drive.link_work_dir` | link to `~/.w/<id>` |
| `egress/<id>.jsonl` | sandbox proxy | collected as `egress.jsonl` |
| `scoring/scoring-env.json` | `scoring_tools.remember` | `PATH`, `PLAYWRIGHT_HOST_PLATFORM_OVERRIDE`; mode 600 |
| `scoring/sweep.lock` | sweep | lock |
| `scoring/suites/<pack>/<tag>-<commit>/` | `tagsuite` | suite, `.suite-ready.json` |
| `agent-sandbox/<hash>/` | `sandbox.binary` | built sandbox |
| `keys/<name>.json` | `grading_package.py` | grading keys |
| `series.log`, `series.pid` | `run-series.sh` | background series (always under `~/.vidi-bench`) |

### Elsewhere

| Path | Content |
|---|---|
| `~/.w/_preflight/`, `~/.w/.preflight-passed/<tag>-<client>` | preflight probe and passes |
| `~/.local/share/<install-id>/install.env` | install manifest |
| `~/.dbench/claude-oauth-token` | Claude token |
| `~/.dbench/releases/<tag>/` | materialised releases (default dbench home) |
| `~/.mtplx/logs/request-log-<port>.jsonl` | MTPLX request log, shared by all runs on a port; not collected |
| `~/.cache/vidi-agent-ms-playwright` | agents' browsers |
