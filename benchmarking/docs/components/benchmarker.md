# Benchmarker (web app, port 7760)

Source: `tools/benchmarker`. Documented at commit `0c8a7c95c`.

Related: [gallery](gallery.md), [judging](judging.md),
[reviews and decisions](../data/reviews-and-decisions.md),
[sequences](../architecture/seq-reporting-and-review.md),
[repair](../repair/benchmarker-and-gallery.md).

## 1. Purpose

One web page that shows every benchmark run: status, held-out score, cost, speed, conversations and
links to the review gallery. It also queues, stops, removes and restarts jobs on nodes, and adds and
removes nodes.

It keeps no database. Everything it shows is read again from its sources and held in memory.

### Placeholders used here

| Name | Meaning |
|---|---|
| `<repo>` | the public checkout (this repository) |
| `<state>` | the state folder (`collected`, `reference`, `annotations`, ...) |
| `<private>` | the private checkout. By default a folder beside `<repo>`; its fixed name is in `server/main.ts` |
| `<collector-host>` | the host that runs the collector and the web pages |
| `<node>` | a benchmark node |

## 2. Components

```mermaid
flowchart LR
  subgraph browser [Browser]
    page[React page, SWR]
  end
  subgraph server [benchmarker server]
    main[main.ts: routes, timers]
    sources[sources.ts]
    domain[domain.ts: rows]
    faults[faults.ts]
    ops[ops.ts and machines.ts]
    conv[conversations.ts]
    rec[recordRoutes.ts]
    mcp[mcp.ts and mcpTools.ts]
  end
  lake[bench-lake records]
  files[bench.json and private tags]
  cli[dbench command]
  api[conversation API 7761]
  node[node API 7717]
  toml[nodes.toml]
  page --> main
  main --> sources
  sources --> lake
  sources --> files
  sources --> cli
  main --> domain
  main --> faults
  main --> rec
  main --> mcp
  mcp --> domain
  main --> ops
  ops --> cli
  ops --> toml
  ops --> node
  main --> conv
  conv --> api
  cli --> node
```

| File | Responsibility |
|---|---|
| `server/main.ts` | command line, timers, all HTTP routes, static files |
| `server/sources.ts` | runs `bench-lake` and `dbench status`, reads `bench.json`, counts held-out tests per story |
| `server/domain.ts` | pure functions: records plus jobs become rows |
| `server/faults.ts` | pure functions: the fault feed |
| `server/ops.ts` | node list, add, remove, submit, cancel, restart (real and fixture versions) |
| `server/machines.ts` | parse and write `nodes.toml`, add-a-machine steps, restart job id |
| `server/conversations.ts` | proxy to the conversation API, and a fixture store for tests |
| `server/recordRoutes.ts` | serves a run's result documents |
| `server/mcp.ts`, `server/mcpTools.ts` | the read-only MCP endpoint `POST /mcp` and its four tools (section 18) |
| `shared/*.ts` | types and view logic used by both sides (`types.ts`, `routes.ts`, `stats.ts`, `overviewView.ts`, `runView.ts`, `dashboardView.ts`, ...) |
| `src/` | the React page |

## 3. Command line

`bun server/main.ts [flags]` (parsed in `main.ts`).

| Flag | Default | Meaning |
|---|---|---|
| `--repo` | three folders above `server/` | host checkout. Only `benchmarks/<pack>/bench.json` is read from it |
| `--lake` | `<repo>/../<private>/state` | the state folder given to `bench-lake` |
| `--bench-lake` | `<repo>/tools/target/release/bench-lake` | the lake reader command |
| `--port` | `7760` (`DEFAULT_PORT`) | listen port |
| `--bind` | `127.0.0.1` | listen address. `0.0.0.0` opens it to the network, buttons included |
| `--judge-url` | `http://127.0.0.1:7800/review` | base of every Judge link. The browser uses it, so it must be reachable from the browser |
| `--private` | `<repo>/../<private>` | private checkout, for held-out test counts per suite tag |
| `--conversations-url` | `http://127.0.0.1:7761` | conversation API to proxy |
| `--dist` | `tools/benchmarker/dist` | built page to serve |
| `--fixture` | none | test mode: fixed data from a JSON file, no lake, no dbench |

The server reads no environment variable of its own. It needs `PATH` to find `dbench`, `git` and
`ssh`, and `HOME` to find `~/.config/dbench/nodes.toml`. `bench-lake annotate` is never called by it.

Start-up log line:

```
benchmarker: http://<bind>:<port>  (build <id>, repo <repo>, lake <lake or "default">)
```

## 4. Build, install, upgrade, rollback

Runtime: `package.json` declares `bun >=1.2` and `start` runs `bun server/main.ts`. The README says
Node 24 or later. Both services definitions seen use bun. Running under Node was not tested here
**[unverified]**.

```bash
cd <repo>/tools/benchmarker && bun install && bun run build   # writes dist/ and dist/build-id.txt
cd <repo>/tools && cargo build --release -p bench-lake        # writes tools/target/release/bench-lake
cd <repo>/tools/benchmarker && bun server/main.ts             # then open http://127.0.0.1:7760
```

