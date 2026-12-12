# Gallery (vidi-gallery, port 7800, builds on 7801 up)

Source: `tools/vidi-gallery`. Documented at commit `0c8a7c95c`.

Related: [benchmarker](benchmarker.md), [judging](judging.md),
[reviews and decisions](../data/reviews-and-decisions.md),
[sequences](../architecture/seq-reporting-and-review.md),
[repair](../repair/benchmarker-and-gallery.md).

## 1. Purpose

- Shows every `vidi` run in the lake with its held-out score, audit rows, independent judges and cost.
- Opens any run's build in the browser, with a banner naming it.
- For story review: checks out and builds each reviewable run at each story, records the held-out
  tests as videos and traces, and saves the person's verdict on each test.

It handles the `vidi` pack only (`VIDI_INFIX`, `REFERENCE_PREFIX` in `runs.rs`; the scope name
`canvas` is fixed in `main.rs`).

**It runs agent-written code with no sandbox, and does so by itself** (section 12).

Placeholders: `<repo>` public checkout; `<private>` the private checkout, always the folder beside
`<repo>` with the fixed name in `private_repo()` (`main.rs`); `<state>` the lake's state folder;
`<cache>` is `~/.cache/awesome-local-ai/vidi-gallery`; `<recordings>` is `<private>/state/recordings`.

## 2. Components

```mermaid
flowchart LR
  browser[Browser]
  subgraph gallery [vidi-gallery process]
    web[main.rs: routes, queue]
    runs[runs.rs]
    stories[stories.rs]
    builds[builds.rs]
    proxy[proxy.rs and shim.js]
    record[record.rs]
    trace[trace.rs]
    reviews[reviews.rs]
  end
  lake[lake and code.git]
  priv[private pack and suite]
  cache[cache folder]
  wr[wrangler dev, per build]
  pw[Playwright test run]
  rec[recordings folder]
  csv[story-reviews.csv]
  browser --> web
  browser --> proxy
  web --> runs --> lake
  web --> stories --> priv
  web --> builds --> cache
  builds --> wr
  proxy --> wr
  web --> record --> pw
  pw --> priv
  pw --> rec
  web --> trace --> rec
  web --> reviews --> csv
```

| File | Responsibility |
|---|---|
| `src/main.rs` | command line, start-up, routes, preparation queue, rescan, shutdown |
| `src/runs.rs` | read runs from the lake through the `bench_lake` library; score, audit and cost figures; judge results |
| `src/stories.rs` | the story list from the pack: PRD, tasks, prerequisites, review order |
| `src/builds.rs` | check out, install, build, serve, stop; module stores; cache cleaning |
| `src/proxy.rs`, `src/shim.js` | per-build reverse proxy, banner, browser shim |
| `src/record.rs` | run the held-out tests with trace and video; recording names and secret; port reaping |
| `src/trace.rs` | read a Playwright trace into steps, people and frames |
| `src/reviews.rs` | the verdict CSV |
| `src/page.html`, `src/review.html`, `src/player.js` | the two pages and the player logic (compiled into the binary) |
| `src/testlake.rs` | test helper |

## 3. Command line

| Flag | Default | Meaning |
|---|---|---|
| `--repo <REPO>` | the folder the binary was **compiled** from (`CARGO_MANIFEST_DIR/../..`) | public checkout: pack scopes, and the private checkout beside it. Must exist (`canonicalize`) |
| `--lake <LAKE>` | `<private>/state` | state folder for runs, `code.git` and the decision log. It does **not** move recordings, secret or verdicts |
| `--port <PORT>` | `7800` | page port. `0` lets the system choose |
| `--bind <BIND>` | `127.0.0.1` | address for the page **and** every build proxy |
| `--blind` | off | hide setup and run behind shuffled letters in the story review |

A binary built on another machine must be given `--repo`.

Environment read: `HOME` (cache and `~/.vidi-bench/keys`), `PATH`. Programs it runs: `git`, `npm`,
`npx`, `cp`, `rsync`, `lsof`, `ps`, `date`.

Start-up lines:

```
vidi-gallery: http://<addr>/  (repo <repo>)
story review: http://<addr>/review  (<n> <family> builds, labelled|blind)
```

## 4. Build, install, upgrade, rollback

The crate is a member of the `tools/` Cargo workspace, so the binary is
`<repo>/tools/target/release/vidi-gallery`:

```bash
cd <repo>/tools && cargo build --release -p vidi-gallery
<repo>/tools/target/release/vidi-gallery --repo <repo> --lake <state>
```

