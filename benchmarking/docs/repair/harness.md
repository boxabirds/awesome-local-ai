# Repair: harness, scoring and sandbox

Code described: checked-out `main`, commit `0c8a7c95c`. How things work:
[harness](../components/harness.md), [scoring](../components/scoring.md),
[sandbox](../components/agent-sandbox.md), [records](../data/run-records.md). None of these procedures was run
while writing this page; they are read from the code.

## 0. Before any repair

Placeholders:

| Name | Meaning |
|---|---|
| `<results>` | the node's checkout of this repository |
| `<harness>` | `benchmarks/spec-bench/harness` of the code that ran the job: the checkout, or `~/.dbench/releases/<tag>/benchmarks/spec-bench/harness` |
| `<run>` | the run folder, as an **absolute** path |
| `<work>` | the work folder: `cat <run>/work_dir.txt` |
| `<pack>` | for example `benchmarks/vidi` |

Rules:

- When `<harness>` is a release, set `SPEC_BENCH_RESULTS_ROOT=<results>` before running any tool in it.
- Check that nothing is running before you change a run folder: `dbench status <node>`, and
  `ps -axo pid,command | grep -E 'run\.sh|drive\.py|rescore\.py|finalize\.py' | grep -v grep`.
- Before editing a record, copy the run folder's records: `cp -R <run> <somewhere outside the repository>`.
  The copy contains held-out detail. Keep it private.
- Never `git add` a run folder. Never run `git reset --hard` or `git clean` in a bench checkout: run folders are
  untracked and would be destroyed.

**First look** (read-only):

```bash
dbench status <node> <job>
dbench logs <node> <job>
cat <run>/run-status.json <run>/finalize.json
tail -n 50 <run>/server.log
cat <run>/interventions.md
```

**Restarting a failed job.** Submitting the same job id with the same spec returns the existing job and starts
nothing (`job.rs` `submit_decision`). To continue the run, submit with a **new job id** and the **same
`--run-id`** and settings. The run resumes at its first unprocessed story. The new job takes the newest harness
release, which may differ from the one the run started on; `run-history.jsonl` and each story's `provenance`
record this.

---

## 1. The job does not start

### 1.1 `<install-id> is not installed (no .../install.env)`

- **Checks:** `ls ~/.local/share/<install-id>/install.env`
- **Cause:** the install is missing on this node, or the id is wrong.
- **Fix:** run the combination's installer, `./install-<combination with - for />.sh` in `<results>`. It
  installs system packages, the engine and the model, and overwrites that install's files. For a reference
  stack: `benchmarks/reference/install-stack.sh benchmarks/reference/<pack>/<stack>` (overwrites that
  `install.env` only).
- **Confirm:** the file exists; resubmit.

### 1.2 `the combination installed on this machine is not the one in this checkout:`

- **Checks:** the lines that follow name the two files.
  `diff ~/.local/share/<id>/profiles.tsv <results>/combinations/<c>/profiles.tsv`;
  `diff ~/.local/bin/local-ai-<backend>-server <results>/lib/runtime/server-<backend>.sh`
- **Cause:** `main` changed the profile or launcher after the last install, or the installed copy was edited.
- **Fix:** re-run the installer the message prints. It overwrites the installed copies; hand edits there are lost.
- **Confirm:** both `diff` commands print nothing.

### 1.3 `no harness release (...): cut one with dbench harness-release ...`

- **Checks:** `git -C <results> tag --list 'harness-v*' --merged origin/main | tail -3`
- **Cause:** no release tag reached the node, or the fetch failed (job log
  `fetching release tags FAILED`).
- **Fix:** restore the node's access to `origin`; or cut a release from a clean `main`
  (`dbench harness-release`, which pushes a tag). Starting the node with `--allow-unreleased` runs unchecked code.
- **Confirm:** job log `harness release harness-v... (made from the tag)`.

### 1.4 `a release tag must not move` / `not switching harness part-way through a run`

- **Checks:** `cat ~/.dbench/releases/<tag>/RELEASE.json`; `git -C <results> rev-parse '<tag>^{commit}'`
- **Cause:** the tag now names another commit, or the job's release directory is gone and the tag was changed.
- **Fix:** restore the tag on `origin` to the commit in the job record (needs the maintainer), or cancel the job
  and submit a new run id. For a wrong directory only: `chmod -R u+w ~/.dbench/releases/<tag>` then
  `rm -rf ~/.dbench/releases/<tag>`; check that no running job uses it first. It is rebuilt from the tag.
