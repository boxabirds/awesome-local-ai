# Scoring

Code described: checked-out `main`, commit `0c8a7c95c`. All file names below are in
`benchmarks/spec-bench/harness` unless a longer path is given. Words are defined in
[harness.md](harness.md#1-words-used-here).

Related: [run records](../data/run-records.md), [sequences](../architecture/seq-story-and-scoring.md),
[repair](../repair/harness.md).

## 1. Purpose and the two kinds of score

| Score | When | Where the app comes from | Stored in |
|---|---|---|---|
| **Gate** | after each story | the agent's workspace, its own scripts | `stories/NN/gate.json`, `metrics.json` `gate` |
| **Live held-out score** | after each story | the agent's workspace, built there | `stories/NN/accept.json`, `metrics.json` `accept` |
| **Score of record** | after the run | the final commit, cloned and installed from its lockfile | `rescore/<version>/`, `finalize.json` |

Live scores show the run's course. The score of record is the run's result (`EVALUATION-POLICY.md`, "The score
of record").

None of these runs inside the agent sandbox ([security](harness.md#16-security-boundaries)).

## 2. Components

```mermaid
flowchart LR
  drive["drive.py"] --> gates["gates.py"]
  final["finalize.py"] --> tag["tagsuite.py<br/>suite at the tag"]
  final --> rescore["rescore.py"]
  sweep["finalize_pending.py"] --> final
  rescore --> gates
  rescore --> tag
  final --> logscan["logscan.py"]
  final --> backfill["backfill_timing.py"]
  gates --> suite["held-out Playwright suite"]
  gates --> env["scoring_env.py"]
  final --> tools["scoring_tools.py<br/>PATH of run.sh"]
  gates --> held["heldout.py<br/>publicise.py"]
  tag --> private[("private pack<br/>git objects")]
```

## 3. The gate (`gates.gate`)

1. If the workspace has no `package.json`: result `{"steps": {}, "error": "no package.json"}`.
2. Install: `bun install` for a bun workspace (a `bun.lock` or `bun.lockb`, or `packageManager` starting
   `bun@`), else `npm ci` when `package-lock.json` exists, else `npm install`.
3. Run each step of the pack's `gate` list (default `build`, `typecheck`, `test:unit`, `test:component`,
   `test:integration`, `test:e2e`) as `<pm> run <step>`. A script that does not exist is `{"exit": "missing"}`.
4. `test:e2e` is run with `--project=chromium`. If Playwright says the project is not found, it is run without.
5. If Chromium is missing, run `npx playwright install chromium` once and run the step again. Still missing:
   `harness_fault` = `missing resources: the agent's e2e tests have no browser ...`.
6. `all_green` is true when every step's `exit` is `0` or `missing`.

Each step runs with `CI=1`, `PLAYWRIGHT_BROWSERS_PATH` = the agents' browser cache, and a limit of 1200 s
(`STEP_TIMEOUT_S`); a timeout gives `exit` `"timeout"`. The last 4000 characters of output are kept (`tail`).
`passed` and `failed` are read from Vitest or Playwright summary lines.

## 4. Live held-out scoring (`gates.accept`)

**Inputs:** the workspace, the queue of processed stories (including this one), an output folder, the suite
directory.

**Steps**

1. No suite: result with `skipped: true` (reported `n/a`, not 0 of 0).
2. `<pm> run build` in the workspace. There is no install here; the gate did it. A failed build keeps
   `build_tail` and scoring continues.
3. Test files: `tests/story-NN.spec.ts` for every processed story that has one.
4. Ports: kill our own leftovers on them (a listener whose command matches `wrangler`, `workerd` or
   `playwright`). If a port is still held, return at once with a `harness_fault`
   (`missing resources: scoring port ... held by another process`).
5. `npx playwright test <files>` in the suite directory, in its own process group, limit 3600 s
   (`ACCEPT_TIMEOUT_S`). If it was stopped from outside before writing a report, try once more
   (`ACCEPT_ATTEMPTS` = 2).
6. Kill the process groups recorded in `<out>/artifacts/servers.pids`.
7. Read `<out>/accept-report.json`; count.

If no processed story has a test file, the command has no file arguments, so Playwright would run the whole
suite **[unverified in practice; read from the code]**.

**Environment given to the suite**

| Variable | Value |
|---|---|
| `WORKSPACE` | the workspace path |
| `PROCESSED_STORIES` | `1:DONE,2:DONE,3:PARTIAL` |
| `ACCEPT_JSON` | `<out>/accept-report.json` |
| `ACCEPT_ARTIFACTS` | `<out>/artifacts` |
| `SHOT_DIR` | `<out>/screenshots` |
| `CI` | `1` |
| `ACCEPT_PORT`, `ACCEPT_WORKERS` | inherited. Default port 18787, 1 worker. |

Ports used: `ACCEPT_PORT + 2*slot` and `+1` for each worker (`scoring_ports`).

**Counting**

- Skipped tests are left out of `total`.
- A test's story is read from `story-NN` in its file name.
- A test with an `on-partial` annotation is also counted under `on_partial`.
- A `setup-fallback` annotation is counted in `setup_fallbacks` (`tests`, `by_owner`).

### Harness faults

A harness fault means the numbers say nothing about the app.

| Prefix | Cause (code) |
|---|---|
| `missing resources:` | no browser (`Executable doesn't exist`, `browser not installed`, `Host system is missing dependencies`); a port reported `still in use after N ms`; a scoring port held before the start |
| `scoring interrupted:` | suite timed out, was killed by a signal, or Playwright failed to start, with no report; in a re-score also a failed install or a build failure that the live scoring did not have |

In a live run a fault stops the run with exit 3 after the story is recorded. The console says
`MISSING RESOURCES:` or `SCORING INTERRUPTED:` followed by
`Story N's scores are void: fix it, re-score the story (gates.py), then re-run to continue with the next story.`

### `gates.py` by hand

```bash
uv run gates.py gate   <workspace> --out <dir>
uv run gates.py accept <workspace> --done 1:DONE,2:DONE,3:PARTIAL --out <dir>
```

Limits of this command, read from `gates.main`:

- It has no `--pack`. It always uses the **default pack's (vidi) suite** and the default gate steps.
- It writes `gate.json`, or `accept.json` with its summary. It does **not** update `metrics.json`.

## 5. Public and private (`publicise.py`, `heldout.py`)

| Private (held-out detail) | Public form beside it |
|---|---|
| `accept.json` | `accept-summary.json` |
| `accept-final.json` | `accept-final-summary.json` |
| `heldout-detail.json` | `metrics.json` (counts only) |
| `summary-detail.md` | `summary.md` (titles and errors removed) |
| `accept-report.json`, `artifacts/`, `screenshots/`, `scoring-N/`, `pre-suite-fix/`, `AUDIT.md`, `audit.jsonl`, `publish-refused.json` | none |

Summary fields kept (`SUMMARY_FIELDS`): `skipped`, `build_exit`, `runner_exit`, `passed`, `total`,
`on_partial`, `by_story`, `setup_fallbacks`, `harness_fault`, `install`, `scores`, and `flaky` as a number.

`heldout.save_metrics` writes the public `metrics.json` and the sidecar `heldout-detail.json`;
`heldout.load_metrics` joins them. Always edit through these two functions.

`heldout.find` looks in the run folder, then in `<private-pack-checkout>/runs/<run path>/` (older runs only).

Nothing here stops a `git add`. See [security](harness.md#16-security-boundaries).

`publicise.fingerprints` and `leaks` can find held-out test titles in a text. No step of the current harness
calls them as a publish gate.

## 6. The suite at the pack's tag (`tagsuite.py`)

When the pack has a `pack_ref` and a suite, a re-score takes the suite from git objects, never from the working
tree:

1. Find the checkout holding the suite. Find the commit of the tag; if absent, `git fetch --tags` once.
2. `git archive <commit>:<path>` into `<bench home>/scoring/suites/<pack>/<tag>-<12 hex>/acceptance/`, files made
   read-only.
3. `npm ci` (or `npm install` with no lockfile), then `npx playwright install chromium`.
4. Write `.suite-ready.json` (`tag`, `commit`, `pack`, `built_at`) and move the directory into place.

A pack with no `pack_ref` is scored from its working tree under what `pack-version.sh` reports.

| `SuiteError.kind` | Needs a person |
|---|---|
| `suite_tag_missing` | yes |
| `suite_not_in_tag` | yes |
| `suite_not_in_git` | yes |
| `suite_fetch_failed` | no |
| `suite_unavailable` | no |
| `suite_install_failed` | no |
| `tool_missing` | no |

## 7. The re-score (`rescore.py`)

```bash
uv run rescore.py <run> --code <repository or bundle> [--pack benchmarks/<name>] [--final]
                  [--only 1,2] [--jobs 1] [--workers auto|N]
```

| Flag | Default | Meaning |
|---|---|---|
| `--code` | required | The run's own repository (`<work>/workspace`) or a `workspace.bundle`. |
| `--pack` | `benchmarks/vidi` | **Always give it for another pack.** |
| `--final` | off | Only the last checkpoint. |
| `--only` | all | Story ids. |
| `--jobs` | 1 | Checkpoints in parallel. Parallel scoring changes results; official re-scores use 1. |
| `--workers` | `auto` | `min(cores // 2, free GiB // 1.5, 11)`, at least 1. |

Exit codes: 0 done; 4 no suite (`EXIT_NO_SUITE`); 143 stopped.

For each checkpoint (a processed story with a recorded commit):

1. `git clone --no-checkout` the code; `git worktree add --detach` at the commit.
2. Install: npm `npm ci --no-audit --no-fund`, then with `--legacy-peer-deps`; bun
   `bun install --frozen-lockfile`. No `package.json` or no lockfile means no install. Limit 900 s.
3. `gates.accept` (builds, then runs the suite) on port 18800.
4. A build failure that the live scoring did not have, or an install failure, is a harness fault.
5. Without a fault: rerun, twice, with no rebuild, every failed test and a sample of the passed tests
   (`max(5, 20 %)`, at most all; random seed = the commit). Each rerun test takes its majority result. A rerun
   that is itself spoiled makes the whole checkpoint a fault.
6. Write `rescore/<version>/stories/NN/accept.json` and its summary. Remove the worktree.

Then write `rescore/<version>/rescore.json` and `per-story.md`
([fields](../data/run-records.md#rescorejson)). The run's live scores are not changed.

## 8. Finalize (`finalize.py`)

```bash
uv run finalize.py <run> [--pack benchmarks/<name>]
uv run finalize.py <run> --release-work
```

`--pack` defaults to `benchmarks/vidi`. The command exits 0 whatever happens, except 143 on SIGTERM. Problems are
written to `finalize.json`.

### Steps (`finalize.finalize`)

1. **Code:** the run's repository at `<work_dir.txt>/workspace/.git`, else `<run>/workspace.bundle`, else
   `no_code`.
2. **Containment scan** (`logscan.scan_run`): per story `outside_workspace` in `metrics.json`, summary in
   `finalize.json`. A scan error is recorded; scoring goes on.
3. **Repair records** (`repair_records`): recompute any story with no time split, an older accounting version, a
   failed check or no conversation profile, from the full logs.
4. **Already scored?** `rescore/<version>/rescore.json` whose last result is the run's last story and commit:
   keep it. If it is for an earlier story or commit, set it aside.
5. **Re-score:** find `uv`, `node`, `npm`, `npx` on the remembered `PATH` then the caller's; build the suite;
   run `rescore.py --final`.
6. **Harness fault** in the result: set it aside under `rescore-spoiled/`.
7. **Guard** (below). Flagged: set aside.
8. Write `finalize.json`.

### The live-against-record guard (`guard`)

A re-score is flagged when:

- the live score is comparable (same suite version, or the live version unknown) and the passed counts differ by
  more than 3 (`DIVERGENCE_TESTS`), or the number of tests run differs; or
- every failure has one error signature (first line with URLs, quoted text and numbers masked), with at least 5
  failures over at least 2 stories, and the live scoring did not fail the same way; or
- the re-score left no test detail.

### Outcomes

| `rescore` | `reason_kind` | `needs_person` at once | Retried by the sweep |
|---|---|---|---|
| `done` | `scored` | no | no |
| `flagged` | `flagged` | no | yes |
| `failed` | `scoring_spoiled` | no | yes |
| `failed` | `tool_missing` | no | yes |
| `failed` | `install_failed` | no | yes |
| `failed` | `rescore_failed` | no | yes |
| `failed` | `harness_failed` | no | yes |
| `failed` | `out_of_time` (not counted as an attempt) | no | yes |
| `failed` | `suite_fetch_failed`, `suite_unavailable`, `suite_install_failed` | no | yes |
| `failed` | `build_fails_from_clean_clone` | yes | no |
| `failed` | `no_code` | yes | no |
| `failed` | `nothing_to_score` | yes | no |
| `failed` | `suite_tag_missing`, `suite_not_in_tag`, `suite_not_in_git` | yes | no |

After 5 counted attempts under one suite version (`MAX_ATTEMPTS`), a retryable failure sets
`needs_person` and `retries_exhausted`. The last 10 attempts are kept in `history`. A hand run of `finalize.py`
still tries a run that needs a person.

### Releasing the work folder (`release_work`)

Deletes everything in `<work>` except `workspace/.git`. Only when `run-status.json` says `finished`, the score is
`done`, and `work_dir.txt` names the harness's own work folder for that run. The agent's sessions, home,
dependencies and build output are lost; the event logs in the run folder stay.

A `finished` run whose score is not `done` (spoiled, flagged, a tool missing, waiting for a person) gives back only
its installed packages (`release_installed`): every `node_modules` and `.npm` directory in `<work>`, at any depth,
never inside `.git`, links not followed. The checked-out files stay for a person. A retry does not need them: it
re-scores from the run's repository in a clean clone of its own. A run that is `stopped` or `failed` keeps
everything, because it resumes there. The sweep calls `release_work` after each run it finalizes.

## 9. The sweep (`finalize_pending.py`)

```bash
uv run finalize_pending.py --list
uv run finalize_pending.py [--limit 3] [--budget-s 900] [--exclude <run>] [--root <dir>]
                           [--invalid-from <file>] [--even-if-busy]
```

It picks run folders under the results root where:

| Rule | Otherwise reported as |
|---|---|
| `run-status.json` `state` is `finished`, `failed` or `stopped` | `not ended (run-status: ...)` |
| not `invalid` in `run.json`, not in the invalid list | `marked invalid in run.json` / `... in the lake` |
| `work_dir.txt` exists | `did not run on this machine (no work_dir.txt)` |
| some story has a commit | `no story recorded any code` |
| no `done` score and not `needs_person` | `scored: ...` / `needs a person: ...` |
| `run.json` `pack_version` is of the pack's current tag | `ran under X, not the pack's Y` or `ran under an unrecorded suite version` |

It also repairs stale records of any run whose full logs are present and that this harness commit and accounting
version have not already tried.

Limits: most recently ended first; at most 3 runs; 900 s budget, a re-score only starts with 450 s left;
hard stop 60 s after the budget; one sweep at a time (`flock`); refuses while another `drive.py`, `rescore.py`,
`finalize.py` or `run.sh` process exists. It always exits 0. An unreadable `--invalid-from` file stops the sweep.

A run started without `--record` has no `run-status.json`, so the sweep never picks it.

## 10. Accounting (`accounting.py`, version 4)

The story window `[started, agent_finished]` is divided so that every second has one owner. On overlap the
earlier in this list wins:

`compaction` > `tool` > `prefill` > `decode` > `between_sessions`; the rest is `other`.

| Model time source | When |
|---|---|
| `llama-log` | the server log has llama-server requests in the window |
| `client-stream` | pi's events |
| `claude-stream` | Claude Code (no decode token count, no rates) |
| `opencode-stream` | OpenCode (all model time is decode; split only when gufo's log gives time to first token) |

Checks (`check`): no negative part; parts sum to the wall within 0.3 s; tool kinds sum to tool time; the agent's
own clock plus between-session and suspended time agrees with the wall within 1 % or 1 s.
`reconcile_silent_alive` moves an overlap that between-session time can cover into `other` and records
`silent_alive_s`. A change of the calculation requires a new `VERSION` (`test_accounting.py` holds a digest).

`export_goldens.py` writes the parsers' output to `tools/dbench/tests/golden/` for the Rust ingest tests.

## 11. Attempts (`attempts.py`)

An attempt is one harness process working on a story. On a restart the harness counts the earlier attempts from
the event log, writes a `harness_attempt` line, and at the end stores totals in `agent` with `restarted`,
`harness_attempts` and `attempts[]`. Time splits are computed per attempt and summed. Time the harness was down
belongs to no attempt.

## 12. Other derived records

| Module | Produces |
|---|---|
| `progress.py` | task status from workspace evidence: `not-started`, `written`, `committed`, `verified` |
| `progress_file.py` | what the agent claimed in `PROGRESS.md`: `todo`, `doing`, `done`, `blocked` |
| `conversation.py` (version 4) | `conversation` profile; signal `hung-command` for a tool call of 600 s or more |
| `provenance.py` | harness commit and pack version per story |
| `history.py`, `report.py` | `summary.md` |
| `logscan.py` | `outside_workspace` verdict, routes `heldout_suite`, `reference_build`, `other_run_workspace`, `repo_clone`, `repo_github`, `tmp_leftover` |

A task is `verified` only at story end, when it is committed and the gate step for its type exited 0
(`test:unit`, `test:ui-component` → `test:component`, `test:integration`, `test:e2e`).

## 13. Evaluation policy

`benchmarks/spec-bench/EVALUATION-POLICY.md` is the rule document. Where the code enforces a rule:

| Rule | Enforced by |
|---|---|
| 6 per-story reporting | `history.per_story` |
| 7 partial reruns labelled | `known_good` in `metrics.json`, `report.known_good_note` |
| 8 time-limited stories marked | `end_reason` `cap-time`. Whether every page shows the mark is **[unverified]**. |
| 9 setup fallbacks | counted from the suite's annotations (`gates._fallback_summary`) |
| 11 install from the lockfile | `rescore.install` |
| 12 a scoring failure is never a score | harness faults, `finalize.set_aside` |
| 13 divergence check | `finalize.guard` |
| 14 flakiness both ways | `rescore.repeat_targets`, `majority` |
| 15 environment recorded | `scoring_env.environment` |
| 16 five runs per stack | not enforced by the harness |
| 1 to 5, 10 | people, when a pack is written; not enforced |

## Constants

| Name | Value | File |
|---|---|---|
| `STEP_TIMEOUT_S` | 1200 s | `gates.py` |
| `ACCEPT_TIMEOUT_S` | 3600 s | `gates.py` |
| `ACCEPT_ATTEMPTS` | 2 | `gates.py` |
| `STOP_GRACE_S` | 3 s | `gates.py` |
| `DEFAULT_ACCEPT_PORT`, `PORTS_PER_SLOT` | 18787, 2 | `gates.py` |
| `BASE_PORT` | 18800 | `rescore.py` |
| `INSTALL_TIMEOUT_S` | 900 s | `rescore.py`, `tagsuite.py` |
| `SCORINGS_IF_ANY_FAIL` | 3 | `rescore.py` |
| `PASSING_SAMPLE_FRACTION`, `PASSING_SAMPLE_MIN` | 0.2, 5 | `rescore.py` |
| `CORES_PER_WORKER`, `GB_PER_WORKER`, `MAX_WORKERS` | 2, 1.5, 11 | `rescore.py` |
| `DIVERGENCE_TESTS` | 3 | `finalize.py` |
| `MIN_SIGNATURE_FAILURES`, `MIN_SIGNATURE_STORIES` | 5, 2 | `finalize.py` |
| `MAX_ATTEMPTS`, `HISTORY_KEPT` | 5, 10 | `finalize.py` |
| `TERM_GRACE_S` | 30 s | `finalize.py` |
| `SWEEP_MAX_RUNS`, `SWEEP_BUDGET_S`, `RESCORE_RESERVE_S`, `HARD_STOP_GRACE_S` | 3, 900 s, 450 s, 60 s | `finalize_pending.py` |
| `GIT_TIMEOUT_S` | 120 s | `tagsuite.py` |
| `VERSION_TIMEOUT_S` | 30 s | `scoring_env.py` |
| `TOLERANCE_S`, `AGENT_CLOCK_TOLERANCE`, `AGENT_CLOCK_SLACK_S`, `SUSPENSION_MIN_S` | 0.3 s, 0.01, 1 s, 1 s | `accounting.py` |

## Tests

The command is in [harness.md](harness.md#17-build-install-upgrade-tests). The scoring tests are
`test_gates.py`, `test_heldout_private_copy.py`, `test_publicise.py`, `test_publish_gate.py`,
`test_tagsuite.py`, `test_rescore.py`, `test_finalize.py`, `test_finalize_pending.py`, `test_scoring_env.py`,
`test_scoring_tools.py`, `test_accounting*.py`, `test_attempts.py`, `test_pipeline.py`.

## Documents that disagree with the code

| Document | Statement | Code |
|---|---|---|
| `TELEMETRY.md`, "Where it lands" | published means pushed to git after each story; the harness refuses commits holding test titles; detail is copied to the private repository | the harness commits, pushes and copies nothing (`test_no_publish.py`) |
| `TELEMETRY.md` | `record` field, `credentials_redacted` | `drive.py` writes no `record`; `credentials.py` only classifies token counts |
| `TELEMETRY.md` | `workspace.bundle` published; finalize bundles the workspace | no bundle is written; finalize reads one only for old runs |
| `TELEMETRY.md` | `agent-events.compact.jsonl.gz` is produced | the harness no longer writes it |
| `TELEMETRY.md` | `drive.sandboxed`, `drive.record_story` | no such functions in `drive.py` |
| `TELEMETRY.md`, `conversation` | null for Claude Code runs; only pi counted | `conversation.profile` reads pi, Claude Code and OpenCode |
| `TELEMETRY.md`, `time_split` | `source` is `llama-log` or `client-stream`; null for a cloud model | also `claude-stream`, `opencode-stream` |
| `EVALUATION-POLICY.md`, score of record | reproducible from `workspace.bundle`; the record's commit message gives the reason | new runs have the repository on the node and in the lake; nothing is committed |
| `gates._setup_fallbacks` text and the sentence `history.render_per_story` writes into `summary.md` | setup fallbacks are rule 8 | in the policy they are rule 9; rule 8 is the time cap |
| `finalize_pending.py` module text | it bundles the workspace | it does not |
| `publicise.py` module text | used before every commit; a run's `.gitignore` | no commit; `gitignore_lines` has no caller |
| `drive._not_committed` text | `RUN_GITIGNORE` | no such name exists |
