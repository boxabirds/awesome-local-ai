# The dbench suite: operating and repair manual

**Describes commit `0c8a7c95c`** (29 November 2026). Written from the source code. A statement marked **[unverified]** was not
confirmed. **No repair or installation procedure in this manual has been rehearsed**; read an entry to the end before acting.

This repository is public. The manual uses roles (`<node>`, `<collector-host>`, `<storage>`, `<state>`); keep your own machine
names, addresses and paths in a private page of your own.

## What the suite does

You queue a run. A **node** has a coding agent build an application story by story, and scores each story with tests the agent
never saw. The **collector** pulls every file and every commit from the nodes into the **lake** and a code repository, and builds
databases from them. The **benchmarker** shows the results. In the **gallery** you watch each build being tested and give your
verdict. The **monitor** watches for faults.

## Start here

| You want to | Read |
|---|---|
| See the whole system | [Architecture at three levels](architecture/c4.md), [component diagram](architecture/components.md) |
| Watch how things happen over time | [Explainers](explainers/index.html) |
| Repair something | [Find it by symptom](#repair) |
| Install it from nothing | [Installation](install/installation.md), [configuration](install/configuration.md) |
| Know what to back up | [Backup and restore](data/backup-and-restore.md) |

## Chapters

| Part | How it works | Data | Sequences |
|---|---|---|---|
| Nodes and jobs | [node](components/node.md), [command line](components/dbench-cli.md) | [control data](data/node-control-data.md) | [job lifecycle](architecture/seq-job-lifecycle.md) |
| Running and scoring | [harness](components/harness.md), [scoring](components/scoring.md), [sandbox](components/agent-sandbox.md) | [run records](data/run-records.md), [packs and combinations](data/packs-and-combinations.md) | [story and scoring](architecture/seq-story-and-scoring.md) |
| Collection and databases | [collector](components/collector.md), [bench-lake](components/bench-lake.md), [warehouse](components/warehouse.md) | [lake layout](data/lake-layout.md), [code repository](data/code-repository.md), [database schemas](data/warehouse-schema.md) | [collection](architecture/seq-collection.md) |
| Results and judging | [benchmarker](components/benchmarker.md), [gallery](components/gallery.md), [judging](components/judging.md) | [reviews and decisions](data/reviews-and-decisions.md) | [reporting and review](architecture/seq-reporting-and-review.md) |
| Operations | [monitor](components/monitor.md), [installation](install/installation.md), [configuration](install/configuration.md) | [backup and restore](data/backup-and-restore.md) | [operations](architecture/seq-operations.md) |

## Repair

| What is wrong | Read |
|---|---|
| A job does not start, stops, restarts or stays queued; a node does not answer | [Nodes](repair/node.md) |
| A story hangs or fails; scoring fails; the sandbox or browser fails | [Harness](repair/harness.md) |
| Results are not arriving; the lake or a database is damaged; code is missing for a story | [Collector and data](repair/collector-and-data.md) |
| The results page or the gallery is wrong, down or slow; recordings are missing; the AI judge fails | [Benchmarker and gallery](repair/benchmarker-and-gallery.md) |
| The monitor is silent or noisy; backups; a lost machine | [Monitor, backups and hosts](repair/monitor-backups-and-hosts.md) |

## Before you act: four things that can destroy data or expose secrets

| Action | Risk | Where |
|---|---|---|
| `git reset --hard` or `git clean` on a node's checkout | Destroys run records not yet collected | [Nodes](repair/node.md) |
| `git add` inside a run folder | A new run folder is not protected from git; held-out test detail could be committed | [Scoring](components/scoring.md) |
| Adding or removing a machine in the results page | Rewrites the node list and drops the collector's settings | [Benchmarker](components/benchmarker.md) |
| `dbench ingest --rebuild` | Can replace the warehouse with an empty or partial one | [Warehouse](components/warehouse.md) |

## Ahead of the described commit

One change described here is not in that commit or in any release yet (12 December 2026): the harness reads the macOS
power mode by name, limits a story's wait for a fit machine, and shows the wait in `progress.json`. The passages say
"from the release after `harness-v2026.11.08.1`" and give the released behaviour beside the new:
[harness, section 6.5](components/harness.md), [harness repair, 2.2](repair/harness.md),
[run records](data/run-records.md). When that change is committed, move the "describes commit" line and drop this note.

## Keeping this manual true

Update it when a change alters what a person repairing or installing relies on, with judgement about how much each batch of changes
matters. The rule is in the repository's `CLAUDE.md`, "Keep the dbench manual current". Move the "describes commit" line above only
after the changes up to that commit have been considered.
