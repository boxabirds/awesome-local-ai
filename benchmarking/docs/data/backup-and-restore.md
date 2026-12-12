# Backup and restore

State of 29 Nov 2026, code at commit `0c8a7c95c`.

Two backup designs exist:

| Design | Status | Code in this repository |
|---|---|---|
| Nightly pull: the storage host reads the collector host's state, then an offsite copy to a removable disk | **in use** | **none** |
| `ops/backup/` (restic, run on the collector host) | **retired 29 Nov 2026**; kept as the older option | yes |

## What must be kept

"Rebuildable" means it can be made again from something else that is kept.

### Collector host

| Path | Content | Rebuildable | From what, and the limit |
|---|---|---|---|
| `<state>/collected` (a link to the share) | the lake: every file pulled from the nodes | **no**, once a node has cleared a run | a full look re-pulls only what nodes still hold |
| `<state>/code.git` | every run's commits | **only partly** | `dbench code-import` from old `workspace.bundle` files; the collector from nodes that still have the work folder |
| `<state>/reference` | reference-model runs (records, compact logs) | **only partly** | from nodes that still hold them |
| `<state>/annotations/log.jsonl` | the operator's decisions: invalid, archived, not comparable | **no** | |
| `<private-repo>/analysis/story-reviews.csv` | review verdicts | **no** unless committed | |
| `<private-repo>/analysis/labels.csv` | held-out failure labels (`annotate.py`) | **no** unless committed | |
| `<state>/keys`, `~/.vidi-bench/keys` | which judged build is which | **no** | |
| `<state>/judging` | judging packages and results | re-judging costs model usage and gives a different judging | |
| `<state>/insights/conversations.db` | the warehouse | yes | `dbench ingest --rebuild` from the lake; reference runs are not part of it |
| `<state>/insights/analytics.db` | analytics | mostly | `dbench analyse`; the tables `theme`, `theme_story`, `theme_share` are written by other scripts and are lost with the file (`analytics/mod.rs`, `FOREIGN_TABLES`) |
| `<state>/recordings` **and** `recording-secret` | review recordings | yes, slowly, while builds still build | keep both together: folder names come from the secret |
| `<state>/points` | change-feed cursors | yes | delete them to force a full look |
| `<state>/annotate` | cache | yes | `annotate.py --rebuild` |
| `~/.config/dbench/nodes.toml` | node list, tokens, `[collect]` | by hand | each node's `~/.dbench/token` |
| Service units, helper scripts | deployment | by hand | [installation](../install/installation.md) |
| `<repo>/ops/monitor-log.jsonl`, `ops/monitor-state/` | detection history and memory | no (history only) | a new baseline |
| Binaries, built page, Chromium, gallery cache | programs | yes | build again |

### Nodes

| Path | Content | Rebuildable |
|---|---|---|
| run folders in the checkout | a run's records | collected to the lake |
| work folders (`~/.w/<id>`, linked from `~/.vidi-bench/work/`) | the agent's git repository and full logs | commits reach `code.git`; allow-listed logs reach the lake; **everything else exists only here** |
| `~/.dbench/jobs`, `hold.json`, `node-id` | job history and state | no (history); a new `node-id` makes the collector take a full look |
| `~/.dbench/token` | token | new one on restart, then update node lists |
| install folders and models | the combination | reinstall |

Nodes are not backed up. Before clearing a node, confirm its runs are complete in the lake (`collection.json` says
complete) and its code is in `code.git`.

### Outside the machines

The public repository and the private pack repository are on their git remotes. Uncommitted files in a checkout are
not.

## The nightly pull (in use; no script here)