The pages are compiled in, so any change needs a rebuild and restart. An open review page notices the
new start (`/api/review/started`) and reloads.

**Defect in the macOS installer.** `ops/services/install.sh` runs
`tools/vidi-gallery/target/release/vidi-gallery`, a path the workspace no longer writes.
`ops/services/README.md` and `tests/services-test.sh` agree with the installer. On a fresh checkout
the install is refused as "missing"; on an old one it installs a stale binary (on 29 Nov 2026 the
binary at the old path on the checkout inspected had no `--bind` flag; the workspace one had it).
Until fixed, copy the new binary to the old path or edit the generated plist, and check with `--help`.

macOS service label `com.awesome-local-ai.gallery`, arguments `--repo <repo> --port 7800` only.

Linux: no installer in this repository. The deployment of record uses a systemd user unit
`vidi-gallery.service`, defined outside this repository **[unverified here]**. The needs, from the
code: `--repo`, `--lake`, `--bind`, `--port`; `node`, `npm`, `npx` on `PATH`; the held-out suite's
`node_modules` and Chromium under `<private>/packs/vidi/acceptance`; if `<state>` is not
`<private>/state`, links from `<private>/state/recordings` and `<private>/state/recording-secret` to
the real ones.

Rollback: keep a copy of the old binary before replacing it; put it back and restart. The data formats
have no version number.

## 5. What it reads and writes

