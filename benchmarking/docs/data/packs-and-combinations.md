# Test packs, combinations and install settings

Code described: checked-out `main`, commit `0c8a7c95c`. Words are defined in
[harness.md](../components/harness.md#1-words-used-here).

## 1. How the inputs meet

```mermaid
flowchart LR
  subgraph repo["results root (this repository)"]
    bench["benchmarks/name/<br/>bench.json, public spec"]
    combo["combinations/path/<br/>config.sh, profiles.tsv, help.txt"]
    ref["benchmarks/reference/<br/>stack.env"]
  end
  private[("private pack checkout<br/>packs/name/")]
  combo -->|"installer"| env["install.env<br/>launcher, profiles"]
  ref -->|"install-stack.sh"| env
  env --> runsh["run.sh"]
  combo -->|"context and output limits"| runsh
  bench --> pack["pack.load"]
  private --> pack
  pack --> runsh
```

## 2. Packs

A pack is named by its public directory `benchmarks/<name>`. This repository holds two: `vidi` and `todoodle`.

### 2.1 Layout

| Path | Needed | Content |
|---|---|---|
| `spec/stories/NNN-slug/{story,prd,design,tasks}.md` | yes | `NNN` is the story id; the first line of `story.md` is its title |
| `spec/epics/<name>.md` | for `--epic` | a table of stories |
| `scope/<name>.json` | for `--scope` | `{"name", "stories": [{"id", "dir"}], "out_of_scope_note"}`; `dir` may be omitted |
| `prompts/story.md.tmpl` | no | else `benchmarks/spec-bench/prompts/story.md.tmpl` |
| `acceptance/tests/story-NN.spec.ts` | no | held-out suite; without it, scores are `n/a` |
| `GRADING.md` | no | brief for a grader |
| `bench.json` | no | settings (below) |

`tasks.md` is parsed for a table `| # | Title | Status | Type | Implements |` and for sections `### N.`
that name test cases `TC-nn` (`progress.parse_tasks`).

### 2.2 Where each part is found (`packdir.py`, `pack.py`)

Pack directory, first match:

1. `$SPEC_BENCH_PACK_DIR` (for vidi also `$VIDI_PACK_DIR`);
2. `<private pack checkout>/packs/<name>` if it has `spec/`;
3. `<results root>/benchmarks/<name>`.

The private pack checkout is a sibling directory of the results root, with the name in `packdir.PRIVATE_REPO`.

A single part (`acceptance`, `GRADING.md`): the pack directory's own copy, else the private checkout's.
`bench.json`: the public `benchmarks/<name>/bench.json` first, else the pack directory's.

**Consequence.** On a node without the private checkout, a vidi or todoodle run uses the public spec and, with no
local suite copy, reports `acceptance will be reported n/a`. It does not stop.

`python3 packdir.py [--pack benchmarks/<name>] [spec|acceptance|scope|prompts|GRADING.md]` prints a path.

### 2.3 `bench.json`

| Key | Default | Used by |
|---|---|---|
| `name` | directory name | run folder name, records |
| `default_scope` | none (all stories) | `run.sh`, `drive.py` |
| `pack_ref` | none | re-score suite tag; `setup-node.sh` checkout |
| `gate` | `build`, `typecheck`, `test:unit`, `test:component`, `test:integration`, `test:e2e` | gate |
| `app_line`, `rules` | generic text | generic prompt template |
| `tools` | none | `setup-node.sh` checks these commands |

| Pack | `default_scope` | `pack_ref` | `gate` | Other |
|---|---|---|---|---|
| vidi | `canvas` | `vidi-v2.0-pre2` | the six defaults | own prompt template |
| todoodle | none | `todoodle-v1` | defaults plus `lint` | `tools: ["bun"]`, own `rules` |

### 2.4 Contents of this repository's packs

| Directory | Stories | Note |
|---|---|---|
| `benchmarks/vidi/spec` | 17, in 3 epics | public copy |
| `benchmarks/vidi/spec-v2` | 17 | not read by the harness (`packdir` reads only `spec`) |
| `benchmarks/vidi/scope/canvas.json` | 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12 | story 6 and 13 to 17 are out of scope |
| `benchmarks/vidi/acceptance` | | git-ignored; a local copy of the old v1 suite may exist on a machine. Not part of a clone. |
| `benchmarks/vidi/harness` | | forwards to `spec-bench/harness` |
| `benchmarks/vidi/audit.md` | | audit method |
| `benchmarks/todoodle/spec` | 11, in 3 epics | public spec |
| `benchmarks/todoodle/spec-v2` | 11 | not read by the harness |

Whether the private pack's `spec/` at a given tag equals the public `spec` or `spec-v2` is **[unverified]**.

### Epics

`--epic <name>` takes the ids matched by `^\|\s*(\d+)\s*\|` in `spec/epics/<name>.md`
(`pack.EPIC_ROW_RE`), that is, **the first column** of each row.

- todoodle's tables are `| ID | Title | Status |`: correct.
- **Defect.** vidi's tables are `| # | ID | Title | Status |`: the row number is taken as the story id. Checked
  against the public spec on this commit:

| `--epic` on vidi | Selects | The table's ids start |
|---|---|---|
| `canvas` | 1, 2, 3, 4, 5, 6, 7, 8 | 1, 2, 7, 8, ... |
| `boards-sharing` | 1, 2, 3, 4, 5, 6 | 4, 5, 14, 15, ... |
| `realtime-collab` | 1, 2, 3 | 3, 6, 13 |

Runs with `--scope` (including the default `canvas` scope) are not affected.

## 3. Versions and tags

| Thing | Version scheme | Who sets it |
|---|---|---|
| harness | tag `harness-vYYYY.MM.DD.n` in this repository | `dbench harness-release` |
| pack | tag `<name>-v...` in the repository holding the pack, named by `pack_ref` | by hand |
| agent-sandbox | crate version and `policy_hash` | source |
| accounting, conversation, logscan | integer versions (4, 4, 1) | source |

**Recorded pack version** (`pack-version.sh <pack-dir> <name>`):

| State of the pack directory | Value |
|---|---|
| files equal the nearest `<name>-v*` tag, clean | the tag |
| past the tag | `tag+<commit>` |
| uncommitted edits | `...-dirty` |
| no tag | the commit |
| not in git | `unversioned` |

| Which score | Suite used |
|---|---|
| live | the working tree of the pack directory, whatever it is at |
| score of record | the `pack_ref` tag, from git objects |

The sweep re-scores a run only when its recorded `pack_version` starts with the current `pack_ref`
(`finalize_pending.generation`). The `finalize.py` call at the end of a run does not check this.

### Changing a pack version

1. Commit the change in the pack's repository and tag it `<name>-v...`; push the tag.
2. Set `pack_ref` in `benchmarks/<name>/bench.json` on `main`.
3. On each node run `setup-node.sh --pack benchmarks/<name>`. It checks out the tag in the private checkout, which
   is what live scoring and new workspaces read. **This moves the checkout: do not run it on a node while a run is
   active there.**

A release is not needed for step 2: packs are read from the node's checkout.

## 4. What is held out

| Held out | Where it lives | How the agent is kept from it |
|---|---|---|
| acceptance suite | private pack checkout (`packs/<name>/acceptance`) and `<bench home>/scoring/suites` | sandbox: neither path is shown |
| grading brief | private checkout | same |
| per-run held-out detail | run folder | sandbox: the run folder is not shown |
| grading keys | `<bench home>/keys` | same |

Public: specs, harness, run records with counts.

The sandbox covers agent sessions only. Harness steps that run the agent's code are not sandboxed
([security](../components/harness.md#16-security-boundaries)).

Rules for what a suite may test: `benchmarks/spec-bench/EVALUATION-POLICY.md`, rules 1 to 3 and 9.

## 5. Combinations

`combinations/<model>/<version>/<variant>/<os>/<hardware>/<backend>-<client>/`

| File | Content | Reaches the node by |
|---|---|---|
| `config.sh` | settings (data, sourced by the installer) | read from the checkout by `run.sh` and dbench; copied into `install.env` by the installer |
| `profiles.tsv` | server profiles, one `\|`-separated row each | installer |
| `help.txt` | help text | installer |
| `README.md`, `benchmarks/` | notes and run folders | |

Install: the root script `install-<combination with / replaced by ->.sh`, which sources `lib/bootstrap.sh`.

### 5.1 Variables required of every combination (`lib/bootstrap.sh`)

`INSTALL_ID`, `DISPLAY_NAME`, `MODEL_DISPLAY_NAME`, `TARGET_OS`, `ACCEL`, `BACKEND`, `CLIENT`,
`MODEL_ALIAS_DEFAULT`, `DEFAULT_PROFILE`, `SAMPLING_THINKING`, `DEFAULT_PROVIDER`, `CONTEXT_LIMIT`,
`OUTPUT_LIMIT`.

Derived defaults: `INSTALL_REL` = `.local/share/<INSTALL_ID>`, `SERVER_CMD` = `<INSTALL_ID>-server`,
`SESSION_CMD` = `<INSTALL_ID>-<CLIENT>`, `DEFAULT_PORT` = 8080, `ROOT_ENV_VAR` = `LOCAL_AI_ROOT`.

### 5.2 Settings the harness reads

| Setting | From | Read by | Effect |
|---|---|---|---|
| `INSTALL_ID` | `config.sh` | dbench (`--combination`) | picks the install |
| `CONTEXT_LIMIT`, `OUTPUT_LIMIT` | `config.sh` in the **checkout** (`config-value.sh`) | `run.sh` | client limits, `run.json` |
| `COMBINATION`, `BACKEND` | `install.env` | `run.sh`, dbench | run folder, server command |
| `RUN_BASE`, `CONFIG_FILE`, `MODEL_ID` | `install.env` (reference stacks) | `run.sh` | run folder, limits, model |
| whole `install.env` | | `identity.py`, `memory_snapshot.py` | records |
| `profiles.tsv`, launcher | installed copies | server | how the model is served |

The client the harness uses is `--client` (default `pi`). `CLIENT` in `config.sh` does not choose it.

### 5.3 Backends and their settings

| `BACKEND` | Modules | Required in `config.sh` (`BACKEND_REQUIRED_VARS`) | `profiles.tsv` columns |
|---|---|---|---|
| `llamacpp` | `lib/llamacpp.sh` | `MODEL_SUBDIR MODEL_ASSETS SAFE_KV_TYPES` | `name\|ctx\|kv_type\|vision\|np\|ub\|need_mib\|summary` |
| `mtplx` | `lib/mtplx.sh` | `MODEL_REPO`; an MTPLX 3 combination also sets `MTPLX_VERSION`, `MODEL_REVISION`, `MODEL_FILES` (below) | `name\|ctx\|mtp_depth\|effort\|max_tokens\|need_mib\|summary`, with an optional eighth column `serve_args` |
| `gufo` | `lib/gufo.sh` | `GUFO_IMAGE GUFO_VERSION MODEL_REPO MODEL_REVISION MODEL_WEIGHTS_DIR GUFO_MODEL_FILES GUFO_MODEL_REL GUFO_MTP_REL GUFO_CONTAINER_MODEL_DIR GUFO_CONTAINER_PORT` | `name\|ctx\|sessions\|draft_tokens\|prefill_chunk\|need_mib\|basis\|summary` |
| `gufo-fork-ninjapear` | `lib/gufo-fork-ninjapear.sh` | declares none (so `PROFILE_SCHEMA` stays `unknown`) | the launcher reads `name, ctx, sessions, draft_tokens, prefill_chunk, need_mib, basis, summary` |
| `sglang` | `lib/sglang.sh` | `SGLANG_IMAGE MODEL_REPO MODEL_REVISION MODEL_WEIGHTS_DIR SGLANG_CONTAINER_MODEL_DIR SGLANG_CONTAINER_PORT SGLANG_BASE_ARGS MIN_DRIVER_VERSION` | `name\|ctx\|mem_frac\|prefill_graph\|need_mib\|basis\|summary` |
| `qwen4_fast` | `lib/qwen4_fast.sh`; image from `lib/runtime/qwen4_fast/` (not built by an ordinary install) | `Q4F_GGUF_REPO Q4F_GGUF_REVISION Q4F_GGUF_FILES Q4F_TRACK MIN_DRIVER_VERSION MIN_DEVICE_MEM_MIB`; when `Q4F_WEIGHTS=pack`: `Q4F_PACK_REPO Q4F_PACK_REVISION Q4F_PACK_FILES`; for a token table pinned apart: `Q4F_TABLE_REPO Q4F_TABLE_REVISION Q4F_TABLE_FILE` | `name\|ctx\|kv\|mode\|need_mib\|basis\|summary` |
| `aldrise` | `lib/aldrise.sh`; `lib/runtime/aldrise/serve_with_default_effort.py` (copied into the install root) | `ALDRISE_VERSION ALDRISE_REPO_URL ALDRISE_COMMIT ALDRISE_SERVER_SHA256 ALDRISE_MODEL_REPO ALDRISE_MODEL_REVISION ALDRISE_MODEL_FILES ALDRISE_ENGINE_ARGS ALDRISE_HTTP_ARGS ALDRISE_MIN_HOST_CUDA MIN_DRIVER_VERSION MIN_DEVICE_MEM_MIB` | `name\|ctx\|max_batch\|prefill_chunk\|need_mib\|basis\|summary` |
| `mlxserve` | `lib/mlxserve.sh` | `MODEL_REPO MODEL_REVISION MODEL_WEIGHTS_DIR MLXSERVE_VERSION MLXSERVE_TARBALL_SHA256 MIN_DEVICE_MEM_MIB` | `name\|ctx\|mtp\|kv_quant\|max_tokens\|need_mib\|basis\|summary` |
| `strata` | `lib/strata.sh` | `MODEL_REPO MODEL_REVISION MODEL_FILES MODEL_SIZES MODEL_SHA256 STRATA_VERSION STRATA_COMMIT STRATA_REPO_URL STRATA_FAMILY STRATA_QUANT STRATA_CONTEXT MIN_DEVICE_MEM_MIB` | `name\|ctx\|min_vram_mib\|need_vram_mib\|need_ram_mib\|basis\|summary` |
| `tensorfold` | `lib/tensorfold.sh` | `MODEL_REPO MODEL_REVISION TENSORFOLD_VERSION TENSORFOLD_COMMIT TENSORFOLD_PYTHON MIN_DEVICE_MEM_MIB` | `name\|ctx\|drafts\|max_tokens\|need_mib\|basis\|summary` |
| `anthropic` | none (reference stacks) | `stack.env`: `INSTALL_ID DISPLAY_NAME BACKEND CLIENT MODEL_ID CONTEXT_LIMIT OUTPUT_LIMIT` | none |

The meaning of each backend's own variables belongs to the installer and is not covered here.

`mtplx` serves two generations of MTPLX with one adapter and one launcher (`lib/runtime/server-mtplx.sh`).
A combination that sets none of the variables below installs and runs as it always did (MTPLX 2.x from the
node's own `mtplx`, the pack in MTPLX's cache, or built by Forge). The Qwen4 combinations
(`qwen/4/35b-a3b/macos/128GB/mtplx-pi`, `mtplx-optspeed-pi`, `mtplx-barespeed-pi`; install ids
`mtplx-qwen4-35b-a3b-quality`, `-optspeed`, `-barespeed`) set the first three and `MTPLX_SESSION_CACHE`. Two
settings variants beside them have their own install ids, so their runs are told apart: `mtplx-xhigh-pi`
(`mtplx-qwen4-35b-a3b-quality-xhigh`: the quality pack with the effort fixed at `xhigh`, on MTPLX 3.0.1 to match
the Swift arm) and `mtplx-swift-pi`
(`mtplx-swift-qwen4-35b-a3b-quality`: the Swift fine-tune from a pack built on the node, MTPLX 3.0.1, effort
fixed at `xhigh`). **[unverified in a benchmark run: neither variant has been submitted; committed 12 December
2026]**

| Variable | Effect | In `install.env` |
|---|---|---|
| `MTPLX_VERSION` (with `MTPLX_PYTHON`) | that exact version is installed with `uv tool install` into `<install root>/mtplx-tool`, its command at `<install root>/bin/mtplx`; the launcher runs that copy. The node's own `mtplx` is neither used nor changed, so 2.x and 3.x installs coexist. Nothing is compiled | `MTPLX_BIN_REL`, `MTPLX_VERSION` |
| `MODEL_REVISION`, `MODEL_FILES` (`path\|bytes\|sha256` per line) | the pack is a plain folder `<org>/<repo>@<first 12 of the commit>/`. Looked for in `MTPLX_MODELS_DIR` (default `~/models`) and used there, with no download and no hashing, when every listed file has its size and `config.json`, `mtplx_runtime.json` and `model.safetensors.index.json` are present; else in `~/.cache/awesome-local-ai/mtplx-packs` (`MTPLX_PACK_CACHE`); else downloaded there with `hf download` at the commit and hash-verified. The launcher repeats the search at each start and serves the folder with `--model <folder>`, without `--cache-dir` | `MTPLX_PACK_REL`, `MTPLX_PACK_FILES`, `MTPLX_MODELS_DIR_REL`, `MTPLX_PACK_CACHE_REL` |
| `MTPLX_DRAFTER` (`install`, the default, or `none`) | MTPLX 3 fetches an optional block drafter by itself when a model is first served. The launcher serves a pinned pack with `--offline`, so that cannot happen in a run; the installer's smoke test is the one start without it (the installer exports `MTPLX_ALLOW_FETCH=1`). `none` adds `--no-drafter` to every start | `MTPLX_DRAFTER` |
| `MTPLX_SESSION_CACHE` (`off`, `on`, `write-only`) | passed as `--ssd-session-cache`. MTPLX 3 saves each conversation's state under `~/.mtplx/session-bank` to resume it after a restart (its default is on, capped at the smaller of 100 GB and a quarter of the free disk). The Qwen4 combinations set `off`: a run never resumes a conversation. Unset, no flag is passed. `SESSION_CACHE=<mode>` in the launcher's environment overrides it for one start. A run's record shows it in `identity.server_command`; `engine_settings` has no entry for it | `MTPLX_SESSION_CACHE` |
| `MTPLX_FIXED_EFFORT` | the launcher passes this effort whatever `REASONING_EFFORT` it was given, and prints `REASONING_EFFORT='low' is ignored` to the server log. The harness passes `low` to every launcher, so a run of such a combination records `reasoning_effort` `low`, `engine_settings.reasoning_effort.requested` `low`, `engine` and `effective` the fixed level, `matches_request` false, and one line in `gaps`: that is expected for these combinations, not a fault | `MTPLX_FIXED_EFFORT` |
| `MTPLX_LOCAL_PACK_REL` (with `MODEL_FILES`, `MTPLX_LOCAL_PACK_HOWTO`) | the pack was built on the node (MTPLX Forge) and is published nowhere. It is looked for only in `MTPLX_MODELS_DIR` under this folder, every listed file is hashed at install (`MTPLX_LOCAL_PACK_HASH=0` skips that, and the install says so), and it is never downloaded or built: when absent the installer stops and prints the combination's build instructions | `MTPLX_LOCAL_PACK_REL`, `MTPLX_PACK_REL`, `MTPLX_PACK_FILES`, `MTPLX_MODELS_DIR_REL`, `MTPLX_PACK_CACHE_REL` |

In `profiles.tsv`, `mtp_depth` `auto` passes no `--depth`, and the eighth column adds flags to `mtplx serve` for
that profile: the Qwen4 `s-mode` profile adds `--s-mode`, the makers' lossy speed mode, and is marked LOSSY; the
default profile adds nothing. `need_mib` 0 means unmeasured, and the launcher's memory pre-flight then never
warns. `run.json` `backend_version` and `identity.engine_version` are asked of the copy that serves, not of the
node's own `mtplx`. Whether a run was in S-Mode is in the run folder's `server-health.json`, not in
`engine_settings`.

**A changed launcher has to be installed again.** `server-mtplx.sh` changed to serve MTPLX 3 (10 Dec 2026), so
on a node with an MTPLX 2.x combination already installed the drift check (5.5) stops `run.sh` until that
combination's installer is re-run. The command line it gives a 2.x install is unchanged
(`tests/mtplx-test.sh` holds it word for word).

Not run on a node (10 Dec 2026): what is said of MTPLX 3 is from its documentation and command-line source,
and the Qwen4 combinations are covered by `tests/mtplx-test.sh` against stubs only.

`qwen4_fast` differs from the other container backends in five ways a repairer needs:

- **An install does not compile its image.** The engine's project publishes no image and this repository
  publishes none yet. `ensure_backend` takes the image in this order: (1) one already on the node, under
  `Q4F_IMAGE` if that is set in the installer's environment, else under the deterministic tag
  `awesome-local-ai/qwen4_fast:<release>-<commit>-<hash>`, where the hash covers the five files of
  `lib/runtime/qwen4_fast/` (a `Dockerfile`, `entrypoint.sh`, two patches to the engine and one to its
  server). With `Q4F_AS_TESTED=<name>` in the installer's environment (from 12 Dec 2026) that folder is
  `lib/runtime/qwen4_fast/as-tested/<name>/` instead: the five files kept unchanged as a benchmark series
  ran them, with a README listing their SHA-256s (checked by `tests/qwen4_fast-test.sh`), so the tag is the
  one the series' `run.json` names. An unknown name, or one given with `Q4F_CONTEXT_DIR`, is refused;
  (2) the published image a
  combination names by digest in `Q4F_IMAGE_REF` (empty in every combination today), pulled; (3) only when
  the installer is run with `Q4F_BUILD_IMAGE=1`, `docker build` of that folder under the deterministic tag,
  which compiles the engine. Otherwise the install stops and lists these ways. Whichever way, the image must
  have the entrypoint `/opt/q4f/qwen4_fast-serve`, or it is refused: the launcher passes every setting on
  that entrypoint's command line. The image a node runs is `Q4F_IMAGE` in `install.env`. To get an image
  onto a node without building there: build once elsewhere with `Q4F_BUILD_IMAGE=1`, `docker save` it, and
  `docker load` it on the node. The engine's commit, its release binary, the drafter, the tokenizer and the
  patches are pinned in the `Dockerfile` and nowhere else. Adding the server patch (11 Dec 2026) changed the
  deterministic tag: an image built before it does not carry the new tag and its server refuses
  `--thinking-budget`, so a node needs the new image before a reinstall.
- **Its server has a thinking budget, off unless set.** `THINKING_BUDGET=<tokens>` at run time, else the
  combination's `REASONING_BUDGET_DEFAULT` from `install.env`, is passed as `--thinking-budget`; a value that
  is not a whole number of tokens is refused before launch, and with neither set no flag is passed. A reply
  whose thinking reaches the budget has its thinking ended by the server and goes on to its answer or tool
  call. `--server-env` does not allow this key, so a series with a budget is a combination of its own:
  `qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi` (install id `qwen4-35b-a3b-q4f-think`, budget 12000,
  default build `cachealign`). `engine_settings.py` reads the flag from the container's command line into
  `engine_settings.thinking_budget`; with no flag it records "not set". Not yet run on a node (11 Dec 2026).
- **One image holds four builds of the engine**: `release`, `src`, `cache`, `cachealign`. `Q4F_BUILD`
  in the environment of the server command picks one for that start; `Q4F_BUILD_DEFAULT` in `install.env` is
  used when it is unset. The launcher passes it to the container as `BUILD` and as `--build` on the
  entrypoint's command line, which is where `engine_settings.py` reads `engine_build` from
  ([run records](run-records.md)).
- **Its weights are found before they are fetched, and there are two kinds.** The default
  (`Q4F_WEIGHTS=gguf`) is a two-part GGUF pinned to a Hub commit. The installer looks for the two files, at
  the sizes `config.sh` lists, in `<Q4F_MODELS_DIR>/<org>/<repo>@<first 12 characters of the revision>/`
  (`Q4F_MODELS_DIR` defaults to `~/models`) and uses them there, downloading nothing and hashing nothing.
  Only when they are absent or the wrong size does it download them, hash-verified, into
  `~/.cache/awesome-local-ai/qwen4_fast-models/` (`Q4F_MODEL_CACHE`) under the same `<org>/<repo>@<rev>`
  name. The launcher looks in the same two places at every start, so a models folder outside the home
  folder needs the same `Q4F_MODELS_DIR` in the server command's environment. The engine cannot read a GGUF:
  its own tool repacks part 1 **at every start**, inside the container, writing about 21 GB to Docker's
  storage; `Q4F_STATE_DIR=<folder>` keeps the repacked file between starts (it is written as root, and is
  kept in a folder of its own per repository and revision). `Q4F_WEIGHTS=pack` at install selects the
  project's own published pack instead, which needs no repacking; it has not been run here.
  A model whose GGUF is a single file has no separate token table, and the engine needs one as a file: such
  a combination pins the table apart (`Q4F_TABLE_REPO`, `Q4F_TABLE_REVISION`, `Q4F_TABLE_FILE`). It is
  found or downloaded by the same rule, mounted read-only on its own (`/table`), and recorded as
  `Q4F_TABLE_REL` and `Q4F_TABLE_FILE_REL`. `qwen/4-thinkingcap/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi`
  (install id `thinkingcap-qwen4-35b-a3b-q4f`) is the one that does: its table is the base model's.
- **The container shares the host's network** (`--network host`), so the server binds `HOST:PORT` itself and
  no port is published. Its name is still `<INSTALL_ID>-<PORT>`, which is how `identity.py` finds it.

Not yet run on a node through this installer (10 Dec 2026): the adapter, launcher and the four combinations
are covered by `tests/qwen4_fast-test.sh` against stubs only. The ThinkingCap combination has not been run
at all: whether the engine's packer accepts its single-file GGUF is unproven.

`aldrise` (ALDRISE Engine; two combinations: `qwen/4/35b-a3b/ubuntu/dgx-spark/aldrise-pi`, install id
`qwen4-35b-a3b-aldrise`, V5.9.2, added 11 Dec 2026, committed 12 Dec 2026; and `.../aldrise8-pi`, install id
`qwen4-35b-a3b-aldrise8`, V8.1, added 16 Dec 2026) is what a repairer needs to know as follows. Each was
installed and run through this installer on one DGX Spark on the day it was added.

- **V8.x differs in four places, each switched on by the combination** (`aldrise8-pi`'s `config.sh`): a second
  set of weights, the base checkpoint (`ALDRISE_BASE_MODEL_REPO`, `_REVISION`, `_FILES`), found and fetched as
  the first set is and mounted read-only at `ALDRISE_BASE_MOUNT` (`/base`) in both containers, with the
  sidecars at `/weights`; the HTTP server given the GPU (`ALDRISE_HTTP_GPU=1`, `ALDRISE_HTTP_ENV`) because it
  preloads a vision model there; a sidecar copied into the engine's cache folder before it starts
  (`ALDRISE_CACHE_SEED_FILES`); and the weight files' cached pages released every 2 s during the start and once
  when the server answers (`ALDRISE_EVICT_WEIGHTS_AT_START=1`; without it V8.0's first start ran the HTTP
  server out of memory while the page cache held the weights). Its makers ship no image: the lab builds one
  from the runtime image their README names, the binaries built at the tag, their `server/` and their
  environment file as ENV lines. Served with one stream, V8.1 keeps only the most recent conversation's
  prompt: a request from another conversation in between makes the next turn read everything again.

- **Two containers per server**, both from the image named by `ALDRISE_IMAGE` in `install.env`:
  `<INSTALL_ID>-<PORT>` is the engine (`/app/bin/q4_engine`; the model and every engine setting are on its
  command line), `<INSTALL_ID>-<PORT>-http` is the HTTP server (`server/server_ipc.py`). They share the
  host's network and `/dev/shm`; the engine listens on `/dev/shm/<INSTALL_ID>-<PORT>/engine.sock`. The
  launcher removes both when either ends.
- **An install does not compile.** The image is one already on the node (under `ALDRISE_IMAGE` if set in the
  installer's environment, else `aldrise-qwen4:<version>-<commit>`), else `ALDRISE_IMAGE_REF` pulled by
  digest (empty today), else built from the makers' Dockerfile only with `ALDRISE_BUILD_IMAGE=1`. It is
  refused unless the server file inside it has the sha256 the combination pins.
- **Effort.** The harness starts the server with `REASONING_EFFORT=low`; the launcher passes that to
  `serve_with_default_effort.py` on the HTTP container's command line (`--default-reasoning-effort low`),
  which gives a chat request that names no thinking setting that level. Without it the model's own default,
  high, applies. The installed copy is `<install root>/aldrise/serve_with_default_effort.py`; the launcher
  refuses to start when its hash is not `ALDRISE_SHIM_SHA256`. The drift check (5.5) does not compare it.
- **State.** The engine's disk snapshots are off in this combination (its makers' script has them on): the
  engine never deletes one, and the first run through this launcher wrote 16 GB in six minutes of one story
  and was cancelled (11 Dec 2026). The engine's in-memory reuse of a conversation is unaffected.
  `ALDRISE_SNAPSHOTS=1` in the server's environment turns them on, in `<install root>/state/asnap-<PORT>`,
  emptied at every start and removed at stop; `--server-env` does not allow that key, so a series with them
  needs a combination of its own.
- **Stopping.** The launcher removes both containers with one `docker rm -f` and then clears its state. If a
  launcher was killed before it could (an engine container still up, `/dev/shm/<INSTALL_ID>-<PORT>` and
  `state/asnap-<PORT>` left): `docker rm -f <INSTALL_ID>-<PORT>-http <INSTALL_ID>-<PORT>`; the next start
  clears the two folders. The launcher refuses to start while a container of either name is running.
- **Records.** `engine_settings.py` has no parser for this backend: a run's `engine_settings` says
  `unknown` for each setting and names the gap; the engine's command line is in `identity`. The engine's
  own per-request line in `server.log` (`[chat_sse] ... dec_tok_s=...`) is the only speed figure for an
  unmetered run.
- **Not the unmodified model.** Its own 3.25-bits-per-weight weights, and an expert cap on copied text; see
  the combination's `help.txt`.

### 5.4 `install.env`

Written by `lib/launcher.sh` `install_runtime`; no absolute paths by design.

Common keys: `INSTALL_ID`, `COMBINATION`, `DISPLAY_NAME`, `BACKEND`, `ACCEL`, `ROOT_ENV_VAR`, `MODEL_SUBDIR`,
`MODEL_FILE`, `MMPROJ_FILE`, `MTP_FILE`, `MODEL_ALIAS_DEFAULT`, `MODEL_CACHE_ENV_VAR`, `DEFAULT_PROFILE`,
`SAFE_KV_TYPES`, `PROFILE_SCHEMA`, `REASONING_EFFORT_DEFAULT`, `REASONING_EFFORTS`,
`REASONING_BUDGET_DEFAULT`, `PIN_THINKING_MODE`, `PREFIX_CACHE_MEM_DEFAULT`, `SAMPLING_THINKING`,
`SAMPLING_INSTRUCT`, `SPEC_DRAFT_N_MAX`, `SPEC_DRAFT_P_MIN`, `SPEC_BUILTIN`, `IMAGE_MIN_TOKENS`, `LLAMA_BATCH`,
`LLAMA_EXTRA_ARGS`, `SPEC_NGRAM_ARGS`, `GPU_BACKENDS`, `GPU_BACKEND_DEFAULT`, `IDLE_TIMEOUT_DEFAULT`,
`SERVER_START_TIMEOUT_DEFAULT`, `DEFAULT_PORT`, `CLIENT`, `DEFAULT_PROVIDER`, `CONTEXT_LIMIT`, `OUTPUT_LIMIT`,
`SERVER_CMD`, `SESSION_CMD`.

Backend extras (`backend_manifest_extra`):

| Backend | Keys |
|---|---|
| mtplx | none for a 2.x combination; for an MTPLX 3 one `MTPLX_BIN_REL MTPLX_VERSION MTPLX_PACK_REL MTPLX_PACK_FILES MTPLX_MODELS_DIR_REL MTPLX_PACK_CACHE_REL MTPLX_DRAFTER`, and, where the combination sets them, `MTPLX_SESSION_CACHE MTPLX_FIXED_EFFORT MTPLX_LOCAL_PACK_REL` |
| gufo | `GUFO_IMAGE GUFO_VERSION GUFO_MODEL_REL GUFO_MTP_REL GUFO_CONTAINER_MODEL_DIR GUFO_CONTAINER_PORT GUFO_BASE_ARGS GUFO_SAMPLING_INSTRUCT` |
| gufo fork | `GUFO_FORK_REPO GUFO_FORK_COMMIT GUFO_FORK_BIN_REL GUFO_FORK_CPATH_REL GUFO_MODEL_REL GUFO_FORK_BASE_ARGS GUFO_FORK_SAMPLING_INSTRUCT` |
| sglang | `SGLANG_IMAGE SGLANG_CONTAINER_MODEL_DIR SGLANG_CONTAINER_PORT SGLANG_SHM_SIZE SGLANG_BASE_ARGS SGLANG_ENV ACCEL_ARCHS_VERIFIED` |
| qwen4_fast | `Q4F_IMAGE Q4F_TRACK Q4F_BUILD_DEFAULT Q4F_WEIGHTS_KIND Q4F_WEIGHTS_REL Q4F_WEIGHT_FILES Q4F_TABLE_REL Q4F_TABLE_FILE_REL Q4F_MODELS_DIR_REL Q4F_MODEL_CACHE_REL ACCEL_ARCHS_VERIFIED` |
| aldrise | `ALDRISE_IMAGE ALDRISE_VERSION ALDRISE_COMMIT ALDRISE_WEIGHTS_REL ALDRISE_WEIGHT_FILES ALDRISE_MODELS_DIR_REL ALDRISE_MODEL_CACHE_REL ALDRISE_ENGINE_BIN ALDRISE_SERVER_PY ALDRISE_ENGINE_ARGS ALDRISE_BATCH_STATE_ARGS ALDRISE_BATCH_STATE_MIN ALDRISE_HTTP_ARGS ALDRISE_CPU_MATCH ALDRISE_CPUSET ALDRISE_SNAPSHOTS_DEFAULT ALDRISE_ENGINE_START_TIMEOUT_S ALDRISE_BASE_WEIGHTS_REL ALDRISE_BASE_WEIGHT_FILES ALDRISE_BASE_MOUNT ALDRISE_TOKENIZER_DIR ALDRISE_HTTP_GPU ALDRISE_HTTP_ENV ALDRISE_DOCKER_EXTRA ALDRISE_CACHE_SEED_FILES ALDRISE_EVICT_WEIGHTS_AT_START ALDRISE_SHIM_REL ALDRISE_SHIM_SHA256 ACCEL_ARCHS_VERIFIED` |
| strata | `STRATA_VERSION STRATA_COMMIT STRATA_CONTEXT STRATA_VRAM_RESERVE_MIB STRATA_MIN_RAM_MIB STRATA_FAMILY STRATA_QUANT STRATA_SETUP_CONFIG STRATA_ENV OUTPUT_LIMIT STRATA_DIR_REL` |
| mlxserve | `MLXSERVE_BIN_REL MLXSERVE_BIN_SYS MLXSERVE_VERSION MLXSERVE_OS_RESERVE_GIB MLXSERVE_PREFLIGHT_HEADROOM_MIB` |
| tensorfold | `TENSORFOLD_BIN_REL TENSORFOLD_VERSION TENSORFOLD_COMMIT TENSORFOLD_MEMORY_LIMIT_GB TENSORFOLD_PARALLEL TENSORFOLD_PLE_ON_SSD OUTPUT_LIMIT` |

### 5.5 The drift check (`installed-config.sh`)

`run.sh` compares, byte for byte:

| Installed | Checkout |
|---|---|
| `~/.local/share/<install-id>/profiles.tsv` | `combinations/<combination>/profiles.tsv` |
| `~/.local/bin/local-ai-<backend>-server` | `lib/runtime/server-<backend>.sh` |

It does **not** compare `install.env` with `config.sh`, nor the other `lib/` files. After changing `config.sh`,
re-run the installer: `run.sh` would otherwise take the new context limit for the client while the server keeps
the old manifest.

## 6. Reference stacks

`benchmarks/reference/<pack>/<stack>/stack.env`, registered with
`benchmarks/reference/install-stack.sh <dir>`. Two stack files exist under `benchmarks/reference/vidi/`
(`opus-5.5`, `sonnet-5.5`). Runs of any pack land under `benchmarks/reference/<pack>/<stack>/`.
