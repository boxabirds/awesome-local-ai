# Node repair guide

For `dbench serve`, the job lifecycle, node-facing commands and the upgrade scripts. Documented from `main` at commit
`0c8a7c95c`. These entries come from the code. None was rehearsed on a live node.

Background: [node](../components/node.md), [CLI](../components/dbench-cli.md),
[data](../data/node-control-data.md).

## Rules for any repair on a node

- Never run `git reset --hard`, `git clean` or `git stash -u` on a node's checkout. Run folders there can be the only copy
  of a run, and they are untracked.
- Do not delete run folders or work folders.
- Before restarting a server: `dbench hold <node> --reason "<why>"`, then wait until `dbench nodes` shows no job on it.
- A fix to a failed job is followed by a submit with a **new job id** and the **same run id**. The new job takes the
  newest harness release. If a release was cut since the run began, the run then mixes two harness versions. Check the
  tags first, and use a new run id if the mix is not acceptable.

## First checks

On the client:

```sh
dbench nodes
dbench status <node>
dbench status <node> <job>
dbench logs <node> <job> | tail -n 80
```

On a Linux node:

```sh
systemctl --user status dbench
journalctl --user -u dbench -n 100 --no-pager
```

On a macOS node:

```sh
launchctl print "gui/$(id -u)/com.awesome-local-ai.dbench" | head -n 40
tail -n 100 ~/.dbench/dbench.log
```

Both:

```sh
curl -s http://<node-address>:7717/v1/health
ls -la ~/.dbench ~/.dbench/jobs ~/.dbench/releases
ps -A -o pid,ppid,pgid,lstart,command | grep -E 'dbench|run\.sh|drive\.py|-server' | grep -v grep
df -h ~
```

Restart commands (these interrupt the API; the harness keeps running):

```sh
systemctl --user restart dbench                                           # Linux
launchctl kickstart -k "gui/$(id -u)/com.awesome-local-ai.dbench"         # macOS
```

## Connection and start-up

### Node shows `unreachable`

- **Symptom:** `dbench nodes` prints `unreachable` and a connect or timeout error.
- **Checks:** health `curl` from the client and on the node; service status and log; the `url` in `nodes.toml`; whether the
  node and its private network are up.
- **Cause:** server stopped; machine off; address changed; port blocked.
- **Fix:** start the service (`systemctl --user start dbench`, or `launchctl bootstrap "gui/$(id -u)" <plist>`). If the
  address changed, write the unit again with `dbench service-unit` (this overwrites the unit file; copy it first) and
  update `nodes.toml`.
- **Confirm:** `dbench nodes` shows `ok`.

### Service stops when nobody is logged in (Linux)

- **Symptom:** node unreachable after logout or reboot; fine after a login.
- **Checks:** `loginctl show-user "$USER" -p Linger`; `systemctl --user is-enabled dbench`.
- **Cause:** linger off, or unit not enabled.
- **Fix:** `sudo loginctl enable-linger "$USER"`; `systemctl --user enable dbench`.
- **Confirm:** `Linger=yes`; node reachable after a reboot.

### `401 Unauthorized: missing or wrong bearer token`

- **Checks:** on the node `cat ~/.dbench/token`; on the client look at the node's `token` line in `nodes.toml`, including
  the spelling of the key (a misspelt key is ignored).
- **Cause:** token changed or missing; or the client is talking to another node's address.
- **Fix:** copy the node's token into `nodes.toml`. If the token file was replaced after the server started, restart the
  server.
- **Confirm:** `dbench status <node>` lists jobs.

### Server will not start

| Log line | Check | Fix |
|---|---|---|
| `bind <addr>` | `ip -br addr` (Linux) or `ifconfig` (macOS); is another process on the port | Wait for the network interface (the service manager retries), stop the other process, or write the unit with the right address. |
| `<path> is empty` (token) | `ls -l ~/.dbench/token` | Move the empty file away. The server creates a new token. Update every client. |
| `repo <path>` | Does the checkout exist | Restore the path, or write the unit with the right `--repo`. |
| `create <path>` | Permissions and disk space | Correct them. |
| `HOME is not set` | Unit environment | Set `HOME` in the unit. |

