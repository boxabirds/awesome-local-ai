# Repair: collector and data

Each entry: symptom, checks (read only), cause, fix, confirm. Background:
[collector](../components/collector.md), [lake layout](../data/lake-layout.md),
[warehouse](../components/warehouse.md), [code repository](../data/code-repository.md).

## Before any repair

Set these once in your shell on `<collector-host>`:

```sh
STATE=<state>                       # parent of [collect] store
DB="$STATE/insights/conversations.db"   # [collect] db
REPO=<repo>
LAKE_BIN="$REPO/tools/target/release/bench-lake"
```

**Stop and start the collector.** Never run a second collector beside the service (no lock).

| Host | Stop | Start | Log |
|---|---|---|---|
| macOS (installed by `ops/dbench/install.sh`) | `launchctl bootout gui/$(id -u)/com.awesome-local-ai.dbench-collect` | `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.awesome-local-ai.dbench-collect.plist` | `~/.dbench/collect.log` |
| Linux | `systemctl --user stop <collector-unit>` | `systemctl --user start <collector-unit>` | `journalctl --user -u <collector-unit>` |

The Linux unit is not defined in this repository: its name, and whether it is a user or system unit, are
**[unverified]**. Find it with `systemctl --user list-units | grep -i dbench` and `pgrep -af dbench-collector`.

**Ask a node directly** (token and URL are in `nodes.toml`; copy them by hand and do not paste them into logs):

```sh
curl -s "$NODE_URL/v1/health"                                       # no token
curl -s -H "Authorization: Bearer $TOKEN" "$NODE_URL/v1/changes?after=head"
```

**Back up before changing data.** Move files aside into a dated folder outside the lake. Do not delete.

## Index