### macOS service

`ops/services/install.sh benchmarker` writes the LaunchAgent `com.awesome-local-ai.benchmarker`
(`KeepAlive`, 10 s throttle `THROTTLE_S`), passing `--repo`, `--port 7760` and
`--judge-url http://127.0.0.1:7800/review`. It passes no `--lake`, `--private` or `--bind`, so the
defaults apply. Logs: `ops/service-state/com.awesome-local-ai.benchmarker.{out,err}.log`.
Restart: `launchctl kickstart -k gui/$(id -u)/com.awesome-local-ai.benchmarker`.

### Linux service

This repository holds **no** installer for a Linux benchmarker service. The deployment of record uses
a systemd user unit named `benchmarker.service`, defined by a script kept outside this repository
**[unverified here: the live host was not read]**. An equivalent unit, assembled from the flags above:

```ini
[Unit]
Description=benchmarker

[Service]
WorkingDirectory=<app folder holding server/, shared/, package.json>
Environment=PATH=%h/.local/bin:%h/.bun/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=%h/.bun/bin/bun server/main.ts --repo <checkout> --lake <state> --private <private> \
  --bench-lake <path to bench-lake> --dist <built dist> --bind <address> --port 7760 \
  --judge-url http://<collector-host>:7800/review --conversations-url http://<api address>:7761
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
```

Two things to know about a copied deployment:

- `--repo` may be a folder that holds only the `bench.json` files. Then a new suite tag (`pack_ref`)
  is not seen until those files are copied again.
- `loginctl enable-linger` is needed or user services stop at logout and do not start at boot.

### Upgrade

| Changed | Needed |
|---|---|
| only `src/` or `shared/` used by the page | `bun run build`. Open tabs reload themselves when the build id changes |
| `server/` or `shared/` used by the server | build, then restart the service |
| `bench-lake` | rebuild it. The server runs it afresh every minute |

While `vite build` rewrites `dist/`, requests may get 404. The page only reloads after both `/` and
its script load (`reloadWhenLoadable`, `src/useBenchState.ts`).

### Rollback

There is no release mechanism and no database. Check out or copy the older source, build, restart.
Keep a copy of `dist/` and of the `bench-lake` binary before replacing them.

## 5. Data sources, refresh and caching

| Source | Command or call | Period | Time limit | On failure |
|---|---|---|---|---|
| lake | `<bench-lake> <state> records` | `FETCH_EVERY_MS` 60 s | `BENCH_LAKE_TIMEOUT_MS` 120 s, 1 GiB output | last load kept; `fetchError`; log line |
| suite versions | `<repo>/benchmarks/<pack>/bench.json`, field `pack_ref` | with the lake | none | `""` for that pack |
| test counts | `git -C <private> fetch -q --tags`, `ls-tree`, `show <tag>:packs/<pack>/acceptance/tests/...` | with the lake | `GIT_TIMEOUT_MS` 120 s | fetch errors ignored; unknown tag left out |
| jobs | `dbench status --json` | `DBENCH_EVERY_MS` 10 s, and after every change | `DBENCH_TIMEOUT_MS` 60 s | last jobs kept; `dbenchError` |
| conversations present | `GET <conversations-url>/v1/conversations` | `CONVERSATIONS_EVERY_MS` 10 s | `FETCH_TIMEOUT_MS` 10 s | set to null |
| machine list | `dbench nodes --json` | on each `/api/machines` and `/api/faults` | `TIMEOUT_MS` 60 s | every node shown unreachable |

Notes on the timers (`every()` in `main.ts`):

- The next run is scheduled after the previous one ends, so runs never overlap. The real period is
  the run time plus the interval.
- Until the first lake read ends, `/api/state` has no rows.
- Test counts are cached for ever per `<pack>@<tag>` (`flowCache`).
- Rows are rebuilt from memory on **every** `/api/state` and `/api/faults` request. There is no row cache.
- A failed lake read keeps the old data. A *successful* read of a missing lake does not: see below.

**A missing lake is not an error.** If `collected` is absent or a dangling link, `bench-lake records`
exits 0 with `"status":"found"`, `"runs":[]` and `"missing_roots":["collected","reference"]`
(checked on 29 Nov 2026 with the local build on an empty folder and a dangling link). `lakeRecords`
reads only `runs`. The page then silently shows only job rows, with `updating` true and no fault.
`rejected` entries (for example `E-LAKE-UNREADABLE`) are ignored the same way.

Held in memory (`Sources` in `main.ts`): `records`, `suites`, `jobs`, `fetchedAt`, `fetchError`,
`dbenchAt`, `dbenchError`, `documents`, `flowCounts`, `conversations`. Also `firstSeen` for faults.
A restart empties all of it.

## 6. HTTP routes

All routes are in `server/main.ts`. Dispatch order: test reset, `/mcp`, machines and jobs, conversations,
`/api/state`, `/record/`, `/api/faults`, static files.