- **Confirm:** `dbench listening on <addr>` in the log.

### `read <path>` or `parse <path>` from the client

- **Cause:** `nodes.toml` missing or not valid TOML.
- **Fix:** correct it ([format](../data/node-control-data.md#nodestoml)).
- **Confirm:** `dbench nodes` runs.

## Submit is refused

| Reply | Check | Fix |
|---|---|---|
| `<id> is not installed (<path> missing)` | `ls <share-dir>/*/install.env` on the node; `dbench nodes` installs line | Run the combination's installer on the node. |
| `<id> is installed as "x", not "y"` | `cat <path>/install.env` | Reinstall the wanted combination, or submit the installed one. |
| `no combination "x" in ...` or `... has no config.sh` | On the node: `ls <repo>/combinations/<x>` | Give the whole path; update the checkout with `git pull --ff-only`. |
| `... sets no INSTALL_ID` / `invalid INSTALL_ID` | The combination's `config.sh` | Fix it in the repository. |
| `no harness for pack <pack> in <repo>` | `ls <repo>/benchmarks/spec-bench/harness/run.sh` | Update the checkout; check `--repo`. |
| `job <id> exists with a different spec` | `dbench status <node> <id>` | Use a new job id. |
| `already exists with this spec (no change)` | The state printed | If final, nothing will run: use a new job id. |
| `422 ... job spec: unknown field` | `dbench nodes --json`, field `dbench_version` | The node is older than the client. Upgrade it ([upgrade](../components/node.md#upgrade)). |
| `invalid server_env value` / `server_env key ... is not allowed` | The value | See the allowed values. |
| `a partial rerun of R needs its inputs` | Who sent the body | Submit with `dbench submit` on a host with the lake. |
| `inputs go only with from_run` | | Remove `inputs`. |
| `over the job-input limit` | Size in the message | No setting changes the limit. No repair procedure. |
| `storing the job's inputs` (500) | `df -h` on the node | Free space; submit again. |

### `Error: the runs marked invalid in the lake`

- **Cause:** the client has a lake configured and its annotation log cannot be read.
- **Checks:** `echo "$BENCH_LAKE_STATE"`; the `[collect] store` line; `ls -l <state>/annotations`; is network storage
  mounted.
- **Fix:** restore the mount or the permissions. See [bench-lake.md](../components/bench-lake.md) for the annotation log.
- **Confirm:** the submit succeeds.

## A job does not start

- **Symptom:** a job stays `queued`.
- **Checks:** `dbench nodes --json`: read `hold`, `current_job`, `queue`. `dbench status <node>`. Last lines of the log of
  the current job.

| Finding | Cause | Action |
|---|---|---|
| `HELD by ...` | Hold in force | `dbench release <node>` when the reason no longer applies. |
| `current_job` is another job | One job at a time | Wait, `dbench move`, or cancel the other. |
| `current_job` is this job, state `queued` | Preparing: pull or release | Wait. Each git command is cut off at 120 s. |
| No current job, log ends `restarting in ...s` or `waiting ...s for it to recover` | Backoff. The runner starts nothing until it ends. | Wait. Cancelling does not shorten it. A server restart clears it. |
| None of these | Runner task not working **[unverified]** | Restart the service. Queue order is rebuilt. |

- **Confirm:** state becomes `running`.

### Hold that says `hold.json could not be read; release to clear it`

- **Cause:** the file is damaged. It counts as held.
- **Checks:** `cat ~/.dbench/hold.json`.
- **Fix:** `dbench release <node>` (deletes the file).
- **Confirm:** `dbench nodes` shows no hold.

### Queue order changed after a restart

- **Cause:** order is kept in memory only.
- **Fix:** `dbench move` again. For a planned restart, note `dbench nodes --json` `queue` first.
- **Confirm:** `queue` is as wanted.

## A job failed

Read `dbench status <node> <job>`: `state`, `history`, log tail.

### `failed: no harness release (...)`

- **Checks:** on the node `git -C <repo> tag --list 'harness-v*' --merged refs/remotes/origin/main`; log line
  `fetching release tags FAILED`.
- **Cause:** no release exists, or the node cannot fetch tags, or it runs with `--no-pull` and has not got them.
- **Fix:** cut one: `dbench harness-release` in a clean checkout of `main` (creates and pushes a tag). Or on the node
  `git -C <repo> fetch --tags origin` (changes only refs). Then submit a new job id.
- **Confirm:** log shows `harness release <tag> (<commit>)`.

### `release <tag> ...` cannot be materialised

| Message | Cause | Fix |
|---|---|---|
| `has no readable tools/dbench/checks.toml` | Wrong or old tag | Cut a newer release. |
| `doesn't say what the harness is` | No `harness` list | Cut a newer release. |
| `has no benchmarks/spec-bench/harness/run.sh` or `roots.py` | Release too old or paths wrong | Cut a newer release. |
| `<dir> is release X of commit C, not ...: a release tag must not move` | Tag was moved, or folder wrong | Find out why the tag moved. Only if no unfinished job uses the folder: `chmod -R u+w <dir> && rm -rf <dir>` (destroys that release folder; it is rebuilt from the tag). |
| `unpacking release`, `could not run tar`, `git ...: ...`, `timed out after 120s` | Disk, tools or git | Check `df -h`, `tar`, git access. |

A materialise failure fails the job; no older release is tried.

### Release folder is damaged

- **Symptom:** the harness fails with missing files under `releases/<tag>/`.
- **Checks:** `ls -R ~/.dbench/releases/<tag> | head`; compare with `git -C <repo> ls-tree -r <tag> -- benchmarks/spec-bench`.
- **Cause:** files lost while `RELEASE.json` remains; dbench trusts the manifest.
- **Fix:** hold the node; `chmod -R u+w ~/.dbench/releases/<tag> && rm -rf ~/.dbench/releases/<tag>` (destroys that folder
  only); confirm the tag still names the commit in the job's `harness` field; release; submit.
- **Confirm:** log shows `made from the tag` or `made again from the tag`.

### `this job started on harness release ... not switching harness part-way through a run`

- **Cause:** the folder is gone and the tag is gone or moved.
- **Checks:** `git -C <repo> rev-parse 'refs/tags/<tag>^{commit}'`.
- **Fix:** a failed job stays failed, so submit again. The safe choice is a **new run id**, as the message says. A new job
  id on the same run id takes the newest release and may mix harness versions inside one run.
- **Prevent:** if other unfinished jobs started on the same tag, hold the node and restore the tag before they restart:
  `git -C <repo> tag <tag> <commit>` when the tag is gone (adds a local tag), or `git -C <repo> tag -f <tag> <commit>`
  when it moved (overwrites the local tag). Whether a later tag fetch keeps the restored tag depends on the remote
  **[unverified]**: correct the tag on the remote too.
- **Confirm:** the next job's log shows `harness release <tag> (<commit>)`.

### `<path>/install.env missing`

The install was removed after submit. Reinstall, submit a new job id.

### `the partial rerun's input <file> is missing`

The files under `jobs/<id>.inputs/` are gone. Resubmitting the same id does not restore them. Submit a new job id from
the host with the lake.

### `spawn bash: ...`, `open log: ...`, `duplicate log handle`

Check that `bash` is on the unit's `PATH`, that `~/.dbench/jobs` is writable, disk space and the open-file limit. Submit
a new job id.

### `missing resources: <why>`

- **Cause:** the harness could not run a story's tests (for example no browser). The story's scores are void.
- **Fix:** fix what `<why>` names; re-score that story with the harness's `gates.py` (see [harness.md](../components/harness.md)); submit a
  new job id with the same run id. Whether the re-score command needs other steps is **[unverified]** here.
- **Confirm:** the job runs past that story.

### `the same failure twice with no progress: exit N: <line>`

- **Checks:** the whole last attempt in the log; match the line.

| Line | Cause | Fix |
|---|---|---|
| `port 18010 already serving; refusing to benchmark ...` | A server is still on the bench port | [Leftover model server](#leftover-model-server). |
| `server exited; see .../server.log` | Model server died at start | Read that `server.log`: memory, model files, backend. |
| `<id> is not installed` | Harness reads `~/.local/share` | Install there. A different `--share-dir` is not seen by `run.sh`. |
| `no <id>-server on PATH` | Launcher not on the unit's `PATH` | Add its folder with `--path-prepend`; write the unit again. |
| `the combination installed on this machine is not the one in this checkout` | Installer not re-run after a change | Re-run the installer the message names. |
| `preflight failed; not starting the run` | Agent toolchain or sandbox on this machine | Read the preflight lines above; run `setup-node.sh`. |
| `the agent's sandbox is not available` | Sandbox did not build or `bwrap` refused | Check `cargo`; on Ubuntu see `benchmarks/spec-bench/harness/allow-bwrap-userns.sh` (changes a system AppArmor profile). |
| `the held-out suite can't launch its browser` | Playwright browser | Run `setup-node.sh`; install the libraries it names. |
| a Python exception | Harness defect | Fix in the repository, release, submit a new job id. |

- **Confirm:** the new job reaches `agent starting`.

### `harness exited N on attempt M; all K restarts used`

Different failures each time, or progress between them. Read each attempt's end. Fix, then submit a new job id.

## A job loops on `machine unfit (exit 75)`

- **Checks:** log line `MACHINE UNFIT: ...`; `cat <run folder>/machine-unfit.json`; memory and swap (`free -h` on Linux;
  `memory_pressure` and `sysctl vm.swapusage` on macOS).
- **Cause:** swap has not returned to within 1 GB of the story's start, or free memory is below 30 %
  (`benchmarks/spec-bench/harness/machine_fit.py`). The wait has no limit.
- **Fix:** stop whatever holds memory (a leftover server, another user's work). A reboot clears swap. Last resort, after
  checking the machine yourself: move `machine-unfit.json` out of the run folder. This removes the guard for that restart.
- **Confirm:** `machine fit again (...)` in the log.

## Leftover model server

- **Symptom:** a GPU or port stays busy with no running job; `port ... already serving`.
- **Checks:** `dbench nodes` shows no current job; then
  `ps -A -o pid,ppid,pgid,lstart,command | grep -- '-server' | grep -v grep`; `ss -ltnp | grep 18010` (Linux) or
  `lsof -nP -iTCP:18010 -sTCP:LISTEN` (macOS). 18010 is the default `BENCH_PORT`.
- **Cause:** the harness died while no server was watching (crash, `SIGKILL`), or a child started and was orphaned between
  two process samples. Some machines also run a model server on purpose: check the start time and command first.
- **Fix:** `kill <pid>`, then `kill -9 <pid>` if it stays. This destroys that process and any work it is serving.
- **Confirm:** the port is free; submit.

## A cancel does not finish

- **Checks:** history shows `cancel requested`; is the group alive (`ps -A -o pid,pgid,command`, match the job's `pgid`).
- **Cause:** a process that cannot be killed (stuck in the kernel, often a GPU driver), or the cancel race (state
  `cancelled` while the harness still runs).
- **Fix:** for a live group with the job already `cancelled`: `kill -TERM -- -<pgid>` (destroys that harness; recorded
  stories stay). Make sure `<pgid>` is the job's. For unkillable processes, reboot the node.
- **Confirm:** the group is gone and the next job starts.

`409 job <id> already finished`: there is nothing to cancel.

## Skip-story problems

| Symptom | Cause and check | Action |
|---|---|---|
| `409 job <id> is not running` | State | Nothing to skip. |
| `409 ... the current story is M` | Wrong number | Use M if that is the story meant. |
| `409 ... no story is running right now` | Between stories, preparing, or dbench reads the wrong folder | `dbench status <node> <job>`: check `run dir`. |
| `409 job <id>: <path> not found` | `install.env` gone | Restore the install. |
| 202 but the story goes on | `ls <run folder>/control/` on the node | The harness polls every 5 s. If the file stays and the log shows nothing, compare `run dir:` in the job log with the folder dbench wrote to. |
| `skip-story-<N>.too-late.json` | The agent finished first | None. The story is `DONE`. |

## Reference-stack job shows no progress

- **Symptom:** a reference job runs, but `status` shows no stories, `skip-story` says no story is running, and the run is
  not collected.
- **Checks:** compare `run dir` in `dbench status` with the `run dir:` line in the job log.
- **Cause:** the stack is registered under one pack (`RUN_BASE`) and is running another. `run.sh` line 112 changes the
  folder; dbench does not.
- **Fix:** there is no command that fixes this. A code change is needed. Re-registering the stack with
  `benchmarks/reference/install-stack.sh` needs a `stack.env` under the other pack's folder, which does not exist for
  every pack. To end a story meanwhile, cancel the job and resubmit, or write the skip file by hand into the folder the
  log names, using [the schema](../data/node-control-data.md#skip-story-file) **[unverified]**.
- **Confirm:** the two paths agree.

## `git pull --ff-only: FAILED (running anyway)`

- **Symptom:** that log line; history note; `git pull FAILED` in status. The job still runs.
- **Impact:** a release job takes its harness from the tag, but packs and combination configuration come from this stale
  checkout. Judge whether the run's result is usable.
- **Checks:** `git -C <repo> status`; `git -C <repo> log --oneline origin/main..HEAD`; the detail text; network and
  credentials (`git -C <repo> fetch origin`, which changes only refs).
- **Cause:** local changes or untracked files in the way; local commits; no access; timeout.
- **Fix:** move the exact files git names to a folder outside the checkout (keep them), then
  `git -C <repo> pull --ff-only`. For local commits there is no scripted procedure: decide with the repository owner.
  Never reset or clean.
- **Confirm:** the pull succeeds and the next job logs `ok`.

## Restarts, reboots and job records

### Job ran again after a server restart

Expected: an adopted harness's exit code is unknown, so the job is requeued. It resumes at the first unfinished story.
Use hold before planned restarts.

### Two harnesses for one job

- **Checks:** `ps` for two `run.sh` with the same run id; two `dbench serve` processes; history for `requeued to resume`.
- **Cause:** two servers on one home, or recovery judged a live harness dead (boot time mismatch **[unverified]**), or the
  cancel race.
- **Fix:** hold the node; stop the extra server; stop the harness group that is not in the job record
  (`kill -TERM -- -<pgid>`, destroys that attempt). The run folder may hold mixed output: check it before using the run.
- **Confirm:** one server, one harness.

### A job vanished

- **Symptom:** `no job <id>`; the log has `dbench: skipping <path>: ...`.
- **Checks:** `python3 -I -m json.tool ~/.dbench/jobs/<id>.json`; compare binary versions after a rollback.
- **Cause:** damaged file (disk full, edit), or an older binary that does not know a spec field.
- **Fix:** do not submit the same id first: it overwrites the file. Copy the file aside. Hold the node, check no harness is
  still running for it, correct the JSON (or upgrade the binary), restart.
- **Confirm:** `dbench status <node> <id>` shows it.

### `dbench: saving job <id>: ...`

Disk full or permissions. The server keeps the new state in memory only. Free space **before** any restart. The next
change to that job saves it. Confirm by reading the job file.

### Node disk is full

- **Checks:** `du -sh ~/.dbench/* ~/.vidi-bench/* 2>/dev/null`.
- **Cause:** job logs are never removed; `dbench.log` is never rotated; work folders belong to the harness.
- **Fix:** truncating `dbench.log` loses server history only. Deleting `jobs/<id>.log` loses that job's log and events.
  dbench has no cleanup command. Work folders can hold a run's only code: see [collector.md](../components/collector.md) before removing any.
- **Confirm:** `df -h`.

## Client output

### `logs -f` repeats lines

A known defect: after a dropped connection the client restarts from where that connection began. Use
`dbench logs <node> <id> --from <byte>` to read from a known offset. After 5 drops the command exits; run it again.

### `status` times out

The node computes progress for every job it has. The client allows 30 s. Ask for one job:
`dbench status <node> <id>`. There is no supported way to delete old jobs; moving old `.json` and `.log` files out of
`jobs/` while the server is stopped removes them from the list (and from the change feed's job states).

### `progress  <file>: <error>` in status

The harness file could not be parsed or `install.env` could not be used. Read the named file on the node. The job is not
affected.

## Upgrade problems

### `rollout.sh`

| Message or exit | Meaning | Action |
|---|---|---|
| `not in dbench nodes, or not answering` | Name or node down | Fix the name or the node. |
| `tools/dbench has uncommitted changes` | Dirty tree | Commit them. |
| `is this Mac` | Wrong script | `ops/dbench/install.sh`. |
| exit 3, `skipped, job ... is running` | Busy node | Hold, wait, run again. |
| `copying the binary failed; the node is held` | ssh or scp | Fix access, run again, then `dbench release <node>` if it was held by the script. |
| `the swap on the node failed (the node is held)` | Remote step; output follows | Read it. Check the binary and `.incoming` on the node. |
| `not answering with build ... after the restart` | New binary will not run | Read the service log. [Roll back](../components/node.md#roll-back). |
| `no build for <os>/<arch>` | Unsupported kind | Build by hand. |

A rerun leaves a hold that is already there, so a node held by a failed rollout stays held after a later success. Release
it with `dbench release <node>`.

### `install.sh`

| Message | Action |
|---|---|
| `the build did not produce` | Fix the build. |
| `no node in dbench nodes has this machine's hostname` | The node server must be up and listed in `nodes.toml`. For a first install write the unit by hand. |
| `a job is running on <node>` | Hold, wait, run again, release. |
| `did not stop in time` / `is loaded but not running` | `launchctl print <target>`; read `~/.dbench/dbench.log` or `collect.log`. |

### Build for Linux fails

Check `zig version` and that `tools/rust-toolchain.toml`'s targets are installed. A link error about an unsupported
linker argument means rustc passed a new flag; `tools/dbench/build-linux.sh` filters only the ones it knows.

## `harness-release` problems

| Message | Action |
|---|---|
| `HEAD is not origin/main (A ahead, B behind)` | Push or pull first. |
| `uncommitted or untracked files under the checked paths` | Commit, ignore or move the listed files. |
| `N of M checks failed` | Read the named logs. Fix the cause; never lower a check to pass. |
| `missing: <file>` / `cannot run <program>` | Install the tool or dependency. |
| `skipped: ... SKIPPED ...` | Install what that test needs. |
| `HEAD moved while the checks ran` / `files ... changed while` | Run again on a quiet checkout. |
| `not released: the local tag was removed` | Push failed. Fix access, run again. |
| `... local tag <tag> could not be removed` | `git tag --delete <tag>` in that checkout (deletes the local tag only), then run again. |

## No repair procedure exists for

- restoring a deleted `jobs/<id>.json`;
- changing the spec of an existing job;
- pausing a running job (cancel and resubmit instead);
- keeping queue order across a restart;
- undoing a skip-story;
- a reference stack running a pack other than its registered one.
