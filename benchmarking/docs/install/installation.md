# Installing and upgrading the suite

This guide installs the whole suite from nothing, then covers upgrades, rollback and moving the collector host.

Related chapters: [configuration](configuration.md) (every setting, port and secret), [monitor](../components/monitor.md),
[backup and restore](../data/backup-and-restore.md), [operations sequences](../architecture/seq-operations.md),
[repair: monitor, backups and hosts](../repair/monitor-backups-and-hosts.md).

Everything here was read from the source at commit `0c8a7c95c`. **This whole sequence has never been run end to end on
empty machines [unverified].** The live deployment grew in steps.

## Placeholders

| Placeholder | Meaning |
|---|---|
| `<node>` | a benchmark machine. The name used in `nodes.toml` must also work as an SSH host name (`ops/dbench/rollout.sh` uses it for `scp` and `ssh`) |
| `<node-address>` | the private-network address a node listens on |
| `<collector-host>` | the always-on Linux host that runs the collector, benchmarker, gallery and monitor |
| `<collector-address>` | its private-network address |
| `<storage>` | the machine that holds the lake and receives the backups |
| `<repo>` | a checkout of this repository |
| `<private-repo>` | a checkout of the private pack repository. The code expects it **beside** `<repo>`, under the fixed folder name in `PRIVATE_REPO` (`benchmarks/spec-bench/harness/packdir.py`) and `private_repo()` (`tools/vidi-gallery/src/main.rs`) |
| `<state>` | the lake's state folder on the collector host (the live install uses `~/dbench-state`) |
| `<lake-mount>` | where the storage share is mounted on the collector host |
| `<user>`, `<home>` | the account that runs the services, and its home folder as an absolute path |

## What has a script in this repository

| Step | Script here | Notes |
|---|---|---|
| Install a model combination on a node | `install.sh`, `install-*.sh` | |
| Register a reference stack | `benchmarks/reference/install-stack.sh`, `save-claude-token.sh` | |
| Check and prepare a node | `benchmarks/spec-bench/harness/setup-node.sh` | |
| Release the harness | `dbench harness-release` | |
| Cross-build `dbench` for Linux from a Mac | `tools/dbench/build-linux.sh` | builds `-p dbench` only |
| Add a **new** node's `dbench` and service | **none** | manual: step 4 |
| Upgrade existing nodes | `ops/dbench/rollout.sh` | runs on a Mac |
| macOS collector host (binaries and two LaunchAgents) | `ops/dbench/install.sh` | **macOS only. Do not run it on a Mac in a Linux-collector deployment: it starts a second collector** |
| macOS benchmarker and gallery agents | `ops/services/install.sh` | macOS only; see the defect under step 11 |
| macOS monitor agents | `ops/monitor/install.sh` | macOS only |
| Linux collector host: state folder, collector unit, benchmarker, gallery, monitor, checkout sync, judge, upgrades | **none** | the live deployment uses scripts kept outside this repository. Generic units are given below |
| Storage share, export and mount | **none** | |
| Notifications from a Linux collector host | **none** | |
| Nightly backup, alert rules | **none** (the retired `ops/backup` is the only backup code here) | |
| Move the collector host | **none** | |

## Dependencies between steps

```mermaid
flowchart TD
  S1[1 network and accounts] --> S2[2 build the programs]
  S1 --> S7[7 storage for the lake]
  S2 --> S4[4 and 5 nodes]
  S3[3 harness release] --> S4
  S4 --> S6[6 node list and clients]
  S2 --> S8[8 state folder on collector host]
  S6 --> S8
  S7 --> S8
  S8 --> S9[9 collector service]
  S9 --> S10[10 benchmarker]
  S9 --> S11[11 gallery]
  S10 --> S12[12 monitor]
  S12 --> S13[13 notifications]
  S9 --> S14[14 checkout sync]
  S9 --> S15[15 backups and alerts]
  S10 --> S16[16 console and end to end check]
  S11 --> S16
```

## Step 1. Network and accounts

1. Put every machine on one private network. The node API, the benchmarker and the gallery speak plain HTTP, and the
   benchmarker and gallery have **no login**. Never expose them to an untrusted network.
