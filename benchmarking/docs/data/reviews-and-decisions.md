# Data: reviews, decisions, judging and recordings

Documented at commit `0c8a7c95c`. The lake itself and `bench-lake` are described in their own
chapters. This chapter covers what people and judges write, and what the gallery keeps.

Related: [benchmarker](../components/benchmarker.md), [gallery](../components/gallery.md),
[judging](../components/judging.md), [repair](../repair/benchmarker-and-gallery.md).

Placeholders: `<state>` the lake's state folder; `<private>` the private checkout beside the public
one; `<repo>` the public checkout; `<recordings>` is `<private>/state/recordings`.

## 1. Where everything lives

| Path | Written by | Read by | Can it be remade? |
|---|---|---|---|
| `<state>/annotations/log.jsonl` | `bench-lake annotate` | bench-lake (so benchmarker, harness readers), gallery, `dbench submit` | **No** |
| `<private>/analysis/story-reviews.csv` | gallery | gallery, people | **No** |
| `<private>/analysis/labels.csv` | `annotate.py` | `annotate.py` | **No** |
| `audit.jsonl` | a person or an outside process **[unverified]** | gallery, `judge_collect.py --audit` | **No** |
| `<private>/state/judging/<name>/` | `judge.py` | `judge_collect.py`, people | only by paying for a new run; not the same result |
| `<private>/state/keys/<name>.json` | `judge.py` | `judge_collect.py` | **No.** Without it the package stays blind |
| `<private>/gradings/<name>/` | `grading_package.py`, `judge-submit.sh` | `judge-setup.sh`, gallery, `judge_collect.py` | package: partly; results: no |
| `~/.vidi-bench/keys/<name>.json` | `grading_package.py` (default) | gallery, `judge_collect.py` | **No** |
| `<private>/state/recordings/` | gallery | gallery | Yes, by re-recording (results may differ) |
| `<private>/state/recording-secret` | gallery, first use | gallery | **No**; a new one orphans all recordings |
| `<private>/state/annotate/attempts.json` | `annotate.py` | `annotate.py` | Yes (cache) |
| gallery cache | gallery | gallery | Yes |

Two folders with similar names: `<state>/annotations/` is the operator's decisions.
`<private>/state/annotate/` is the cache of `annotate.py`.

When the state folder in use is not `<private>/state`, the gallery, `judge.py` and `annotate.py`
still use `<private>/state/{recordings,recording-secret,judging,keys,annotate}`. A deployment must
link those to the real folders. No script in this repository makes the links.

```mermaid
flowchart LR
  op[Operator] -->|bench-lake annotate| log[annotations log]
  rev[Reviewer] -->|gallery| csv[story-reviews.csv]
  rev -->|annotate.py| lab[labels.csv]
  judge[AI judge] --> jd[judging results]
  log --> bm[benchmarker]
  log --> gal[gallery]
  log --> sub[dbench submit]
  csv --> gal
  jd --> col[judge_collect report]
```

## 2. Story review verdicts

File: `<private>/analysis/story-reviews.csv`. Code: `tools/vidi-gallery/src/reviews.rs`.

Header, exactly: `story,build,path,verdict,notes,updated_at`

| Field | Meaning |
|---|---|
| `story` | story number as the review lists it (not the review build) |
| `build` | the run's slug: `<setup>/<run>`, characters other than letters, digits, `.`, `-` replaced by `_` |
| `path` | the held-out test's title; empty means the build as a whole |
| `verdict` | `agree`, `disagree`, `skip`, `pass`, `fail`, or empty (note only) |
| `notes` | free text |
| `updated_at` | `YYYY-MM-DDTHH:MM:SSZ` from `date -u`; Unix seconds if `date` fails |

| Rule | Detail |
|---|---|
| key | (`story`, `build`, `path`): one row each; a save replaces the row |
| order | sorted by that key on every write |
| quoting | a field with `,`, `"`, newline or CR is quoted; `"` doubled |
| write | whole file to `story-reviews.csv.tmp`, then rename |
| history | none. Earlier verdicts are lost unless the file is versioned or backed up |
| meaning of `pass` / `fail` on a test | older rows only. Today a person's pass or fail on a test is saved as `agree` or `disagree` |
| meaning of `pass` / `fail` with empty `path` | the person's verdict on a build that has no recorded tests |

**Two ways to lose rows** (read from `Store::all` and `Store::set`):

- If the file cannot be read as UTF-8 text for any reason, it is treated as empty, and the next save
  replaces it with a file holding one row.
- A row whose `story` is not a number, or that lacks `build`, is dropped at the next save.
- The first line is always skipped as the header.

There is no lock: two simultaneous saves can lose one.

Converting back to the person's own view: `agree` with automated `passed` means they said pass;
`disagree` with `passed` means fail; the reverse for any other automated status (`ownOf`, `player.js`).

## 3. The operator's decisions (annotation log)

