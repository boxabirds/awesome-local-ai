# Sequences: reporting and review

Documented at commit `0c8a7c95c`. Details and sources:
[benchmarker](../components/benchmarker.md), [gallery](../components/gallery.md),
[judging](../components/judging.md), [data](../data/reviews-and-decisions.md).

## 1. Page load to result rows

The server reads its sources on its own timers. A page request reads memory only
(`tools/benchmarker/server/main.ts`).

### 1a. Background refresh

```mermaid
sequenceDiagram
  participant S as benchmarker server
  participant L as bench-lake
  participant P as private checkout
  participant D as dbench command
  participant A as conversation API
  loop 60 s after each read ends
    S->>L: records
    L-->>S: preferred copies and decisions
    S->>P: git fetch tags, count tests per story
    Note over S: on failure keep the last load
  end
  loop 10 s after each read ends
    S->>D: status --json
    D-->>S: jobs per reachable node
  end
  loop 10 s after each read ends
    S->>A: GET /v1/conversations
    A-->>S: ids and complete ids
  end
```

### 1b. The browser

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as benchmarker server
  B->>S: GET /
  S-->>B: index.html, no-store
  B->>S: GET /assets files
  S-->>B: cached for a year
  loop every 5 s
    B->>S: GET /api/state
    S->>S: buildFullRows, drop invalid runs
    S-->>B: State with rows and machines
    alt buildId differs from the page's
      B->>S: GET / and its script
      B->>B: reload once both load
    else no good poll for 20 s
      B->>B: grey page, red banner
    end
  end
```

## 2. Queue or stop a job from the web page

```mermaid
sequenceDiagram
  actor U as Person
  participant B as Browser
  participant S as benchmarker server
  participant D as dbench command
  participant N as node API
  U->>B: Queue form, or Stop then confirm
  B->>S: POST /api/jobs or .../cancel, header X-Benchmarker
  alt header or origin not accepted
    S-->>B: 403
  else accepted
    S->>S: check names
    S->>D: submit, or cancel with a fixed reason
    D->>N: HTTP with the node token
    N-->>D: 201, 200, 202 or an error
    D-->>S: output and exit code
    S->>D: status --json
    S-->>B: 200 or 400 with message
    B->>S: GET /api/machines and /api/state
  end
```

- Restart first runs `status --json` to copy the old job's spec, then `submit` under `<id>-againN`.
  It does not copy `stories`, `from_run`, `from_story` or `server_env`.
- A running job's cancel answers 202: the node is still stopping it. The next status read shows the
  result.
- Nothing retries. The node refuses a reused id with a different spec (409).

## 3. Gallery build and record

### 3a. Preparing and recording in the background

```mermaid
sequenceDiagram
  participant G as gallery
  participant L as lake and code.git
  participant C as cache folder
  participant N as npm
  participant T as Playwright suite
  participant R as recordings folder
  G->>L: list runs and decisions
  G->>R: which stories are already recorded
  loop each build, 3 prepared at once
    G->>L: workspace at the review story
    L-->>C: checkout
    G->>N: npm ci without scripts, npm run build
    loop each story on the build, one at a time
      G->>R: delete and make the folder
      G->>T: playwright test, port 19811
      T-->>R: report.json, traces, videos
      Note over G,T: up to 3 attempts
    end
    G->>C: remove node_modules and build output
  end
  loop every 60 s
    G->>L: reload runs, add newly reviewable ones
  end
```

### 3b. Opening a build

```mermaid
sequenceDiagram
  actor U as Person
  participant B as Browser
  participant G as gallery
  participant W as wrangler dev
  participant P as build proxy
  U->>B: Open
  B->>G: POST open
  G->>G: check out the code if needed
  G-->>B: state preparing
  G->>G: install and build if needed
  G->>W: start on 127.0.0.1 port 7851+n
  loop until it answers, limit 180 s
    G->>W: GET /
  end
  G->>P: listen on port 7801+n
  B->>G: poll status
  G-->>B: running, port
  B->>P: GET the app
  P->>W: forward
  P-->>B: page with shim and banner
  loop every 3 s
    G->>W: health check, stop after 2 misses
  end
```

## 4. A person's verdict on a test

```mermaid
sequenceDiagram
  actor U as Reviewer
  participant B as review page
  participant G as gallery
  participant R as recordings
  participant F as story-reviews.csv
  B->>G: GET paths for story and build
  G-->>B: titles only, answered false
  U->>B: pick a test
  B->>G: GET walkthrough and tasks
  G->>R: read trace.zip
  G-->>B: steps without errors
  B->>G: GET frames
  U->>B: pass, fail or skip
  B->>G: POST /api/review/set
  G->>R: read the automated status
  G->>G: pass or fail becomes agree or disagree
  G->>F: rewrite file, rename into place
  G-->>B: saved, verdict, and result if answered
  B-->>U: automated result beside theirs
```

- `skip` and a note alone are saved and reveal nothing.
- Clearing a verdict hides the result again.
- If the save fails the page shows `NOT SAVED: ...`.

## 5. An AI judge run (`judge.py`)

### 5a. Making the blind package

```mermaid
sequenceDiagram
  actor U as Operator
  participant J as judge.py
  participant L as bench-lake
  participant G as grading_package.py
  participant X as agent-sandbox
  participant F as state folder
  U->>J: two run ids, name, label
  J->>F: check /state/ is git-ignored, name unused
  loop each build
    J->>L: preferred copy and workspace
    J->>J: refuse a scorer fault or wrong commit
    J->>F: source repository and claims
  end
  J->>G: build package
  G->>F: package A and B, key outside it
  J->>F: real commit logs, scrubbed
  J->>X: npm ci in suite and both builds, npm registry only
```

### 5b. Judging and un-blinding

```mermaid
sequenceDiagram
  participant J as judge.py
  participant F as state folder
  participant X as agent-sandbox
  participant C as Codex
  participant M as model API
  participant K as judge_collect.py
  loop each repeat
    J->>F: clone package, copy Codex login
    J->>X: run Codex with the kickoff text
    X->>C: start in the box folder
    C->>M: requests through the proxy
    C->>F: four output files
    J->>F: copy outputs and transcript to results
    J->>K: results folder and key
    K->>K: check rows, look for forbidden paths
    K->>F: report.md with build names
  end
```
