# Repair: benchmarker, gallery and AI judge

Documented at commit `0c8a7c95c`. How things work:
[benchmarker](../components/benchmarker.md), [gallery](../components/gallery.md),
[judging](../components/judging.md), [data](../data/reviews-and-decisions.md).

None of these procedures was run against a live system. Messages and behaviour come from the code.

## 0. Before anything

### Placeholders

`<repo>` public checkout; `<private>` private checkout beside it; `<state>` state folder;
`<collector-host>` the host with the web pages; `<node>` a benchmark node; `<cache>` is
`~/.cache/awesome-local-ai/vidi-gallery`.

### Service commands

| Job | macOS (from `ops/services/install.sh`) | Linux systemd user unit (names used by the deployment of record **[unverified]**) |
|---|---|---|
| benchmarker status | `launchctl print gui/$(id -u)/com.awesome-local-ai.benchmarker` | `systemctl --user status benchmarker` |
| benchmarker log | `tail -n 50 <repo>/ops/service-state/com.awesome-local-ai.benchmarker.err.log` | `journalctl --user -u benchmarker -n 50 --no-pager` |
| benchmarker restart | `launchctl kickstart -k gui/$(id -u)/com.awesome-local-ai.benchmarker` | `systemctl --user restart benchmarker` |
| gallery status, log, restart | same with label `com.awesome-local-ai.gallery` | same with unit `vidi-gallery` |

Over a non-login shell, `systemctl --user` may need `XDG_RUNTIME_DIR=/run/user/$(id -u)`.

**What a restart destroys.** Benchmarker: only in-memory data, including each fault's `firstSeenAt`.
Gallery: every running build is stopped and the recording in progress is thrown away (it is made again
at the next start); preparation and recording states are rebuilt.

### Read-only first checks

```bash
curl -s http://127.0.0.1:7760/api/state  | python3 -I -c 'import json,sys; s=json.load(sys.stdin); print(len(s["rows"]), s["updating"], s["updatedAt"], s["buildId"])'
curl -s http://127.0.0.1:7760/api/faults | python3 -I -c 'import json,sys; [print(f["kind"], f["detail"]) for f in json.load(sys.stdin)["faults"] if f["kind"] in ("fetch_error","dbench_error","conversation_service_unreachable","machine_unreachable")]'
<bench-lake> <state> records | python3 -I -c 'import json,sys; d=json.load(sys.stdin); print(len(d["runs"]), d["missing_roots"], d["rejected"][:5])'
dbench status --json
lsof -nP -iTCP:7760 -sTCP:LISTEN ; lsof -nP -iTCP:7800 -sTCP:LISTEN
curl -s http://127.0.0.1:7800/api/review/started
```

Use the address the server was bound to if it is not loopback. Run `bench-lake` and `dbench` as the
service's user.

## Benchmarker

### B1. Red banner `Not updated since HH:MM UTC.` or `No data yet.`

- **Checks:** status and log commands above; `curl -sI http://127.0.0.1:7760/`.
- **Cause:** the browser's `/api/state` fetches failed for 20 s: server stopped, crashed, or the
  network between browser and server is down.
- **Fix:** restart the service. If it exits again, run it in a terminal with the same flags and read
  the error.
- **Confirm:** banner gone; header says `updated ...`.

### B2. Service will not start: port in use, or `bun` not found

- **Checks:** `lsof -nP -iTCP:7760 -sTCP:LISTEN`; service log. The macOS installer says
  `port 7760 is held by pid <n>, which launchd did not start`.
- **Cause:** a second copy started by hand; or a service `PATH` without the tools.
- **Fix:** stop the hand-started process (`kill <pid>`; check the pid with `ps -p <pid>` first), then
  restart. Re-run `ops/services/install.sh benchmarker` on macOS to refresh the `PATH`.
- **Confirm:** one listener; log line `benchmarker: http://...`.

### B3. The address returns `not found`, or a blank page

- **Checks:** `ls <dist>/index.html <dist>/build-id.txt`; the `--dist` in the service.
- **Cause:** the page was not built, `--dist` is wrong, or a build is in progress.
- **Fix:** `cd <repo>/tools/benchmarker && bun install && bun run build` (replaces `dist/`; copy it
  first if you may want it back). For a deployment that serves a copied folder, copy the new `dist`.
- **Confirm:** `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:7760/` prints 200.

### B4. Header `not updated since <time>` (page loads)

