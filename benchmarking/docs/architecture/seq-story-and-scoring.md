# Sequences and states: story, scoring, intervention, partial rerun

Code described: checked-out `main`, commit `0c8a7c95c`. Words are defined in
[harness.md](../components/harness.md#1-words-used-here). Constants are listed in
[harness.md](../components/harness.md#67-constants) and [scoring.md](../components/scoring.md#constants).

## 1. Job start (`run.sh`)

```mermaid
sequenceDiagram
  participant D as dbench runner
  participant R as run.sh
  participant G as guards
  participant S as model server
  participant P as drive.py
  D->>R: bash run.sh (release harness)
  R->>G: installed config, machine fit
  R->>G: sandbox identity, browsers
  R->>G: preflight --once
  R->>G: sweep of unscored runs
  R->>S: start, output to server.log
  loop until ready, at most 900 s
    R->>S: GET /v1/models
  end
  R->>R: identity, engine settings, run.json
  R->>R: record "started"
  R->>P: drive.py
  P-->>R: exit code
  R->>S: stop (exit trap)
  R-->>D: exit code
```

Source: `run.sh`. A cloud install skips the server.

## 2. A story, from prompt to held-out result

```mermaid
sequenceDiagram
  participant P as drive.py
  participant W as workspace repo
  participant A as agent (sandbox)
  participant M as model server
  participant T as suite
  participant F as run folder
  P->>F: current_story, prompt.md
  P->>W: commit PROGRESS.md
  P->>F: base-commit
  P->>P: wait for power and thermal (at most 1800 s, then exit 1)
  P->>A: start session with prompt
  loop model calls and tools
    A->>M: request
    A->>W: edit, test, commit
    A-->>P: event line
    P->>F: agent-events.jsonl
  end
  A-->>P: session ends
  P->>P: finished? (DONE line, hash, clean)
  P->>W: restore spec if changed
  P->>W: gate: install and scripts
  P->>F: gate.json
  P->>T: build, then playwright test
  T-->>F: accept.json, summary
  P->>W: snapshot commit, tag story-NN
  P->>F: metrics.json, progress.json
```

Source: `drive.main`, `drive.run_story_agent`, `gates.gate`, `gates.accept`. Watchers run beside the session:
conditions every 30 s, progress every 60 s, skip every 5 s, hang guard every 30 s.

## 3. The stop rule

```mermaid
flowchart TD
  start["session ends"] --> guard{"guard abort or skip?"}
  guard -->|yes| out["leave the loop"]
  guard -->|no| err{"ended in error?"}
  err -->|yes| res{"not stalled, session known,<br/>resumes below 3?"}
  res -->|yes| fork["wait 60 s, fork, continue"]
  res -->|no| out
  err -->|no| stall{"stalled or no session?"}
  stall -->|yes| out
  stall -->|no| fin{"verified DONE line?"}
  fin -->|yes| out
  fin -->|no| tool{"tool call as text, count below 3?"}
  tool -->|yes| msg["send stop message, same session"]
  tool -->|no| sent{"message already sent?"}
  sent -->|no| msg
  sent -->|yes| cap["cap: PARTIAL"]
  cap --> out
  fork --> start
  msg --> start
```

Source: `drive.run_story_agent`. If the reply check itself raises, the loop is left and `end_reason` is
`harness-fault`.

## 4. Story states

```mermaid
stateDiagram-v2
  direction LR
  [*] --> pending
  pending --> running: starts
  running --> DONE: no skip
  running --> PARTIAL: skip
  running --> NotRecorded: abort
  NotRecorded --> running: retry
  DONE --> [*]
  PARTIAL --> [*]
```

| Label | Meaning |
|---|---|
| `no skip` | the session loop ended and nothing recorded a skip |
| `skip` | operator skip, 4 h cap, or a second stop without a verified finish |
| `abort` | guard (exit 75), no model call (exit 1), or a harness crash |
| `retry` | the next attempt of the run; the agent's session is continued if the log holds one |

`DONE` does not always mean the agent finished properly: a stalled story, or one given up after errors, is also
`DONE` because no skip was recorded (`status = PARTIAL if skip else DONE`). Read `end_reason`.

## 5. Interventions and waits

### 5.1 Operator skip

```mermaid
sequenceDiagram
  participant O as operator
  participant D as dbench serve
  participant C as run folder
  participant K as SkipWatcher
  participant A as agent
  O->>D: skip-story --story N --reason
  D->>C: read current_story
  alt not running that story
    D-->>O: 409
  else running
    D->>C: control/skip-story.json
    D-->>O: 202
    K->>C: poll every 5 s
    K->>A: SIGTERM workspace processes
    K-->>K: no resume, no message
    K->>C: gate, score, PARTIAL
    K->>C: rename to .applied.json
  end
```

A request that arrives after the agent finished is renamed `.too-late.json`. A request waiting at a restart ends
the story from its log without starting the agent.

### 5.2 Swap or memory guard

```mermaid
sequenceDiagram
  participant S as ConditionSampler
  participant P as drive.py
  participant R as run.sh
  participant D as dbench
  S->>S: swap +4 GB or free below 8 %
  S->>P: abort, kill workspace processes
  P->>P: write machine-unfit.json
  P-->>R: exit 75
  R-->>D: exit 75
  D->>D: wait 300 s, attempt not counted
  D->>R: start again
  R->>R: machine_fit.py
  alt still unfit
    R-->>D: exit 75
  else recovered
    R->>P: remove marker, run story again
  end
```

### 5.3 Run states

```mermaid
stateDiagram-v2
  [*] --> started: record_event started
  started --> finished: all steps done
  started --> failed: non-zero exit
  started --> stopped: SIGINT or SIGTERM
  failed --> started: restart
  stopped --> started: resubmit
  finished --> [*]
```

These are the values of `run-status.json`, written only with `--record`. A refusal before the `started` event
writes `failed` directly. The dbench job has its own states: `queued`, `running`, `done`, `failed`, `cancelled`.

### 5.4 Fault handling after a story

```mermaid
flowchart TD
  rec["story recorded"] --> hf{"harness_fault in gate or score?"}
  hf -->|no| next["next story"]
  hf -->|yes| e3["exit 3"]
  e3 --> fail["dbench: job failed, no restart"]
  fail --> fix["fix the machine, submit again"]
  fix --> next
```

The story with void scores stays in `processed`: a new attempt goes to the next story.

## 6. End of run: finalize

```mermaid
sequenceDiagram
  participant R as run.sh
  participant F as finalize.py
  participant G as tagsuite.py
  participant S as rescore.py
  participant L as run folder
  R->>L: report.py: summary.md
  R->>F: finalize run
  F->>L: containment scan, record repair
  F->>G: suite at pack_ref
  F->>S: rescore --final
  S->>S: clone, worktree at final commit
  S->>S: install, build, score
  S->>S: two repeats of failed and sampled
  S->>L: rescore/version/
  F->>F: guard against live score
  alt fault or flagged
    F->>L: move to rescore-spoiled/
  end
  F->>L: finalize.json
  R->>L: record "finished"
  R->>F: --release-work
  R->>R: sweep other runs
```

Source: `finalize.finalize`, `rescore.main`, `run.sh` last lines.

## 7. Score states

```mermaid
stateDiagram-v2
  [*] --> none: run ended
  none --> done: re-score passes guard
  none --> failed: fault or error
  none --> flagged: guard
  failed --> done: retry passes
  flagged --> done: retry passes
  failed --> person: not retryable or 5 attempts
  flagged --> person: 5 attempts
  person --> done: hand run passes
  done --> none: run went on past it
```

`person` stands for `needs_person: true`. Attempts are counted per suite version.

## 8. Partial rerun

```mermaid
sequenceDiagram
  participant O as operator
  participant H as submit host
  participant L as lake
  participant N as node dbench
  participant R as run.sh
  participant P as drive.py
  O->>H: dbench submit --from-run R
  H->>L: bundle of story refs below N
  H->>L: metrics.json of R
  H->>N: job and inputs
  N->>N: store code.bundle, metrics.json
  N->>R: --from-run --from-code --from-metrics
  R->>P: same flags
  P->>P: base = story processed before N
  P->>P: fetch, reset, prune, spec update
  P->>P: npm ci, score base into base/
  P->>P: run story N (and later with --from-story)
```

Source: `tools/dbench/src/job_inputs.rs`, `drive.known_good_base`, `drive.setup_workspace_from`. See the
[defect about the missing story ref](../components/harness.md#11-partial-reruns).

## 9. Harness release reaching a node

```mermaid
sequenceDiagram
  participant M as maintainer
  participant G as origin
  participant N as node dbench
  participant R as release dir
  participant J as job
  M->>M: dbench harness-release (all checks)
  M->>G: push tag harness-v...
  J->>N: new job starts
  N->>G: git pull, fetch tags
  N->>R: git archive of harness paths
  N->>J: run.sh from R, results root = checkout
  Note over N,J: restarts keep the same release
```