- **Confirm:** the job starts and logs the expected commit.

### 1.5 `this is harness release <tag>, which keeps no results of its own: set $SPEC_BENCH_RESULTS_ROOT ...`

- **Cause:** a release's tool was run by hand without the variable.
- **Fix:** `export SPEC_BENCH_RESULTS_ROOT=<results>` and run again. Changes nothing by itself.

### 1.6 `the agent's sandbox is not available; not starting the run`

- **Checks:** `python3 <harness>/sandbox.py identity` prints the reason (this builds the binary if it can);
  `cargo --version` (1.77 or newer); `ls ~/.vidi-bench/agent-sandbox/`
- **Causes:** `there is no cargo`; `building agent-sandbox failed:` (often no network to the crate registry);
  `AGENT_SANDBOX_BIN=...: no such file`; `tools/agent-sandbox` missing from the release.
- **Fix:** install or update Rust (`rustup update stable`); restore network; unset a wrong
  `AGENT_SANDBOX_BIN`. A damaged build: `rm -rf ~/.vidi-bench/agent-sandbox/<hash>` (forces a rebuild).
  Never use `SPEC_BENCH_SANDBOX=permissive` for a real run: `--record` refuses it.
- **Confirm:** `identity` prints `"mode": "enforced"`.

### 1.7 `bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted` (Linux)

- **Checks:** `bwrap --unshare-net --dev-bind / / true`;
  `cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns`
- **Cause:** AppArmor restricts unprivileged user namespaces.
- **Fix:** `sudo bash <harness>/allow-bwrap-userns.sh`. Writes `/etc/apparmor.d/bwrap` and loads it; restores the
  old profile if loading fails; refuses if another profile already attaches to bwrap.
- **Confirm:** the `bwrap` check exits 0.

### 1.8 `port <p> already serving; refusing to benchmark against an unknown server`

- **Checks:** `lsof -nP -iTCP:18010 -sTCP:LISTEN`; `ps -o pid,ppid,command -p <pid>`; `dbench status <node>`;
  `podman ps` for a containerised engine.
- **Cause:** a server left over from an earlier job, or another run.
- **Fix:** only when no run is active: `kill <pid>`, or `podman stop <name>`. This ends that server and any
  request in progress.
- **Confirm:** the `lsof` command prints nothing.

### 1.9 `server exited; see <run>/server.log`, or no `serving model:` within 900 s

- **Checks:** read the log after the last `=== server start` line; free memory; `<install-id>-server` by hand on
  another port (`PORT=<free> <install-id>-server`) while no run is active.
- **Cause:** the engine's own failure (memory, missing weights, wrong profile). A server that never becomes ready
  leaves the loop after 900 s and the following model-list read fails.
- **Fix:** per backend; this manual part has no engine procedure.
- **Confirm:** the job log shows `serving model: ...`.

### 1.10 `acceptance suite install failed`, `the held-out suite can't launch its browser`, `the agents' browser (...) can't launch`