| Path | R/W | Notes |
|---|---|---|
| `<state>/collected`, `<state>/reference` | R | preferred copy of each run |
| `<state>/code.git` | R | `refs/runs/<node>/<run>/story/NN` through `Lake::workspace` |
| `<state>/annotations/log.jsonl` | R | archived and invalid runs are left out |
| `<repo>/benchmarks/vidi/scope/<scope>.json` | R | fallback for scope size |
| `<private>` git tags | R | `git describe --tags --abbrev=0` gives the pack version family |
| `<private>/packs/vidi/scope/canvas.json`, `canvas-prerequisites.json` | R | story order |
| `<private>/packs/vidi/spec/stories/<dir>/{prd,tasks,story}.md` | R | review text |
| `<private>/packs/vidi/acceptance/` | R, runs | held-out suite and its Playwright |
| `<private>/runs/<run id>/audit.jsonl` | R | older audits (else the lake copy's) |
| `<private>/gradings/<package>/results/<judge>/build-{A,B}.jsonl` | R | independent judges |
| `~/.vidi-bench/keys/<package>.json` | R | un-blinds those judges |
| `<private>/analysis/story-reviews.csv` | R/W | verdicts |
| `<private>/state/recording-secret` | R, creates | recording names |
| `<recordings>/` | R/W | recordings |
| `<cache>/` | R/W | see [cache layout](../data/reviews-and-decisions.md#7-gallery-cache) |

### What is read once and what is refreshed

| Value | Read at start | Every `RESCAN_EVERY` 60 s |
|---|---|---|
| run list for `/` and `/api/runs` | yes | replaced |
| runs under story review | yes | only **added**, never removed or updated |
| pack version family, stories, secret, record config | yes | no |
| verdict CSV, independent judges' results and keys | read on each request | |
| `audit.jsonl` | read with the run list | with the run list |

So a run marked invalid or archived while the gallery runs leaves the main page within a minute but
**stays in the story review until restart**. A new suite tag needs a restart.

If the decision log cannot be read, no run is listed and stderr says
`vidi-gallery: the lake's decision log cannot be read, so no run is shown: <why>`.
A missing lake gives an empty list with no message.

## 6. Which runs are shown and reviewed

- Listed (`discover`): a vidi run id, not archived or invalid, preferred copy has `metrics.json`, and
  code in `code.git` or a `workspace/` folder.
- `slug`: `<setup>/<run>` with every character other than ASCII letters, digits, `.` and `-` turned
  into `_`.
- Score (`score`): the first readable of `accept-final-summary.json`, `accept-final.json`, the last
  story's `accept-summary.json` or `accept.json`, the run's. This is not the benchmarker's re-score
  of record, so the two can differ.
- `void`: `harness_fault` set, or a test error containing `Executable doesn't exist`.
- `in_progress`: status not `finished` and fewer finished stories than the scope has.
- Reviewable (`is_reviewable`): not in progress, not void, has a total, finished at least the scope's
  story count, has code in `code.git`, and its `pack_version` family equals the private checkout's.

## 7. Preparation and recording queue

Terms: *build* = one run's code after one story, slug `<slug>@NN`. A story is reviewed on its
*review build*: the latest-built of itself and its prerequisites (`stories::plan`).

1. Every (story, run) is set to `done` if a valid recording exists, else `queued` (`queue_recordings`).
2. Jobs are ordered by review build, first story first, then run.
3. Up to `PREPARE_PARALLEL` 3 builds are prepared at once, at most `PREPARE_AHEAD` 3 ahead of the
   recorder. Each is pinned so a Stop does not strip it.
4. Prepare (`prepare_one`): check out from the lake; if any story on it lacks a recording, install and
   build (`builds::prepare`).
5. Record (`record_build`): one build at a time, each of its stories in turn, one recording at a time
   (`rec_ports` holds one port, `REC_PORT_BASE` 19811).
6. Release: `node_modules`, `dist`, `.wrangler` are deleted now, or when the build stops being served.
7. `all walkthroughs recorded` is printed when a batch ends. A rescan that adds runs starts another
   batch alongside.

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> done: valid recording already there
  queued --> recording: build ready, port free
  queued --> failed: build could not be prepared
  recording --> done: report written, app started
  recording --> recording: retry, up to 3 attempts
  recording --> failed: 3 attempts failed
  done --> [*]
  failed --> queued: gallery restart
```

Preparation state per build (`prep`): `queued`, `preparing`, `ready`, `failed: <why>`. Recording
state per (run, story) (`rec`): `queued`, `recording (attempt N)`, `done`, `failed: <why>`. Both are
in memory only. Nothing retries a failure until the gallery restarts.

### One recording (`record::record`)

- **Deletes** the recording folder and makes it again.
- Fails if the suite has no `tests/story-NN.spec.ts`.
- Kills listeners on ports 19811 and 19812 that are "ours" (working directory or command line inside
  the checkouts or the suite), then waits `PORT_WAIT` 30 s for both ports.
- Runs `npx playwright test tests/story-NN.spec.ts --config <cache>/record.config.ts` in the suite
  folder, in its own process group, output to `run.log`.
- Environment: `WORKSPACE`, `PROCESSED_STORIES` (such as `1:DONE,2:PARTIAL`; missing statuses count
  as `DONE`), `ACCEPT_PORT`, `ACCEPT_JSON`, `ACCEPT_ARTIFACTS`, `SHOT_DIR`.
- The generated config imports the suite's own config and sets `trace: 'on'`, `video: 'on'` and a JSON
  reporter.
- A failing test is a result. Errors: `playwright exited <status> without a report (see run.log)`;
  `the app never started: every test's connection was refused (see run.log)`;
  `port(s) [..] still in use after 30s`.
- There is **no time limit** on the Playwright run in the gallery. A hung run stops the queue.

A recording is valid (`recorded`) when `report.json` exists and not every test failed with
`ERR_CONNECTION_REFUSED`.

## 8. Opening a build

Two kinds:

| | From `/` (`POST /api/open/{slug}`) | From the review (`POST /api/review/open/{story}/{key}`) |
|---|---|---|
| source | the lake copy's `workspace/` folder, else last story's code | review build of the story |
| where it runs | a copy in `<cache>/<slug>/ws` (`rsync -a --delete`, excluding `node_modules`, `dist`, `.wrangler`) | in place, in the checkout |
| prepare | install and build every open | only if not prepared |
| banner | setup, run, held-out score | label (blind: letter), "after story N" |

Install and build (`builds.rs`):

1. `npm ci --ignore-scripts --no-audit --no-fund`. On `ERESOLVE`, again with `--legacy-peer-deps`;
   banner note `dependencies conflict: installed without the peer check`.
2. `npm run build`. If it fails and contains `tsc` or `vue-tsc` steps, the other steps run with
   `npm exec -c`; banner note `type check failed: built without the type check`.
3. Review builds share module stores: `<cache>/modules/<FNV-1a of package-lock.json>`, cloned
   (`cp -Rc` on macOS, `cp -a --reflink=auto` elsewhere). `MODULE_STORES_KEPT` 6, least recently used
   removed first, never one in use.
4. `npx wrangler dev --ip 127.0.0.1 --port <upstream> --inspector-port <p> --persist-to <cache>/<slug>/state --log-level warn --show-interactive-dev-session=false`
   with `CI=1`, `WRANGLER_SEND_METRICS=false`.
5. Wait until `GET /` answers below 500, up to `READY_TIMEOUT` 180 s.
6. Start the proxy on `--bind`.

### Ports

Build slot `n` is the lowest free number from 0 to `MAX_BUILDS`-1 (40 builds).

| Port | Use | Listens on |
|---|---|---|
| 7800 | page and API | `--bind` |
| 7801 + n | build proxy | `--bind` |
| 7851 + n | `wrangler dev` | `127.0.0.1` |
| 7901 + n | wrangler inspector | wrangler's default **[unverified]** |
| 19811, 19812 | recording app and the suite's control server | set by the suite **[unverified]** |

```mermaid
stateDiagram-v2
  [*] --> preparing: open
  preparing --> running: app answers, proxy up
  preparing --> failed: install, build or start fails
  running --> failed: 2 missed health checks
  running --> [*]: stop
  preparing --> [*]: stop
  failed --> preparing: open again
```

A running build is checked every `WATCH_EVERY` 3 s; after `WATCH_MISSES` 2 misses it is stopped and
shown as `the build's server stopped (<last 1500 bytes of wrangler.log>). Open restarts it.` Stop
sends SIGTERM to the process group, waits `STOP_GRACE` 3 s, then SIGKILL. On SIGTERM or Ctrl-C the
gallery stops every build, one after another, then reaps the recording ports.

Moving to a story in the review (`POST /api/review/story/{story}`) stops **every** served build of
other stories, for every browser using this gallery.

## 9. Proxy and shim

- One HTTP/1 connection to the build per request. `Accept-Encoding` is removed.
- WebSocket upgrades are tunnelled unchanged.
- Responses with `Content-Type: text/html` get the shim as the first script (inside `<head>`, else
  after the doctype, else first) and the banner before the last `</body>`. A fixed bar that takes no
  clicks, and a script that keeps the title prefixed.
- Shim (`shim.js`): supplies `crypto.randomUUID` and `navigator.clipboard.writeText` where the browser
  withholds them over plain HTTP; `readText` is refused with `NotAllowedError`.
- If the build does not answer: 502 `vidi-gallery: the build's server didn't answer: <error>`.

## 10. HTTP routes

Keys: `{story}` story number; `{key}` index of a build in the review list; `{idx}` index of a recorded
test in that build's list. A path parameter of the wrong type is rejected by the framework.

| Method and path | Reply |
|---|---|
| `GET /` | runs page |
| `GET /api/runs` | `{runs, colours, judges}` |
| `GET /api/status` | map slug to `{state:"preparing",step}`, `{state:"running",port}` or `{state:"failed",error}` |
| `POST /api/open/{slug}` | 200 state; 404 `{"error":"no such run"}` or `"this run has no build to open"`; 500 `{error}` |
| `POST /api/stop/{slug}` | 204 |
| `GET /review` | review page. Query `setup`, `run`; hash `#story=&key=&idx=&pane=` |
| `GET /review/player.js` | script |
| `GET /api/review/state` | `{blind, family, started, stories, builds, reviews, file}`. Blind builds carry only `key`, `label`. `file` is the CSV's full path |
| `GET /api/review/started` | `{started}` (changes at each start) |
| `GET /api/review/status/{story}` | `[{key, status}]`; status also `ready`, `queued`, `preparing`, `failed`, or null |
| `POST /api/review/story/{story}` | 204; stops other stories' builds |
| `POST /api/review/open/{story}/{key}` | 200 state; 404 `no such build`; 500 `{state:"failed",error}` |
| `POST /api/review/set` | JSON `{story, key, path?, verdict, notes}`. 200 `{saved, verdict, path}`; 404 `no such build` or `no recording of this path`; 400 `{error}` |
| `GET /api/review/reveal/{story}` | 200 `[{key,setup,run}]`; 409 `give every path of every build a verdict on this story first` |
| `GET /api/review/paths/{story}/{key}` | `{state, paths}`; state `not recorded` if unknown; 404 `no such build` |
| `GET /api/review/walkthrough/{story}/{key}/{idx}` | `{start,end,people,steps,error}`; 404; 500 `the trace could not be read` |
| `GET /api/review/video/{story}/{key}/{idx}` | `video/webm`; 404 |
| `GET /api/review/frame/{story}/{key}/{idx}/{name}` | `image/jpeg`, cached one day; 404 |
| `GET /api/review/tasks/{story}/{key}` | `{tasks, commits, status_recorded}`; 404 |
| `GET /recordings/{*path}` | a file under `<recordings>`; 404 |
| `GET /trace/{*path}` | Playwright's trace viewer from the suite's `node_modules/playwright-core/lib/vite/traceViewer`; 404 |

Page timings: runs page status poll `STATUS_POLL_MS` 1.5 s; review `POLL_MS` 3 s, note save delay
`NOTE_SAVE_MS` 700 ms, a Judge link waits `FOCUS_TRIES` 20 times `FOCUS_RETRY_MS` 5 s for its run.

## 11. Verdicts and the review page

See [reviews and decisions](../data/reviews-and-decisions.md#2-story-review-verdicts) for the file.

- Until a test has an answering verdict (`agree`, `disagree`, `pass`, `fail`) the server sends only its
  title, `answered:false` and whether it has a video; the walkthrough has no errors and no error-only
  steps (`path_json`, `Walkthrough::hidden`).
- The person's `pass` or `fail` on a test is converted to `agree` or `disagree` against the automated
  result (`reviews::from_own`; only `passed` counts as a pass).
- `skip` and an empty verdict (a note only) keep the result hidden.
- A build with no recorded tests takes `pass`, `fail` or `skip` on the build itself (`path` empty).
- Keys are in `keyAction` (`player.js`); press `?` on the page.
- The foot of the review page names the CSV in use (`Reviews save to <file>`).

## 12. Security limits

| Limit | Detail |
|---|---|
| Authentication | **none**, on any route |
| Cross-site protection | **none**. `POST /api/open/...`, `/api/stop/...`, `/api/review/open/...`, `/api/review/story/...` take no body or special header, so any web page the user visits can send them to a gallery the browser can reach. `/api/review/set` requires a JSON content type, which a browser will not send across origins without permission that the gallery never gives |
| `Host` header | never checked (DNS rebinding is not blocked) |
| Network | with `--bind 0.0.0.0`, the page and every build port are open to the network |
| **Unsandboxed execution** | `npm run build`, `wrangler dev` and the held-out suite against the build run as the gallery's user, with its files, network and credentials. `--ignore-scripts` stops only package install scripts |
| **Unattended** | every reviewable run is installed, built and recorded automatically, with no click |
| Reach of that code | whatever the user can reach: the lake and decision log if mounted writable, the private checkout and held-out tests, any saved logins |
| Blinding | a courtesy, not a boundary. `/api/runs` and the runs page show every name and score; `/api/status` lists slugs; once one test is answered its trace path shows the recording folder, whose `report.json` is served by `/recordings/` |
| File serving | `/recordings/` and `/trace/` refuse paths that resolve outside their folder; frame names may not contain `/` or `..` |

## 13. Failure handling and concurrency

- One process, in-memory state. All is lost at restart except recordings, verdicts and cache.
- Opening a build that is preparing or running returns its state; nothing starts twice.
- The verdict file is read and rewritten with no lock; two saves at the same moment can lose one
  (read from `reviews::Store::set`, **[unverified]** by test).
- Opening a review build while the background queue prepares the same checkout runs two preparations
  on one folder; there is no per-checkout lock (read from the code, **[unverified]**).
- `failure`, `watch` and `wait_ready` cut logs at a byte offset 1500 from the end. If that falls inside
  a multi-byte character the task panics (Rust string slicing; the pattern was reproduced separately
  on 29 Nov 2026). The build then stays "preparing" or "running" until restart.
- Do not run two galleries on one account: they share the cache, the recordings and port 19811.

## 14. Tests

```bash
cd <repo>/tools && cargo test -p vidi-gallery
cd <repo> && node --test tools/vidi-gallery/tests/player.test.cjs tools/vidi-gallery/tests/shim.test.cjs
```

`tests/gallery.rs` and `tests/lake.rs` start the real binary on temporary folders; one test needs a
network address. The Rust tests are part of the release check `rust tests (tools workspace)`. The node
tests are not named in `tools/dbench/checks.toml`. `tests/no-github-e2e-test.sh` opens a collected run.
No test was run while writing this chapter.

## 15. Stale text

| Text | Reality |
|---|---|
| Review page: a run must "have its workspace.bundle" | it needs code in `code.git` |
| Review page: "press j" to play | no `j` key in `keyAction` |
| README: copies the final committed workspace to `<cache>/<run>/`, "the repo is never touched" | copy is from the `workspace/` folder or a lake checkout |
| README: one card per run "found under `combinations/**`" | runs come from the lake |