| Method and path | Parameters | Reply |
|---|---|---|
| `GET /api/state` (method not checked) | none | 200 `State` (section 7), `Cache-Control: no-store` |
| `GET /api/faults` (method not checked) | none | 200 `{generatedAt, faults:[Fault]}` |
| `POST /mcp` | one JSON-RPC 2.0 message | 200 JSON-RPC answer; 202 for a notification; 400 not JSON, a batch, or not JSON-RPC; 403 an `Origin` that is not the `Host`; 413 over 1 MiB. Section 18 |
| `GET` or `DELETE /mcp` | | 405, `Allow: POST` |
| `GET /api/machines` | none | 200 `[{name,url,ok,error?,node?}]`. Tokens are not sent |
| `POST /api/machines` | JSON `{name, url?, token?}` | 200 `{ok:true,name,url,tokenFrom,node}`; 400 `{ok:false,needToken?,message}` |
| `DELETE /api/machines/{name}` | none | **200** `{ok,message}`, also when `ok` is false |
| `POST /api/jobs` | JSON `{node, installId, pack, runId, scope?, client?, repeat?, id?}`; `client` defaults to `pi`, `repeat` to 1 | 200 or 400 `{ok,message,ids?}` |
| `POST /api/jobs/{node}/{id}/cancel` | none | 200 or 400 `{ok,message}` |
| `POST /api/jobs/{node}/{id}/restart` | none | 200 or 400 `{ok,message,ids?}` |
| other paths starting `/api/machines` or `/api/jobs` | | 404 `{ok:false,message:"no such route"}` |
| any non-GET on those prefixes without the page headers | | 403 `{ok:false,message:"only the benchmarker page can change machines and jobs"}` |
| `GET /api/conversations` | none | 200 `{ids,complete}`, empty lists if the API is down |
| `GET /api/conversations/activity` | none | 200 `{version,themes,rows}`, `{version:0,...}` if down |
| `GET /api/conversations/{id}` | id is URL-encoded | 200 summary, or 404 `{}` |
| `GET /api/conversations/{id}/events` | `fromMs`, `toMs`, `cursor`, `after`, `limit` (1 to 500) | 200 page; 400 `{error}` as the API gave it; 404 `{}` |
| `GET /api/conversations/{id}/calls/{idx}` | `idx` digits | 200 or 404 `{}` |
| `GET /api/conversations/{id}/tools/{idx}` | `idx` digits | 200 or 404 `{}` |
| other `GET /api/conversations...` | | 404 `{}` |
| `GET /record/<run folder>/` | | 200 HTML list of the run's documents; 404 `not found` |
| `GET /record/<run folder>/<document>` | | 200 JSON or plain text; 404 for unknown, `accept.json`, or invalid run |
| `POST /api/test/reset` | **fixture mode only**; JSON `{appendEvents?}` | 204 |
| anything else | | file under `--dist` (`/` is `index.html`); 404 `not found`. `/assets/*` cached one year, others `no-store` |

Request bodies that are not JSON are treated as `{}` (`body()`).

Error handling gap, read from the code and **[unverified]** by test: the request handler has no
catch. A badly percent-encoded name in `/api/machines/...`, `/api/jobs/...` or
`/api/conversations/...` makes `decodeURIComponent` throw, and a path that names a folder under
`dist` (for example `/assets`) makes `readFileSync` throw. What the runtime does then was not tested.

## 7. The state the page gets (`shared/types.ts`)

| `State` field | Meaning |
|---|---|
| `buildId` | contents of `<dist>/build-id.txt`, else `dev` |
| `now` | server time, Unix seconds |
| `updatedAt` | `min(fetchedAt, dbenchAt)`; 0 until **both** sources have read once |
| `updating` | false if the last lake read or the last dbench read failed |
| `suites` | pack to `pack_ref` |
| `judgeUrl` | `--judge-url` |
| `rows` | one `Row` per shown run (invalid runs removed) |
| `machines` | one per node in the last `dbench status`: `{node, running, busy, queued}` |

| `Row` field | Source |
|---|---|
| `pack`, `stack`, `runId`, `dir` | run folder path, or the job. `stack` of a reference run is `reference/<stack>`. `dir` is null for a job with no record |
| `node` | node of the run's chosen job |
| `host` | `run.json` `host` |
| `machine` | `node`; else the node another run with the same `host` ran on; else `host`; else `unknown machine` |
| `label` | `machineLabel(stack)`: model and engine |
| `client` | `run.json` `client`, else the job spec's |
| `packVersion`, `family`, `suite` | `run.json` `pack_version`; major family such as `vidi-v2`, or `unversioned`; current `pack_ref` |
| `state`, `stateAt` | `run-status.json` `state`, `at` |
| `status`, `statusNote` | section 8 |
| `stories` | per story: figures, `collapsed`, `judgeReady`, `notComparable`, `storyRunId`, `hasConversation` |
| `storiesWorking` | `{working, scope, squares:[{id,state,passed,total}]}` |
| `usage` | run totals over recorded stories (`runUsage`) |
| `rescores`, `scores` | versions with `rescore/<v>/rescore.json`; scores of record per version |
| `judgeReady` | section 12 |
| `knownGood` | `metrics.json` `known_good` is an object: a partial rerun |
| `expertCache` | `run.json` `engine_settings.expert_cache.value.{experts,vram_gib}` |
| `live` | the job's live view, or null |
| `jobs` | every job of the run, oldest first |
| `interventions` | parsed `interventions.md` |