Writer: `bench-lake <state> annotate`. Code: `tools/bench-lake/src/annotations.rs`; contract in
`tools/bench-lake/CANONICAL.md` section 5.

| Item | Value |
|---|---|
| folder | `<state>/annotations/`, created mode 0700 |
| log | `log.jsonl`, mode 0600, append only, synced after each write |
| lock | `log.jsonl.lock`, exclusive lock during read, check, append |
| event version | 1 |

One event per line (keys sorted, no spaces):

```json
{"at":"2026-11-04T21:00:00Z","by":"<name>","kind":"not_comparable","op":"set","reason":"This story run also built story 3.","run":"combinations/<9 parts>","seq":3,"story":2,"v":1}
```

| Field | Type | Rule |
|---|---|---|
| `v` | integer | 1 |
| `seq` | integer | 1 on the first line, then plus 1. A gap or repeat makes the whole log unreadable |
| `at` | text | UTC `YYYY-MM-DDTHH:MM:SSZ` |
| `by` | text | `--by`, else `$USER`, else `unknown`; `import` for imported events |
| `op` | text | `set` or `clear` |
| `kind` | text | `invalid`, `archived`, `not_comparable` |
| `run` | text | a run id (never `<node>@<id>`); need not be in the lake |
| `story` | integer or null | 0 to 999 for `not_comparable`; null otherwise |
| `reason` | text | not empty, also for `clear` |

The decision in force for a (run, story, kind) is its last event. `clear` withdraws it.

### Commands

```bash
bench-lake <state> annotate set   invalid        <run> --reason "<why>" [--by <name>]
bench-lake <state> annotate set   archived       <run> --reason "<why>"
bench-lake <state> annotate set   not_comparable <run> --story <n> --reason "<why>"
bench-lake <state> annotate clear invalid        <run> --reason "<why>"
bench-lake <state> annotate import <checkout>    # one-off import of old marks
bench-lake <state> annotations                   # decisions in force (read only)
bench-lake <state> annotations --history         # every event (read only)
```

Refused with nothing written (exit 2): unknown kind or op, bad run id, wrong use of `--story`, empty
reason, clearing what is not set (`nothing to clear`), setting the same reason again
(`already set`). A log that cannot be read makes `annotate`, `annotations`, `runs` and `records` exit
1, naming the file and line.

The command accepts a run id that matches no run. Check the id with `bench-lake <state> runs` first.

### Effects

| Reader | `invalid` | `archived` | `not_comparable` |
|---|---|---|---|
| `bench-lake records` | passed on | run left out | passed on |
| benchmarker | run hidden, record not served, listed in fault feed | not seen | reason shown; story left out of comparisons |
| gallery runs page | hidden | hidden | no effect |
| gallery story review | hidden **after a restart** | hidden **after a restart** | no effect |
| `dbench submit` | sends the invalid list with the job when the lake is found | | |
| `annotate.py` | **not applied** | left out | no effect |
| `judge.py` | **not checked** | **not checked** | |

`bench-lake <state> annotate` writes to the log in that state folder only. If two machines each have a
copy of `<state>`, decide which one holds the log of record. Never copy an `annotations` folder over
the one of record: the log is replaced, not merged.

## 4. Error-analysis labels

File: `<private>/analysis/labels.csv`. Writer: `annotate.py` (`write_label`).

| Field | Meaning |
|---|---|
| `attempt` | `<run id>#<story folder>` |
| `verdict` | `pass`, `fail`, `skip`, or empty |
| `notes` | free text |
| `updated_at` | UTC `YYYY-MM-DDTHH:MM:SSZ` |

Rows sorted by `attempt`; written to `labels.tmp` and renamed; a lock inside one process only.

Cache `<private>/state/annotate/attempts.json`: `{"fingerprint": <16 hex>, "attempts": [...]}`; each
attempt has `id`, `stack`, `run`, `story`, `title`, `tasks`, `completion`, `self_check_green`,
`behaviour`, `claims`, `commits`, `timeline`. Remade when the fingerprint of the results and
`metrics.json` changes, or with `--rebuild`.

## 5. Audit rows and judge rows

One JSON object per line. Used by `audit.jsonl` and the judge's `build-A.jsonl`, `build-B.jsonl`.

| Field | Required by `judge_collect.py` | Values |
|---|---|---|
| `story` | yes | story number |
| `category` | yes | `functional`, `false-claim`, `missing-test`, `weak-test`, `design-deviation`, `gap-fill`, `overreach` |
| `severity` | yes | `high`, `medium`, `low` |
| `discrepancy` | yes | what differs |
| `evidence` | yes | file, line, commit or test |
| `own_way` | no | `works`, `partial`, `broken`, `not-applicable`, `not-run` |
| `status` | no | only rows with `counted` or no `status` are counted |

Further fields seen in a committed audit and ignored by these tools: `ref`, `verified_by`, `source`,
`review_note`, `merged_from`.

