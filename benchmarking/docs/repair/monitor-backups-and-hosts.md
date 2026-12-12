# Repair: monitor, backups and hosts

Read from the source at commit `0c8a7c95c`. Entries marked **[unverified]** were worked out from the code and never
carried out. Placeholders are those of the [installation guide](../install/installation.md#placeholders).

Never run `git reset --hard` or `git clean` on a checkout: nodes and the collector host keep results and state in or
beside them.

On a Linux host, run user-unit commands over SSH with `export XDG_RUNTIME_DIR=/run/user/$(id -u)` first.

## Index

| Area | Entries |
|---|---|
| [Monitor](#monitor) | stale status; corrupt state; torn log line; `dbench_error`; `benchmarker_unreachable`; `lake_unreadable`; `git_fetch_failed`; floods; no notification; triage |
| [Backups](#backups) | pull stale; database or code copy fails; offsite stale; old restic |
| [Collector host](#collector-host) | collector will not start; permissions; machine added or removed; two collectors; API down; services after reboot; disk full; checkout stuck |
| [Upgrades and macOS services](#upgrades-and-macos-services) | rollout stops; node refuses jobs; old node; schema version; installer refusals |
| [Losses](#total-loss-of-the-collector-host) | collector host; storage; node; console |

## Monitor

### The status is stale or the detector does not run

**Symptom.** `detector_last_run_utc` in `ops/monitor-status.json` is older than two intervals (20 minutes).

**Checks.**

```bash
cat <repo>/ops/monitor-status.json
systemctl --user list-timers dbench-monitor.timer
journalctl --user -u dbench-monitor -n 40 --no-pager -o cat
loginctl show-user "$(id -un)" -p Linger --value            # expect yes
# macOS: launchctl print gui/$(id -u)/com.awesome-local-ai.monitor-detector
#        tail -40 <repo>/ops/monitor-state/com.awesome-local-ai.monitor-detector.err.log
```

**Cause.** Timer not enabled; linger off, so user timers stop at logout; or each tick ends in an error (see the next
two entries).

**Fix.** `systemctl --user enable --now dbench-monitor.timer`; `sudo loginctl enable-linger <user>`. Both change only
service configuration.

**Confirm.** `systemctl --user start dbench-monitor.service`, then the status time is new.

### Every tick fails with a JSON error on the state file

**Symptom.** The journal shows a Python traceback ending in `json.decoder.JSONDecodeError` from the line of `tick`
that loads `STATE`.

**Checks.**

```bash
python3 -I -c 'import json,sys; json.load(open(sys.argv[1]))' <repo>/ops/monitor-state/detector.json
df -h <repo>
```

**Cause.** `detector.json` was cut short (disk full, power loss). It is not written atomically.

**Fix.** Free disk space if needed, then move the file aside:

```bash
mv <repo>/ops/monitor-state/detector.json <repo>/ops/monitor-state/detector.json.bad
```

This makes the next tick a **baseline**: everything wrong right now, urgent items included, is recorded as already
seen and never reported. Run `dbench status` and `dbench nodes` yourself and read the benchmarker's `/api/faults`.

**Confirm.** The next tick logs one `baseline` line and rewrites the status.

### The tick fails after appending: a damaged log line

**Symptom.** A traceback from the `urgent_untriaged` count in `tick`; the status time stops moving but the log grows.
Triage fails too.

**Checks.**

```bash
python3 -I - <repo>/ops/monitor-log.jsonl <<'EOF'
import json, sys
for n, line in enumerate(open(sys.argv[1]), 1):
    try: json.loads(line)
    except ValueError: print(n, line[:100])
EOF
```

**Cause.** A partly written line.

**Fix.** With the timer stopped, replace each bad line by an empty record. This keeps line numbers, which
`triaged_through` depends on, and loses that one line.

```bash
systemctl --user stop dbench-monitor.timer
cp -p <repo>/ops/monitor-log.jsonl <repo>/ops/monitor-log.jsonl.before-fix
sed -i '<N>s/.*/{}/' <repo>/ops/monitor-log.jsonl          # GNU sed
systemctl --user start dbench-monitor.timer
```

**Confirm.** The check prints nothing and the status updates.

### `dbench_error`

**Symptom.** A log record of kind `dbench_error`; no machine detections.

**Checks.** Run what the unit runs, with the unit's `PATH`:

```bash
systemctl --user show dbench-monitor.service -p Environment
env PATH=<that PATH> dbench --json status | head -c 500
```

**Cause.** `dbench` not on the unit's `PATH`; `nodes.toml` missing or not parsing; the command took over 60 s.

**Fix.** Correct `Environment=PATH=` and `systemctl --user daemon-reload`, or repair `nodes.toml`
(see below).

**Confirm.** The next tick adds no new `dbench_error` (one per hour at most, so wait for the next hour or read the
journal).

### `benchmarker_unreachable` or `benchmarker_stale`

**Checks.**

```bash
curl -sS -m 20 http://127.0.0.1:7760/api/state | head -c 400
curl -sS -m 20 http://127.0.0.1:7760/api/faults | head -c 600
journalctl --user -u benchmarker -n 40 --no-pager -o cat
```

**Cause.** The service is down; it is bound to an address that excludes loopback (the monitor calls `127.0.0.1`
only); or its reads of the lake or of `dbench` fail (`benchmarker: the lake could not be read; keeping the last load:
...`).

**Fix.** `systemctl --user restart benchmarker`; or change `--bind`; or fix the lake mount or `PATH`.

**Confirm.** `/api/state` shows `"updating": true`.

### `lake_unreadable`

**Checks.**

```bash
<bench-lake> <state> records > /dev/null; echo $?
ls <state>/collected/ <state>/reference | head
findmnt <lake-mount>
```

**Cause.** Wrong `BENCH_LAKE` or `BENCH_LAKE_STATE` in the unit; the share not mounted; a folder or record the user
cannot read; a missing root (`mkdir -m 700 <state>/reference` on a new install with no reference run yet).

**Fix.** Correct the unit's variables; mount the share; for permissions see
[permissions](#permission-denied-in-the-lake).

**Confirm.** The command exits 0 and the next tick logs no new `lake_unreadable`.

### `git_fetch_failed`

**Checks.** `git -C <repo> remote -v` and `GIT_TERMINAL_PROMPT=0 git -C <repo> ls-remote origin main`.

**Cause.** No `origin` remote, network, or credentials.

**Fix.** `git -C <repo> remote add origin <url>`, or repair access. Neither changes files.

**Confirm.** No new record in the next hour.

### Many old failures arrive at once, or thousands of `fault_cleared`

| Seen | Cause | Action |
|---|---|---|
| Urgent `job_failed` for old jobs just after a node reconnects | known defect: job states are forgotten while a node is unreachable | check the job's date with `dbench status <node> <job>`; ignore if old. No fix without a code change |
| Large blocks of `fault_cleared` | the benchmarker's feed was short of faults, for example just after a restart **[unverified cause]** | do not read these as repairs; check `/api/faults` |
| A long-standing condition reported again | `seen` entries expire after 14 days | expected |

### No notification arrives

**Symptom.** Urgent records are in the log; nothing reached the owner.

**Checks.**

```bash
grep '"urgent": true' <repo>/ops/monitor-log.jsonl | tail -5
curl -sS -m 20 <alerts file URL> | head -c 400          # deployments with a publisher
journalctl --user -u dbench-monitor -n 40 --no-pager -o cat
```

| Finding | Cause | Fix |
|---|---|---|
| Linux, no publisher | `osascript` does not exist; the failure is ignored | add a delivery path ([step 13](../install/installation.md#step-13-notifications-from-a-linux-host)) |
| Publisher error in the journal | the unit cannot write the served folder (for example a group added after the user's service manager started) | give the service the group, or restart the user manager |
| File is fresh and correct | the console program is not running, or the desktop suppresses notifications | check the console's notification settings and focus modes |
| `generated_at` old | the monitor stopped | first entry |

A detection is never delivered twice by the monitor itself.

**Confirm.** One labelled test record, published from a copy of the log, reaches the screen.

### Triage

| Status text or output | Checks | Fix |
|---|---|---|
| `detecting only: triage has never run` or `has not run since` | is it scheduled? `systemctl --user list-timers`, or `launchctl list \| grep monitor-triage` | expected where triage is not installed. Otherwise schedule it |
| `triage stopped: Claude usage limit reached` | `ops/monitor-state/triage.json` | wait or raise the limit; nothing is lost |
| `detecting only: triage failed at ... (exit N: ...)` | `ops/monitor-state/triage-last-output.txt` | exit 127: `claude` not on `PATH`; 124: over 1500 s; sign in again if it says so |
| `another triage is running` | `pgrep -af triage.py` | wait; the lock frees when the process ends |
| `commit` field says `commit failed` or the push text shows an error | `git -C <repo> status`, `git -C <repo> log origin/main..` | resolve by hand. A local commit left unpushed also blocks a fast-forward checkout sync |

### Triage discarded its edit, and the detections are gone from its queue

**Symptom.** `triage.json` has `"commit": "privacy test failed; the edit was discarded: ..."`.

**Cause.** `triaged_through` advances before the privacy test (`triage.py`, `main`).

**Fix.** With no triage running, wind the counter back by the size of the last batch. This changes only
`triage.json`.

```bash
cd <repo> && python3 -I - <<'EOF'
import json, pathlib
d = pathlib.Path("ops/monitor-state")
t = json.loads((d / "triage.json").read_text())
n = sum(1 for l in (d / "pending.jsonl").read_text().splitlines() if l.strip())
t["triaged_through"] -= n
(d / "triage.json").write_text(json.dumps(t, indent=1) + "\n")
print("rewound", n)
EOF
```

Run it once only. Find why the privacy test failed (`bash tests/privacy-test.sh`) first.

**Confirm.** `untriaged` rises by that number at the next tick.

## Backups

The nightly pull and offsite jobs have no code in this repository, so unit names are placeholders. See
[backup and restore](../data/backup-and-restore.md).

### The host pull is stale or its reading is missing

**Checks** (on the storage host, read-only):

```bash
systemctl list-timers '<backup units>'
journalctl -u <pull unit> -n 80 --no-pager
ls -d <dated snapshots> | tail -3
ssh -o BatchMode=yes <user>@<collector-host> true
```

| Finding | Cause | Fix |
|---|---|---|
| cannot connect | host down, address or host key changed | restore access; after a rebuild remove the old host key and accept the new one deliberately |
| rsync permission denied on one folder | a root-only folder inside a pulled path | exclude it if it must not be copied; otherwise grant read access |
| rsync stopped at the delete limit | the source lost many files | **stop.** Find out why before raising the limit; earlier snapshots still hold the files |
| waiting for the lock | the offsite job is still running | let it finish |
| job succeeded but no metric | the metrics file is not written or not read | check the textfile folder and the exporter |

**Fix.** Run the job by hand after correcting the cause. It changes `current` on the backup share only.

**Confirm.** A new success time, a new snapshot.

### A database or the code bundle cannot be copied

**Checks.** On the collector host:

```bash
sqlite3 "file:<state>/insights/conversations.db?mode=ro" 'pragma quick_check'
git -C <state>/code.git fsck --connectivity-only
df -h <home>                       # the scratch copy is made there
```

**Cause.** No room for the scratch copy; a damaged database or repository.

**Fix.** Free room. For a damaged database, [restore or rebuild it](../data/backup-and-restore.md#databases). For a
damaged `code.git`, [restore it](../data/backup-and-restore.md#code-repository). Move the damaged one aside; do not
delete it.

**Confirm.** The next pull records the databases-and-code time.

### Offsite copy stale

**Checks.** `journalctl -u <offsite unit> -n 80 --no-pager`; is the disk listed (`lsblk`, `blkid`)?

| Finding | Fix |
|---|---|
| no disk attached | attach a prepared disk |
| unlock failed | check the key file; unlock by hand with the passphrase |
| a share is not a subvolume | it is not being backed up at all: recreate it as one |
| disk over the used limit | rotate to another disk; do not delete snapshots by hand without reading the retention settings |
| received copy missing or incomplete | run the job again; if it repeats, check the disk's health |

**Confirm.** The job reports every share verified and the offsite time is new. **No script or procedure for preparing
a disk is in this repository.**

### The retired restic backup

| Message | Cause | Fix |
|---|---|---|
| `wrong password or no key found` | wrong password file | use the saved copy; there is no other way in |
| `Is there a repository at the following location?` | wrong path, or host down | check the URL |
| stale lock | an interrupted run | `restic unlock` |
| `databases not staged: ...` | a database failed to copy or check | see the database entry |
| `backup_stale` from the monitor on a new host | an old `status.json` is being read | point `BENCH_BACKUP_STATUS` at a missing file |

## Collector host

### Collector will not start

**Symptom.** `systemctl status dbench-collector` shows `activating (auto-restart)` or failed, at an `ExecStartPre`
line or at start.

**Checks.**

```bash
journalctl -u dbench-collector -n 30 --no-pager
findmnt <lake-mount>; ls -ld <state> <state>/collected; ls <state>/collected/ | head
ip -4 addr show <private-interface>
grep -v token ~/.config/dbench/nodes.toml
```

| Failing step or line | Cause | Fix |
|---|---|---|
| `test -d` or `findmnt` | share not mounted | check the storage host and its export; `sudo mount <lake-mount>` |
| address check | private network not up | start it |
| mode check | see [permissions](#permission-denied-in-the-lake) | |
| `parse <path>` or `read <path>` | `nodes.toml` broken or unreadable | repair it |
| `--store, or [collect] store in nodes.toml: where the lake is` (or the same for `--db`, `--repo`) | `[collect]` missing | next but one entry |
| `schema version N, expected 3` | database from another build | [schema entry](#schema-version-mismatch) |

The unit retries by itself (`Restart=always`).

**Confirm.** Lines starting `dbench collect: pass` appear and `<state>/points/*.json` move.

A line `dbench collect: holding: ...` means the service runs but pulls nothing: the lake's disk is below the margin or
its free space cannot be read. Free room on the storage.

### Permission denied in the lake

**Symptom.** Collector errors writing or reading its own files; the storage share reports modes such as 777 or 000.

**Checks.** `stat -c '%a %U %n' <lake-mount>/lake` and the probe in
[installation step 7](../install/installation.md#step-7-storage-for-the-lake).

**Cause.** The storage added an access list that new files inherit, often after share permissions were changed in its
web interface.

**Fix.** Write down the old mode, then change the **top folder only**:

```bash
stat -c '%a %n' <lake-mount>/lake
chmod 700 <lake-mount>/lake
```

This changes who may enter the lake: other accounts lose access. Existing files that already carry a list are not
repaired by it; find them on the storage host.

**Confirm.** The probe shows 700 and 600; a pass runs.

### Collector fails after a machine was added or removed in the benchmarker

**Symptom.** At the next restart: `--store, or [collect] store in nodes.toml: where the lake is`. Before that, no
sign. `dbench submit` on this host also stops sending invalid runs.

**Checks.** `grep -c '^\[collect\]' ~/.config/dbench/nodes.toml` prints 0.

**Cause.** The benchmarker rewrote the file with node tables only (`machines.ts`, `renderNodes`).

**Fix.** Append the table again (values from
[step 8](../install/installation.md#step-8-state-folder-on-the-collector-host)); use the same paths as before, or the
collector starts a new lake. The change adds lines only.

```bash
cp -p ~/.config/dbench/nodes.toml ~/.config/dbench/nodes.toml.before-fix
cat >> ~/.config/dbench/nodes.toml <<'EOF'

[collect]
store = "<state>/collected"
db    = "<state>/insights/conversations.db"
repo  = "<state>/repo-unused"
api   = "<collector-address>:7761"
EOF
sudo systemctl restart dbench-collector
```

Until the code is changed, do not add or remove machines from the benchmarker page on the collector host.

**Confirm.** A pass line in the journal; `dbench nodes` lists the machines.

### Two collectors

**Symptom.** A collector process on more than one machine writing the same lake; or two on one host.

**Checks.** `pgrep -af 'dbench-collector|dbench collect'` on each candidate, including the console; on a Mac
`launchctl list | grep dbench-collect`.

**Cause.** Often `ops/dbench/install.sh` run on a Mac in a Linux-collector deployment.

**Fix.** Stop all but the intended one. On the Mac:
`launchctl disable gui/$(id -u)/com.awesome-local-ai.dbench-collect && launchctl bootout gui/$(id -u)/com.awesome-local-ai.dbench-collect`.
A collector writing a **different** local lake does no harm to the real one but keeps its own copy.

**Confirm.** One process. No repair procedure exists for files two writers touched: compare the affected run with the
node's copy; deleting the lake's copy of that run (after moving it aside) makes the next full look fetch it again, if
the node still has it **[unverified]**.

### Conversations missing while the collector looks healthy

**Checks.** `journalctl -u dbench-collector | grep 'conversation API' | tail -3`;
`curl -m 10 http://<collector-address>:7761/v1/conversations`.

**Cause.** The API could not bind (address not up at start, port taken). Collection carries on without it. Or the
benchmarker's `--conversations-url` differs from `[collect] api`.

**Fix.** `sudo systemctl restart dbench-collector`, or correct the URL.

**Confirm.** The request answers.

### Services are gone after a reboot or logout

**Checks.**

```bash
loginctl show-user <user> -p Linger --value
systemctl --user is-enabled benchmarker vidi-gallery dbench-monitor.timer
systemctl is-enabled dbench-collector
findmnt <lake-mount>
```

**Cause.** Linger off; a unit not enabled; the mount not there.

**Fix.** `sudo loginctl enable-linger <user>`; `enable --now` the unit. A restart of the live collector host has not
been rehearsed.

**Confirm.** All active, pages answer, a pass line.

### Local disk full on the collector host

**Symptom.** Write errors from the collector, ingest, gallery or monitor. The collector's free-space hold does not
cover this disk.

**Checks.** `df -h <state>`; `du -sh <state>/* ~/.cache/awesome-local-ai/vidi-gallery ~/.local/bin/*.before-*`.

**Fix.** Safe to remove: the gallery cache (stop the gallery first; it is rebuilt), old `.before-*` binaries (loses
that rollback), `<state>/insights/*.db.new` leftovers of a stopped rebuild (`REBUILD_SUFFIX`). **Never** delete `code.git`,
`annotations`, `keys`, `recording-secret` or `reference`. Then check for a damaged `detector.json` and run
`pragma integrity_check` on the databases.

**Confirm.** A pass, an ingest, a monitor tick.

### A checkout stops updating

**Checks.** `git -C <checkout> status --short | head`; `git -C <checkout> symbolic-ref --short HEAD`;
`git -C <checkout> log --oneline origin/main..HEAD`; the sync unit's journal.

**Cause.** Not on `main`; local commits (for example an unpushed triage commit); a local file the update would
overwrite.

**Fix.** Push the local commit, or move the file in the way aside (keep it), then `git merge --ff-only origin/main`.
If `<private-repo>/analysis/*.csv` is the file in the way, it holds the owner's verdicts: commit it.

**Confirm.** `git log -1` equals the remote.

## Upgrades and macOS services

### `rollout.sh` stops

| Message | Meaning and fix |
|---|---|
| `tools/dbench has uncommitted changes: commit them first, so the build is a commit` | commit |
| `<node>: not in \`dbench nodes\`, or not answering` | fix the node or the list |
| `<node> is this Mac: use ops/dbench/install.sh` | do **not** follow this on a Linux-collector deployment; upgrade that node by hand ([installation](../install/installation.md#nodes-opsdbenchrolloutsh)) |
| `<node>: skipped, job <id> is running: ...` | hold, wait, run again |
| `<node>: copying the binary failed; the node is held` | fix SSH or disk space; run again; then `dbench release <node>` (the script treats its earlier hold as someone else's) |
| `<node>: the swap on the node failed (the node is held): ...` | read the output; check `<bin>`, `<bin>.incoming` on the node |
| `<node>: not answering with build <id> after the restart; the node is held` | on the node: `systemctl --user status dbench`, its journal (macOS `~/.dbench/dbench.log`); roll back to `<bin>.before-<id>` |

After a failure, check `dbench nodes` for a hold left behind and release it once the node is healthy.

### Every job fails at once saying there is no release

**Symptom.** Job reason contains `cut one with \`dbench harness-release\``.

**Checks.** On the node: `git -C <repo> fetch --tags origin main` is allowed (it only fetches), then
`git -C <repo> tag -l 'harness-v*' --merged origin/main | tail -3`.

**Fix.** Cut a release ([step 3](../install/installation.md#step-3-a-harness-release)), or repair the node's access to
the remote.

**Confirm.** A new job shows a `harness` tag.

### `E-NODE-OLD`

**Symptom.** Pass line: `E-NODE-OLD: needs the new dbench (no /v1/runs)` or `... (no /v1/runs/scopes)`;
`E-CODE-ENDPOINT-MISSING` for code.

**Fix.** Upgrade that node. Nothing is lost while the node keeps its files; owed code is retried.

### Schema version mismatch

**Symptom.** `schema version <n>, expected 3`.

**Cause.** The database was written for another schema than this binary's.

**Fix.** Either put back the binary that matches, or rebuild with the new one
([upgrade, collector host](../install/installation.md#collector-host-no-script-here)). `--rebuild` replaces the
database; keep a copy.

### macOS installers refuse

| Message | Cause and fix |
|---|---|
| `install.sh: <path> is missing: build it first (see the header of this script)` for the gallery | the script looks in `tools/vidi-gallery/target/release`, but cargo builds to `tools/target/release`. Write the plist by hand from `--print` with the right path |
| the gallery runs old code after a rebuild | the same defect: a stale binary at the old path is being started |
| `install.sh: port <p> is held by pid <n>, which launchd did not start: ...` | stop the hand-started copy |
| `Bootstrap failed: 5: Input/output error` | launchd was still removing the old job; run again |
| `install.sh: a job is running on <node> (...)` (`ops/dbench`) | hold, wait, run again |
| `no node in \`dbench nodes\` has this machine's hostname` | this Mac is not in the list as a node |
| an agent runs but cannot find `dbench`, `git`, `bun`, `uv` or `gh` (`ops/monitor`, `ops/services`) | the installers' `not found on PATH` check never fires (`tool_dirs`): a missing tool adds `.` to the agent's `PATH` instead. Install the tool, check with `--print` that no `PATH` entry is `.`, and install again |

## Total loss of the collector host

**What survives:** the lake on the storage, the last nightly pull, the offsite disk, each node's own files until
cleared, the git remotes. **What can be lost:** decisions, verdicts, labels and judge keys made after the last pull;
the code of runs whose node cleared them after the last pull; anything not in the pull list (check it: node list, user
units, monitor history).

**This procedure has never been carried out [unverified].** Only the data check of step 4 was done, on 26 Nov.

```mermaid
flowchart TD
  A[1 keep the old host off] --> B[2 choose a backup copy]
  B --> C[3 install new host up to the state folder]
  C --> D[4 restore state and check it]
  D --> E[5 node list and links]
  E --> F[6 mark code owed, clear cursors]
  F --> G[7 one trial pass]
  G --> H[8 start services]
  H --> I[9 backups, alerts, checks]
```

1. **Keep the old host off the network.** If it returns, disable its collector before connecting it.
2. **Choose the newest backup copy** that holds `exports/dbench`. Prefer a dated snapshot, which cannot change under
   you.
3. **Install the new host:** [installation steps 1, 2 and 7](../install/installation.md), and step 8's folders. Do not
   start any service. If the address differs, you will change the benchmarker's URLs and the collector's `api`.
4. **Restore into a scratch folder, then place it.**

   ```bash
   mkdir -m 700 ~/restore
   ssh <storage-admin>@<storage> "cd <snapshot>/<collector-host> && tar -cf - exports/dbench \
       current/<state path> current/<private-repo path>" | tar -xf - -C ~/restore
   chmod -R u+rwX ~/restore
   rsync -a --exclude=/collected --exclude='/insights/*.db*' --exclude=/code.git \
       ~/restore/current/<state path>/ <state>/
   ln -s <lake-mount>/lake <state>/collected
   cp ~/restore/exports/dbench/{conversations.db,analytics.db} <state>/insights/
   git clone --mirror ~/restore/exports/dbench/code.bundle <state>/code.git
   chmod -R go-rwx <state>
   ```

   Check:

   ```bash
   sqlite3 <state>/insights/conversations.db 'pragma integrity_check'
   sqlite3 <state>/insights/analytics.db 'pragma integrity_check'
   git -C <state>/code.git fsck --connectivity-only
   bench-lake <state> annotations > /dev/null && echo decisions read
   ls <state>/keys <state>/recording-secret
   ```

   For the private repository, clone it from its remote and copy `analysis/story-reviews.csv` and
   `analysis/labels.csv` from the restored copy if they differ from the last commit. Look at the difference before
   overwriting. Delete `~/restore` at the end: it holds keys and held-out detail.

5. **Node list and links.** Recreate `~/.config/dbench/nodes.toml`: for each node,
   `ssh <node> cat .dbench/token` straight into the file (mode 600), then `[collect]`. Recreate the links of
   [step 8](../install/installation.md#step-8-state-folder-on-the-collector-host). Check with `dbench nodes`. The
   nodes need no change.
6. **Close the gap since the backup.** Write the pending-code markers
   ([code repository](../data/backup-and-restore.md#code-repository)), then `rm <state>/points/*.json` so the first
   pass is a full look.
7. **Trial one node:** `dbench-collector --scopes --once --api none --node <node>`. It writes to the real lake, only
   appending or replacing files from that node. Read the output.
8. **Start** the collector, benchmarker, gallery, checkout sync and monitor
   ([steps 9 to 14](../install/installation.md#step-9-the-collector)). The first collector pass ingests everything that
   changed since the database copy. Without the monitor's old state the first tick is a baseline: check `dbench status`
   yourself.
9. **Re-point** the nightly pull (address, SSH host key) and the alert rules to the new host. Run a pull and a restore
   check. Enter again any decisions and verdicts made after the backup.

**Confirm.** `points` moving on every reachable node; the benchmarker shows the expected runs and a conversation; the
gallery opens a build; `bench-lake <state> annotations` lists the decisions; a new nightly pull succeeds.

**If there is no usable backup:** install fresh, let the collector do a full look into the existing lake, run
`dbench ingest --rebuild` and `dbench analyse --rebuild`, then `dbench code-import --state <state>` for runs with old
bundles. Decisions, verdicts, labels, keys and any code held only in the lost `code.git` have **no repair procedure**.

## Loss of the storage host or the lake

**Symptom.** Mount fails; services stall on a hard mount; the collector fails its checks.

1. Stop the collector, gallery, benchmarker and monitor timer.
2. If the storage returns intact, remount and start them. Check a pass.
3. If the data is lost, follow [restoring the lake](../data/backup-and-restore.md#the-lake). The backup share is on the
   same host, so the offsite disk is the only other copy of both the lake and the collector host's backups.
4. With no offsite copy: point the collector at an empty folder, `rm <state>/points/*.json`, and start it. It fetches
   what nodes still hold. The rest has **no repair procedure**.

## Loss of a node

Reinstall it ([steps 4 or 5](../install/installation.md#step-4-a-linux-node)) **under the same node name**, put its new
token into every `nodes.toml`, and restart the collector. Its new `node-id` makes the collector refuse the old cursor
and take a full look. Files already in the lake stay. Runs and commits that had not reached the lake are lost. A job
that was running cannot be resumed without its work folder.

## Loss of the console

Nothing runs there. On a new machine: a browser, `dbench`, and a `nodes.toml` copied from the collector host without
`[collect]`. If the console is lost to someone else, replace each node's token (delete `~/.dbench/token`, restart the
node server between jobs) and the SSH access it held.
