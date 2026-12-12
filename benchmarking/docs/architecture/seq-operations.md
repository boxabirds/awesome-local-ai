# Operations sequences

Read from the source at commit `0c8a7c95c`. Steps marked "deployment" have no code in this repository; they describe
the live setup of 29 Nov 2026 in generic form.

- [Monitor tick to notification](#monitor-tick-to-notification)
- [Triage](#triage)
- [Nightly backup](#nightly-backup)
- [Offsite copy](#offsite-copy)
- [Upgrade of a node](#upgrade-of-a-node)
- [Upgrade of the collector host](#upgrade-of-the-collector-host)

## Monitor tick to notification

### Gathering (`ops/monitor/monitor.py`, `tick`)

```mermaid
sequenceDiagram
  participant T as Timer
  participant M as monitor.py
  participant D as dbench CLI
  participant N as Nodes
  participant B as Benchmarker
  participant G as Git remote
  participant L as bench-lake
  T->>M: start, every 600 s
  M->>M: load detector.json
  M->>D: status and nodes as JSON
  D->>N: HTTP with token
  N-->>D: jobs and node facts
  D-->>M: per node
  M->>B: GET /api/faults and /api/state
  B-->>M: faults, updatedAt
  M->>G: git fetch origin main
  G-->>M: new commits
  M->>L: records
  L-->>M: runs and watched documents
```

### Reporting

```mermaid
sequenceDiagram
  participant M as monitor.py
  participant F as Files in ops
  participant R as Remote Mac
  participant P as Publisher (deployment)
  participant C as Console program (deployment)
  M->>M: drop seen ids, redact names
  M->>F: append monitor-log.jsonl
  M->>R: ssh memory sample, if serving a model
  M->>F: write monitor-status.json
  M->>M: osascript notification (macOS only)
  M->>F: write detector.json
  M-->>P: tick ends
  P->>F: read urgent records of last 24 h
  P->>P: write alerts file over HTTP
  C->>P: poll alerts file
  C->>C: notify once per id, report if stale
```

On Linux the `osascript` step does nothing. The publisher and console program are the only delivery.

## Triage

`ops/monitor/triage.py`. Not scheduled in the live deployment.

```mermaid
sequenceDiagram
  participant T as Timer
  participant R as triage.py
  participant F as monitor files
  participant C as claude -p
  participant G as Git remote
  T->>R: start, every 1800 s
  R->>F: lock triage.lock
  R->>F: read log from triaged_through
  R->>F: write pending.jsonl, up to 150 lines
  R->>C: prompt, tool allow-list, 1500 s limit
  C->>F: edit anomaly-tracking.md
  C-->>R: JSON result
  R->>F: save triage-last-output.txt
  alt outcome ok
    R->>R: advance triaged_through
    R->>R: run privacy test
    R->>G: commit by path, push with rebase
  else usage_limit or failed
    R->>R: keep triaged_through
  end
  R->>F: write triage.json
```

If the privacy test fails, the edit is discarded but `triaged_through` has already advanced.

## Nightly backup

Deployment. The storage host starts it and only reads from the collector host.

```mermaid
sequenceDiagram
  participant T as Timer on storage
  participant P as Pull job
  participant H as Collector host
  participant S as Backup share
  participant A as Alerting
  T->>P: start, daily
  P->>P: take lock
  P->>H: rsync state, private checkout, config
  H-->>S: files into current
  P->>H: SQLite online backup of both databases
  H-->>S: fetch copies
  P->>S: integrity_check each copy
  P->>H: for-each-ref, then git bundle of all refs
  H-->>S: code.refs and code.bundle
  P->>H: remove scratch copies
  P->>S: record success time per good part
  P->>S: dated snapshot
  P->>A: success times as metrics
  A->>A: alert if older than 36 h or absent
```

The lake is not in this flow: the state folder holds only a link to it.

## Offsite copy

Deployment.

```mermaid
sequenceDiagram
  participant T as Timer on storage
  participant O as Offsite job
  participant D as Encrypted disk
  participant A as Alerting
  T->>O: start, after the pull
  O->>D: find disk by label
  alt no disk attached
    O->>A: skip, success time keeps ageing
  else disk present
    O->>O: take lock
    O->>D: unlock and mount
    O->>D: snapshot each share and send it
    O->>D: verify received copy of each newest snapshot
    O->>A: success time, only if all verified
    O->>D: unmount and lock
  end
```

## Upgrade of a node

`ops/dbench/rollout.sh`, run on a Mac with a clean `tools/dbench`.

```mermaid
sequenceDiagram
  participant O as Operator
  participant R as rollout.sh
  participant N as Node server
  participant S as Node over SSH
  O->>R: node names
  R->>N: dbench nodes, os arch version job
  R->>R: build once per os and arch
  alt job running
    R-->>O: skipped, exit 3 at end
  else idle
    R->>N: hold, unless held already
    R->>N: check again that no job started
    R->>S: scp binary as name.incoming
    R->>S: keep old as name.before-id, rename new
    S->>N: restart the service
    R->>N: poll until new version and status ok
    R->>N: release, only its own hold
    R-->>O: on new commit
  end
```

A failure leaves the node held and stops the rollout. A hold does not end a running harness; a server restart would
requeue its job, which is why a busy node is skipped.

## Upgrade of the collector host

No script in this repository. Order: all nodes first.

### Binaries and collector

```mermaid
sequenceDiagram
  participant O as Operator
  participant B as Build machine
  participant H as Collector host
  participant C as Collector service
  participant N as Nodes
  O->>N: upgrade every node first
  O->>B: build from a clean commit
  B->>B: check version names the commit
  B->>H: copy dbench, collector, bench-lake as new
  H->>H: run new binary with version flag
  H->>H: keep old as before-commit, rename new
  O->>C: restart
  C->>N: next pass, change feed
  N-->>C: changed runs
  C->>H: points updated, warehouse ingested
  O->>H: read journal and points times
```

### Web services

```mermaid
sequenceDiagram
  participant O as Operator
  participant H as Collector host
  participant G as Gallery
  participant W as Benchmarker
  participant M as Monitor timer
  O->>H: fast-forward checkouts
  O->>H: build vidi-gallery
  O->>G: restart, opened builds stop
  G-->>O: review page answers 200
  O->>H: bun install and build page
  O->>W: restart
  W-->>O: api state shows rows
  M->>H: next tick runs the new monitor code
  O->>H: read monitor-status.json
```

Rollback: rename the kept binaries back and restart; restore the database copy if its schema changed
([installation](../install/installation.md#upgrade-and-rollback)).