- **Checks:** `/api/faults` for `fetch_error` and `dbench_error`. Log line
  `benchmarker: the lake could not be read; keeping the last load: <why>`.
- **Cause and fix, by message:**

| Message contains | Cause | Fix |
|---|---|---|
| `bench-lake <path> failed (ENOENT)` | binary missing | `cargo build --release -p bench-lake` in `<repo>/tools`, or correct `--bench-lake`; restart if the flag changed |
| `the annotation log <path> cannot be read` | permissions or storage | restore read access for the service's user |
| `the annotation log <path> is malformed at line N` | damaged or hand-edited log | see B5 |
| a `bench-lake` timeout, no message | lake read over 120 s (slow storage) | check the storage mount |
| `dbench_error` mentioning `ENOENT` | `dbench` not on the service `PATH` | fix `PATH`, restart |
| `dbench_error` other | `dbench status --json` fails | run it by hand as that user; check `~/.config/dbench/nodes.toml` |

- **Confirm:** `updating` is true; header says `updated`.

### B5. Damaged annotation log

- **Checks (read only):** `<bench-lake> <state> annotations` prints the file and line;
  `sed -n '<N>p' <state>/annotations/log.jsonl`.
- **Cause:** a line that is not a valid event, or `seq` out of order (for example a hand edit, two
  logs joined, or a partial write).
- **Fix:** copy first: `cp -p <state>/annotations/log.jsonl <state>/annotations/log.jsonl.broken`.
  Then restore the log from backup. If there is no backup, repair only the named line so `seq` runs
  1, 2, 3 with no gap. **This can destroy decisions**: a removed or changed event changes which runs
  are hidden. No tool repairs the log.
- **Confirm:** `annotations --history` lists every event; the benchmarker and gallery show runs again.

### B6. No runs (or most missing), yet the header says `updated`

- **Checks:** the `records` command in section 0. `missing_roots` non-empty means the lake is not
  there. `ls -l <state>/collected`; check the network mount.
- **Cause:** `--lake` points at the wrong folder, the `collected` link dangles, or storage is not
  mounted. The server treats this as a successful empty read.
- **Fix:** mount the storage or correct `--lake`. Do not create an empty `collected` folder in its
  place: a collector would fill the local disk. No restart is needed for a mount; the next read is
  within about a minute.
- **Confirm:** `missing_roots` is `[]` and the run count is as expected.

### B7. One run is missing

- **Checks:** `<bench-lake> <state> annotations`; `<bench-lake> <state> copies <run id>`; does the
  preferred copy have `run.json`? Check the page filter (**Complete runs** hides unfinished runs) and
  the pack and version choice.
- **Cause:** an `invalid` or `archived` decision; a path that is not a run folder (see `rejected`); the
  preferred copy has no `run.json`.
- **Fix:** to withdraw a decision (writes one event; nothing is deleted):
  `<bench-lake> <state> annotate clear invalid <run id> --reason "<why>"`.
  For collection problems see the collector chapter.
- **Confirm:** the run appears within about a minute.

### B8. A running run reads `stopped, no longer running`

- **Checks:** `dbench status --json`: is the node's value a list, or `{"error": ...}`? `dbench nodes`.
- **Cause:** the node did not answer, so its jobs were dropped; or the job really ended without the
  record changing.
- **Fix:** restore the node's service or network (node chapter). Do **not** press anything that
  resubmits until you know the job is gone.
- **Confirm:** the run reads running again.

### B9. No Judge button

- **Checks:** `ls <state>/collected/<node>/<run id>/workspace.bundle`;
  `/api/state` fields `judgeReady`, `scores`.
