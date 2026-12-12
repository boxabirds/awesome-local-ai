# Judging: the AI judge, blind packages and audits

Source: `benchmarks/spec-bench/harness`. Documented at commit `0c8a7c95c`. The files under
`benchmarks/vidi/harness/judge*` only forward to these.

Related: [gallery](gallery.md) (review by a person),
[reviews and decisions](../data/reviews-and-decisions.md),
[sequences](../architecture/seq-reporting-and-review.md),
[repair](../repair/benchmarker-and-gallery.md#ai-judge).

## 1. Four things called judging or review

| Name | Who | Tool | Output |
|---|---|---|---|
| Story review | a person, test by test | [gallery](gallery.md) `/review` | `<private>/analysis/story-reviews.csv` |
| AI judge, automatic | a coding model in a sandbox, two builds blind | `judge.py` | `<private>/state/judging/<name>/` |
| AI judge, by hand | any judge tool, two builds blind | `grading_package.py`, `judge-setup.sh`, `judge-submit.sh`, `judge_collect.py` | `<private>/gradings/<name>/` |
| Error analysis | a person, story attempt by attempt | `annotate.py` (port 8765) | `<private>/analysis/labels.csv` |

The **audit** (`audit.jsonl`, findings about one run) is a fifth record. No tool in this repository
was found that writes it **[unverified]**.

None of these changes a score. The AI judge is optional.

`<private>` is the private checkout beside `<repo>` (`packdir.private_checkout()`; the folder name is
fixed there).

## 2. Components

```mermaid
flowchart TB
  jpy[judge.py]
  lake[bench-lake preferred and workspace]
  gp[grading_package.py]
  pack[private pack: spec, tests, GRADING.md]
  pkg[blind package]
  key[key file A and B]
  sb[agent-sandbox]
  codex[Codex, non-interactive]
  api[model API hosts]
  col[judge_collect.py]
  res[results folder and report.md]
  jpy --> lake
  jpy --> gp
  pack --> gp
  gp --> pkg
  gp --> key
  jpy --> sb
  sb --> codex
  pkg --> codex
  codex --> api
  codex --> res
  col --> res
  key --> col
```

| File | Role |
|---|---|
| `judge.py` | the whole automatic flow |
| `grading_package.py` | builds a blind A and B package and the key |
| `judge_collect.py` | checks results, looks for forbidden reads, un-blinds, writes the report |
| `judge-setup.sh` | extracts a committed package from the private repository for a judge to work in |
| `judge-submit.sh` | commits and pushes the judge's results to the private repository |
| `judge_prep.py` | an older bundle maker for the `judge.md` rubric; `judge.py` imports its helpers |
| `judge.md` | a rubric (five dimensions scored 1 to 5, JSON reply). **Used only by `judge_prep.py`**. `judge.py` and the packages use the private pack's `GRADING.md` instead (contents **[unverified]**, not read) |
| `claims.py`, `heldout.py`, `benchlake.py`, `packdir.py`, `sandbox.py`, `hostenv.py` | helpers |

## 3. `judge.py`

```bash
uv run benchmarks/spec-bench/harness/judge.py --name <name> \
  --build <label1>=<run id> --build <label2>=<run id> \
  --label <judge-label> --model <model> [--effort high] [--repeat 2]
```

| Flag | Default | Meaning |
|---|---|---|
| `--name` | required | package name. Neither `state/judging/<name>` nor `state/keys/<name>.json` may exist |
| `--build label=<run id>` | required, exactly two | run read from the lake (its preferred copy) |
| `--label` | required | names the results folder |
| `--model` | none | passed to Codex as `-m` |
| `--effort` | none | `-c model_reasoning_effort="..."` |
| `--repeat` | 1 | independent judgings of the same package |
| `--scope` | `canvas` | story list |
| `--audit label=<audit.jsonl>` | none | passed to `judge_collect.py` |
| `--prepare-only` | off | build the package and install dependencies, then stop |

| Environment | Meaning |
|---|---|
| `BENCH_LAKE` | bench-lake binary; default `tools/target/release/bench-lake` |
| `BENCH_LAKE_STATE` | state folder; default `<private>/state` |
| `SPEC_BENCH_PACK_DIR` (or `VIDI_PACK_DIR`) | pack folder override |
| `SPEC_BENCH_PRIVATE_REPO` | private copy of held-out detail (`heldout.py`) |
| `AGENT_SANDBOX_BIN` | sandbox binary; else built once with `cargo` from `tools/agent-sandbox` |
| `CODEX_HOME` | where `auth.json` is copied from; default `~/.codex` |

The job folder and key always go under `<private>/state/`, even when `BENCH_LAKE_STATE` points
elsewhere. Needs on `PATH`: `uv`, `git`, `npm`, `node`, `codex`, `tar`, `cp`.

### Steps, in order (`main`)

1. Check `git -C <private> check-ignore state/x`; stop if `/state/` is not ignored.
2. For each build: preferred copy; its final held-out result (`accept-final.json`, `accept.json`, else
   the last story's). Stop on a scorer fault (`harness_fault`, or `gates.harness_fault`).
3. App: read the commit in the first line of `workspace-git-log.txt`; it must match the last story's
   commit in `metrics.json`. Take that commit's files from the lake's code repository (else the
   record's `workspace/`), drop `spec`, `node_modules`, `dist`, `.wrangler`, `test-results`,
   `playwright-report`, and make a one-commit git repository.
4. Claims: each story's final agent message (`claims.py`), else `agent-reports/story-*.md`.
5. `grading_package.py` builds `package/` and the key.
6. Each `build-X/commits.txt` is replaced by the run's `workspace-git-log.txt`, oldest first, scrubbed.
7. Copy `package.json`, `package-lock.json`, `playwright.config.ts` into `package/acceptance/`.
8. `npm ci` in the suite and both builds, **in the sandbox**, with only the npm registry reachable.
   Install scripts do run, inside the sandbox.
9. For each repeat: clone the package, run Codex in the sandbox, copy the four outputs and the
   transcript to `results/<label>-run-N/`, run `judge_collect.py`.

The exit status of Codex and of `judge_collect.py` is printed or ignored; `judge.py` does not fail
because of them. There is no time limit on the judge run and no retry. Nothing is resumable: start
again with a new `--name`.

### The sandbox run (`run_judge`)

```
codex exec --skip-git-repo-check --ignore-user-config --ignore-rules --ephemeral -C <package>
      -s danger-full-access --json [-m model] [-c model_reasoning_effort="x"] <kickoff text>
```

| Limit (agent-sandbox options) | Value |
|---|---|
| writable | only `run-N/box` (package clone, Codex home, scratch home, tmp) |
| read-only | the Codex and node install roots, the Playwright browser cache |
| network | proxy allow list: `chatgpt.com`, `openai.com` (`MODEL_API_HOSTS`); log `out/proxy.jsonl` |
| ports | `19787-19799` (`JUDGE_PORTS`); the kickoff sets `ACCEPT_PORT=19787` and bans 8787, 18787, 18788 |
| environment | `PATH`, `LANG`, `LC_ALL` plus the ones set |
| macOS extra | `--ephemeral-ports --system-tls` |

The kickoff message tells the judge to read `GRADING.md`, work only in the folder and write
`build-A.jsonl`, `build-B.jsonl`, `test-faults.jsonl`, `summary.md`.

## 4. Blinding and keys

`grading_package.py`:

```bash
uv run grading_package.py --name <name> \
  --build <name1>=<workspace>:<claims dir>:<accept.json> --build <name2>=... \
  [--out <dir>] [--key <file>] [--scope canvas]
```

| Item | Rule |
|---|---|
| letters | the two builds are shuffled with `random.SystemRandom` into A and B |
| key | `{"A": "<name>", "B": "<name>"}`, mode 600. Default `~/.vidi-bench/keys/<name>.json` (`VIDI_BENCH_HOME` moves it). `judge.py` uses `<private>/state/keys/<name>.json` |
| key location | refused inside the package, or inside the private repository unless git ignores it |
| default package | `<private>/gradings/<name>/` |
| workspace | `git archive HEAD`, without `spec/` and without history |
| scrubbing | home paths become `~`; words in `REVEALING` become `[setup]` in claims, results, commit text and text files |
| existing audits | never included |

Package layout: `GRADING.md`, `spec/`, `scope.json`, `acceptance/tests/`, and per build
`workspace/`, `commits.txt`, `claims/story-NN.md`, `heldout.json`.

**Blinding limits.**

- `REVEALING` is a fixed list (`opus`, `claude`, `anthropic`, `qwen`, `flash-next`, `mtplx`,
  `pi.dev`, `pi-coding-agent`, `vidi-agent`, `canvas-pi-NN`, `opus-5.5-reference`). Newer model and
  engine names are not removed.
- `commits.txt` as rewritten by `judge.py` includes commit author names and dates (the harness's
  neutral names today; older records **[unverified]**).
- Only files with the listed text suffixes are scrubbed.

## 5. Checking and un-blinding (`judge_collect.py`)

```bash
uv run judge_collect.py <name> <judge-label> [--audit <build>=<audit.jsonl>]... \
  [--dir <results folder>] [--key <file>] [--out <report>]
```

- Without `--dir`: fetches the private repository and reads `origin/main:gradings/<name>/results/<judge>/`.
- Without `--key`: `~/.vidi-bench/keys/<name>.json`. For a `judge.py` job pass
  `--key <private>/state/keys/<name>.json`. No key: `no key at <path>: un-blind on the machine that made the package`.
- Checks: the four output files; each row has `story`, `category`, `severity`, `discrepancy`,
  `evidence` and valid values.
- **Peek check:** paths in the transcript starting `/Users/`, `/home/` or `~/` that are not under
  `judging/<name>` and contain this repository's folder, the private repository's folder or the bench
  home. It is a text search, not proof. Relative paths and other roots are not caught.
- The report gives counts per build, malformed rows, and per-story differences from your audits.
- It reports problems; it does not exit non-zero for them.

## 6. The by-hand flow

```mermaid
flowchart LR
  a[grading_package.py on key holder] --> b[commit and push package]
  b --> c[judge-setup.sh on judge machine]
  c --> d[person starts a judge in that folder]
  d --> e[judge-submit.sh]
  e --> f[judge_collect.py on key holder]
```

| Script | Arguments | Does | Refuses when |
|---|---|---|---|
| `judge-setup.sh <name> [--ref origin/main]` | | fetches; `git archive`s `gradings/<name>` into `<private>/judging/<name>/` without moving the checkout; adds `/judging/` to the local git exclude file; writes `<name>.kickoff.md` | destination exists; no `gradings/<name>` at the ref; no `GRADING.md` |
| `judge-submit.sh <name> <label> [--transcript FILE]` | | copies the four outputs (and transcript) to `gradings/<name>/results/<label>/` in a temporary worktree of `origin/main`, commits, **pushes to main** | an output is missing or empty; label already exists |

In this flow **nothing sandboxes the judge**. Restrict its tool to the folder if it can.
`judge-setup.sh` finds the private repository from the pack folder (`packdir.private_root`).

Note: `judge-setup.sh` extracts to `<private>/judging/`, and `judge.py` writes to
`<private>/state/judging/`. They are different folders.

## 7. What the gallery shows of this

The gallery's page `/` lists `<private>/gradings/<package>/results/<judge>/build-{A,B}.jsonl`, counted
rows only, un-blinded with `~/.vidi-bench/keys/<package>.json` (`runs::judges`).

Therefore results of `judge.py` (under `state/judging/`, key under `state/keys/`) **do not appear in
the gallery**.

## 8. Error analysis tool (`annotate.py`)

`uv run annotate.py [--port 8765] [--rebuild] [--no-browser]`

- Reads every vidi run from the lake (partial reruns excluded; archived excluded by bench-lake;
  **invalid runs are not excluded**).
- One attempt per story with a held-out result and an event log. Order is fixed by `ORDER_SEED`.
- Serves `127.0.0.1` only: `GET /`, `GET /api/state`, `GET /api/attempt/<index>`,
  `POST /api/label` `{attempt, verdict, notes}` (400 on a bad verdict).
- Keys: `+`, `=`, `p` pass; `-`, `f` fail; space or `s` skip; `n` note.
- No authentication. The POST does not check the content type, so another web page open in the same
  browser could write labels while it runs.

`peek_audit.py` is a separate checker for the paths an agent touched; it is not part of judging a
build.

## 9. Security limits of the AI judge

| Limit | Detail |
|---|---|
| Code under judgement | both builds and their dependencies are untrusted; the automatic flow runs them only inside `tools/agent-sandbox` |
| **Credential copy** | the Codex `auth.json` is copied into `run-N/box/codex-home/` (mode 600), readable by the judge and the builds it runs, and **is not deleted afterwards**. It stays in the state folder and in any backup of it |
| Network | the judge can reach the model API hosts, so it could send data there |
| Held-out data | the package contains the held-out tests and results. The model provider receives what the judge reads |
| Inner sandbox | Codex's own sandbox is off (`danger-full-access`); `agent-sandbox` is the only boundary |
| By-hand flow | no enforced boundary |

After a run, remove the copies:
`rm <private>/state/judging/<name>/run-*/box/codex-home/auth.json` (deletes only those copies).

Known problem reported by the operator on 26 Nov 2026, not reproduced here **[unverified]**: on macOS
the judge could not replay held-out failures because `npx` did not start from a login shell in the
sandbox.

## 10. Tests

```bash
cd <repo>/benchmarks/spec-bench/harness && uv run --with pytest pytest -q \
  test_judge.py test_judge_collect.py test_grading_package.py test_annotate.py
cd <repo> && bash tests/judge-setup-test.sh && bash tests/judge-submit-test.sh
```

The full harness suite and the shell tests are release checks. `test_judge.py` runs a stand-in judge
that tries to read outside its package. The exact extra packages needed to run the four files alone
are **[unverified]**; the release check's command in `tools/dbench/checks.toml` is the known-good one.
No test was run while writing this chapter.
