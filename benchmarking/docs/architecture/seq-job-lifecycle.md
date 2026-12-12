# Job lifecycle: states and sequences

Documented from `main` at commit `0c8a7c95c`. Details: [node](../components/node.md),
[data](../data/node-control-data.md), [repair](../repair/node.md).

## Job states

```mermaid
stateDiagram-v2
    [*] --> queued : submit
    queued --> running : harness spawned
    queued --> failed : preparation failed
    queued --> cancelled : cancel
    running --> done : exit 0
    running --> queued : restart, unfit wait, or recovery
    running --> failed : exit 3, repeat, no restarts left
    running --> cancelled : cancel, harness gone
    done --> [*]
    failed --> [*]
    cancelled --> [*]
```

A job being prepared (pull, release choice) is still `queued` although it is the node's current job.

## Submit

```mermaid
sequenceDiagram
    actor O as Operator
    participant C as dbench submit
    participant L as Lake
    participant S as Node server
    participant D as dbench home
    O->>C: submit node, id, spec
    opt lake configured here
        C->>L: read runs marked invalid
    end
    opt partial rerun
        C->>L: bundle story refs, read metrics.json
    end
    C->>S: PUT /v1/jobs/id with spec and extras
    S->>S: parse and validate, resolve combination
    alt same id exists
        S-->>C: 200 same spec, or 409 different spec
    else new id
        S->>S: check install.env and harness entry
        S->>D: write inputs, then job record
        S-->>C: 201 job, state queued
        S->>S: log "submitted by", wake runner
    end
    C-->>O: result line
```

## Run one job

```mermaid
sequenceDiagram
    participant R as Runner
    participant G as git checkout
    participant D as dbench home
    participant H as Harness run.sh
    participant F as Run folder
    R->>R: take front of queue, set current job
    opt pull enabled
        R->>G: git pull --ff-only (failure is only noted)
    end
    R->>R: check install.env and inputs
    R->>D: choose and materialise the release
    R->>H: spawn bash in a new process group
    R->>D: save state running, attempt N
    loop every tree poll
        R->>R: remember descendants of the harness
    end
    H->>F: run.json, current_story, progress.json, metrics.json
    H->>D: output appended to the job log
    H-->>R: exit code
    R->>R: stop group members and leftovers
    R->>D: save done, failed, cancelled or queued
    R->>R: clear current job, sleep any backoff
```

## Restart after a failed attempt

```mermaid
sequenceDiagram
    participant H as Harness
    participant R as Runner
    participant D as Job record
    H-->>R: non-zero exit
    alt exit 3, missing resources
        R->>D: failed, no restart
    else exit 75, machine unfit
        R->>D: queued at front, attempt given back
        R->>R: sleep unfit backoff (300 s)
        R->>H: next attempt, same harness release
    else other exit
        R->>R: build signature and count recorded stories
        alt same signature and no new story
            R->>D: failed, same failure twice
        else attempt greater than max restarts
            R->>D: failed, all restarts used
        else
            R->>D: queued at front, save last_failure
            R->>R: sleep restart backoff (30 s)
            R->>H: next attempt, same harness release
        end
    end
```

A cancel asked at any point wins over these rules: the job ends `cancelled`.

## Server restart with the harness still alive

```mermaid
sequenceDiagram
    participant M as Service manager
    participant A as Old server
    participant H as Harness group
    participant B as New server
    participant D as dbench home
    M->>A: SIGTERM or crash
    Note over A,H: the harness is not signalled and keeps running
    M->>B: start
    B->>D: read token, jobs, hold.json
    B->>H: is the recorded group alive, same boot?
    H-->>B: alive
    B->>D: note "adopted running harness"
    B->>B: serve HTTP, runner supervises first
    opt cancel was asked before
        B->>H: SIGTERM, later SIGKILL
    end
    loop every 2 s
        B->>H: group still there?
    end
    H-->>B: group gone, exit code unknown
    B->>D: queued at front (or cancelled)
    opt queued and node not held
        B->>H: new attempt resumes the run
    end
```