An installer must provide a daily job on the storage host that does the following. The sequence is drawn in
[operations sequences](../architecture/seq-operations.md#nightly-backup).

| # | Step | Detail that matters |
|---|---|---|
| 1 | Take a lock | pull and offsite jobs never overlap |
| 2 | Connect **from** the storage host to the collector host | the source cannot write to the backup share, so it cannot delete its backups. The login itself is an ordinary account, not a read-only one |
| 3 | `rsync -a --delete --max-delete=<limit>` of the state folder, the private checkout and system configuration into `<backup>/<collector-host>/current` | exclude `insights/*.db*` and `code.git/`. `collected` is copied as a link, **so the lake is not in this copy** |
| 4 | Snapshot each database on the source with SQLite's online backup into a scratch folder there; fetch; run `pragma integrity_check`; remove the scratch copy | never copy a live database as a file |
| 5 | Save `git for-each-ref` of `code.git` first, then `git bundle create - --all`; check the stream starts as a git bundle | refs added during the bundle are extra, never missing. The pull does not run `git bundle verify` |
| 6 | Record the time of each good part: files and databases-with-code separately | a failure must leave the old time, so the age grows and alerts |
| 7 | Take a dated snapshot of the backup share (the live one keeps 14 daily and 8 weekly; placeholders) | `--delete` removes from `current`; snapshots keep |
| 8 | Publish the success times as metrics | for the `Backup stale` and `reading missing` alerts |

Restored layout:

```
<backup>/<collector-host>/current/<absolute source paths>/...
<backup>/<collector-host>/exports/dbench/{conversations.db, analytics.db, code.bundle, code.refs}
<dated snapshots of the whole backup share>
```

Secrets that must not be copied should be excluded explicitly. A root-only folder inside a pulled path makes rsync
fail the whole pull: this happened in the live deployment and went unnoticed for a night before the 26 Nov fix.

**Check your pull list.** As deployed on 29 Nov 2026 it does **not** include `~/.config/dbench/nodes.toml`, the user
service units (benchmarker, gallery, monitor, checkout sync), the lake mode helper, or the monitor's log and state in
the public checkout. System units are included. Add what you cannot make again.

### The offsite copy

The lake is on the storage host and is not part of the pull. Its second copy is the offsite job: filesystem snapshots
of the shares, including the lake share and the backup share, sent to an encrypted removable disk, then verified (the
newest snapshot of each share is on the disk as the received copy of it). The disk is unlocked only while the job
runs. No disk attached counts as a skip, and the age alert fires.

Limits:

- A disk left attached to the storage host is not offsite.
- The offsite job is the only copy of the lake apart from the storage host itself. If no disk is attached, no new
  copy of the lake is made.
- The live storage host cannot receive its own proprietary permission attributes, so they are stripped: the disk holds
  all data and ordinary attributes, **not share permissions**.
- A RAID array and snapshots on the same disks are not backups.

## Restore

Rules for every restore:

- Restore into a **new, empty** folder, check it, then move it into place. Never restore over live state.
- Stop the collector, benchmarker, gallery and monitor timer before changing `<state>`.
- Files in the storage copy can arrive with mode 000. Give the owner access back: `chmod -R u+rwX <restored>`.
- Keep modes private afterwards (folders 700, files 600): held-out detail is inside.

### Databases

```bash
sudo systemctl stop dbench-collector
mkdir -p <state>/insights/old
mv <state>/insights/conversations.db* <state>/insights/analytics.db* <state>/insights/old/
cp <backup-copy>/exports/dbench/conversations.db <backup-copy>/exports/dbench/analytics.db <state>/insights/
chmod 600 <state>/insights/*.db
for db in <state>/insights/conversations.db <state>/insights/analytics.db; do sqlite3 "$db" 'pragma integrity_check'; done
sudo systemctl start dbench-collector
```

Both lines must print `ok`. Move the `-wal` and `-shm` files with the old database (the `*` does); a stale one beside
a restored file can damage it. The collector's first pass is a full ingest (`collector.rs`, `cmd_collect`), so
stories newer than the copy come back from the lake.

Without any copy: `dbench ingest --db <new> --repo <state>/repo-unused --store <state>/collected --rebuild`, then
`dbench analyse --db <new> --out <state>/insights/analytics.db`.

### Code repository

```bash
# the collector stopped; <state>/code.git must not exist (move a damaged one aside, do not delete it)
git clone --mirror <backup-copy>/exports/dbench/code.bundle <state>/code.git
chmod -R go-rwx <state>/code.git
git -C <state>/code.git fsck --connectivity-only
git -C <state>/code.git for-each-ref --format='%(objectname) %(refname)' | LC_ALL=C sort \
  | LC_ALL=C comm -13 - <(LC_ALL=C sort <backup-copy>/exports/dbench/code.refs) | wc -l      # expect 0
```

**The collector will not fetch by itself what arrived after this backup.** A run already complete in the lake is not
asked for code again. Mark runs as owing code, which the collector retries on every pass
(`collector.rs`, `owed_code`, `pull_run_code`):

```bash
cd <state>
( cd collected && find . -name collection.json ) | while IFS= read -r f; do
  p="${f#./}"; node="${p%%/*}"; run="${p#*/}"; run="${run%/collection.json}"
  mkdir -p "code.git/dbench-pending/$node/$(dirname "$run")" && : > "code.git/dbench-pending/$node/$run"
done
```

This writes empty marker files only. For reference runs, repeat it in `reference/` with `node="reference"` and
`run="benchmarks/reference/<path above collection.json>"`. When the collector pulls a run's code it sets that run's
refs to what the node holds now. A node that no longer has the repository answers that it has no code and the mark is
removed: that code is lost. **Derived from the code; never tried.**

### Decisions

Restore `annotations/` as a folder (`log.jsonl`; mode 700 and 600). Check:

```bash
bench-lake <state> annotations           # fails, naming the line, if the log is damaged
```

Decisions made after the backup are gone. Enter them again with `bench-lake <state> annotate ...`.

### Recordings, keys, judging, reviews

Copy `recordings`, `recording-secret`, `keys`, `judging` into `<state>`, then recreate the links
([installation, step 8](../install/installation.md#step-8-state-folder-on-the-collector-host)). Copy
`analysis/story-reviews.csv` and `analysis/labels.csv` into the private checkout if newer than its last commit.
Restart the gallery after the files are in place: it creates a new secret if it finds none, and existing recordings
then no longer match.

### The lake

1. Stop the collector.
2. Restore the lake share from the offsite disk: unlock it (passphrase or key file), mount it read-only, copy the
   newest snapshot of the lake share to the new share. On a generic Linux machine with btrfs:

   ```bash
   sudo cryptsetup open --readonly /dev/<disk> offsite
   sudo mount -t btrfs -o ro /dev/mapper/offsite /mnt/offsite
   # copy from /mnt/offsite/<volume>/<share>-<suffix>.<date>/lake/ into the new lake folder
   ```

3. Recreate the export, share permissions and modes ([installation, step 7](../install/installation.md#step-7-storage-for-the-lake)).
4. Delete the cursors so the next pass is a full look: `rm <state>/points/*.json`. This removes cursors only.
5. Start the collector. It pulls what the nodes still hold beyond the restored copy.

Runs whose node has cleared them since that snapshot are lost.

### Whole host

[Total loss of the collector host](../repair/monitor-backups-and-hosts.md#total-loss-of-the-collector-host).

## What has been restored, and what never

| Restore | Tried | Result or gap |
|---|---|---|
| Every file of the offsite disk, compared by hash with its source snapshot, on the storage host | yes, 25 Nov | matched |
| A sample of the nightly pull, compared with the source | yes, 25 Nov | matched except one file changed since |
| The dbench data from the pull, onto another machine: both databases (integrity and rows), code bundle (clone, `fsck`, every ref, a story's files), decisions log, keys, private checkout | yes, 26 Nov | passed; the scratch copy was then deleted |
| Services started on restored data | **never** | |
| A rebuilt collector host | **never** | |
| `code.git` catch-up with pending markers | **never** | |
| Warehouse rebuilt from the lake after a loss | **never as a recovery** **[unverified]** | |
| Review recordings after a restore | **never** | |
| The lake copied back to a storage share and the collector pointed at it | **never** | |
| Opening the offsite disk with its passphrase on another machine | **never** | |
| Restore from the offsite disk onto a different storage host | **never** | |

A restore check worth repeating monthly: do the 26 Nov check (third row) again, and for the first time start a
benchmarker against the restored folder on a spare machine with `--lake <restored state>`.

## The older option: `ops/backup/` (restic)

Retired 29 Nov 2026. Its README still says it is installed and running daily at 03:30: it is not. It is macOS-shaped
(a LaunchAgent plist, paths under the private checkout). `RESTORE.md` there describes restoring from it.

| Part | Fact (`backup.py`) |
|---|---|
| Config | `~/.config/bench-backup/config.toml`: `state`, `password_file`, `repos`, `extra_paths` |
| Always included | `collected`, `recordings`, `judging`, `annotate`, `keys`, `recording-secret`, `insights` under `state` |
| Included if present | `reference`, `annotations`, `code.git` |
| Databases | `conversations.db` and `analytics.db` copied online into `state/backup-staging/` and integrity-checked; live `insights/*.db*` excluded |
| Per repository | init if absent, `restic backup --tag bench-state`, `forget --keep-daily 14 --keep-weekly 8 --prune`, `stats` |
| Outputs | `state/backups/status.json`, `history.jsonl`; exit 1 if any repository failed |
| Capacity | growth over `WINDOW_DAYS` 7; warns under `WARN_DAYS` 30; stale after 36 h (`forecast.py`) |
| Run | `uv run ops/backup/backup.py --config <file>`; `--print-plist` |
| Tests | `uv run --with pytest pytest ops/backup` (not run for this manual) |

**Do not reuse it unchanged on the current layout:**

- `<state>/collected` is now a link to the share. restic stores a link as a link, so **the lake would not be backed
  up** (restic's documented behaviour; not tried here).
- It omits `points/`, and `analysis/*.csv` unless listed in `extra_paths`.
- It has no scheduler for Linux.

Restore with it:

```bash
export RESTIC_REPOSITORY=<repository> RESTIC_PASSWORD_FILE=<file>
restic snapshots
restic check
restic restore latest --target <empty folder>        # original absolute paths appear under the target
```

Never restore over live files, and never edit a repository folder by hand. `restic unlock` clears a stale lock after
a crash. Without the password the repositories cannot be read. The old repositories of the live deployment were
deleted on 29 Nov 2026.