Kept on the server only (`FullRow.record`, `dbenchJobs`): invalid mark, sandbox, `finalize.json`,
accounting checks, harness faults, skipped output, redacted credential names, re-score faults,
bundle flag, whole jobs.

## 8. From records and jobs to rows

### 8.1 Which runs exist

`findRuns` (`domain.ts`): a run is a path matching
`combinations/<stack>/benchmarks/<pack>/<run>/` or `benchmarks/reference/<pack>/<stack>/<run>/`
that has `run.json`. bench-lake gives one preferred copy per run id and leaves archived runs out.

### 8.2 Files read per run

| File | Used for |
|---|---|
| `run.json` | `pack_version`, `host`, `client`, `sandbox`, `engine_settings` |
| `run-status.json` | `state`, `at` |
| `metrics.json` | `stories` (object keyed by number, or list), `known_good` |
| `finalize.json` | kept whole if it has a string `rescore`; `built_under.{version,scored_under}` |
| `interventions.md` | run notes |
| `rescore/<v>/rescore.json` | score of record and re-score fault |
| `rescore/<v>/stories/NN/accept-summary.json`, else `accept.json` | per-story figures of a re-score |
| `workspace.bundle` | presence only: judge readiness |

`summary.md` and `rescore/<v>/per-story.md` are only served through `/record/`.

### 8.3 Joining jobs