| Symptom | Section |
|---|---|
| Nothing new arrives at all | [Collector stalled](#collector-stalled) |
| `E-NODE-UNREACHABLE` | [Node unreachable](#node-unreachable) |
| `E-NODE-OLD` | [Node too old](#node-too-old) |
| One run never completes | [Run never becomes complete](#run-never-becomes-complete) |
| Same error for one run every pass | [One file fails every pass](#one-file-fails-every-pass) |
| `full look` every pass, `E-CURSOR-REFUSED`, `E-POINT-WRITE` | [Points](#points-and-the-change-feed) |
| A node or run is missing from the lake | [Missing from the lake](#node-or-run-missing-from-the-lake) |
| Lake errors, empty lists, mount gone | [Lake unreadable or mount gone](#lake-unreadable-or-mount-gone) |
| `holding:` or `No space left` | [Disk full](#disk-full) |
| Lake is current, warehouse is not | [Warehouse behind](#warehouse-behind-the-lake) |
| `annotation log ... malformed` | [Annotation log](#annotation-log-cannot-be-read) |
| SQLite errors on the warehouse | [Damaged warehouse](#damaged-warehouse) |
| Analytics errors or empty activity page | [Damaged analytics](#damaged-analytics-database) |
| Conversations not shown | [Conversation API](#conversation-api-not-answering) |
| No code for a story | [Code missing](#code-missing-for-a-story) |
| `git` errors on `code.git` | [Damaged code.git](#damaged-codegit) |
| `collection.json` or point file damaged | [Damaged notes](#damaged-collectionjson-or-point) |
| Any code starting `E-` | [Error codes](#error-codes) |

## Collector stalled

**Symptom.** No new `dbench collect: pass ... | idle 10 s ...` line. Lake files stop growing.

**Checks.**

```sh
pgrep -af dbench-collector
tail -n 50 <collector log>
ls -lt "$STATE/points"                     # times of the last point writes
timeout 10 ls "$STATE/collected/" ; echo $?   # 124 means the storage hangs (use gtimeout on macOS)
```

**Causes and fixes.**

| Finding | Cause | Fix |
|---|---|---|
| No process | Service stopped or crashing | Read the end of the log, then start the service |
| `read ... nodes.toml` or `parse` at start | Bad config | Correct the file |
| `--repo, or [collect] repo ...`, `--store ...`, `--db ...` | Missing setting | Add it to `[collect]` |
| Process alive, no pass line, `ls` hangs | Network storage hung. File calls block the loop | Restore `<storage>`, then restart the collector |
| Process alive, storage fine, a node very slow | A pass waits for every node. Requests time out at 30 s or 120 s each, one run after another | Wait for the line, or remove that node from `nodes.toml` and restart (its data stays) |
| Pass lines continue with `holding:` | Disk guard | [Disk full](#disk-full) |
| Pass lines continue, one node always has a problem line | Node problem | See that code |

Restarting is safe: partial files resume, and the first pass does a full ingest.

**Confirm.** A new pass line appears, and problem lines are gone.

## Node unreachable

**Symptom.** `dbench collect: <node>: E-NODE-UNREACHABLE: unreachable: <error>` or
`E-NODE-UNREACHABLE: no node "<name>" in the config (have: ...)`.

**Checks.** `curl -s "$NODE_URL/v1/health"`; `dbench nodes`; the same URL with the token on `/v1/changes?after=head`.

| Finding | Cause | Fix |
|---|---|---|
| No connection | Node off, network, wrong URL, service down | Restore the node or its `dbench serve` service |
| `401 ... missing or wrong bearer token` | Token mismatch | Put the node's current token in `nodes.toml`, restart the collector |
| `no node ... in the config` | `--node` names an unknown node | Correct the name |
| Health fine, timeouts on `/v1/changes` | The node takes over 30 s to walk its runs **[possible, not observed]** | No setting exists. Report it |

Nothing is lost: the point is unchanged. **Confirm:** the line stops.

## Node too old

**Symptoms.**

- `E-NODE-OLD: needs the new dbench (no /v1/runs)`
- `E-NODE-OLD: <run>: needs the new dbench (no /v1/runs/scopes)`
- `E-CODE-ENDPOINT-MISSING: <run>: needs the new dbench (no /v1/runs/code)`
- `full look: <node>: node software has no /v1/changes` on every pass (not an error, but slow)

**Checks.** Compare `curl -s "$NODE_URL/v1/health"` (`version`) with `dbench --version` on the collector host. Then
call the named route with the token.

**Important.** The scope form of `E-NODE-OLD` is printed for **any** 404 whose text lacks `E-RUN-NOT-FOUND`, for
example a file removed between listing and fetch. If the node is current, look for that: the next pass usually clears
it. If it repeats, call `/v1/runs/scopes?run=<run>` and then the file named in a classic request
`/v1/runs/file?run=<run>&name=<name>&from=0` to see the real error.

**Fix.** From a Mac with a clean checkout: `ops/dbench/rollout.sh <node>`. It holds the node, swaps the binary,
restarts the service and releases it. It skips a node that is running a job. It replaces the node's binary (the old one
is kept as `<name>.before-<build id>`).

**Confirm.** No `E-NODE-OLD`; for a feed node, the full look line appears once and then stops.

## Run never becomes complete

**Symptom.** `bench-lake <state> complete <run>` says `incomplete` long after the run ended.

**Checks.**

```sh
"$LAKE_BIN" "$STATE" copies '<run id>'
RUNDIR="$STATE/collected/<node>/<run id>"
jq '{complete,run_status,job_state,collected_at,settled_at}' "$RUNDIR/collection.json"
# files the note does not hold to the end
jq -r '.files|to_entries[]|select(.value.at_eof|not)|"\(.key) held=\(.value.bytes) node=\(.value.node_size)"' "$RUNDIR/collection.json"
curl -s -H "Authorization: Bearer $TOKEN" "$NODE_URL/v1/runs/scopes?run=<run id>" > /tmp/scopes.json
# names the node lists that the note lacks, and real lake lengths
jq -r '(.files + [.stories[].files[]])[] | "\(.name) \(.size)"' /tmp/scopes.json | while read -r n s; do
  have=$(wc -c < "$RUNDIR/$n" 2>/dev/null || echo missing)
  rec=$(jq -r --arg n "$n" '.files[$n].bytes // "no-record"' "$RUNDIR/collection.json")
  echo "$n node=$s lake=$have record=$rec"
done
```

| Finding | Cause | Fix |
|---|---|---|
| Listing `final: false`, job `queued` or `running` | The node still has a live job for the run | Normal. If wrong, cancel or finish the job on the node |
| `run_state` `started` or `unknown`, no job | The harness died without writing a closing status | Resume or close the run on the node (see the node chapters) |
| A file with `lake` equal to `node`, `record` = `no-record` or smaller | Lost record (known defect 1) | Below |
| `lake` differs and a problem line each pass | Transfer failing | [One file fails every pass](#one-file-fails-every-pass) |
| A stream not final | Node's listing says the stream or story is open | Check the node's `run-status.json` and `metrics.json` |
| Point has moved past it, no problem line | The feed will not name it again | Remove the point (see [Points](#points-and-the-change-feed)) |

**Fix for a lost record.** Only if the node still lists the file (otherwise the lake copy is the only one: leave it).

1. Stop the collector.
2. Move the affected files aside:
   `mkdir -p <aside>/<node> && mv "$RUNDIR/<name>" <aside>/<node>/`. This removes the lake's copy until it is pulled
   again.
3. Remove the point: `rm "$STATE/points/<node>.json"`. This costs one full look.
4. Start the collector.

A full look visits a run already marked complete only an hour after `collected_at`. An incomplete run is visited at
once.

**Confirm.** `complete` becomes true; the lake lengths match the node.

## One file fails every pass

**Symptom.** `dbench collect: <node>: <run>: <name>: ...` repeats. In scope mode the node's point does not move, so all
changes since it are read again each pass.

| Message contains | Cause | Fix |
|---|---|---|
| `E-REFETCH-LIMIT` | The node file is rewritten while being read, more than twice in a pass | Usually ends when the writer stops. If not, find the writer on the node |
| `E-BLOB-SHORT` (inside the `E-REFETCH-LIMIT` text) | The node reports a size it does not deliver | Check the file on the node (`ls -l`, filesystem errors) |
| `413 ... E-WHOLE-TOO-LARGE` | A `whole` file over 4 MiB | **No operator fix.** The rule or the file must change (a code change) |
| `404 ... E-OUTSIDE-RUN` | A link or a path leaving the run directory | Replace the link with a real file on the node |
| `E-BAD-EVENTS` | The node's events reply broke the contract | Update the node. Otherwise a code defect |
| `E-NAME-NOT-ALLOWED` | Node and collector rule lists differ | Update the older side |
| `500` | Node read error | Check the node's disk and permissions |
| `permission denied`, `No space left` | Lake side | [Lake](#lake-unreadable-or-mount-gone), [Disk full](#disk-full) |

After fixing, check the other append files of that run for the lost-record state above.

## Points and the change feed

| Symptom | Cause | Fix |
|---|---|---|
| `full look: <node>: point refused (E-CURSOR-REFUSED: the cursor is from node ...)` | Node rebuilt (new `<node home>/node-id`) | None needed. One full look, new point |
| `... the cursor's time is after this node's clock` | Node clock moved back or restored | Correct the clock. One full look follows |
| `E-POINT-WRITE: <node>: ...` | `<state>/points` not writable or disk full | Fix permissions or space. Nothing is lost |
| `E-POINT-WRITE: <node>: the refused point could not be removed` | Same | Same |
| `<node>: the change feed refused its own head: ...` | Node defect | Report; update the node |
| `full look: <node>: no point` every pass | A run fails each time, so no point is stored | Find the problem line |
| `E-BAD-CURSOR` from a node | Damaged cursor text | Remove the point |

**Force a full look** (changes only the point; safe):

```sh
rm "$STATE/points/<node>.json"
```

Use this after `--run` was used together with `--scopes`, after a mount outage, and after restoring the lake.

## Node or run missing from the lake

**Checks.**

```sh
curl -s -H "Authorization: Bearer $TOKEN" "$NODE_URL/v1/runs" | jq -r '.[].run'
"$LAKE_BIN" "$STATE" annotations
"$LAKE_BIN" "$STATE" runs | jq '.rejected, .missing_roots'
"$LAKE_BIN" "$STATE" copies '<run id>'
```

| Finding | Cause | Fix |
|---|---|---|
| New node has no folder | Not in `nodes.toml`, or collector not restarted | Add it, restart |
| `--node` or `--run` in the service command | Narrowed collection | Remove, then remove the points |
| Node does not list the run | No `work_dir.txt` or `run.json`, combination without `config.sh`, or reference install without `RUN_BASE` | Fix on the node. Do not invent `work_dir.txt` for a run another machine made |
| Run is archived | Never pulled | `"$LAKE_BIN" "$STATE" annotate clear archived '<run id>' --reason '<why>'`, then remove the node's point |
| `E-NOT-A-RUN-PATH`, `E-REFERENCE-DEST` | Path shape or node name invalid | Correct the name. The lake accepts only the layouts in [lake layout](../data/lake-layout.md) |
| Listed under `rejected` | Folder breaks the layout | Read its code ([bench-lake](../components/bench-lake.md#4-discovery)); move strays aside |
| In the lake but readers show another copy | Preferred-copy ranking | `"$LAKE_BIN" "$STATE" preferred '<run id>'` |

**Confirm.** `copies` lists it.

## Lake unreadable or mount gone

**Symptoms.** Any of: `E-LAKE-UNREADABLE`; `bench-lake ... runs` shows `missing_roots` or no runs; the monitor reports
`lake_unreadable`; pass errors creating the store folder; ingest reports `0 of 0 story runs`; the collector hangs.

**Checks.**

```sh
ls -ld "$STATE/collected" ; readlink "$STATE/collected"
findmnt -T "$(readlink -f "$STATE/collected")"      # macOS: mount | grep <storage>
ls "$STATE/collected" | head
"$LAKE_BIN" "$STATE" runs | jq '{missing_roots, rejected: (.rejected|length), runs: (.runs|length)}'
```

**Causes.** Storage down; not mounted; permissions; a broken link.

**Danger.** The collector has no check that the storage is mounted. If the link's target exists as an empty local
folder, it writes there, advances the points, and those changes are missing from the real lake.

**Fix.**

1. Stop the collector.
2. While still unmounted, look under the mount point for files written there: `ls -R <mount point> | head`. Move any
   aside; do not delete until the lake is confirmed complete.
3. Restore the mount (`sudo mount <mount point>`, or fix storage or permissions). Check free space.
4. Remove all points: `rm "$STATE"/points/*.json`. Costs one full look per node.
5. Start the collector.

A full look compares lengths and fetches what is missing, from nodes that still hold the runs.

**Do not** run `dbench ingest --rebuild` while the lake is in doubt: it can replace the warehouse with an empty one.

**Confirm.** The run count from `bench-lake runs` is what it was, and pass lines show pulls and then quiet.

If the lake's contents are lost, restore from the backup on `<storage>`. The restore procedure is not in this
repository **[unverified]**.

## Disk full

**Symptoms.** `dbench collect: holding: <n> bytes free on the lake's disk, below the margin of <n> bytes (<n> GiB)`;
`holding: could not read the lake's free space (...)`; `No space left on device`; `database or disk is full`.

**Checks.**

```sh
df -h "$STATE/collected/" "$STATE/insights" "$STATE/code.git"
du -sh "$STATE"/insights/* "$STATE/code.git"
find "$STATE/collected" -name '.*.partial' -o -name '.*.tmp' | head
```

**Cause.** The guard watches only the lake's disk. The local disk can fill with the warehouse, its WAL, `code.git` or
other state without any `holding` line.

**Fix.**

- Free space by removing things you know are not records. With the collector stopped, `.partial`, `.tmp` and
  `code.git/incoming-*.bundle` files can be removed.
- Do not delete runs from the lake to make room unless another verified copy exists. Deleting is permanent once the
  node has dropped the run.
- Lowering `--free-space-margin-gib` changes the service command and risks filling the disk.
- After space returns, **restart the collector**: a hold during the first pass consumes the full ingest.
- A write that failed part way can leave append files without a record: check
  [Run never becomes complete](#run-never-becomes-complete). A half-written last line in the annotation log makes it
  unreadable: see below.

**Confirm.** No holding line; `ingested ...` lines resume.

## Warehouse behind the lake

**Symptom.** The lake has a story; the benchmarker's conversation is missing or stale.

**Checks.**

```sh
grep -E 'ingested|analys|dbench collect: [^p]' <collector log> | tail -30
sqlite3 "file:$DB?mode=ro" "select datetime(cast(value as real),'unixepoch') from meta where key='built_at';"
sqlite3 "file:$DB?mode=ro" "select complete, events_source, events_consumed, datetime(ingested_at,'unixepoch')
  from collection join stories using(sk) where rel='<run id>/stories/NN';"
```

| Cause | Fix |
|---|---|
| A partial ingest failed and was not retried | Restart the collector, or run ingest for the run |
| First pass held for disk space | Restart the collector |
| `--no-ingest` set | Remove it |
| Run is a reference run or archived | Expected: never loaded |
| Story has no log (`events_source = none` or absent) | Collect it first |
| Annotation log error | [Annotation log](#annotation-log-cannot-be-read) |
| `database is locked` | Another writer is running. Stop it |

Manual ingest (writes the warehouse; stop the collector first):

```sh
dbench ingest --db "$DB" --repo "$REPO" --store "$STATE/collected" --only '<run id>' --all --profile
```

`--all` conflicts only with `--rebuild`. It rewrites the named stories.

**Confirm.** `ingested N of M` with N above 0, and the query shows a new time.

## Annotation log cannot be read

**Symptom.** `the annotation log <path> is malformed at line <n>: <why>` or `... cannot be read: ...`. `bench-lake
runs` and `records` exit 1; the benchmarker stops updating; ingest fails; the collector prints
`the archived runs can't be read` and **pulls archived runs**.

**Checks.**

```sh
ls -l "$STATE/annotations/"
wc -l "$STATE/annotations/log.jsonl"
sed -n '<n>p' "$STATE/annotations/log.jsonl"
tail -n 3 "$STATE/annotations/log.jsonl"
```

**Causes.** Permissions; a half-written last line (disk full or crash); a hand edit that broke `seq`.

**Fix.** There is no repair command.

1. Stop the collector.
2. `cp -p "$STATE/annotations/log.jsonl" <aside>/log.jsonl.damaged`. Keep it.
3. Permissions: restore owner access (folder 0700, file 0600).
4. Bad **last** line: remove only that line with an editor. The decision it held is lost; record it again with
   `bench-lake annotate`.
5. Bad line in the middle: restore the file from backup. Removing a middle line breaks `seq` numbering; renumbering by
   hand rewrites the record, so prefer the backup.
6. `"$LAKE_BIN" "$STATE" annotations` must succeed. Start the collector.

**Confirm.** The command lists the decisions you expect.

## Damaged warehouse

**Symptoms.** `database disk image is malformed`, `file is not a database`, ingest errors every pass; the API returns
empty `ids` while `/v1/health` is fine.

**Checks.**

```sh
ls -l "$DB"*
sqlite3 "file:$DB?mode=ro" "pragma integrity_check;"
"$LAKE_BIN" "$STATE" runs | jq '.runs|length, .missing_roots'
```

**Fix (rebuild).** Needs a readable lake. Destroys nothing if the old files are moved, but story keys and API cursors
change, and rows for data no longer in the lake do not come back.

1. Stop the collector. Confirm no process holds the file: `lsof "$DB"` (no output).
2. `mkdir -p <aside> && mv "$DB" "$DB-wal" "$DB-shm" <aside>/` (the last two may not exist). Move all three together.
3. `dbench ingest --db "$DB" --repo "$REPO" --store "$STATE/collected" --profile`
4. `sqlite3 "file:$DB?mode=ro" "pragma integrity_check; select count(*) from stories;"` and compare with the old count
   or a backup.
5. Start the collector.

Alternative: restore a backup made with SQLite's online backup, with the same move-aside steps, then start the
collector, which ingests what changed.

Do not use `--rebuild` over a file that still has `-wal` or `-shm` beside it, and never `--rebuild` with `--only`.

**Confirm.** Integrity `ok`; `curl -s http://127.0.0.1:7761/v1/conversations | jq '.ids|length'`.

## Damaged analytics database

**Symptoms.** `dbench collect: analytics: ...`; the activity report is empty.

**Checks.**

```sh
AN="$STATE/insights/analytics.db"
sqlite3 "file:$AN?mode=ro" "pragma integrity_check; select count(*) from analytics_story; select count(*) from theme_share;"
```

**Fix.**

1. Stop the collector.
2. Save the theme tables if readable:
   `sqlite3 "$AN" ".dump theme%" > <aside>/themes.sql`.
3. Move the file aside: `mv "$AN" <aside>/`.
4. `dbench analyse --db "$DB" --out "$AN"`.
5. Restore themes by running the INSERT lines of the dump into the new file, or run `themes_to_analytics.py`
   ([how](../components/warehouse.md#themes)).
6. Start the collector.

`dbench analyse --db "$DB" --out "$AN" --rebuild` does steps 3 to 5 itself, but fails if the old file is unreadable.

**Empty activity page with a healthy file** means no theme rows: the theme script is not scheduled.

**Confirm.** `curl -s http://127.0.0.1:7761/v1/activity | jq '.rows|length'`.

## Conversation API not answering

| Symptom | Checks | Cause and fix |
|---|---|---|
| Connection refused | `curl -s http://127.0.0.1:7761/v1/health`; log for `conversation API:` | Collector down, `--api none`, `--once`, or port in use (`ss -ltnp` or `lsof -i :7761`). Free the port and restart |
| Health ok, `ids` empty | `ls -l "$DB"`, integrity check | Wrong `[collect] db`, or damaged or empty warehouse |
| 404 `{}` for one story | Query `stories` and `events` for the `rel` | Story not ingested, has no events, is a reference run, or the id was not percent-encoded |
| 404 `{}` for everything | As above | Any database error is reported as 404 |
| Benchmarker shows nothing, API fine | Its `--conversations-url` | Point it at the API |
| MCP client cannot connect, API fine | `curl -s <api>/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"ping"}'` | 404: the collector predates the endpoint, upgrade it. 403: the client sent an `Origin` that does not name the host it called. 405: the client used GET; it must POST |
| An MCP tool says the thinking analytics "has not been built yet" | `ls -l "$(dirname "$DB")/analytics.db"` | The collector builds it after an ingest; `dbench analyse` builds it by hand |
| An MCP tool says it ran past its limit | The question | A `query_sql` scanning `events`, `calls` or `tools` without a `sk` filter; narrow it |
| `run_summary` has no summary figures | `problems` in its answer | No `summary.md` in the lake's copy yet (the run is still going, or was not collected), or the summary predates the new-work line |

## Code missing for a story

**Symptom.** `E-LAKE-NOT-COLLECTED`, `no such ref in the lake's code repository` (item `code`); the gallery cannot
build the story.

**Checks.**

```sh
git --git-dir "$STATE/code.git" for-each-ref 'refs/runs/<node>/<run id>/'
ls "$STATE/code.git/dbench-pending/<node>/<run id>" 2>/dev/null && echo owed
grep -E 'E-CODE|: code:' <collector log> | tail
jq '.stories["<n>"].commit' "$STATE/collected/<node>/<run id>/metrics.json"
curl -s -o /tmp/code.bundle -w '%{http_code}\n' -H "Authorization: Bearer $TOKEN" "$NODE_URL/v1/runs/code?run=<run id>"
dbench code-story-refs --state "$STATE"          # dry run
```

For a reference run use `reference` as `<node>`.

| Finding | Cause | Fix |
|---|---|---|
| Heads present, story ref missing, dry run says `ADD` | Bundle left the tag out | `dbench code-story-refs --state "$STATE" --apply` (writes refs only, for **all** runs listed; read the dry run first) |
| Dry run says `CANNOT ... does not hold` | The commit never arrived | Force a pull (below) |
| Record has no commit | The story did not record one | Nothing to restore |
| Node returns 404 `E-CODE-NO-REPO` | Work folder or `work_dir.txt` gone on the node. The collector treats this silently as "no code" | If the folder exists elsewhere, fix `work_dir.txt` or fetch by hand (below). Else restore from backup |
| `E-CODE-ENDPOINT-MISSING` | Old node | [Node too old](#node-too-old) |
| `E-CODE-BAD-BUNDLE` | Damaged bundle or missing prerequisite | Retried while pending. Check the node repository with `git fsck` |
| No ref at all, no pending file, no log line | Collector ran without `--scopes`, or the run became complete before | Run with `--scopes`; force a pull |

**Force a pull.** A complete, unchanged run is not asked again unless marked. Create the mark; the next feed look
retries it:

```sh
mkdir -p "$(dirname "$STATE/code.git/dbench-pending/<node>/<run id>")"
: > "$STATE/code.git/dbench-pending/<node>/<run id>"
```

**Fetch by hand** from a copy of the agent's repository or a bundle (stop the collector; `+` overwrites refs of this
run):

```sh
git --git-dir "$STATE/code.git" fetch --atomic --no-tags <path to repository or bundle> \
  '+refs/heads/*:refs/runs/<node>/<run id>/heads/*' \
  '+refs/tags/story-*:refs/runs/<node>/<run id>/story/*'
```

The harness tags are `story-NN`, so the story ref is `story/NN`.

**Old runs with a bundle in the lake:** `dbench code-import --state "$STATE"`. Warning: it sets every bundled run's
heads to the bundle's heads, even if newer heads are held. There is no dry run. Back up `code.git` first.

**Confirm.** `bench-lake "$STATE" workspace '<node>@<run id>' <story> "$(mktemp -d)"` says `found`.

## Damaged code.git

**Symptoms.** `git ...: fatal: ...` in code lines; `E-LAKE-GIT-FAILED`.

**Checks.** `git --git-dir "$STATE/code.git" fsck --full`.

**Fix.** Prefer a backup: stop the collector, move the damaged repository aside, copy the backup in. Without one:

1. Stop the collector. `mv "$STATE/code.git" <aside>/code.git.damaged`. **Keep it**: it may be the only copy.
2. `dbench code-import --state "$STATE"` recreates it from bundles still in the lake.
3. Fetch readable runs from the damaged copy, with the command above using its path.
4. For runs whose node still has the work folder, create pending marks.
5. Start the collector.

**Confirm.** `fsck` clean; compare `for-each-ref | wc -l` before and after. What is in neither source is lost.

## Damaged collection.json or point

| File | Symptom | Fix |
|---|---|---|
| `collection.json` unreadable or not JSON | `E-LAKE-MALFORMED` for `record:collection`; the copy ranks as having no note; the collector treats the run as new and may never complete it | Node still has the run: stop the collector, move the **whole run folder** aside, remove the point, start. Node no longer has it: restore the file from backup; otherwise there is no procedure |
| `points/<node>.json` damaged | `full look: <node>: no point` | Nothing: it is replaced |

## Error codes

Every `E-` code that `tools/dbench` collection and data code and `tools/bench-lake` can print.

| Code | Printed by | Meaning | Section |
|---|---|---|---|
| `E-NODE-UNREACHABLE` | collector | Node not reached, or not configured | [Node unreachable](#node-unreachable) |
| `E-NODE-OLD` | collector | Route missing (or another 404) | [Node too old](#node-too-old) |
| `E-NOT-A-RUN-PATH` | collector | Node listed a path that is not a run | [Missing](#node-or-run-missing-from-the-lake) |
| `E-REFERENCE-DEST` | collector | Reference path of the wrong shape | [Missing](#node-or-run-missing-from-the-lake) |
| `E-BLOB-SHORT` | collector | Blob ended short of the node's size | [File fails](#one-file-fails-every-pass) |
| `E-REFETCH-LIMIT` | collector | File started again too often | [File fails](#one-file-fails-every-pass) |
| `E-POINT-WRITE` | collector | Point not written or removed | [Points](#points-and-the-change-feed) |
| `E-BAD-EVENTS` | collector | Events reply broke the contract | [File fails](#one-file-fails-every-pass) |
| `E-NAME-NOT-ALLOWED` | node | Name not on the allow-list | [File fails](#one-file-fails-every-pass) |
| `E-OUTSIDE-RUN` | node | Link or path outside the run | [File fails](#one-file-fails-every-pass) |
| `E-BLOB-CHANGED` | node, collector | Blob rewritten during transfer. Handled by restarting | [File fails](#one-file-fails-every-pass) |
| `E-WHOLE-TOO-LARGE` | node | Whole file over 4 MiB | [File fails](#one-file-fails-every-pass) |
| `E-BAD-RUN-ID` | node | `run=` missing or invalid | Check the request or node name rules |
| `E-RUN-NOT-FOUND` | node | Not a run this node ran | [Missing](#node-or-run-missing-from-the-lake) |
| `E-CURSOR-REFUSED` | node | Cursor from another node or the future | [Points](#points-and-the-change-feed) |
| `E-BAD-CURSOR` | node (feed and events) | Malformed cursor | [Points](#points-and-the-change-feed). For a stream: move that stream file aside (collector stopped), so the saved cursor is no longer used |
| `E-BAD-LIMIT` | node | Feed limit out of range | Not sent by the collector's defaults |
| `E-BAD-STREAM` | node | Bad stream or story argument | Version mismatch: update |
| `E-CODE-NO-REPO` | node | Run has no repository | [Code missing](#code-missing-for-a-story) |
| `E-CODE-BAD-BUNDLE` | collector, `code-import` | Bundle refused by git | [Code missing](#code-missing-for-a-story) |
| `E-CODE-STORY-MISSING` | `code-import` | Record's commit not in the bundle | [Code missing](#code-missing-for-a-story) |
| `E-CODE-NO-RECORD` | collector, `code-import` | `metrics.json` unusable | Check the record in the lake; pull again |
| `E-CODE-NOT-A-RUN` | `code-import` | Bundle in a rejected folder | [Missing](#node-or-run-missing-from-the-lake) |
| `E-CODE-ENDPOINT-MISSING` | collector | Node has no code route | [Node too old](#node-too-old) |
| `E-CODE-BAD-STORY` | `code-import` | Non-numeric story key | Fix is in the record's producer. Other stories are imported |
| `E-LAKE-NOT-A-FOLDER`, `E-LAKE-STRAY`, `E-LAKE-SHALLOW`, `E-LAKE-BAD-PART`, `E-LAKE-NO-MARKER` | bench-lake `runs`, `records` | A folder that is not a run | [Missing](#node-or-run-missing-from-the-lake) |
| `E-LAKE-UNREADABLE` | bench-lake | Cannot read or list | [Lake unreadable](#lake-unreadable-or-mount-gone) |
| `E-LAKE-NO-RUN` | bench-lake | No such run or copy | [Missing](#node-or-run-missing-from-the-lake) |
| `E-LAKE-NOT-COLLECTED` | bench-lake | File or code ref not there | [Missing](#node-or-run-missing-from-the-lake), [Code](#code-missing-for-a-story) |
| `E-LAKE-NOT-A-FILE` | bench-lake | Link or folder in place of a file | Move the intruder aside; pull again |
| `E-LAKE-MALFORMED` | bench-lake | Bad JSON, text or gzip | Move the file aside and pull it again if the node has it |
| `E-LAKE-BAD-NAME` | bench-lake | Bad story or version argument | Correct the command |
| `E-LAKE-DEST-INSIDE-ROOT`, `E-LAKE-DEST-NOT-EMPTY` | bench-lake `workspace` | Bad destination | Use a new empty folder outside the lake |
| `E-LAKE-GIT-FAILED` | bench-lake `workspace` | git failed | [Damaged code.git](#damaged-codegit); check disk space and `git` on PATH |
| `E-CLASS-UNLISTED`, `E-CLASS-OVERLAP`, `E-RULE-UNUSED` | tests only (`collect.rs`) | The allow-list and the corpus of file names disagree | Developer fix |