- **Cause:** the code requires `workspace.bundle`, which is no longer collected (defect,
  [benchmarker 12](../components/benchmarker.md#12-judge-links)). For a run that has the bundle: not
  finished, a job still queued or running, or no re-score under the current suite.
- **Fix:** open the gallery directly:
  `http://<collector-host>:7800/review?setup=<combination>&run=<run id's last part>` (reference runs:
  `setup=reference/<stack>`). There is no fix without a code change. Do not create fake bundle files in
  the lake.
- **Confirm:** the review page shows `judging <build>`.

### B10. Judge link opens nothing, or the wrong host

- **Checks:** `/api/state` field `judgeUrl`; `lsof` on 7800.
- **Cause:** gallery down, or `--judge-url` is a loopback address while the browser is elsewhere.
- **Fix:** start the gallery (G1), or change `--judge-url` in the service and restart.

### B11. A finished run's score stays `pending`

- **Checks:** in the lake copy, `rescore/<suite>/rescore.json` and `finalize.json`; the `pack_ref` in
  the `bench.json` under `--repo`; fault kinds `not_scored`, `rescore_flagged`.
- **Cause:** no re-score under the current suite; its last result is for an earlier story or has
  `harness_fault`; the run's `state` is not `finished`; or `--repo` holds an old `bench.json`.
- **Fix:** update the `bench.json` the server reads, or have the run re-scored (harness chapter).
- **Confirm:** the score appears within about a minute.

### B12. Story squares or scope counts look wrong; suite shows `?`

- **Checks:** `bench.json` under `--repo`; `git -C <private> tag -l`; the `--private` flag.
- **Cause:** missing `pack_ref`, wrong `--private`, or the tag is not in that checkout.
- **Fix:** correct the flag, or bring the tag in (`git -C <private> fetch --tags`; adds tags only).
  Counts are cached per tag until restart only once found.

### B13. Add a machine fails

| Message | Cause | Fix |
|---|---|---|
| `Couldn't read <name>'s token over SSH...` | no non-interactive SSH from this host | paste the output of `cat ~/.dbench/token` from the node |
| `<name> didn't answer at <url>: the token was refused` | wrong token | read it again on the node |
| `... didn't answer at <url>: <error>` | wrong address, node service down, network | check `dbench serve` on the node |
| `"<name>" isn't a valid machine name...` | characters | letters, digits, `.`, `-`, `_` |

**Before pressing Add or Remove:** `cp -p ~/.config/dbench/nodes.toml ~/.config/dbench/nodes.toml.bak-$(date +%Y%m%dT%H%M%S)`.
Both rewrite the file and drop `[collect]`.

### B14. After Add or Remove machine, the collector fails or `dbench submit` loses the lake

- **Symptom:** collector: `--store, or [collect] store in nodes.toml: where the lake is` (at its next
  start). A partial rerun: `a partial rerun reads the reference run from the lake: set ...`. Ordinary
  submits succeed but send no invalid-run list, with no message.
- **Checks:** `grep -c '^\[collect\]' ~/.config/dbench/nodes.toml` prints 0. Do not print the file
  where others can see it: it holds tokens.
- **Cause:** the benchmarker rewrote the file.
- **Fix:** restore `[collect]` from a backup copy, or append (this changes only that file):

```toml
[collect]
store = "<state>/collected"
db    = "<state>/insights/conversations.db"
repo  = "<checkout the ingest may read>"
api   = "<address>:7761"
```

  Take the real values from a backup or the collector's setup; a wrong `store` makes the collector
  write elsewhere. Then restart the collector (collector chapter).
- **Confirm:** the collector starts and a pass completes; the `grep` prints 1.

### B15. Queue, Stop or Restart fails

| Reply | Cause | Fix |
|---|---|---|
| 403 `only the benchmarker page can change machines and jobs` | origin not accepted: server bound to loopback but reached through a proxy or another name, or a public-looking host name | reach it by an accepted address ([guard](../components/benchmarker.md#15-security-limits)); bind to the network only if you accept no login |
| `<field> "<value>" isn't valid...` | characters | rename |
| `... already exists with a different spec` | id reused | choose another run id |
| `no job <id> on <node>` | job list changed or node unreachable | `dbench status <node>` |
| ssh, token or connection text | node side | node chapter |

- **Confirm:** `dbench status <node>` shows the job.

### B16. Restart queued the whole pack

- **Cause:** Restart drops `stories`, `from_run`, `from_story`, `server_env`.
- **Checks:** `dbench status <node> <new id> --json`.
- **Fix:** `dbench cancel <node> <new id> --reason "<why>"` (loses the story in progress of that job
  only), then `dbench submit` by hand with a new id, the same run id and the original flags.
- **Warning:** if the wrong job already ran more stories under the same run id, the run record has
  changed. No procedure undoes that.

### B17. Conversation pages say `Not available.`

- **Checks:** `curl -s http://127.0.0.1:7761/v1/conversations | head -c 200` (use the
  `--conversations-url` value).
- **Cause:** the conversation API (collector) is down or at another address, or that story was never
  ingested.
- **Fix:** start the collector or correct the flag and restart the benchmarker.

### B18. Server stops or a request hangs after an odd address

- **Cause:** see the unhandled-error note in
  [benchmarker section 6](../components/benchmarker.md#6-http-routes) **[unverified]**.
- **Fix:** restart; check the log for `URIError` or `EISDIR`.

### B19. An MCP client cannot use the benchmarker's endpoint

- **Checks:** `curl -s http://<benchmarker-host>:7760/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"ping"}'`.
- **Cause:** 404 `not found`: the server predates the endpoint (13 Dec 2026); upgrade it. 403: the client sent an
  `Origin` that does not name the host it called. 405: the client used GET; it must POST. Connection refused from
  another machine: the server is bound to loopback (`--bind`).
- **Fix:** as the cause says. The tools answer from the same state as the page: if the page shows nothing new, neither
  do they (B1).

## Gallery

### G1. Nothing answers on 7800

- **Checks:** status, log, `lsof -nP -iTCP:7800 -sTCP:LISTEN`; the binary's `--help`.
- **Cause:** stopped; bound to loopback and reached from elsewhere; port in use; `--repo` path does not
  exist (a binary built elsewhere without `--repo`); old binary without `--bind`.
- **Fix:** rebuild with `cd <repo>/tools && cargo build --release -p vidi-gallery` (output
  `tools/target/release/vidi-gallery`), keep a copy of the old binary, point the service at the new
  one, restart. On macOS see the installer path defect
  ([gallery section 4](../components/gallery.md#4-build-install-upgrade-rollback)).
- **Confirm:** log shows `vidi-gallery: http://...`; `/review` returns 200.

### G2. `No runs found.` or `0 <family> builds`

- **Checks:** log for `the lake's decision log cannot be read`; the `records` command; the family in
  the start line; `git -C <private> describe --tags --abbrev=0`;
  `ls <private>/packs/vidi/scope/canvas.json`.
- **Cause:** unreadable log (B5); wrong `--lake` or no mount (B6); private checkout without a tag, so
  the family is empty; missing pack, so no stories.
- **Fix:** correct the cause, then restart (family and stories are read only at start).
- **Confirm:** start line shows a family such as `vidi-v2` and a non-zero count.

### G3. A run is not in the story review (`... isn't under review`)

- **Checks:** `curl -s http://127.0.0.1:7800/api/runs` and find the run: `in_progress`, `score.void`,
  `score.total`, `stories_finished`, `stories_in_scope`, `has_history`, `pack_version`.
- **Cause:** one of the reviewable conditions fails. The page's mention of `workspace.bundle` is stale:
  the code needs a story ref in `<state>/code.git`.
- **Fix:** for missing code see G4. A newly eligible run is added within about a minute. A void score
  needs a re-score. A different family cannot be reviewed beside this one.

### G4. `could not check out story N of <slug>: E-LAKE-NOT-COLLECTED (no such ref in the lake's code repository)`

- **Checks:** `git --git-dir <state>/code.git for-each-ref 'refs/runs/*/<run id>/story/*'`;
  `dbench code-story-refs --state <state>` (a dry run: prints ADD and MOVE lines).
- **Cause:** the lake has the code but not the story ref, or never received the code.
- **Fix:** `dbench code-story-refs --state <state> --apply` adds or **moves** refs in `code.git` to
  the commits the records name. Read the dry run first. Commits the lake does not hold cannot be
  restored this way; whether the node still has them is a collector question. Then restart the gallery.
- **Confirm:** Open works; the recording state leaves `failed`.

### G5. A build fails to prepare (`npm ci ... failed:` or `npm run build failed:`)

- **Checks:** the error on the review page; reproduce **only on a machine you accept running this
  code on**; the run's own `gate.json` shows whether it failed on the node too.
- **Cause:** the agent's code does not install or build here; no registry access; disk full.
- **Fix:** network or disk problems: fix and restart the gallery. A genuine build failure is a fact
  about the run: record a verdict on the build itself.

### G6. A build stays `preparing` or `running` for ever

- **Checks:** log for `panicked at`; `ps -ax | grep -E 'wrangler|npm'`.
- **Cause:** a task panicked while cutting a log tail (see
  [gallery section 13](../components/gallery.md#13-failure-handling-and-concurrency)), or `npm`
  hangs (installs and builds have no time limit).
- **Fix:** press **Stop** (runs page), else restart the gallery.

### G7. Other build errors

| Message | Cause | Fix |
|---|---|---|
| `40 builds are already running; stop some first` | all slots used | stop builds or restart |
| `wrangler dev didn't answer within 180s: ...` | app does not start, or port 7851+n busy | read `<cache>/<slug>/wrangler.log` |
| `the build's server stopped (...). Open restarts it.` | the server died or was killed | Open again; read the log |
| 502 `vidi-gallery: the build's server didn't answer` | same, before the watcher noticed | wait a few seconds, Open again |
| `Address already in use` in the state | port 7801+n held | `lsof -nP -iTCP:<port> -sTCP:LISTEN`; stop the holder |

After a crash or `kill -9`, `wrangler` processes can stay behind holding ports. Check each with
`ps -p <pid> -o command=` and its working directory
(`lsof -a -p <pid> -d cwd`) before `kill <pid>`; a benchmark on the same machine also runs wrangler.

### G8. Recordings fail

State text starts `failed:`.

| Message | Cause | Fix |
|---|---|---|
| `the held-out suite has no tests/story-NN.spec.ts` | pack and scope disagree | bring the private checkout to the right version |
| `playwright exited <status> without a report (see run.log)` | suite tools missing, browser missing, crash | read `<recordings>/<folder>/run.log`; in the suite folder `npm ci`, then `<repo>/benchmarks/spec-bench/harness/ensure-browser.sh <suite folder>` (both change only the suite folder and browser cache) |
| `the app never started: every test's connection was refused` | the build's server did not start | read `run.log`; often the build itself |
| `port(s) [19811] still in use after 30s` | another process holds 19811 or 19812 | `lsof -nP -iTCP:19811 -sTCP:LISTEN`; the log line `recording port ... is held by pid <n>, which isn't the gallery's; leaving it` names it |
| `its build could not be prepared` | G4 or G5 | fix that |

Failures are not retried until the gallery restarts. One hung Playwright run blocks the whole queue:
there is no time limit; restart the gallery.

- **Confirm:** `/api/review/paths/<story>/<key>` shows `"state":"done"`.

### G9. Force one recording to be made again

- **Checks:** compute the folder name
  ([data section 8](../data/reviews-and-decisions.md#8-recordings)); `ls` it.
- **Fix:** stop the gallery, then `mv <recordings>/<folder> <somewhere safe>`, start it. This
  replaces the evidence a saved verdict was given on; test titles that change lose their link to it.
- **Confirm:** state `queued`, then `done`.

### G10. Every recording is `queued` or gone after a move or restore

- **Checks:** `ls <private>/state/recordings | head`; is `<private>/state/recording-secret` the
  original (compare with the backup; do not print it)? `ls -l <private>/state` for links.
- **Cause:** the secret changed (new names), or the recordings folder or link is missing.
- **Fix:** **stop the gallery first** (it deletes a folder before re-recording into it, and makes a new
  secret if none). Restore the secret and the folder or link. If a link must replace a folder the
  gallery made, move that folder aside; do not delete one that holds files.
- **Confirm:** states read `done` right after start.
- If the secret is lost there is no procedure to reattach old recordings.

### G11. Tests listed with no video or trace

- **Checks:** `report.json` attachment paths; do the files exist under the same recording folder?
- **Cause:** files not copied, or the test was skipped (skipped tests are listed with nothing to show).
- **Fix:** copy the missing `artifacts/` into the same recording folder, or re-record (G9).

### G12. `details (trace viewer)` gives 404

- **Checks:** `ls <private>/packs/vidi/acceptance/node_modules/playwright-core/lib/vite/traceViewer`.
- **Cause:** suite packages not installed.
- **Fix:** `npm ci` in the suite folder.
- Over plain HTTP from another machine the trace viewer may be limited by the browser **[unverified]**.

### G13. `NOT SAVED: ...`, or verdicts have disappeared

- **Checks:** `ls -l <private>/analysis/`; free disk space;
  `python3 -I -c 'import sys; open(sys.argv[1], encoding="utf-8").read(); print("ok")' <private>/analysis/story-reviews.csv`;
  `wc -l` of the file against the backup.
- **Cause:** not writable or disk full (`NOT SAVED`); the file became unreadable or was not UTF-8, and
  the next save replaced it with one row; two saves collided; a git operation replaced it.
- **Fix:** stop the gallery. `cp -p` the current file aside. Restore from backup, then add back newer
  rows by hand, keeping the header and one row per (story, build, path). Restoring loses verdicts made
  after the backup unless you merge them. Start the gallery.
- **Confirm:** the review page shows the verdicts.

### G14. Reveal answers `give every path of every build a verdict on this story first`

Not a fault. A note alone does not count; `skip` does. A build with no recorded tests needs a verdict
on the build.

### G15. An invalid or archived run is still under review

Restart the gallery.

### G16. Disk full

- **Checks:** `du -sh <cache>/* <private>/state/recordings`.
- **Fix:** stop the gallery. `rm -rf <cache>` removes only the cache (checkouts, module stores, board
  data typed into opened builds); it is remade. Do not delete recordings unless you accept making them
  again.

### G17. Opened builds do not load from another machine

- **Checks:** was it started with `--bind 0.0.0.0`? Firewall on ports 7801 to 7840?
- **Fix:** add the flag (read [security limits](../components/gallery.md#12-security-limits) first),
  or forward ports 7800 to 7840 over SSH and use `http://127.0.0.1:7800/review`.

## Suspected misuse

If someone who should not have had access reached either server:

1. Stop both services.
2. Treat every node token as disclosed. Replace each node's token (node chapter; no procedure is
   described here) and restore `nodes.toml`, including `[collect]`.
3. Check `nodes.toml` for tables and addresses you did not add.
4. Check `dbench status` on every node for jobs you did not queue.

Neither server keeps an access log. Nodes log the address that submitted, moved or cancelled a job,
which for page actions is the benchmarker's host.

## AI judge

`judge.py` makes `state/judging/<name>/` before it reads the runs. So after **any** later failure the
folder exists and the same `--name` is refused: pick a new name, or remove that one folder (and its
key, if made) once you are sure it holds no results you need. Nothing resumes.

| Symptom | Checks | Cause | Fix |
|---|---|---|---|
| `<private>/.gitignore must ignore /state/ before anything is written there` | `git -C <private> check-ignore state/x; echo $?` | not ignored, or not a git checkout | add `/state/` to its ignore file |
| `<job> or <key> exists; choose a new name` | `ls` both | name used | new `--name`. Remove the old only if you no longer need its results and key |
| `exactly two --build entries` | | | pass two |
| `<label>: no run <id> in the lake at <state>` | `<bench-lake> <state> copies <id>` | wrong id or state | correct `--build` or `BENCH_LAKE_STATE` |
| `bench-lake ... could not run` or `failed (exit N)` | run it by hand | binary or log problem | build it, set `BENCH_LAKE`; B5 |
| `... is a scorer fault, not a result` | the named file | the final score is broken | re-score the run, then judge |
| `no stories/NN/accept.json, here or in the private repo's copy` | the run folder | held-out detail not collected | collector chapter |
| `the workspace snapshot is <a>, but the score was taken on <b>` or `the lake has no code for ...` | `workspace-git-log.txt`, `metrics.json`, G4 | record and code disagree | fix the lake's code; do not edit records |
| `codex not found on PATH` | `which codex node` | tools not on `PATH` | load the environment that has them |
| `agent-sandbox has to be built once ... no cargo` or `building agent-sandbox failed` | `cargo --version` | no sandbox | install Rust or set `AGENT_SANDBOX_BIN` |
| sandbox refuses to start on Linux | harness script `allow-bwrap-userns.sh` explains | user namespaces restricted | needs administrator rights; read the script first |
| `npm ci` stops the run | the message | registry unreachable, or the build's lock file is broken | the job folder and key now exist: use a new `--name` |
| `judge exited N; missing outputs: ...` | `run-N/out/stderr.txt`, `out/proxy.jsonl` | login expired, host not on the allow list, judge gave up | sign Codex in again (`codex login`), new `--name` |
| `no key at <path>` | `ls <private>/state/keys ~/.vidi-bench/keys` | wrong default for the flow | pass `--key` |
| judge results not on the gallery page | | `judge.py` writes under `state/`; the gallery reads `gradings/` | read `results/*/report.md` |
| `judge-setup.sh`: `... already exists; the judge's work may be in it` | `ls` | earlier extraction | move it aside |
| `judge-submit.sh`: `the judge hasn't written: ...` | the folder | outputs missing or empty | finish the judging |
| `judge-submit.sh`: push rejected | `git -C <private> log origin/main -1` | main moved during the script | run it again (the temporary worktree is removed) |

A copied login is left in each `run-N/box/codex-home/`. Remove with
`rm <private>/state/judging/<name>/run-*/box/codex-home/auth.json`.

## No procedure exists for

- Undoing a verdict or label overwrite without a backup.
- Reattaching recordings after the recording secret is lost.
- Un-blinding a package whose key is lost.
- Getting Judge links for runs without `workspace.bundle`, short of a code change.
- Repairing the annotation log automatically.
- Rolling back a benchmarker or gallery release: there is no release mechanism; rebuild older source.