- Key: (`stack`, pack's last path part, `run_id`). A job's stack is `progress.combination`, else
  `spec.combination`, else `spec.install_id` (`jobStack`).
- The shown job (`newer`): a queued or running one beats an ended one; then later `updated_at`,
  `submitted_at`, `seq`.
- A job with no record gets a row if queued or running, or if it ended other than `done` less than
  `RECENT_S` (24 h) ago. A `done` job with no record gets none.

### 8.4 Status (`runStatus`)

| Condition, first that applies | `status` | `statusNote` |
|---|---|---|
| job `running` | running | `finishing story N`, `between stories`, `starting`, or empty |
| job `queued` | queued | |
| job `failed` | failed | |
| job `cancelled` | cancelled | |
| record `state` is `finished`, `failed` or `stopped` | same | |
| record `state` is `started` and no job above | stopped | `no longer running` |
| job `done` | finished | |
| otherwise | unknown | |

```mermaid
stateDiagram-v2
  direction LR
  [*] --> queued
  queued --> running: starts
  queued --> cancelled: removed
  running --> finished: done
  running --> failed: error
  running --> cancelled: Stop
  running --> stopped: unlisted
  stopped --> running: listed again
  failed --> queued: Restart
  cancelled --> queued: Restart
```

Edge words: `unlisted` means the record says `started` and no job is listed for the run. `Restart`
queues a new job id.

The page derives status on every request; the diagram shows the changes a reader sees. A node that
`dbench status --json` cannot reach is dropped from the job map (`loadJobs` keeps only list values),
so its running run reads **stopped, no longer running** while it may still be running.

### 8.5 Queue position (`queuePositions`)

Per node: running jobs first, then queued ones sorted by (has a top-level `attempt` first,
`submitted_at`, `seq`, `id`). `dbench move` changes the node's queue list but none of these fields,
so after a move the page can show the old order (read from `tools/dbench/src/server.rs` `move_job`).

### 8.6 Stories, scores and squares

- Recorded stories come from `metrics.json`. Stories that the job reports finished and the record
  lacks are added with only their own result and agent time, calls and output tokens (`mergeStories`).
- A run built under an earlier suite (`builtUnderEarlierSuite`) shows each story's figures from the
  re-score under `scored_under`; a story not re-scored shows none.
- A time split whose record check failed (`accounting.ok` false) is not sent to the page.
- **Score of record** (`finalScore`): the last result of `rescore.json`, only if the run's `state` is
  `finished`, that result's `story` is the last recorded story, and it has no `harness_fault`.
  `flaky` is summed over all results.
- **Shown score** (`scoreOf`, `shared/stats.ts`): current suite's, else the latest other version's.
- **Ranking score** (`scoreOfRecord`, `shared/stats.ts`): finished runs, current suite only.
- **Squares** (`storiesWorking`): the latest per-story breakdown, replaced by the current-suite
  re-score when that reaches the same story or later. States: `ok` all pass, `part` some, `bad` none,
  `unbuilt`, `running`. Scope: the job's story list, else the suite's story list from the private
  checkout, else the recorded stories.
- **Collapsed** (`shared/collapse.ts`): `COLLAPSE_RUN` 3 or more consecutive stories with own tests
  and none passing.

### 8.7 Filters, ranking and dashboard rules

| Rule | Value | Where |
|---|---|---|
| Complete run | finished, not a partial rerun, every story in scope recorded, has a ranking score | `isComplete` |
| Series | run ids differing only in a final `-rN` | `seriesPrefix` |
| Headline of a combination | the first series with a score, series in hand first | `summarise` |
| Indistinguishable | both at most `SMALL_N` 5 runs and medians within `INDISTINGUISHABLE_TESTS` 12 | `indistinguishable` |
| Silent run | `SILENT_MINUTES` 15 or more: minutes since story start minus last reported agent minutes | `silentMinutes` |
| Recently ended job | `RECENT_END_S` 24 h | `machineJobs` |
| Slow story observation | `SLOW_RATIO` 2, `SLOW_MIN_RUNS` 3, `SLOW_MIN_MINUTES` 20 | `slowStories` |
| Off-scale dot | below `OFF_SCALE_SHARE` 0.6 of the median dot | `scorePlot` |
| Observation kinds | `unreachable`, `silent`, `idle`, `slow` | `observations` |
| Machine "now" order | running, queued only, idle, unreachable | `nowLines` |
| Run list sections | In progress, Queued, Finished, Did not finish | `shared/runGroups.ts` |

## 9. Run notes

| Note | Recorded in | Shown on the page | Format |
|---|---|---|---|
| interventions | `interventions.md` | yes | lines starting with a UTC time (`-`, `*` or heading), optional `story N:` or `NN:`, then text (`parseInterventions`). Lines without a time or text are skipped |
| expert cache | `run.json` | yes | see above |
| client | `run.json` | yes | |
| sandbox | `run.json` `sandbox.{mode,version,platform,policy_hash}` | no (fault feed) | |
| invalid | decision log, through bench-lake | run hidden | [data chapter](../data/reviews-and-decisions.md) |
| archived | decision log | run left out by bench-lake | |
| not comparable | decision log, per story | reason on the story; left out of story comparisons | |

The record's own `invalid`, `not_comparable` and `archived.json` marks are **not** applied when the
data comes from `bench-lake` (`findRuns` still skips an `archived.json` path, but `records` does not
list that file).

## 10. Machines and job controls

### 10.1 `~/.config/dbench/nodes.toml`

Shared with the `dbench` command and the collector.

| Table / key | Read by benchmarker | Written by benchmarker |
|---|---|---|
| `[nodes.<name>]` `url`, `token` | yes | yes |
| `[collect]` `store`, `db`, `repo`, `api`, `reference` | **no** | **removed** |
| comments, other keys | no | removed |

**Danger.** Add machine and Remove machine rewrite the whole file from the `[nodes.*]` tables only
(`parseNodes` then `renderNodes`, `server/machines.ts`; `writeNodes`, `server/ops.ts`). A
`[collect]` table is lost. Reproduced on 29 Nov 2026 with those two functions. No backup is made.
After that the collector cannot start from this file
(`--store, or [collect] store in nodes.toml: where the lake is`) and `dbench submit` no longer finds
the lake. Copy the file before using either button on the collector host.

Other parsing limits: only `[nodes.<name>]` headers and `url = "..."` / `token = "..."` with double
quotes and nothing after them are understood. Anything else becomes an empty value and is written back
empty. Values are written without escaping. The file is set to mode 600.

### 10.2 Add a machine (`addMachine`)

1. Name must match `^[A-Za-z0-9._-]+$`.
2. Address: the given one, else `http://<name>:7717`.
3. Token: the pasted one, else `ssh -o BatchMode=yes -o ConnectTimeout=8 <name> "cat ~/.dbench/token"`,
   accepted if it matches `^[A-Za-z0-9_-]{16,}$`.
4. `GET <address>/v1/node` with `Authorization: Bearer <token>`, limit `PROBE_MS` 8 s.
5. Only then saved.

Messages: `Couldn't read <name>'s token over SSH. On <name>, run: cat ~/.dbench/token ...`
(`needToken:true`), `<name> didn't answer at <url>: the token was refused`, or `HTTP <code>`.

### 10.3 Queue, stop, restart

| Action | Command run (`ops.ts`) |
|---|---|
| queue | `dbench submit <node> --id <id> --install-id <install> --pack <pack> --run-id <run> --client <client> [--scope s] [--repeat n]` |
| stop or remove | `dbench cancel <node> <id> --reason "cancelled from the benchmarker page"` |
| restart | `dbench status --json`, then `submit` with id `<id without -againN>-againK`, the same install, pack, run id, scope, client, and `--no-record` if the job had `record:false` |

- Default job id: `<pack last part>-<installId>-<runId>`.
- Checks (`checkSubmit`): machine, install, run id, client, id and scope match the name pattern; pack
  matches `^[A-Za-z0-9._/-]+$`.
- Form limits (`QueueForm.tsx`): pack default `benchmarks/vidi`; clients `pi`, `claude`, `opencode`;
  runs 1 to `MAX_REPEAT` 9 (a browser limit only). The client defaults to `claude` when the install's
  backend is `anthropic`.
- Buttons (`JobOps.tsx`): running gets **Stop** with a confirmation; queued gets **Remove**; `failed`,
  `cancelled`, `stopped` get **Restart**.
- **Restart drops** `stories`, `from_run`, `from_story` and `server_env`. A restarted partial run
  queues the whole scope. Resubmit such jobs with `dbench submit`.
- No retry and no lock. Two clicks send two commands; `submit` with the same id and spec is accepted
  by the node as "already exists".

## 11. Conversations

The server never opens the warehouse. `proxyStore` forwards to `<url>/v1/conversations...` and
`/v1/activity`. Any failure is "not available" (null). A story's id is
`<run folder>/stories/NN` (`storyRunId`).

The page (`src/useConversation.ts`) reads the summary, backfills pages of `EVENTS_PAGE_MAX` 500 with
`fromMs`, `toMs`, `cursor`, then asks `after=<cursor>` every `FOLLOW_POLL_MS` 5 s while open.

## 12. Judge links

| Link | Shown when (`domain.ts`) | Address |
|---|---|---|
| run "Judge" | `judgeReady`: record `finished`, job not queued or running, a `rescore.json` for the current suite, and `workspace.bundle` in the lake copy | `<judge-url>?setup=<stack>&run=<runId>` |
| story "Judge" | `storyJudgeReady`: bundle present and story status `DONE` or `PARTIAL` | same, plus `#story=<n>` |

**Defect.** `workspace.bundle` is no longer written to the lake: the collector lists it as not
collected since story 23 (`tools/dbench/src/collect.rs`), and the gallery reads code from
`<state>/code.git`. A run collected since then gets no Judge link, and a finished one is listed in
the fault feed as `no_workspace_bundle`. Reproduced on 29 Nov 2026 with `buildFullRows` and
`findFaults` on a scored run without the bundle. Open the gallery address by hand.

The gallery lists only the `vidi` pack, so a link for another pack ends in "isn't under review".

## 13. Fault feed (`GET /api/faults`)

For the monitor. The page never shows it. Each fault:
`{id, kind, pack, combination, run, story?, machine?, firstSeenAt, detail}`. For a run fault `id`
is the six parts `kind:pack:stack:run:story:job` joined by `:`, a part left empty when it does not
apply. A machine fault's `id` is `kind:machine`. For the three source faults it is the kind alone.
`firstSeenAt` is since this server process started.

| Kind | Condition |
|---|---|
| `run_invalid` | an invalid decision |
| `run_ended_early` | status `failed` or `stopped` |
| `not_scored` | finished, valid, not partial, no current-suite score |
| `no_workspace_bundle` | finished, valid, not partial, no bundle |
| `sandbox_not_enforced` | sandbox recorded and mode not `enforced` or no policy hash |
| `rescore_flagged` | `finalize.rescore` is `flagged` |
| `live_record_disagree` | live and record counts differ over the same total, or `finalize.guard.flagged` |
| `accounting_failed`, `accounting_unchecked` | story accounting problems, unchecked, or no time split |
| `harness_fault`, `agent_output_skipped`, `credentials_redacted` | story fields |
| `job_failed`, `job_cancelled`, `job_restarted` | job state; a later job or attempt above 1 |
| `machine_unreachable` | `dbench nodes` not ok, or reachable but absent from the job list |
| `machine_idle`, `machine_idle_with_queue` | nothing running |
| `machine_no_activity` | silent 15 min or more |
| `conversation_missing`, `conversation_incomplete` | run ended over `CONVERSATION_STALE_S` 6 h ago |
| `conversation_service_unreachable` | the API could not be asked |
| `fetch_error`, `dbench_error` | the last read failed; `detail.error` |

## 14. The page

Addresses are in the URL hash (`shared/routes.ts`):

| Page | Address |
|---|---|
| overview | `#/` |
| combination, run, story run | `#/<pack>/c/<stack>`, `#/<pack>/r/<stack>/<run>`, `.../s/<n>` |
| conversation, one call | `.../s/<n>/conversation`, `.../conversation/c/<idx>` |
| stories, one story | `#/<pack>/stories`, `#/<pack>/s/<n>` |
| machines, one machine | `#/machines`, `#/machines/<name>` (`#/m/<name>` still opens) |
| activity, setup | `#/activity`, `#/setup` |

| Timing | Value |
|---|---|
| state poll `POLL_MS` | 5 s |
| stale banner `STALE_S` | 20 s of failed polls while the tab is visible: `Not updated since HH:MM UTC.` |
| machine list poll `MACHINES_POLL_MS` | 10 s |

The stale banner watches only the browser's fetches. A server whose sources fail still answers; then
only the header says `not updated since <time>`, or `not updated yet` if `updatedAt` is 0.

Browser storage keys: `benchmarker:v2` (pack and version), `benchmarker:run-filter:v1`,
`benchmarker:folded-run-groups:v2`, `benchmarker.compare.runs`, `benchmarker.compare.remember`.

Search (`shared/search.ts`) works on the state already in the browser and calls no route.

## 15. Security limits

| Limit | Detail |
|---|---|
| Listens | `127.0.0.1:7760` unless `--bind` says otherwise. Plain HTTP |
| Authentication | **none**. Anyone who can reach it can read everything and, with a network bind, queue and cancel jobs and add and remove machines |
| Cross-site guard (`fromPage`) | changing requests need header `X-Benchmarker: 1`; an `Origin`, if sent, must be `http://127.0.0.1:<port>` or `http://localhost:<port>`, or (network bind) equal `http://<Host>` with a private-looking name (`PRIVATE_NAME`: an address, a single label, `.local`, `.ts.net`) |
| What the guard is not | not access control. A program that sends the header and no `Origin` passes |
| Reads | `GET` routes have no check, and the `Host` header is not checked on them |
| **Node token disclosure** | `POST /api/machines` with an existing node's name, any `url` and no token makes the server read that node's token over SSH and send it to that `url`. Reproduced on 29 Nov 2026 against `addMachine` with stand-in commands. It needs the server's user to have non-interactive SSH to the node |
| **Configuration injection** | `url` and `token` are written into `nodes.toml` unescaped. A value with quotes and newlines adds tables (reproduced with `renderNodes` and `parseNodes`; whether `dbench` accepts a given result was not tested) |
| `ssh` argument | a name starting with `-` passes the name pattern and reaches `ssh` as an option |
| Request size | bodies are read whole with no limit, except `POST /mcp` (1 MiB, then 413) |
| MCP endpoint | read-only: `server/mcp.ts` is given the page's state, never the server's operations; its four tools only read. An `Origin`, when sent, must equal `http://<Host>`. No login, like every other read |
| Private data | held-out `accept.json` is never served by `/record/`; other documents of every valid run are |
| `git fetch` | the server runs `git fetch` in the private checkout every minute |

## 16. Tests

```bash
cd <repo>/tools && cargo build -p bench-lake        # debug build the end-to-end tests use (or set BENCH_LAKE)
cd <repo>/tools/benchmarker && bun run test         # Vitest: server/, shared/, src/
cd <repo>/tools/benchmarker && bun run test:e2e     # builds dist-test/, installs headless Chromium, Playwright
```

| Suite | What |
|---|---|
| `playwright.config.ts` | fixture server on 7769 (`e2e/fixture.json`) and a lake server on 7770 over bench-lake's fixture lake, with `dbench` removed from `PATH`; one worker |
| `no-github.playwright.config.ts` | started by `tests/no-github-e2e-test.sh`; uses `W1_BASE` |
| `tests/services-test.sh` | the macOS service definitions |
| `tests/benchmarker-e2e-browser-test.sh` | the e2e script installs its browser first |
| `server/mcpTools.test.ts` | each MCP tool against `e2e/fixture.json`; its figures against the page's own functions; the read-only checks |
| `server/mcp.test.ts` | `main.ts` in fixture mode over HTTP: `initialize`, `tools/list`, calls; every `run` row equal to the `/api/state` row; no change reachable |

Both `bun run test` and `bun run test:e2e` are release checks (`tools/dbench/checks.toml`). No test
was run while writing this chapter.

## 17. Known defects and stale text

| Item | Where |
|---|---|
| Add/Remove machine drops `[collect]` | `server/machines.ts` `renderNodes` |
| Node token can be sent to any address | `server/ops.ts` `addMachine` wiring |
| Judge links need a file that is no longer collected | `server/domain.ts` `judgeReady`, `storyJudgeReady`; `server/faults.ts` |
| A missing lake shows as an empty, current page | `server/sources.ts` `lakeRecords` |
| Unreachable node reads as stopped run | `server/sources.ts` `loadJobs`, `domain.ts` `runStatus` |
| Restart drops story limits and partial-rerun settings | `server/ops.ts` `restart` |
| Queue order ignores `dbench move` | `server/domain.ts` `queuePositions` |
| Setup page says the harness saves `workspace.bundle` | `src/components/SetupTab.tsx` |
| README: Node server and Node 24; links "on GitHub"; Judge cell says what it waits for; scores need pushing; "five latest ended" jobs; a "queue will run dry" observation (the code has four kinds only); "By story" comparison job; says the page shows when lake and dbench were read | `tools/benchmarker/README.md` against the code above |

## 18. Read-only MCP endpoint (`POST /mcp`)

The server answers [Model Context Protocol](https://modelcontextprotocol.io) clients on its own port:
`POST http://<benchmarker-host>:7760/mcp` (`server/mcp.ts`, `server/mcpTools.ts`, 13 Dec 2026). There is no option: it
is on whenever the server is, on the address `--bind` gives.

**Transport.** The same shape as the collector's endpoint ([collector](collector.md), section 20), so one client
configuration pattern serves both: Streamable HTTP, one JSON-RPC message per POST, each request answered with one
`application/json` body. No session and no event stream (`GET` and `DELETE` answer 405); no batches (400). A
notification is answered 202. Protocol versions `2025-11-25`, `2025-06-18`, `2025-03-26`; a client asking for another
is offered the first. Methods: `initialize` (server name `dbench-benchmarker`, version the page's build id), `ping`,
`tools/list`, `tools/call`; any other is -32601, an unknown tool -32602. Hand-written on the server's `node:http`
handler rather than on the TypeScript MCP SDK, which would add its own schema library and server framework to an app
whose runtime dependencies are only the page's.

**The page's rows, not a copy.** Each call takes `GET /api/state`'s state, built by the same call (`state()` in
`main.ts`), and the runs marked invalid beside it (as the faults feed has them). The tools read the rows only through
the page's own functions: the score of record and a run's standing (`shared/stats.ts` `scoreOfRecord`, `standingOf`,
`isComplete`), what the run page leads with and its totals (`shared/runView.ts` `leadScore`, `runTotals`,
`agentTime`), a series' score (`shared/stats.ts` `summarise`, the combination page's series), the page's order
(`shared/runGroups.ts`) and its links (`shared/recordLinks.ts` `recordHref`, `judgeLink`; `shared/routes.ts`). The
`run` tool returns the run's `/api/state` row whole; a test holds every row equal.

**Tools.** Each answers with a short text table and the same figures as compact JSON (also in `structuredContent`).
A refusal (an unknown argument, a bad value, an ambiguous run id) is a tool result with `isError: true` and the reason.

| Tool | Takes | Answers |
|---|---|---|
| `list_runs` | `model` (part of `<family>/<version>/<variant>`, spaces read as `/`; or a cloud model), `engine` (part; `cloud` for the references), `stack` (part), `machine` (part of the page's machine or the hardware), `pack` (exact), `series` (stem, exact), `state` (a run status or `complete`), `include_cloud` (default false), `valid_only` (default true), `limit` (1 to 500, default 50) | One line per run in the page's order: status, standing, score of record, live figure, what the page leads with, stories, agent hours, output and read tokens, calls, tok/s, decode and prefill tok/s; how many matched and what was left out |
| `run` | `run` (the run id), `stack` or `pack` when the id is in several, `valid_only` | The same line, the run's `/api/state` row whole, and its links: the run page, the record, the summary (finished or stopped runs), the judge page (when `judgeReady`) |
| `series` | `series` (the stem), `stack`, `pack`, `include_cloud`, `valid_only` | One group per pack and stack: every run's line; median, range, n, total and mean share of the score of record over the runs of record (the combination page's figure); median and range of agent hours, output and read tokens, calls, tok/s and decode tok/s over the same runs; every run left out and why |
| `compare` | `series`: two or more stems, each optionally `<stack part>@<stem>`; `pack`, `include_cloud`, `valid_only` | The groups side by side on the series basis; `include_cloud` adds the cloud reference series of the same pack, marked `cloud` |

Definitions:

- **Score of record** (`score.ofRecord`): the run's final re-score under its pack's current suite, for a finished run
  (`scores[suite]`, what the page ranks by). **Live** (`score.live`): the whole held-out suite after the last recorded
  story, as recorded while the run ran (the cumulative figure its `summary.md` prints). **Shown** (`score.shown`): what
  the run page leads with: the re-score for a finished run, the live figure only while the run is running or queued.
  The page therefore shows the score of record for every finished run that has one.
- **Series:** run ids sharing a stem (`<stem>-r<N>`; `shared/stats.ts` `seriesPrefix`).
- **Runs of record:** finished, not a partial rerun, with a score of record. Every other run of a series is listed
  as left out: running, queued, finished with its score pending, a partial rerun, failed, stopped, cancelled, or
  marked invalid (with the operator's reason and date).
- **Cloud:** a stack under `reference/` (Opus, Sonnet). Left out unless `include_cloud`, and counted when left out.
- **Cost:** tokens and calls. No money figure is recorded for any run. **Hours:** agent hours over the recorded
  stories. **tok/s:** output tokens over agent time; **decode tok/s:** the engine's own rate where timed.

**Read-only.** `server/mcp.ts` is given a function that returns the state and nothing else; neither module imports
`ops.ts`, `machines.ts` or `node:child_process` (a test reads their source). No tool queues, stops, restarts, adds
or removes anything; a tool name for any of those is no tool (-32602), and a test calls every tool with the page's
change header and checks that jobs and machines are as they were.

**Adding it to a client.** Claude Code, at user scope:

```sh
claude mcp add --scope user --transport http dbench-results http://<benchmarker-host>:7760/mcp
```

To check by hand:

```sh
curl -s http://<benchmarker-host>:7760/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq '.result.tools[].name'
```