2. Give the collector host and the console (the operator's laptop) SSH access to every node.
3. Give every node and the collector host read access to the private pack repository. `setup-node.sh` clones it over SSH.
4. Install the base tools.

| Role | Tools needed (source) |
|---|---|
| Node | `git`, `uv`, `rsync`, `python3`, `curl`, `node` 20 or newer, `cargo` 1.77 or newer; Linux also `bwrap` 0.6.1 or newer; macOS `sandbox-exec`; any tool listed in the pack's `bench.json` `tools` (`setup-node.sh`, `MIN_NODE`, `MIN_BWRAP`, `MIN_CARGO`). `dbench serve` itself runs `bash`, `git`, `tar`, `ps` (`runner.rs`, `harness.rs`) |
| Build machine | `git`, `rustup` (the version is pinned in `tools/rust-toolchain.toml`), `bun` 1.2 or newer; to cross-build for Linux from a Mac, `zig` |
| Collector host | `git`, `bash`, `uv`, `python3` 3.11 or newer, `bun` 1.2 or newer, NFS client, `ssh`. For the gallery also `node`, `npm`, `npx`, `rsync`, `lsof`, `ps` (`builds.rs`, `record.rs`) |
| Console | a web browser; `dbench` and `ssh` if jobs are submitted from it |

**Check:** from the console, `ssh <node> true` succeeds for every node.

## Step 2. Build the programs

All Rust tools except `agent-sandbox` and `power-collector` are one workspace in `tools/` with one target folder,
`tools/target/`.

On the Linux collector host (native build):

```bash
git clone <repository-url> <repo>
cd <repo>/tools
cargo build --profile dist -p dbench -p bench-lake -p vidi-gallery
# produces tools/target/dist/{dbench,dbench-collector,bench-lake,vidi-gallery}
cd <repo>/tools/benchmarker
bun install
bun run build                       # produces tools/benchmarker/dist
```

Cross-builds from a Mac:

```bash
<repo>/tools/dbench/build-linux.sh x86_64      # tools/target/x86_64-unknown-linux-gnu/dist/{dbench,dbench-collector}
<repo>/tools/dbench/build-linux.sh aarch64     # tools/target/aarch64-unknown-linux-gnu/dist/
(cd <repo>/tools && cargo build --release -p dbench)   # macOS: tools/target/release/
```

`build-linux.sh` targets glibc `GLIBC` (default 2.35). It does not build `bench-lake` or `vidi-gallery`; there is no
script in this repository that cross-builds them.

The version string is `<crate version>+<short commit>[-dirty]` (`tools/dbench/build.rs`). The dirty mark looks only at
`tools/dbench`, so an uncommitted change in `tools/bench-lake` is not shown. Build from a clean checkout.

**Check:** `<built path>/dbench --version` prints the commit you meant to build.

## Step 3. A harness release

A node runs the harness of the newest `harness-v<YYYY.MM.DD>.<n>` tag on `origin/main`, not the files in its checkout
(`tools/dbench/src/harness.rs`). With no such tag every job fails, unless the node runs with `--allow-unreleased`
(development only).

If the repository already has tags (`git tag -l 'harness-v*'`), skip this step. Otherwise, in a clean checkout of
`main` that equals `origin/main`, with push rights:

```bash
dbench harness-release --check-only      # runs every check in tools/dbench/checks.toml, tags nothing
dbench harness-release                   # tags and pushes
```

The checks need `uv`, `node`, `npm`, `npx`, `cargo`, `bun` with `tools/benchmarker` installed, Playwright's Chromium,
and on Linux `bwrap`.

**Check:** `git ls-remote --tags origin 'harness-v*'` lists the tag.

## Step 4. A Linux node

1. Clone the public repository. The checkout must stay on `main` with `origin` set: before each job the node runs
   `git pull --ff-only` and fetches tags (`runner.rs`, `git_pull`; `harness.rs`, `fetch`).

   ```bash
   mkdir -p -m 700 ~/.dbench
   git clone <repository-url> ~/.dbench/repo
   ```

2. Install what the node will benchmark: a combination (`~/.dbench/repo/install.sh --list`, then the combination's
   installer), or a reference stack:

   ```bash
   ~/.dbench/repo/benchmarks/reference/install-stack.sh benchmarks/reference/vidi/<stack>
   ~/.dbench/repo/benchmarks/reference/save-claude-token.sh      # Claude stacks only
   ```

   The result is `~/.local/share/<install-id>/install.env`. A node lists the installs it finds there (`node.rs`,
   `installed_combinations`).

3. Prepare and prove the node. This clones the private pack beside the checkout, checks out the pack's `pack_ref`
   tag, installs the held-out suite and its Chromium, and runs the sandbox preflight. It installs nothing system-wide.
   On Ubuntu 24.04 and newer it may ask to run `allow-bwrap-userns.sh` with sudo.

   ```bash
   ~/.dbench/repo/benchmarks/spec-bench/harness/setup-node.sh --pack benchmarks/vidi [--stack benchmarks/reference/vidi/<stack>]
   ```

   **Check:** the last line is `ready`. Otherwise it prints `not ready: N problem(s) above`.

4. Put the `dbench` binary where the upgrade script expects it (`rollout.sh`, `LINUX_BIN`):
   `~/.dbench/tools/bin/dbench`, mode 755. The README's `~/.local/bin/dbench` example does not match the upgrade script.

5. Write the user service and start it. `service-unit` records the **current shell's `PATH`** after the
   `--path-prepend` folders, so run it from a shell with a clean path. Under WSL remove the Windows `/mnt/...` folders
   from `PATH` first. If `node` in `~/.local/bin` is only a link, prepend the folder that really holds it.

   ```bash
   mkdir -p ~/.config/systemd/user
   ~/.dbench/tools/bin/dbench service-unit --kind systemd \
     --bind <node-address>:7717 --repo ~/.dbench/repo \
     --path-prepend ~/.dbench/tools/bin --path-prepend ~/.local/bin \
     --max-restarts 3 > ~/.config/systemd/user/dbench.service
   systemctl --user daemon-reload
   systemctl --user enable --now dbench
   sudo loginctl enable-linger <user>
   ```

   The generated unit has this shape (`tools/dbench/src/service_unit.rs`, `systemd`):

   ```ini
   [Unit]
   Description=dbench benchmark node server
   Wants=network-online.target
   After=network-online.target

   [Service]
   ExecStart=<home>/.dbench/tools/bin/dbench serve --bind <node-address>:7717 --repo <home>/.dbench/repo --home <home>/.dbench --share-dir <home>/.local/share ...
   Environment="PATH=..."
   Restart=always
   RestartSec=5
   KillMode=process

   [Install]
   WantedBy=default.target
   ```

   `KillMode=process` matters: restarting `dbench` must not kill a running harness.

**Check:** `curl -fsS http://<node-address>:7717/v1/health` returns `{"ok":true,"version":...}`, and
`~/.dbench/token` exists with mode 600. The server creates the token on first start (`server.rs`,
`load_or_create_token`).

## Step 5. A macOS node

Steps 1 to 3 are the same. Then:

```bash
mkdir -p ~/.local/bin ~/Library/LaunchAgents
cp <built>/dbench ~/.local/bin/dbench.incoming && chmod 755 ~/.local/bin/dbench.incoming
codesign -s - --force ~/.local/bin/dbench.incoming && mv -f ~/.local/bin/dbench.incoming ~/.local/bin/dbench
~/.local/bin/dbench service-unit --kind launchd --bind <node-address>:7717 --repo <repo> \
  --path-prepend ~/.local/bin > ~/Library/LaunchAgents/com.awesome-local-ai.dbench.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.awesome-local-ai.dbench.plist
```

The plist sets `RunAtLoad`, `KeepAlive` and `AbandonProcessGroup`, and logs to `~/.dbench/dbench.log`. A LaunchAgent
starts only when the user is logged in. On a Mac with disk encryption, nothing starts until someone unlocks it.

Never overwrite a running macOS binary in place: the system kills it. Copy beside it, sign, rename.

**Check:** as for Linux.

## Step 6. The node list

On the collector host, and on the console if it submits jobs, create `~/.config/dbench/nodes.toml`, mode 600:

```toml
[nodes.<node>]
url = "http://<node-address>:7717"
token = "<contents of that node's ~/.dbench/token>"
```

Move tokens from file to file. Do not paste them into chats or logs. The benchmarker's Machines page can add a node,
**but it rewrites the whole file and drops the `[collect]` table** (see [configuration](configuration.md#nodestoml)).

**Check:** `dbench nodes` shows every node `ok`, with its installs and `missing tools: none`.

## Step 7. Storage for the lake

The lake is every file pulled from the nodes. It is often the only copy of a run's raw logs. Requirements:

| Requirement | Why |
|---|---|
| A folder on `<storage>` shared read-write to the collector host only (read-only to others if at all) | one writer: the collector |
| Mounted at `<lake-mount>` at boot, with a hard mount and automount | the collector must wait for it, not write to the local disk |
| The server reports the real Unix modes of new files: folders 0700, files 0600 | the collector creates private files and is refused its own files if the server reports other modes |
| Rename within a folder is atomic; append works | the collector writes partial files and renames them |
| More than 10 GiB free | below `--free-space-margin-gib` a pass pulls nothing (`cli.rs`, `DEFAULT_FREE_SPACE_MARGIN_GIB`) |
| A second copy elsewhere | see [backup and restore](../data/backup-and-restore.md) |

A mount line that works with an NFS server limited to version 3 (adjust the version to your server):

```
<storage>:/<export> <lake-mount> nfs vers=3,hard,noatime,nofail,_netdev,x-systemd.automount 0 0
```

If the storage adds its own access lists to new files, set the top lake folder to mode 0700 once and test. The test,
as the service user (it creates and removes only its own probe items):

```bash
cd <lake-mount>/lake
( umask 077; mkdir .probe.$$ && : > .probe.$$/f && stat -c '%a %n' .probe.$$ .probe.$$/f; rm .probe.$$/f; rmdir .probe.$$ )
```

**Check:** the output shows `700` for the folder and `600` for the file. `findmnt <lake-mount>` shows an NFS mount.

## Step 8. State folder on the collector host

The collector takes its state folder to be the **parent of the lake folder** (`main.rs`, `lake_state`;
`collector.rs`). Keep the state folder on the host's local disk (SQLite databases do not belong on NFS) and make only
`collected` a link to the share.

```bash
mkdir -p -m 700 <state> <state>/insights <state>/repo-unused <state>/reference
ln -s <lake-mount>/lake <state>/collected
install -d -m 700 ~/.local/bin
cp <repo>/tools/target/dist/{dbench,dbench-collector,bench-lake} ~/.local/bin/
```

Add to `~/.config/dbench/nodes.toml` (absolute paths):

```toml
[collect]
store = "<state>/collected"
db    = "<state>/insights/conversations.db"
repo  = "<state>/repo-unused"
api   = "<collector-address>:7761"
```

`repo` must be set unless `--no-ingest` is given (`collector.rs`, `resolve`), but the code reads it only with the test
flag `--worktree`: archived runs come from the lake's decision log (`collector.rs`, `archived_runs`). An empty folder
is enough.

`reference` is not set above, so reference-model runs go to `<state>/reference` on the **local** disk
(`resolve`). Set `reference` to put them elsewhere. Create the folder now: while it is missing, bench-lake reports a
missing root and the monitor logs `lake_unreadable` every hour.

The gallery and the AI judge look under `<private-repo>/state/`, not under `<state>`, for recordings, the recording
secret, judging, keys and annotation caches (`vidi-gallery/src/main.rs`; `harness/judge.py`, `annotate.py`). Link
each entry:

```bash
mkdir -p <private-repo>/state <state>/recordings <state>/judging <state>/keys <state>/annotate
for n in recordings judging keys annotate recording-secret; do
  [ -e <private-repo>/state/$n ] || ln -s <state>/$n <private-repo>/state/$n
done
```

`recording-secret` is created by the gallery if the link's target is absent (`record.rs`, `secret`). The private
repository's `.gitignore` must ignore `/state/` (`judge.py` refuses otherwise).

**Check:** `bench-lake <state> runs` answers (an empty lake is a valid answer), and `ls -l <state>` shows the link.

## Step 9. The collector

First one pass by hand, for one node, without the API:

```bash
~/.local/bin/dbench-collector --scopes --once --api none --node <node>
```

`--once` exits 0 even when a node is unreachable: read the printed line for `(unreachable)`.

Then a system unit, `/etc/systemd/system/dbench-collector.service` (needs root; no script here):

```ini
[Unit]
Description=dbench collector: pull benchmark runs from the nodes into the lake
Wants=network-online.target
After=network-online.target
# add the unit of your private-network program to After= if it has one
RequiresMountsFor=<lake-mount>

[Service]
User=<user>
WorkingDirectory=<state>
# without the mount the collector would fill a folder on the local disk
ExecStartPre=/usr/bin/test -d <lake-mount>/lake
ExecStartPre=/usr/bin/findmnt -n -t nfs,nfs4 <lake-mount>
# without the address the conversation API fails while the service looks healthy
ExecStartPre=/bin/sh -c 'ip -4 addr show <private-interface> | grep -q inet'
ExecStart=<home>/.local/bin/dbench-collector --config <home>/.config/dbench/nodes.toml --scopes
Restart=always
RestartSec=10
Nice=10
IOSchedulingClass=idle
UMask=0077
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
```

The address check matters because the API runs as a separate task: if it cannot bind, the collector logs
`dbench collect: conversation API: ...` and carries on (`collector.rs`, `cmd_collect`).

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now dbench-collector
```

**Never run two collectors against one lake.**

**Check:**

```bash
journalctl -u dbench-collector -n 20 --no-pager          # lines starting "dbench collect: pass"
ls -l --time-style=full-iso <state>/points/              # one <node>.json each, mtimes moving
curl -fsS -m 10 http://<collector-address>:7761/v1/conversations | head -c 300
```

## Step 10. The benchmarker

User unit `~/.config/systemd/user/benchmarker.service`:

```ini
[Unit]
Description=benchmarker: benchmark results and jobs web app

[Service]
WorkingDirectory=<repo>/tools/benchmarker
Environment=PATH=%h/.local/bin:%h/.bun/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=%h/.bun/bin/bun server/main.ts --repo <repo> --lake <state> --private <private-repo> --bench-lake %h/.local/bin/bench-lake --bind <bind-address> --port 7760 --judge-url http://<collector-host>:7800/review --conversations-url http://<collector-address>:7761
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
```

- `dbench` and `git` must be on `PATH`; without `dbench` the page shows no live jobs.
- `--bind` defaults to `127.0.0.1`. Binding another address lets **anyone who can reach it** queue, stop and restart
  jobs and add or remove machines.
- `--judge-url` is followed by the browser, so use a name the browser can resolve.
- Keep `127.0.0.1:7760` reachable on this host (bind `0.0.0.0` or loopback): the monitor calls that address and
  nothing else (`ops/monitor/monitor.py`, `BENCHMARKER`).

```bash
systemctl --user daemon-reload && systemctl --user enable --now benchmarker
sudo loginctl enable-linger <user>
```

**Check:** `curl -fsS http://127.0.0.1:7760/api/state` returns JSON with `"updating": true` and rows (an empty lake
has none). The first read of a large lake over NFS takes a while.

## Step 11. The gallery

Prepare the held-out suite in the private checkout:

```bash
cd <private-repo>/packs/vidi/acceptance && npm ci --no-audit --no-fund
. <repo>/benchmarks/spec-bench/harness/playwright-platform.sh
<repo>/benchmarks/spec-bench/harness/ensure-browser.sh "$PWD"
echo "$PLAYWRIGHT_HOST_PLATFORM_OVERRIDE"     # put this value in the unit if it is not empty
```

Chromium may need system libraries (`npx playwright install-deps chromium`, with sudo).

User unit `~/.config/systemd/user/vidi-gallery.service`:

```ini
[Unit]
Description=vidi-gallery: review builds and recordings

[Service]
Environment=PATH=<folder holding node, npm, npx>:%h/.local/bin:/usr/local/bin:/usr/bin:/bin
Environment=PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=<value or empty>
ExecStart=<repo>/tools/target/dist/vidi-gallery --repo <repo> --lake <state> --bind <bind-address> --port 7800
Restart=always
RestartSec=10
Nice=10

[Install]
WantedBy=default.target
```

The gallery installs, builds and serves agent-written code on this host **with no sandbox**, and has no login.

**Check:** `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:7800/review` prints `200`, and from the console
the same for `http://<collector-host>:7800/review`.

On a Mac instead, `ops/services/install.sh all` writes both LaunchAgents. **Defect:** it runs
`tools/vidi-gallery/target/release/vidi-gallery` (`GALLERY_BIN`), but the workspace builds to
`tools/target/release/vidi-gallery`. On a fresh checkout it refuses with `... is missing: build it first`; on an old
checkout it can start a stale binary. It also does not check that `tools/target/release/bench-lake` exists, which the
benchmarker needs (`cargo build --release -p bench-lake`).

## Step 12. The monitor

Needs: the benchmarker on this host; `<repo>` with an `origin` remote and `git config user.name` set to the owner's
commit author name (otherwise commits by others are not detected); `dbench`, `uv` and `git` on `PATH`; `bench-lake`.

User units (no script here for Linux):

```ini
# ~/.config/systemd/user/dbench-monitor.service
[Unit]
Description=Benchmark monitor: one look for faults

[Service]
Type=oneshot
WorkingDirectory=<repo>
Environment=PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin
Environment=BENCH_LAKE=%h/.local/bin/bench-lake
Environment=BENCH_LAKE_STATE=<state>
# a path that does not exist switches off the retired restic backup check
Environment=BENCH_BACKUP_STATUS=%h/.config/dbench/no-restic-backup
ExecStart=/usr/bin/python3 ops/monitor/monitor.py
# ExecStartPost=<your notification publisher>   (step 13)
TimeoutStartSec=9min

# ~/.config/systemd/user/dbench-monitor.timer
[Unit]
Description=Benchmark monitor, every 10 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=10min

[Install]
WantedBy=timers.target
```

```bash
python3 <repo>/ops/monitor/monitor.py --dry-run     # see the note below
systemctl --user daemon-reload && systemctl --user enable --now dbench-monitor.timer
systemctl --user start dbench-monitor.service
```

`--dry-run` writes no log or status, but still runs `git fetch` and can recreate `ops/monitor-state/export/`
(`monitor.py`, `collect_repo`). Export the four `Environment=` values in your shell first, or it reads the default
paths.

**Check:** `cat <repo>/ops/monitor-status.json` shows a new `detector_last_run_utc`. The first tick logs one
`baseline` line. Until triage is scheduled the `state` reads `detecting only: triage has never run; ...`.

On a Mac: `ops/monitor/install.sh detector`. It does not set `BENCH_LAKE_STATE` or `BENCH_LAKE`. **Defect:** its check
for missing tools never fires (`tool_dirs`, also in `ops/services/install.sh`): a missing tool silently adds `.` to
the agent's `PATH`. Read the `--print` output before installing.

**Triage** (`triage.py`) is not scheduled in the live deployment. To schedule it, the host needs a signed-in `claude`
CLI and the right to push to the repository. Read [the monitor chapter](../components/monitor.md#triage) first: its
tool allow-list is wider than "read only".

## Step 13. Notifications from a Linux host

`monitor.py` notifies only through macOS `osascript`. On Linux the call fails silently (`macos_notify`). An installer
must supply a delivery path. **No script in this repository.** The live deployment uses this contract:

1. After each tick, a publisher reads `ops/monitor-log.jsonl` and writes the last 24 hours of `urgent: true` records
   (`t`, `id`, `kind`, `machine`, `detail`) to a file served over HTTP, with `generated_at` copied from
   `detector_last_run_utc`, so a stopped monitor is seen as stale. Write to a temporary file and rename.
2. A program on the console polls it, notifies once per `id`, and reports a stale or unreadable file.

**Check:** add a clearly labelled test record on a copy of the log, publish from the copy, and see one notification.
Do not edit the live log while a tick may be writing it.

## Step 14. Keeping checkouts current

The nodes pull before each job. The collector host's checkouts (`<repo>` for the gallery and the monitor,
`<private-repo>` for the benchmarker and gallery) move only if something moves them. **No script here.** Run an hourly
user timer that, for each checkout: refuses unless on `main`; `git fetch --tags`; `git merge --ff-only origin/main`.
Never reset or clean. A failed update should raise an alert; in the live deployment it raises none.

Note that a pulled checkout changes the monitor's code at its next tick. The deployed programs (binaries, built page)
do not change until rebuilt.

**Check:** `git -C <repo> log -1 --format='%h %cs'` matches the remote after one timer run.

## Step 15. Backups and alerts

Set up the nightly pull and the offsite copy from [backup and restore](../data/backup-and-restore.md), then these
alerts. **No script or rule file here.** The live deployment uses Prometheus with these rules; the thresholds are
marked as placeholders by their author.

| Alert | Condition | Hold |
|---|---|---|
| Collector down | no `active` state for the unit `dbench-collector.service` (needs node_exporter's systemd collector) | 15 min |
| Collection stalled | newest modification time of `<state>/points/*.json` older than 15 min | 5 min |
| Collection reading missing | that reading is absent | 6 h |
| Backup stale | last good host pull (files, and separately databases and code) older than 36 h; offsite older than 48 h | 30 min |
| Backup reading missing | a backup time is not reported at all | 6 h |
| Disk low | less than 10% free on a local filesystem | 30 min |
| Disk filling | on course to fill within 96 h, from the last 24 h | 1 h |

The collection reading is a one-minute timer that writes the newest point's modification time to a node_exporter
textfile, and removes the file when there is no point, so the missing-reading alert fires.

The free-space hold in the collector measures only the lake's disk (`collector.rs`, `pass_profiled`). The local disk
with the databases and `code.git` needs its own disk alert.

## Step 16. Console, then an end to end check

The console runs no services. It opens `http://<collector-host>:7760` and `:7800/review`.

Submit jobs where the lake is configured (the collector host, or the benchmarker's page). A `dbench submit` from a
machine with no `[collect] store` and no `BENCH_LAKE_STATE` sends **no list of invalid runs**, and cannot do a partial
rerun (`client.rs`, `lake_state_if_any`; `main.rs`).

End to end, on the collector host:

```bash
dbench submit <node> --id install-check-1 --combination <combination> --pack benchmarks/vidi \
  --run-id install-check-1 --stories 1
dbench status <node> install-check-1
```

| Check | How |
|---|---|
| The job runs a release | `dbench status <node> install-check-1` shows `harness` with a tag |
| Files reach the lake | `ls <state>/collected/<node>/combinations/.../install-check-1/` |
| Code reaches the lake | `git -C <state>/code.git for-each-ref refs/runs/<node>/ \| grep install-check-1` |
| Databases | the conversation appears in the benchmarker |
| Gallery | the run appears once it is reviewable (finished, scored, with code, in the pack's version family) |
| Backup | after the next nightly pull, the run is in the backup copy |

Afterwards mark the check run so it is not counted:
`bench-lake <state> annotate set archived <run id> --reason "installation check"`.

## Optional parts

| Part | Install | Notes |
|---|---|---|
| AI judge (`harness/judge.py`) | Codex CLI signed in, `node`, `uv`, `agent-sandbox`, `bwrap`, Chromium libraries | no installer here for a fresh host; set `BENCH_LAKE`, `BENCH_LAKE_STATE`, optionally `AGENT_SANDBOX_BIN` |
| Power collector | `tools/power-collector/install.sh` | see its README |
| Windows benchmark host | `tools/windows-bench-host/setup.ps1`, then step 4 inside WSL | |
| Label tool | `dbench label --items ... --labels ... --decisions ...` | local web page, port 7763 |
| Held-out annotation | `uv run harness/annotate.py` | port 8765, loopback |

## Upgrade and rollback

Order: **nodes first, then the collector host.** A newer `submit` can send fields that an older node refuses (HTTP
422), and a newer collector needs node routes that an old node lacks (`E-NODE-OLD`).

### Nodes (`ops/dbench/rollout.sh`)

Run on a Mac that has `dbench` with every node in its list, SSH to each node by node name, and `zig` for Linux nodes.
Commit first: the script refuses uncommitted changes in `tools/dbench` (it does not check `tools/bench-lake`).

```bash
ops/dbench/rollout.sh <node> [<node> ...]
```

| It does, per node | Detail |
|---|---|
| skips | a node already on this commit; a node with a running job (exit code 3 at the end) |
| refuses | the Mac it runs on |
| holds | `dbench hold` with reason `dbench rollout: new build being installed`, unless already held |
| swaps | copies `<name>.incoming`, keeps the old binary as `<name>.before-<build id>`, renames |
| restarts | `systemctl --user restart dbench`, or `launchctl kickstart -k` |
| waits | up to `ROLLOUT_VERSION_POLLS` (60) x `ROLLOUT_VERSION_POLL_S` (2 s) for the new version |
| releases | only a hold it set. On failure the node stays held and the rollout stops |

Its closing line says to run `ops/dbench/install.sh` last. **That applies only when the collector runs on that Mac.**
For a Linux collector, upgrade the host as below. If the Mac running the rollout is itself a node, upgrade it by hand
with the commands in step 5 (hold it first, and restart with `launchctl kickstart -k gui/$(id -u)/com.awesome-local-ai.dbench`).

**Rollback of a node** (no script): on the node, with no job running,

```bash
cd ~/.dbench/tools/bin            # macOS: ~/.local/bin
cp -p dbench.before-<id> dbench.incoming && mv -f dbench.incoming dbench      # macOS: codesign before the mv
systemctl --user restart dbench   # macOS: launchctl kickstart -k gui/$(id -u)/com.awesome-local-ai.dbench
```

This replaces the new binary. Whether an older server reads job files written by a newer one is **[unverified]**.

### Collector host (no script here)

1. Build (step 2). Compare `dbench --version` with the commit.
2. Copy each of `dbench`, `dbench-collector`, `bench-lake` beside the installed one as `<name>.new`, run
   `<name>.new --version` where it has one, keep the old as `<name>.before-<commit>`, rename.
3. Restart the collector: `sudo systemctl restart dbench-collector`. Without sudo, sending the process `SIGTERM` has
   the same effect only when the unit has `Restart=always` and runs as you.
4. Rebuild and restart the gallery (`systemctl --user restart vidi-gallery`; this stops every opened build).
5. Rebuild the page (`bun install && bun run build`) and `systemctl --user restart benchmarker`.
6. The monitor needs nothing: it runs from the checkout.

**Database schema:** the warehouse opens only at schema version 3 (`ingest/db.rs`, `SCHEMA_VERSION`). If a build
refuses with `schema version N, expected M`, rebuild with the new binary, with the collector stopped:

```bash
dbench ingest --db <state>/insights/conversations.db --repo <state>/repo-unused --store <state>/collected --rebuild
```

`--rebuild` writes `<db>.new` beside the database and renames it over the old one. It needs room for both. Keep a copy
of the old one first. Rebuild analytics with `dbench analyse --db ... --out <state>/insights/analytics.db --rebuild`,
which carries the three `theme` tables across.

**Rollback:** rename the `.before-<commit>` binaries back and restart. Restore the database copy if the new build
changed the schema.

### Harness, packs and combinations

- Harness: `dbench harness-release`. Nodes take it at their next new job; a started job keeps its release. To go back,
  `git revert` on `main` and cut a new release. Do not delete or move a tag that a job runs from.
- Combination launcher or config changed: re-run the combination's installer on the node. The harness refuses to run
  when the installed launcher differs from the checkout (`harness/installed-config.sh`).
- Pack version: change `pack_ref`; re-run `setup-node.sh`.

## Moving the collector host

**No script here.** The order below is the one used for the live move (26 Nov 2026). It assumes the lake stays on
`<storage>`.

1. Install the new host through step 8. Install the collector unit but do **not** enable or start it.
2. Trial, per node, into a scratch lake and database, so the real ones are untouched:

   ```bash
   t=<lake-mount>/trial-<node>; s=<home>/dbench-trial/<node>
   mkdir -p -m 700 $t $s/insights $s/repo-unused && chmod 700 $t && ln -s $t $s/collected
   dbench-collector --scopes --once --api none --node <node> \
     --store $s/collected --db $s/insights/conversations.db --repo $s/repo-unused
   ```

   Compare by checksum with the real lake. A trial file may be longer than the real one (the run went on) but must
   start with the same bytes. A shorter or different file is a failure. Delete the scratch folders afterwards.
3. Stop the old collector and disable it. Confirm no process is left.
4. Copy from the old state folder: `points`, `code.git`, `reference`, `annotations`, `annotate`, `judging`, `keys`,
   `recording-secret`, `recordings`. Compare by checksum (`rsync -acn --itemize-changes`).
5. Copy both databases with SQLite's online backup (`sqlite3 <db> ".backup '<dest>'"`), then
   `pragma integrity_check` and table row counts on the new host.
6. Start the new collector. Check as in step 9.
7. From now on run `bench-lake annotate` only on the new host. The collector reads decisions from its own
   `<state>/annotations`.
8. Move the benchmarker, gallery and monitor (steps 10 to 14). For the monitor, copy `ops/monitor-log.jsonl` **and**
   `ops/monitor-state/`; without `detector.json` the first tick is a new baseline, and without `triage.json` triage
   starts again from the first line.
9. Point the backup, the alerts and the node lists at the new host. Run one backup and a restore check.
10. Only then remove the old jobs, and delete old data only after comparing it with the copies.

**Rollback before step 7:** stop the new collector, then start the old one. It continues from its own `points`.
After new decisions or reviews exist on the new host, copy them back first.