Where the gallery looks for a run's audit: the lake copy's `audit.jsonl`, else
`<private>/runs/<run id>/audit.jsonl`. The gallery counts all rows by category, functional rows by
severity, and `own_way` values.

`test-faults.jsonl` and `summary.md`: `judge_collect.py` only checks that they exist. Their format is
set by the private `GRADING.md` **[unverified]**.

## 6. Judging folders

### Automatic (`judge.py`)

```
<private>/state/
  keys/<name>.json                      {"A": "<label>", "B": "<label>"}  mode 600
  judging/<name>/
    src/<label>/                        one-commit repository of the app
    src/<label>-claims/story-NN.md
    package/                            the blind package (cloned for each run)
      GRADING.md  spec/  scope.json
      acceptance/                       tests, package files, node_modules
      build-A/  workspace/  claims/  commits.txt  heldout.json
      build-B/  ...
    run-N/
      box/package/                      what the judge worked in
      box/codex-home/auth.json          copied credential, left behind
      box/home/  box/tmp/
      out/transcript.jsonl  out/stderr.txt  out/proxy.jsonl
    results/<label>-run-N/
      build-A.jsonl  build-B.jsonl  test-faults.jsonl  summary.md
      transcript.jsonl  report.md
```

The script's own description calls the results folder `<label>-rN`; the code writes `<label>-run-N`.

### By hand

```
<private>/gradings/<name>/                      committed package (as above, without node_modules)
<private>/gradings/<name>/results/<judge>/      the four outputs and transcript.<ext>
<private>/judging/<name>/                       working copy made by judge-setup.sh (ignored by git)
<private>/judging/<name>.kickoff.md
~/.vidi-bench/keys/<name>.json
```

### Older bundle (`judge_prep.py`)

`<out>/{A,B}/` (`workspace/`, `stories/NN/{accept.json,gate.json,screenshots/}`), `<out>/spec`,
`<out>/scope.json`, `<out>/judge.md`; key `<out>.key.json` beside the folder, mapping A and B to run
folders.

## 7. Gallery cache

`~/.cache/awesome-local-ai/vidi-gallery/`

| Path | Content |
|---|---|
| `checkouts/<slug>@NN/` | a build's source and history; `node_modules`, `dist`, `.wrangler` only while prepared |
| `checkouts/<slug>@NN/.gallery-prepared` | prepared; holds the module store key |
| `checkouts/<slug>@NN/.gallery-unchecked` | built without the type check |
| `checkouts/<slug>@NN/node_modules/.gallery-peers-unchecked` | installed without the peer check |
| `modules/<16 hex>/`, `<16 hex>.used`, `<16 hex>.tmp` | shared module stores |
| `trash/` | being deleted |
| `<slug>/ws/` | copy for a final-build view |
| `<slug>/state/` | the build's wrangler storage |
| `<slug>/wrangler.log` | server log of a served build |
| `record.config.ts` | written at each start |

Everything here can be deleted while the gallery is **stopped**. That loses board data typed into
opened builds and forces reinstalls.

## 8. Recordings

```
<private>/state/recordings/
  r<16 hex>/                 one (run, story)
    report.json              Playwright JSON report
    run.log                  output of the test run
    artifacts/<test>/trace.zip, video.webm, other files
    shots/
```

### Folder name and secret

- Secret: `<private>/state/recording-secret`, 32 hex characters (16 bytes from `/dev/urandom`), made
  if the file is missing or empty. The code sets no file mode.
- Name: `r` then 16 hex digits of 64-bit FNV-1a over `<secret>\n<slug>\n<story>` (story without
  padding).

To find a folder (read only):

```bash
python3 -I - "<private>/state/recording-secret" "<slug>" <story> <<'EOF'
import sys
secret = open(sys.argv[1]).read().strip()
h = 0xcbf29ce484222325
for b in f"{secret}\n{sys.argv[2]}\n{int(sys.argv[3])}".encode():
    h = ((h ^ b) * 0x100000001b3) & 0xffffffffffffffff
print(f"r{h:016x}")
EOF
```

### Fields read from `report.json`

`suites[]` (nested), `specs[].title`, `specs[].tests[].results[]` (the **last** result):
`status`, `error.message` (first non-empty line), `attachments[]` with `name` `trace` or `video` and
`path`. A path outside `<recordings>` is looked for by the same relative position inside the
recording's own folder (recordings copied from another place).

### Read from `trace.zip`

`test.trace` (steps and errors), `*-trace.trace` at the top level (pages and screencast frames),
`resources/<frame name>`.

## 9. Backup and recovery

This chapter does not check any backup. See the backup chapter and confirm that it covers: the
annotation log, `analysis/story-reviews.csv`, `analysis/labels.csv`, both key folders, judging
results, and the recording secret. Verdicts and labels sit as files in the private checkout; nothing
in this repository commits or pushes them. If another machine commits a change to the same files, a
fast-forward of this checkout is refused until the local file is dealt with.