- **Checks:** `<harness>/check-browser.sh <suite dir>` (prints Playwright's reason);
  `PLAYWRIGHT_BROWSERS_PATH=~/.cache/vidi-agent-ms-playwright <harness>/check-browser.sh <suite dir>`.
  Suite dir: `python3 <harness>/packdir.py --pack <pack> acceptance`.
- **Cause:** npm or browser download failed; missing system libraries (Linux); an Ubuntu newer than Playwright
  knows.
- **Fix:** `<harness>/setup-node.sh --pack <pack>` (see 1.13 for what it moves). Install the libraries it names.
- **Confirm:** `browser launches`.

### 1.11 `pack vidi has no held-out suite: acceptance will be reported n/a`

For a pack that has a suite, this is a fault. The run continues and scores nothing.

- **Checks:** `python3 <harness>/packdir.py --pack <pack> acceptance`; does the private pack checkout exist beside
  `<results>`?
- **Cause:** the private checkout is missing, or sits on a ref without the suite; or an environment variable
  points elsewhere (`SPEC_BENCH_PACK_DIR`).
- **Fix:** cancel the job (`dbench cancel <node> <job> --reason "..."`), run `setup-node.sh --pack <pack>`,
  submit under a new run id. Stories already recorded have `accept.skipped`; **there is no procedure that adds
  live scores to them**. The final build can be re-scored (section 4).
- **Confirm:** `packdir.py` prints a path with `tests/`.

### 1.12 `preflight failed; not starting the run`

| Line | Check and fix |
|---|---|
| `PREFLIGHT FAILED: the agents' browser is not installed: ...` | `setup-node.sh --pack <pack>` |
| `PREFLIGHT FAILED: Chromium did not load the page in the sandbox: ...` | run `prove-sandbox.sh`; check system libraries |
| `PREFLIGHT FAILED: the sandbox lets the agent through:` | **stop**. The output names the `OPEN` item. Do not run benchmarks on this node until fixed. |
| `PREFLIGHT FAILED (claude): Claude Code did not complete a session ...` | section 1.14 |
| `PREFLIGHT FAILED: exit N` / `ran past Ns` | read the output above: npm, vite or wrangler failed; usually network |

- **Checks (change nothing outside a probe folder):** `cd <harness> && uv run preflight.py --client <client>`
- **Note:** a pass is remembered per release and client. To force a new check:
  `rm ~/.w/.preflight-passed/<tag>-<client>`.
- **Confirm:** `preflight passed`.

### 1.13 Using `setup-node.sh`

It checks out the pack ref in the private pack checkout. Live scoring reads that working tree, so never run it
while a run is active on the node. It refuses nothing about that itself.

### 1.14 `no Claude token at <path>: run claude setup-token and save it there (mode 600)`

- **Checks:** `ls -l ~/.dbench/claude-oauth-token`; `echo "$CLAUDE_BENCH_TOKEN_FILE"`
- **Fix:** `<results>/benchmarks/reference/save-claude-token.sh` (replaces the token file). An expired token looks
  the same as a bad one at preflight: save a new one.
- **Confirm:** `cd <harness> && uv run preflight.py --client claude`.

### 1.15 `both <link> (a run from before) and <work> exist: which is the run's work must be decided by hand`

- **Checks:** `git -C <link>/workspace log --oneline | head`; the same for `<work>/workspace`; compare with the
  `commit` values in `metrics.json`.
- **Cause:** a run copied or half-moved between the old long work path and the short one.
- **Fix:** move (do not delete) the folder that does not hold the recorded commits:
  `mv <wrong folder> <wrong folder>.set-aside`.
- **Confirm:** the next start prints `work dir moved to ...` or continues.

---

## 2. A run is stuck

### 2.1 `MACHINE UNFIT: story N was stopped (...); still swap ... / free memory ...`

- **Checks:** `cat <run>/machine-unfit.json`; Linux `grep -E 'MemAvailable|SwapTotal|SwapFree' /proc/meminfo`;
  macOS `sysctl -n vm.swapusage`, `memory_pressure -Q`; `ps -axo pid,rss,command | sort -k2 -rn | head`;
  `conditions.memory_snapshot` is not recorded for the stopped story, so look at `stories/NN/conditions.jsonl`.
- **Cause:** a swap or memory guard stopped the story; the machine has not recovered. dbench retries every 300 s.
- **Fix:** end the process that holds the memory (check it is not part of an active run). Swap that stays high
  may need a reboot; dbench requeues the job after a restart. Removing `machine-unfit.json` skips the check: the
  story would run on a machine that is still short of memory.
- **Confirm:** job log `machine fit again (...): resuming`.

### 2.2 `waiting for AC power, no Low Power Mode, nominal thermals ...`, or `CONDITIONS UNFIT: ...`

- **Symptom:** the job log has the `waiting for ...` line and no request reaches the model server.
  `dbench status <node> <job>` shows the story as `waiting` with the reason under it. After the limit (1800 s) the
  run exits 1 with `CONDITIONS UNFIT: the run failed after waiting ...`; dbench restarts it, and on the same failure
  again the job is `failed` with that line in its reason.
- **Checks:** macOS `pmset -g batt`, `pmset -g` (the `powermode` line: 0 Automatic, 1 Low Power, 2 High Power; an
  older system prints `lowpowermode 0|1`); `python3 <results>/benchmarks/perf/thermal.py`; Linux
  `cat /sys/class/power_supply/*/online`, `cat /sys/firmware/acpi/platform_profile`.
- **Cause:** the line names it (`on battery`, `Low Power Mode is on`, `thermal state <value>`) and prints the
  reading. A thermal value of `unknown` never passes.
- **Fix:** plug in, turn Low Power Mode off, let the machine cool; then submit the run again under a new job id (it
  resumes at the story that was waiting).
- **Confirm:** `[story N] <title> — agent starting` is followed by requests in the server log.
- **`harness-v2026.11.08.1` and earlier:** the line reads `waiting for AC power, no Low Power Mode, nominal thermals:
  now {...}`, there is no time limit, the story shows as `pending`, and **High Power is read as Low Power**
  (`'low_power': True` with `powermode 2`). On those releases a Mac set to High Power waits for good: cancel the job,
  and either install a later release or set the Mac to Automatic for the run. Seen 12 December 2026: 4.5 hours, no
  request sent.

### 2.3 A story runs for hours with no commit

- **Checks:** `dbench status <node> <job>` (tasks, last commit, recent activity); `cat <run>/progress.json`;
  `tail -c 2000 <run>/stories/NN/agent-events.jsonl`; for a silent engine, `server.log`.
- **Cause:** the agent looping with varying calls, a very slow engine, or a hung command (the guard acts after
  600 s of silence).
- **Fix:** `dbench skip-story <node> <job> --story N --reason "..."`. The story is recorded PARTIAL and cannot be
  taken back. The harness ends it itself at 4 h of agent time.
- **Confirm:** `control/skip-story-N.applied.json`; the next story starts.

### 2.4 `dbench skip-story` answers 409

| Message | Meaning |
|---|---|
| `job <id> is not running (<state>)` | nothing to skip |
| `story N is not running; the current story is M` | use M |
| `story N is not running; no story is running right now` | between stories; wait |

### 2.5 Linux: the agent session restarts after `tool call silent 10 min — interrupted`

**[possible defect, read from the code, not reproduced]** The hang guard chooses processes by parentage and
spares those whose command line matches `drive.AGENT_PROC_MARKERS`. The Linux sandbox's first process is
`/run/init`, in a new session, and matches none. If it is chosen, killing its process group would end the agent
as well. Sign: an `agent error: ... — fork-resuming session` line right after the interruption. Check the job
log; there is no configuration that changes it.

---

## 3. A story or run fails

### 3.1 `[story N] agent made no model calls (exit X); see .../agent-events.jsonl. Not checkpointed.`

- **Checks:** `head -c 4000 <run>/stories/NN/agent-events.jsonl`; `curl -s localhost:18010/v1/models` during a
  run; `<bench home>/egress/<id>.jsonl` for refused hosts; client version in `run.json`.
- **Cause:** the client could not start or reach the model (config, sandbox, token, server).
- **Fix:** repair the cause, then submit again. The story is run again. If the log holds a session id, the next
  attempt continues that session.
- **Confirm:** the story reaches `agent done in ...`.

### 3.2 `the same failure twice with no progress: ...`

- **Cause:** two attempts ended with the same signature and no new recorded story; dbench stops restarting.
- **Fix:** read the signature, find its entry here, then restart as in section 0.

### 3.3 `MISSING RESOURCES: ... Story N's scores are void` or `SCORING INTERRUPTED: ...` (exit 3)

- **Checks:** `cat <run>/stories/NN/gate.json`; `harness_fault` in `<run>/stories/NN/accept-summary.json`; port:
  `lsof -nP -iTCP:18787 -sTCP:LISTEN`; browser: section 1.10.
- **Cause:** the machine could not run the tests. The story **is** recorded and counted as processed.
- **Fix:** repair the machine. To compute the void result again, while `<work>/workspace` is still at that
  story's commit (`git -C <work>/workspace rev-parse HEAD` equals `stories.N.commit`), for the **vidi pack
  only**: `cd <harness> && uv run gates.py accept <work>/workspace --done <1:DONE,...,N:DONE> --out <run>/stories/NN`
  (overwrites that story's `accept.json`, report and summary, and rebuilds the app in the workspace).
  **No procedure updates `metrics.json` from this**, and none re-scores another pack by this command.
  Then restart the run as in section 0; it continues with story N+1.
- **Confirm:** the new `accept.json` has `harness_fault: null`.

### 3.4 `HARNESS FAULT in <step> (...); the story is recorded without it`

- **Checks:** `harness_faults` in `metrics.json`; `interventions.md`.
- **Cause:** a bug in a bookkeeping step.
- **Fix:** for time split, attempts, conversation or provenance:
  `cd <harness> && uv run backfill_timing.py <run>` (rewrites `metrics.json` and `heldout-detail.json`;
  `--recompute` also redoes backfilled or stale ones). For `story commit` or `story tag`: check
  `git -C <work>/workspace log --oneline` and `git tag`; there is no repair command. A `reply check` fault leaves
  `end_reason` `harness-fault`; see 3.5.
- **Confirm:** the field is present and `time_split.accounting.ok` is true.

### 3.5 A story is PARTIAL although the agent said it was done

- **Checks:** the last reply in `agent-events.jsonl`; `end_reason`; `commit`.
- **Fix** (run stopped; only for `stop-message-exhausted` with a DONE line whose hash starts the recorded
  commit): `cd <harness> && uv run reread_finish.py <run> N` (rewrites the story to DONE and logs it).
- **Confirm:** `story N: re-read, now DONE`.

### 3.6 Re-running one story

**No repair procedure** within a run. Use a partial rerun (a new, diagnostic run).

---

## 4. No score of record

### 4.1 Read the state

```bash
cat <run>/finalize.json
cd <harness> && uv run finalize_pending.py --list      # changes nothing
ls <run>/rescore* ; cat <run>/rescore-spoiled/*/set-aside.json
```

**Retry by hand** (when the machine is idle):

```bash
cd <harness> && uv run finalize.py <run> --pack <pack>
```

It writes `finalize.json`, may update `metrics.json` (containment verdicts, repairs), creates
`rescore/<version>/` or moves a result to `rescore-spoiled/`. It does not change live scores. **Always give
`--pack`**: the default is vidi, and a run of another pack would be scored with the wrong suite.

### 4.2 By `reason_kind`

| `reason_kind` | Checks | Fix |
|---|---|---|
| `tool_missing` | `cat ~/.vidi-bench/scoring/scoring-env.json`; `command -v uv node npm npx` | install the tool; refresh the remembered PATH from a good shell: `python3 <harness>/scoring_tools.py remember`; retry |
| `suite_fetch_failed` | `git -C <private checkout> fetch --tags` access | restore access; retry |
| `suite_tag_missing` | `pack_ref` in `bench.json`; `git -C <private checkout> tag -l` | push the tag or correct `pack_ref`; retry |
| `suite_not_in_tag`, `suite_not_in_git` | the tag's tree | fix the pack repository or the checkout; retry |
| `suite_unavailable`, `suite_install_failed` | `reason`; disk space | remove a broken build `rm -rf ~/.vidi-bench/scoring/suites/<pack>/<tag>-*` (read-only files: `chmod -R u+w` first); retry |
| `install_failed` | `reason`; registry access | retry; if the lockfile itself is refused, it is the app's |
| `scoring_spoiled` | `set-aside.json`; ports from 18800 | free the port, repair the machine; retry |
| `rescore_failed`, `harness_failed` | job log; run `finalize.py` by hand and read the traceback | fix the cause; retry |
| `out_of_time` | | retry by hand (no time budget) |
| `flagged` | section 4.3 | |
| `build_fails_from_clean_clone` | `build_tail` in the set-aside `accept.json` | a result: the committed code does not build from a clean clone. Nothing to repair unless the scorer's machine is at fault; then retry by hand elsewhere on the same node. |
| `no_code` | `cat <run>/work_dir.txt`; `ls <work>/workspace/.git` | restore the repository from a copy of the node or put a bundle at `<run>/workspace.bundle` made from the lake's code. **No command in the harness does this.** |
| `nothing_to_score` | `metrics.json` has no `commit` | nothing to repair |

After 5 counted attempts `needs_person` is true; a hand run still tries.

### 4.3 `flagged`

- **Checks:** `guard` in `finalize.json`: `record`, `live`, `difference`, `one_signature`; the set-aside
  `stories/NN/accept.json` (private) against the live one.
- **Cause:** the re-score disagrees with the live score by more than 3 tests, ran a different number of tests, or
  all failures share one error.
- **Fix:** find which scoring is wrong (compare `environment` in both). Repair the machine and retry. **There is
  no flag that accepts a flagged result.**

### 4.4 The sweep never picks a run

| `--list` shows nothing, or the reason is | Fix |
|---|---|
| `not ended (run-status: none)` | the run had no `--record`; score by hand (4.1) |
| `not ended (run-status: started)` | the run is active, or died without its exit trap (power loss). Resume it, or score by hand |
| `ran under X, not the pack's Y` | by design. A hand run scores it under the current tag |
| `did not run on this machine (no work_dir.txt)` | score on the machine that ran it |

### 4.5 `finalize_pending: another harness run is active on this machine: ...`

Wait. `--even-if-busy` runs a re-score beside a benchmark and disturbs both.
`another sweep is running` means the lock `scoring/sweep.lock` is held by a live process; it is released when
that process ends. `the invalid-run list ... can't be read` : fix or omit `--invalid-from`.

### 4.6 Disk fills with work folders

- **Checks:** `du -sh ~/.w/*`; match each to a run through `ls -l ~/.vidi-bench/work`.
- **Fix:** for a finished and scored run:
  `cd <harness> && uv run finalize.py <run> --release-work`. Deletes everything in the work folder except
  `workspace/.git`. For a finished run that is not scored, it deletes only `node_modules` and `.npm`
  directories. It does nothing for a stopped or failed run, which resumes in its folder. Do not delete
  `workspace/.git` before the lake holds the run's code.
- Runs from before the give-back existed are not visited by the sweep again. Remove their installed packages
  by hand only for a finished run that the lake holds as complete (`collection.json` `complete: true`) and that
  no queued job names.

---

## 5. Partial reruns

| Message | Cause and fix |
|---|---|
| `--from-run needs --only N ... or --from-story N` | add one of them |
| `--from-run needs --from-code and --from-metrics` | submit with dbench, or give both files |
| `partial rerun: <file> is missing (the job's input from the lake)` | job inputs gone; submit a new job |
| `partial rerun: the reference run never processed story N` | choose a story it processed |
| `partial rerun: story N is the reference run's first; run it from empty instead` | |
| `partial rerun: npm ci failed in the base: ...` | the base's lockfile does not install; choose another reference |
| `reference run <r> has no code for story N-1 in the lake` | check the lake's code refs. For the vidi `canvas` scope and N = 7 this is a [defect](../components/harness.md#11-partial-reruns): story 6 does not exist. Workaround: build the bundle by hand and run `run.sh` with `--from-code` and `--from-metrics` (no tested command). |
| `reference run <r> ... over the job-input limit` | no way round in dbench |

## 6. Wrong or suspect results

### 6.1 `--epic` ran the wrong stories (vidi)

Check `scope` and `processed` in `metrics.json`. See [the defect](../data/packs-and-combinations.md#epics). Use
`--scope` or `--only`. Runs made this way need to be marked by the operator; the harness has no command.

### 6.2 Held-out files show in `git status`

- **Checks:** `git -C <results> status --porcelain --untracked-files=all -- combinations benchmarks/reference | grep -E 'accept\.json|accept-report|heldout-detail|summary-detail|screenshots|artifacts'`
- **Cause:** new run folders have no `.gitignore`.
- **Fix:** do not stage them. To hide them on this checkout only, add the names from
  `publicise.gitignore_lines()` to `<results>/.git/info/exclude`. If they were committed and pushed, the suite
  is exposed; removing it needs a history rewrite, for which this manual has no procedure.
- **Confirm:** the check prints nothing.

### 6.3 `its accounting check failed` / wrong time figures

`cd <harness> && uv run backfill_timing.py --recompute <run>` on the machine that has the full logs. Rewrites
`metrics.json`. Token counts: `uv run recount_tokens.py <run>` (add `--write` to apply).

### 6.4 `outside_workspace.ok` is false

- **Checks:** `cd <harness> && uv run logscan.py <run>` (read-only).
- **Meaning:** in a sandboxed run this should be impossible. Treat it as a sandbox fault: run
  `prove-sandbox.sh`, and have the operator mark the run invalid until explained.

## 7. Harness release problems

| Symptom | Check and fix |
|---|---|
| `HEAD is not origin/main (...)` | push or pull so `HEAD` equals `origin/main` |
| `uncommitted or untracked files under the checked paths` | commit them, or remove files you own. Run folders under `combinations/**/benchmarks` are outside the checked paths, but untracked files under `benchmarks/spec-bench/**` or `tools/**` are not |
| `not released: N of M checks failed` | re-run with `--log-dir <dir>` and read the check's log |
| a bad release reached nodes | revert on `main`, cut a new release. Deleting the tag on `origin` does not remove it from nodes |
| `HEAD moved while the checks ran` | run again |

## 8. Where there is no procedure

- Re-running one story inside a run.
- Updating `metrics.json` after re-scoring a voided live story.
- Accepting a flagged re-score.
- Restoring a run's code from the lake onto a node.
- Marking a run invalid from the harness (that is the operator's decision in the lake).
- Removing held-out detail from published history.