## Machine reboot, or server and harness both lost

```mermaid
sequenceDiagram
    participant B as New server
    participant D as dbench home
    participant OS as Operating system
    participant H as Harness
    B->>D: load job recorded running
    B->>OS: boot time and process group check
    OS-->>B: group gone, or boot time differs
    alt cancel was asked
        B->>D: cancelled
    else attempt greater than max restarts
        B->>D: failed
    else
        B->>D: queued at front
        B->>H: next attempt, same harness release
        H->>H: resume at first unfinished story
    end
```

The queue order after a restart is rebuilt from submission order. Earlier `move` commands are lost.

## Cancel

```mermaid
sequenceDiagram
    actor O as Operator
    participant S as Node server
    participant H as Harness group
    participant R as Runner
    O->>S: POST cancel with reason
    alt job queued
        S->>S: cancelled, removed from queue
        S-->>O: 200
    else job running
        S->>S: set cancel_requested and cancel_reason
        S->>H: SIGTERM to the group
        S-->>O: 202
        H->>H: exit trap stops model server, exit 143
        opt still alive after the grace (20 s)
            S->>H: SIGKILL to the group
        end
        H-->>R: exit
        R->>R: stop leftover processes
        R->>R: state cancelled, take next job
    else done or failed
        S-->>O: 409
    end
```

## Skip a story

```mermaid
sequenceDiagram
    actor O as Operator
    participant S as Node server
    participant F as Run folder
    participant H as Harness drive.py
    participant A as Agent
    O->>S: POST skip-story N with reason
    S->>F: read current_story
    alt job not running or N is not current
        S-->>O: 409
    else
        S->>F: write control/skip-story.json
        S-->>O: 202
        H->>F: poll every 5 s
        H->>A: stop the agent
        H->>H: gates and held-out tests, story PARTIAL
        H->>F: rename to skip-story-N.applied.json
        H->>H: continue with the next story
    end
```

If the agent finishes first, the harness renames the request to `skip-story-N.too-late.json` and records `DONE`.
A request that is waiting when a restarted harness reaches that story ends it without starting the agent again.

## Hold and release

```mermaid
sequenceDiagram
    actor O as Operator
    participant S as Node server
    participant D as dbench home
    participant R as Runner
    O->>S: POST hold with reason
    S->>D: write hold.json
    S-->>O: 200 with current job
    Note over R: the current job carries on
    R->>R: job ends, take next returns nothing
    R->>R: sleep until woken
    opt server restarted while held
        S->>D: read hold.json, still held
    end
    O->>S: POST release
    S->>D: delete hold.json
    S->>R: wake
    S-->>O: 200
    R->>R: take front of queue
```

## Harness release selection

First attempt of a job:

```mermaid
sequenceDiagram
    participant R as Runner
    participant G as git checkout
    participant D as releases folder
    participant J as Job record
    opt pull enabled
        R->>G: fetch tags and origin main
    end
    R->>G: list harness-v tags merged into origin main
    alt a release exists
        R->>G: commit of the newest tag
        alt folder with matching RELEASE.json
            R->>D: use it
        else
            R->>G: read checks.toml, git archive harness paths
            R->>D: unpack, check files, manifest, read-only, rename
        end
        R->>J: harness release tag and commit
    else none, allow-unreleased
        R->>J: harness unreleased
    else none
        R->>J: failed, no harness release
    end
    opt a harness was chosen
        R->>D: prune old release folders
    end
```

A later attempt of the same job:

```mermaid
sequenceDiagram
    participant R as Runner
    participant J as Job record
    participant G as git checkout
    participant D as releases folder
    R->>J: read stored harness
    alt unreleased
        R->>R: use the checkout harness
    else release, manifest present
        R->>D: check manifest commit, use it
    else release, folder gone
        R->>G: does the tag still name the commit?
        alt yes
            R->>D: materialise again
        else moved or deleted
            R->>J: failed, will not switch harness
        end
    end
```
