# Adding a combination

A *combination* is one tested pairing of **model family / version / size / OS /
machine / stack**. This document is the contract: follow it and a new
combination costs a config file, a profile table and a help file — no new shell
logic.

> **The rule that matters:** if you find yourself copying a function out of
> `lib/`, stop. Either the thing you are copying belongs in `lib/` behind a
> variable, or it belongs in one of the three extension points below
> (accelerator, backend, client). Duplicated logic across combinations is the
> failure mode this layout exists to prevent.

---

## The layout

```
install-<combination>.sh              root pointer, ~8 lines, no logic
lib/                                  ALL the logic, shared by every combination
  bootstrap.sh                        engine: resolves config, orders the steps
  common.sh  os.sh  deps.sh  hf.sh    cross-cutting concerns
  model.sh  launcher.sh  service.sh
  smoke.sh   summary.sh
  select.sh                           host probe + combination selection (install.sh)
  llamacpp.sh  mtplx.sh  sglang.sh    backend adapters     (BACKEND=...)
  mlxserve.sh  qwen4_fast.sh  aldrise.sh
  accel/cuda.sh  accel/metal.sh       accelerator adapters (ACCEL=...)
  accel/strix-halo.sh
  clients/opencode.sh                 client adapter       (CLIENT=opencode)
  clients/pi.sh                       client adapter       (CLIENT=pi)
  runtime/server-<backend>.sh         launcher, installed as local-ai-<backend>-server
  runtime/session.sh                  generic lifecycle mgr, installed as local-ai-session
  runtime/qwen4_fast/                 the qwen4_fast image's Dockerfile, entrypoint and patches
  runtime/aldrise/                    the file that gives ALDRISE Engine's server a default reasoning effort
combinations/<family>/<version>/<size>/<os>/<machine>/<stack>/
  config.sh                           DATA ONLY
  profiles.tsv                        the measured profile table
  help.txt                            prose for `--help`
  README.md                           the combination's own documentation
```

The **path segments** are, in order:

| Segment | Meaning | Examples |
|---|---|---|
| family | model family, lowercase | `qwen`, `llama`, `gemma` |
| version | family version | `3.8`, `4`, `3` |
| size | parameter count, or a variant name when there is no clean size | `27b`, `8b`, `flash-next` |
| os | operating system, lowercase | `ubuntu`, `macos` |
| machine | the hardware the combination was **measured on**: a device name when it comes in one memory size, `<accel>-<memory>` when it comes in several, or (legacy) memory alone | `nvidia4090`, `strix-halo-128GB`, `64GB` |
| stack | inference backend + client (the default one), hyphenated | `llamacpp-opencode`, `mtplx-opencode`, `llamacpp-pi` |

The root script's filename is those segments joined with `-`:

```
combinations/qwen/3.8/27b/ubuntu/nvidia4090/llamacpp-pi/
        ->  install-qwen-3.8-27b-ubuntu-nvidia4090-llamacpp-pi.sh
```

The machine segment records where the numbers came from, not the only machine
allowed to run them. `lib/select.sh` reads it as an accelerator **family** plus
a memory tier — `nvidia4090` is `cuda` with 24 GB, `strix-halo-128GB` is
`strix-halo` with 128 GB — so a 3090 is offered the `nvidia4090` combination,
and the accelerator adapter is what says the exact device was not measured. A
device with one memory size needs a line in `_fixed_device_mib` in
`lib/select.sh`; a new accelerator family needs a line in `_accel_family` and a
host probe in `_detect_linux`. Which exact box (vendor, power profile, BIOS) a
number came from is metadata in the combination's `config.sh` and benchmarks,
not a path segment: machines sharing a chip and memory size share a
combination.

Not every combination needs every segment to be distinct — a model that has one
size only still gets a size directory, so the tree stays uniform and scriptable.

---

## Adding a combination that reuses the existing adapters

If your combination is llama.cpp + CUDA + OpenCode on a Linux distro, you write
**no shell logic at all**. Four files:

### 1. `combinations/<path>/config.sh`

Data only. Copy
[`combinations/qwen/3.8/27b/ubuntu/nvidia4090/llamacpp-pi/config.sh`](../combinations/qwen/3.8/27b/ubuntu/nvidia4090/llamacpp-pi/config.sh)
and change the values. Required variables (`lib/bootstrap.sh` enforces these):

| Variable | What it is |
|---|---|
| `INSTALL_ID` | install dir name, command prefix, service name — must be unique across combinations |
| `DISPLAY_NAME`, `MODEL_DISPLAY_NAME` | human-facing names |
| `TARGET_OS` (+ `TARGET_OS_VERSION`) | which OS qualification path to take |
| `ACCEL` | selects `lib/accel/<ACCEL>.sh` |
| `BACKEND` | selects `lib/<BACKEND>.sh` |
| `CLIENT` | the DEFAULT `lib/clients/<CLIENT>.sh` (the one `./start.sh <id>` launches with no client name). Overridable at install time with `--client <name>` or `CLIENT=<name>`. Every client adapter is installed regardless, so any of them can be selected at run time: `./start.sh <id> --pi` |
| `SYSTEM_PACKAGES` | array of packages for the OS's package manager |
| `MODEL_SUBDIR`, `MODEL_ASSETS` | where weights live and what to fetch |
| `MODEL_ALIAS_DEFAULT` | the stable id advertised at `/v1/models` |
| `DEFAULT_PROFILE`, `SAFE_KV_TYPES`, `SAMPLING_THINKING` | serving defaults |
| `REASONING_EFFORT_DEFAULT`, `REASONING_EFFORTS` | *(optional)* default effort level, and the levels the model's template accepts. Check the template before setting these — Qwen3.8's defaults to `xhigh` when the field is unset and **raises** on a level it does not know, so an unvalidated value breaks every request |
| `DEFAULT_PROVIDER`, `CONTEXT_LIMIT`, `OUTPUT_LIMIT` | client config values |
| `LLAMA_REPO_URL`, `LLAMA_BRANCH` | *(optional, `llamacpp` backend)* where to get llama.cpp. Defaults to `ggml-org/llama.cpp` + `master`. Set them only when the weights need kernels that are not upstream — `bonsai/2/27b/ubuntu/nvidia4090/llamacpp-opencode` does, because stock llama.cpp refuses its GGUF types outright. A combination that sets these stops floating on upstream, and `lib/verify.sh`'s rollback returns it to the last verified commit *of that fork*. Changing them re-keys the build, so the checkout is re-pointed and rebuilt rather than silently updated from the wrong remote |

`MODEL_ASSETS` is one `repo|filename|role|approx-size` record per line. Role
`model` is required; `mmproj` (vision) and `mtp` (speculative decoding) are
recognised by the runtime, and a failed download of either degrades rather than
aborts.

Three optional hooks let a combination contribute prose without touching `lib/`:
`low_memory_advice`, `combination_performance`, `combination_troubleshooting`.

### 2. `combinations/<path>/profiles.tsv`

`name|ctx|kv_type|vision|np|ub|need_mib|summary`, one profile per line, `#` for
comments. `need_mib` is the server-only memory footprint; the launcher
pre-flights against it and, if the device is short, names the largest profile
that would still fit.

The launcher reads this file **at run time**. Editing it changes the profiles
without touching a line of code — but only put measured numbers in it (see
[Honesty](#honesty) below).

### 3. `combinations/<path>/help.txt`

Whatever `<install-id>-server --help` should print after the auto-generated
profile table. Caveats, KV-type warnings, gotchas, examples.

### 4. `install-<combination>.sh` at the repo root

```bash
#!/usr/bin/env bash
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMBINATION="<family>/<version>/<size>/<os>/<memory>/<stack>"
. "${REPO_ROOT}/lib/bootstrap.sh"
```

That is the whole script. `chmod +x` it and add a row to the catalogue table in
the root `README.md`.

---

## Adding a new accelerator, backend or client

These are the three extension points. Each is one file implementing a small
contract; nothing else in `lib/` needs to change.

### Accelerator — `lib/accel/<name>.sh`

Selected by `ACCEL=<name>`. Must define:

| Symbol | Contract |
|---|---|
| `qualify_accel` | detect the device, refuse if it is too small, set `ACCEL_DESC`, `ACCEL_ARCH`, `ACCEL_MEM_MIB` |
| `accel_cmake_args` | print one cmake flag per line for the backend build |
| `accel_build_key` | print a short string; when it changes, the backend rebuilds |
| `accel_probe_binary <path>` | return 0 if the built binary actually sees the device |

`lib/accel/cuda.sh` is the reference. A Metal adapter would print
`-DGGML_METAL=ON`, key on the chip generation, and probe with
`--list-devices | grep -qi metal`.

The launcher (`lib/runtime/server.sh`) also branches on `ACCEL` for its
free-memory pre-flight, since `nvidia-smi` has no cross-platform equivalent.
Add a branch there if your accelerator can report free memory.

### Backend — `lib/<name>.sh`

Selected by `BACKEND=<name>`. Must define:

| Symbol | Contract |
|---|---|
| `ensure_backend` | install or build the serving binary; called from `lib/bootstrap.sh`'s `main()` |
| `backend_profile_table <tsv>` | render this backend's `profiles.tsv` columns for `--help` and the summary |
| `<name>_sha` | a version string for the closing report |
| `PROFILE_SCHEMA` | the column layout of its `profiles.tsv` |
| `BACKEND_REQUIRED_VARS` | extra config variables this backend needs from a combination |

Optional, each defaulting to the llama.cpp-shaped behaviour when absent:

| Symbol | Contract |
|---|---|
| `backend_fetch_model` | obtain the weights; define it when the backend owns its own model cache. Must be idempotent — see below |
| `backend_smoke_context <port>` | report the context the server actually served |
| `backend_smoke_assert <log> <port>` | prove speculative decoding is live |
| `BACKEND_NEEDS_BUILD_TOOLS`, `BACKEND_NEEDS_HF` | set to `0` for a backend that ships prebuilt and fetches its own weights |

A backend that is not llama.cpp also needs its own runtime launcher at
`lib/runtime/server-<name>.sh`: `server-llamacpp.sh` builds a `llama-server`
command line specifically. `lib/launcher.sh` installs whichever one the
combination selects as `local-ai-<backend>-server`. Model it on the existing
one: read `install.env` and `profiles.tsv`, resolve everything from `$HOME`,
bake no absolute paths.

### Client — `lib/clients/<name>.sh`

Selected by `CLIENT=<name>`. Must define:

| Symbol | Contract |
|---|---|
| `CLIENT_DISPLAY_NAME` | name shown in messages |
| `client_ensure_installed` | exit with an install hint if the binary is absent |
| `client_write_config` | write the provider config; **never** clobber an existing one |
| `client_matches_pid <pid>` | does this pid look like the client? (used by the idle reaper) |
| `client_exec "$@"` | `exec` the client against the local server |

`lib/clients/opencode.sh` is ~50 lines and is the reference. The whole
lifecycle — locking, client registry, idle watcher, config-drift warning — is
shared in `lib/runtime/session.sh` and you get it for free.

There is more than one client, and they are an orthogonal axis: the installer
copies **every** `lib/clients/<name>.sh` into the install root as
`client-<name>.sh` (plus a `client.sh` holding the default) and writes a session
command per client, `<install-id>-<name>`. `CLIENT` in `config.sh` only names
the *default*; at run time `lib/run.sh` picks the adapter from the client you
ask for — `./start.sh <id> --pi` or the `<install-id>-pi` command — and
`lib/runtime/session.sh` loads `client-<name>.sh` accordingly. `pi.sh` is a
second worked example; note in particular `client_matches_pid`, which the idle
reaper relies on to tell a live client from the dead, and `client_write_config`,
which must merge into (never clobber) a config the user already has.

---

## Adding a macOS combination

Two exist: `qwen/3.8/27b/macos/64GB/mtplx-opencode` and
`qwen/3.8/flash-next/macos/128GB/mtplx-pi`. What that took, so the next
one is cheaper:

**`lib/accel/metal.sh`** implements the four-symbol contract. The part worth
copying is how `ACCEL_MEM_MIB` is derived. On Apple silicon it is *not*
`hw.memsize`: memory is unified, but Metal's `recommendedMaxWorkingSetSize` is
the real ceiling — 110,100 MiB on a 128 GB M5 Max, not 131,072. It asks MLX for
that figure, falls back to `iogpu.wired_limit_mb` when it has been set
explicitly, and only then to a **labelled** 75%-of-RAM estimate. Reporting RAM
would let a combination qualify and then die part-way through loading.

**`lib/mtplx.sh`** is the second backend, which forced the indirection this
document previously said to add when one arrived:

| Symbol | Why it exists |
|---|---|
| `ensure_backend` | `bootstrap.sh` no longer calls `ensure_llama_cpp` directly |
| `backend_fetch_model` | llama.cpp pulls named files; MTPLX pulls whole model packs into its own cache |
| `backend_profile_table` | another backend has no KV type and no vision flag to print |
| `backend_smoke_context` | where the served context is advertised differs |
| `backend_smoke_assert` | proof that speculative decoding is live differs |
| `BACKEND_NEEDS_BUILD_TOOLS`, `BACKEND_NEEDS_HF` | MTPLX ships prebuilt from PyPI: nothing to compile, no `hf` CLI |
| `BACKEND_REQUIRED_VARS` | `MODEL_SUBDIR`+`MODEL_ASSETS` for one, `MODEL_REPO` for the other |
| `PROFILE_SCHEMA` | the backend owns its `profiles.tsv` column layout |

**`lib/runtime/server-mtplx.sh`** is its runtime launcher.
`lib/runtime/server.sh` was renamed to `server-llamacpp.sh`; `lib/launcher.sh`
installs `lib/runtime/server-<backend>.sh` as `local-ai-<backend>-server` and
points the shim at it. A backend that is not llama.cpp needs its own, because
the old one emits `llama-server` flags and nothing else.

**`lib/service.sh`** gained `_service_launchd`. It is opt-in behind
`INSTALL_SERVICE=1`: on macOS the on-demand session manager covers most use,
and parking 28–115 GB of weights in RAM at login rarely is what anyone wants.
launchd has no equivalent of systemd's `%h`, so that plist is the one generated
file that must contain an absolute home path.

### What broke, that had only ever run on Ubuntu

Each of these was a real failure on a Mac, not a theoretical one:

| Construct | Problem |
|---|---|
| `find -printf` | BSD find: `unknown primary or operator`. Replaced by `list_combinations` in `lib/common.sh` |
| `mapfile` | bash 4+; stock macOS `/bin/bash` is 3.2.57 |
| `setsid` | does not exist. Two call sites; both now go through `detached()` |
| `hf download --include <file>` | assumes single-file GGUF; MTPLX packs are sharded directories of 30–115 GB |
| `[[ -n "$X" ]] && y=…` | returns 1 when `X` is empty, which `set -e` treats as fatal. Harmless while every combination shipped an mmproj |

`tests/syntax-test.sh` guards all of these, and it is what found the second
`setsid` after the first was fixed by hand.

### profiles.tsv has more than one shape

The columns belong to the backend, and the layout is declared on line 1 of
every file and recorded in the manifest as `PROFILE_SCHEMA`:

```
llamacpp   name|ctx|kv_type|vision|np|ub|need_mib|summary
mtplx      name|ctx|mtp_depth|effort|max_tokens|need_mib|summary[|serve_args]
```

`need_mib` means the same thing in both — the server-only footprint the
launcher pre-flights against — but say in the header what it does and does not
include. The MTPLX rows count measured wired weights and *not* the KV cache,
which was never separately instrumented, so they are a floor and the file says
so.

### Weights must be idempotent to fetch

At 115 GB this stops being a nicety. `backend_fetch_model` must do nothing when
the pack is already present and valid, resume when it is partial, and only then
download. For MTPLX that is `mtplx models --json` to classify, `--update` to
resume with a delta, and `pull` otherwise.

One trap: `mtplx models --json` validates the runtime contract and the MTP
sidecar but **not** the weight shards. A pack holding only
`model.safetensors.index.json` and the tokenizer is reported as missing nothing
but the sidecar — which is exactly what an interrupted download looks like. So
`lib/mtplx.sh` walks the index's weight map itself. If you add a backend with
its own cache, assume its validator is necessary and not sufficient until you
have tested it against a half-finished download.

## Adding an MTPLX 3 combination

`lib/mtplx.sh` and `lib/runtime/server-mtplx.sh` were written for MTPLX 2.x and now serve MTPLX 3 as well.
Five combinations use the new parts. Three, one per official Qwen4 pack:
`qwen/4/35b-a3b/macos/128GB/mtplx-pi` (Optimized-Quality: the unsuffixed name goes to the highest-fidelity
pack), `mtplx-optspeed-pi` and `mtplx-barespeed-pi`. **None has been run by this repo**; what they assume of
MTPLX 3.0.0 is from its documentation and command-line source. A 2.x combination sets none of the variables
below and installs as before.
Two more are settings variants, each with its own install id so that its runs are told apart:
`mtplx-xhigh-pi` (the Optimized-Quality pack at reasoning effort `xhigh`, on MTPLX 3.0.1) and `mtplx-swift-pi`
(the Swift fine-tune from a pack built on the machine with MTPLX 3.0.1's Forge, also at `xhigh`). The two pin the
same MTPLX so that they differ in the model and the pack's maker only.

| Variable | What it does |
|---|---|
| `MTPLX_VERSION`, `MTPLX_PYTHON` | installs exactly that version with `uv tool install`, into the install root (`UV_TOOL_DIR`, `UV_TOOL_BIN_DIR`), and the launcher runs that copy. The machine's own `mtplx` is left alone, so a 2.x combination beside it keeps its version |
| `MODEL_REVISION`, `MODEL_FILES` | a prepared pack, pinned: a Hub commit and one `path\|bytes\|sha256` record per large file. It is used in place from the machine's models folder (`MTPLX_MODELS_DIR`, default `~/models`, under `<org>/<repo>@<first 12 of the commit>/`) when the sizes match, and otherwise downloaded, hash-verified, into the backend's own pack cache. Nothing is built: Forge (`FORGE_SOURCE_REPO`) remains the 2.x path for a model with no published pack |
| `MTPLX_DRAFTER` | `install` or `none`. MTPLX 3 downloads an optional block drafter by itself on a model's first start; the launcher serves pinned packs `--offline`, and only the installer's smoke test may fetch it |
| `PROFILE_SCHEMA` | set it to the eight-column layout to give a profile its own `mtplx serve` flags in a last column `serve_args` |
| `MTPLX_SESSION_CACHE` | `off`, `on` or `write-only`: passed as `--ssd-session-cache` (MTPLX 3's saved conversations under `~/.mtplx/session-bank`; MTPLX's own default is on). The Qwen4 combinations set `off`: a benchmark never resumes a conversation. `SESSION_CACHE=<mode>` overrides it for one start. Unset, no flag is passed |
| `MTPLX_FIXED_EFFORT` | the one reasoning effort the combination is served at. The launcher passes it whatever `REASONING_EFFORT` the caller set, and prints a line when it ignored one. For a settings variant that exists to be run at one effort (`mtplx-xhigh-pi`, `mtplx-swift-pi`): the benchmark harness passes its own default, `low`, to every launcher, so the run's record shows `low` requested and the fixed effort on the engine's command line |
| `MTPLX_LOCAL_PACK_REL`, `MTPLX_LOCAL_PACK_HOWTO` | a pack **built on the machine** and published nowhere (`mtplx-swift-pi`): its folder beneath the models folder. With `MODEL_FILES` it is hashed at install and used in place; it is never downloaded and never built by the installer, which stops with the combination's build instructions when it is absent. No `MODEL_REVISION`; `MODEL_SOURCE_REPO` and `MODEL_SOURCE_REVISION` name the source. `MTPLX_LOCAL_PACK_HASH=0` accepts a pack on its sizes alone, and the install says so |

Three things in the 2.x shape needed a way out for MTPLX 3, each inert for 2.x:

- **`mtp_depth` `auto`** passes no `--depth`: MTPLX 3 chooses between its block drafter and the pack's draft
  head by itself.
- **No `--cache-dir` for a pinned pack.** A 2.x pack lives in MTPLX's cache and the launcher names that cache.
  A pinned pack lives in the machine's models folder, and naming its parent as MTPLX's cache would send
  MTPLX's own downloads there.
- **`need_mib` 0** for a profile nobody has measured: the pre-flight compares free memory with it, so it
  never warns, and the row's summary says UNMEASURED.

The flags MTPLX 3 removed (`--draft-model`, `--block-size`, `--tree-budget`, `--dflash-source`,
`--ddtree-source`, `--draft-sliding-window-size`) were never passed by this launcher; `tests/mtplx-test.sh`
keeps it that way, and holds the command line a 2.x install gets, word for word.

## Adding a container-backed combination (SGLang)

`lib/sglang.sh` is the third backend, and the first that runs its engine from a
container image rather than a binary on the host. Two exist:
`qwen/3.8/27b/ubuntu/nvidia3090/sglang-opencode` and
`qwen/3.6/35b-a3b/ubuntu/nvidia3090/sglang-opencode`, both transcribed from a
published recipe and **not yet measured by this repo**.

A combination on this backend supplies, as data in `config.sh`:

| Variable | What it is |
|---|---|
| `SGLANG_IMAGE` | `repo@sha256:<digest>` — refused unless pinned by digest |
| `MODEL_REPO`, `MODEL_REVISION` | Hugging Face repo and a **commit** (not a branch) |
| `MODEL_WEIGHTS_DIR`, `SGLANG_CONTAINER_MODEL_DIR` | host cache subdir, and where the recipe's argv expects it inside the container (mounted read-only) |
| `MODEL_SHA256` | optional `sha256  file` lines; verified after download |
| `SGLANG_ENV`, `SGLANG_BASE_ARGS` | the recipe's environment and argv, verbatim, minus the flags a profile owns |
| `SGLANG_CONTAINER_PORT`, `SGLANG_SHM_SIZE`, `SGLANG_MIN_HOST_CUDA` | container port, `--shm-size`, the image's CUDA floor checked against `nvidia-smi` |

`profiles.tsv` for this backend is
`name|ctx|mem_frac|prefill_graph|need_mib|basis|summary`; `basis` says where
each row came from (`RECIPE-…` or `EXTRAPOLATED`).

Five generic hooks came with it, each opt-in:

| Hook | Where | What |
|---|---|---|
| `ACCEL_ARCHS_VERIFIED` | `lib/accel/cuda.sh` | compute capabilities (e.g. `"86"`) the build was run on; anything else warns loudly, with the combination's `arch_advice`, instead of refusing |
| `BACKEND_NEEDS_BUILD_TOOLS=0` | `lib/accel/cuda.sh` | also skips the `nvcc` requirement — a prebuilt image compiles nothing |
| `backend_manifest_extra` | `lib/launcher.sh` | a backend appends its own `KEY=value` lines to `install.env` |
| `SMOKE_REQUEST_EXTRA` | `lib/smoke.sh` | extra JSON fields for the smoke chat request (SGLang turns thinking off for it) |
| `AUTO_SELECT=0` | `lib/select.sh` | the combination is listed as compatible but ranks below every other in its tier, so `./install.sh` never picks it silently |

The pinned-revision weight helpers it introduced (marker, shard check, sha256
verification) now live in `lib/hf.sh` as `hf_pinned_state`,
`hf_shards_present`, `hf_verify_sha256` and `hf_write_marker`, shared with the
mlx-serve backend below; `lib/sglang.sh` keeps its old names as aliases.

## Adding a qwen4_fast combination (an image that is not built at install)

`lib/qwen4_fast.sh` is the backend for [qwen4_fast](https://github.com/chenwainuo/qwen4_fast), a
single-model CUDA engine for Qwen4-35B-A3B that serves one request at a time. Four combinations use it:
`qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi`, its `nvidia3090` twin,
`qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi` (the same with a thinking budget and the `cachealign`
build as its defaults, under its own install id so its runs are told apart), and
`qwen/4-thinkingcap/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi` (a fine-tune). **None has been run through
this installer.** It follows the SGLang contract, with these differences:

- **Installing does not compile.** The project publishes no image and this repo publishes none yet.
  `ensure_backend` uses an image already on the machine (under `Q4F_IMAGE` if set, else under the
  deterministic tag); else pulls the one a combination names by digest in `Q4F_IMAGE_REF` (empty today);
  else stops and lists the ways to get one. Only `Q4F_BUILD_IMAGE=1` makes it run `docker build` on
  `lib/runtime/qwen4_fast/`. The deterministic tag is
  `awesome-local-ai/qwen4_fast:<release>-<commit>-<hash>`, where the hash covers the `Dockerfile`, the
  entrypoint and the three patches: the same files give the same tag wherever the image was built. Every pin
  (the engine's commit, its release binary, the drafter, the tokenizer, the patches) is an `ARG` in that
  `Dockerfile` and is written nowhere else. A file added to the build folder must be added to
  `Q4F_CONTEXT_FILES`, or it is not part of the tag (`tests/qwen4_fast-test.sh` checks). An image whose
  entrypoint is not this backend's is refused, since the launcher's settings would not reach its engine.
- **The Docker checks are its own copies** of the ones in `lib/sglang.sh` (`_q4f_require_docker`,
  `_q4f_require_nvidia_runtime`, `_q4f_require_host_cuda`, `_q4f_probe_gpu_in_container`), so the SGLang
  adapter was not touched to add this one.
- **One image, four engine builds.** `Q4F_BUILD` (`release`, `src`, `cache`, `cachealign`; default
  `release`) picks one per run. The launcher passes it into the container as `BUILD` and repeats it as
  `--build` on the entrypoint's command line, because that command line is what a run's record reads.
- **One server, with a thinking budget.** The image's `tools/serve.py` carries `thinking-budget.patch`
  (Python only; its tests run in the image build). `THINKING_BUDGET=<tokens>` at run time, else the
  combination's `REASONING_BUDGET_DEFAULT`, is passed as `--thinking-budget`; neither set passes no flag and
  the server then behaves as the unpatched one. It is refused before launch unless it is a whole number of
  tokens. The record reads it from the same command line (`engine_settings.thinking_budget`). To use an
  image built somewhere else from these files (a registry of your own, say), have it on the machine before
  installing and name it: `Q4F_IMAGE=<your-registry>/qwen4_fast@sha256:<digest> ./install-<combination>.sh`
  after `docker pull` of that reference, or `docker tag` it to the deterministic tag the installer prints.

- **The weights are looked for before they are downloaded.** `backend_fetch_model` first checks a models
  folder the machine already keeps (`Q4F_MODELS_DIR`, default `~/models`) for
  `<org>/<repo>@<first 12 characters of the revision>/<the listed files>`, and uses them where they are
  when every size matches: no download, no copy, no hashing, and the summary says only that the sizes
  match. Otherwise it downloads them, hash-verified, into its own cache under the same name. The launcher
  repeats the search at run time, so the manifest holds only relative names.
- **Two kinds of weights**, chosen by `Q4F_WEIGHTS`. `gguf` (the default) is a two-part GGUF: the engine
  cannot read one, so the image's entrypoint has the engine's own tool repack part 1 each time the
  container starts (about 21 GB inside the container, gone when it stops) and uses part 2 as the per-layer
  token table. `pack` is the project's own published pack, which needs no repacking and has not been run
  by this repo.

A combination on this backend supplies, as data in `config.sh`:

| Variable | What it is |
|---|---|
| `Q4F_GGUF_REPO`, `Q4F_GGUF_REVISION` | the GGUF's Hugging Face repo and a **commit** |
| `Q4F_GGUF_FILES` | one `path\|bytes\|sha256` record per line, part 1 first, then part 2 |
| `Q4F_PACK_REPO`, `Q4F_PACK_REVISION`, `Q4F_PACK_FILES` | the same for the project's pack; needed only for `Q4F_WEIGHTS=pack` |
| `Q4F_TRACK` | the engine's `--track`: which packed model it loads |
| `Q4F_TABLE_REPO`, `Q4F_TABLE_REVISION`, `Q4F_TABLE_FILE` | optional: the per-layer token table as one record pinned apart from the weights, for a model whose GGUF is a single file. Then `Q4F_GGUF_FILES` lists that one file |
| `Q4F_IMAGE_REF` | the published image, `repo@sha256:<digest>`; empty while none is published |
| `Q4F_WEIGHTS`, `Q4F_BUILD` | optional; the kind of weights an install uses, and the build a run uses when it names none |

A fine-tune of the base model goes in `combinations/qwen/4-<name>/`, as the Qwen3.8 fine-tunes do. Its
`profiles.tsv` may carry the base model's memory figures only under the basis `MEASURED-BASE-<date>`.

`profiles.tsv` for this backend is `name|ctx|kv|mode|need_mib|basis|summary`: the window (`--max-seq`),
the context store's precision (`int8`, `int4`, `fp8`, `bf16`), and `hybrid` (drafter on) or `nospec`.

What did not fit the SGLang shape, so the next engine of this kind is cheaper:

- **Thinking is one server flag**, `--reasoning-effort <level|off>`, not a chat-template default: the
  launcher passes `REASONING_EFFORT`, or `off` for `THINKING=0`, or nothing for `default`.
- **The engine wants a bearer key off loopback**, and the generic smoke test and the harness send none.
  So the container shares the host's network and the server binds `127.0.0.1` itself; another `HOST` is
  refused without `Q4F_API_KEY`.
- **No proof of drafting.** Where the server reports its window and its drafted tokens has not been read
  from its source, so `backend_smoke_context` is not defined and `backend_smoke_assert` only reports the
  card's memory with the server up.

## Adding an ALDRISE Engine combination (two containers, the makers' own weights)

`lib/aldrise.sh` is the backend for [ALDRISE Engine](https://github.com/Aldrise/aldrise-qwen4-spark), a
single-model C++/CUDA engine for Qwen4-35B-A3B on a DGX Spark. One combination uses it,
`qwen/4/35b-a3b/ubuntu/dgx-spark/aldrise-pi`, **run once through this installer** (one DGX Spark,
2026-12-11). **It is not the unmodified model**: the weights are the makers' own 3.25-bits-per-weight bundle
and their serve script caps the experts a run of copied text may use; the combination's `config.sh` and
`help.txt` say exactly what and where in the engine's source. It follows the qwen4_fast contract (an install
does not compile; an image already on the machine, else one named by digest, else built only with
`ALDRISE_BUILD_IMAGE=1`; weights looked for in `ALDRISE_MODELS_DIR` before anything is downloaded), with
these differences:

- **This repo ships no Dockerfile for it.** The image is the makers', built from their repository at the
  commit a combination pins. It carries no label saying which commit that was, so the installer hashes the
  server file inside it against `ALDRISE_SERVER_SHA256` and refuses another. A registry of your own is used
  by pulling and naming it: `ALDRISE_IMAGE=<your-registry>/aldrise@sha256:<digest> ./install-<combination>.sh`.
- **Two containers from one image**, as the makers' serve script starts them: the engine, named
  `<install id>-<port>` (the name a run's record looks for, and the command line that holds the settings),
  and the HTTP server, `<install id>-<port>-http`. The launcher starts the engine, waits for its Unix socket
  under `/dev/shm`, starts the server, and stops both when either ends.
- **The engine's command line is data.** `ALDRISE_ENGINE_ARGS` is the makers' serve script transcribed with
  its line numbers, minus what a profile or a run owns (`--max-ctx`, `--max-batch`, `--prefill-chunk`,
  `--snap-dir`, `--cache-dir`, `--ipc-sock`). `profiles.tsv` is
  `name|ctx|max_batch|prefill_chunk|need_mib|basis|summary`; on a GB10 `need_mib` is the fall in
  `MemAvailable`, since `nvidia-smi` reports no memory for that card.
- **The server has no default reasoning effort**, and the model's own is high.
  `lib/runtime/aldrise/serve_with_default_effort.py` runs the makers' server from its own file and gives a
  chat request that names no thinking setting the combination's level. It sets the level in two places,
  because the makers' image falls back to the bundle's plain tokenizer (the model's own tokenizer code needs
  a package the image lacks), and in that state a top-level `reasoning_effort` does not reach the chat
  template: only `chat_template_kwargs.reasoning_effort` does. The installer copies the file into the
  install root and the launcher refuses a copy whose hash is not the installed one.
- **Disk snapshots are off, and state is emptied at every start.** The engine can write prefix snapshots
  to disk that survive a restart and are read back by any later request with the same beginning. Its makers'
  script has them on; the combination has them off (`ALDRISE_SNAPSHOTS_DEFAULT=0`), because the engine never
  deletes one: the first benchmark run wrote 16 GB in an agent's first six minutes and was stopped. The
  engine's in-memory reuse of a conversation is separate and stays. With `ALDRISE_SNAPSHOTS=1` they go to a
  folder of the install and port that the launcher empties at every start and removes at stop, as it does the
  engine's socket and cache under `/dev/shm`: a run cannot read what an earlier run wrote.
- **Both containers are removed outright at stop** (`docker rm -f`, as the makers' script does). A graceful
  stop of the HTTP server waits out its timeout, and a job runner that kills a cancelled job's launcher after
  20 s then leaves the engine running; that happened once.
- **The server has no key.** The launcher binds `127.0.0.1` (the makers' script binds every address) and
  refuses another `HOST` without `ALDRISE_ALLOW_REMOTE=1`.

A combination on this backend supplies, as data in `config.sh`:

| Variable | What it is |
|---|---|
| `ALDRISE_VERSION`, `ALDRISE_REPO_URL`, `ALDRISE_COMMIT` | the release, and the engine's repository at a **commit** |
| `ALDRISE_SERVER_SHA256` | sha256 of `server/server_ipc.py` at that commit; the image must hold this file |
| `ALDRISE_IMAGE_REF` | a published image, `repo@sha256:<digest>`; empty while the makers publish none |
| `ALDRISE_MIN_HOST_CUDA` | the image base's CUDA version, checked against `nvidia-smi` |
| `ALDRISE_MODEL_REPO`, `ALDRISE_MODEL_REVISION`, `ALDRISE_MODEL_FILES` | the weight bundle, a **commit**, and one `path\|bytes\|sha256` record per file that matters, tokenizer files included |
| `ALDRISE_ENGINE_ARGS`, `ALDRISE_HTTP_ARGS` | the makers' arguments for the two programs, verbatim, minus the ones the launcher owns |
| `ALDRISE_BATCH_STATE_MIN`, `ALDRISE_BATCH_STATE_ARGS` | what their script adds from that many streams up |
| `ALDRISE_CPU_MATCH`, `ALDRISE_CPUSET` | the processor their script pins on, and the cores |
| `ALDRISE_SNAPSHOTS_DEFAULT`, `ALDRISE_ENGINE_START_TIMEOUT_S` | disk snapshots on or off; how long the engine may take to open its socket |

`tests/aldrise-test.sh` covers the adapter, the default-effort file and both containers' command lines
against stubs. Not done: a settings parser for this backend in the benchmark harness, so a run's record
says `unknown` for its engine settings and points at the command line in `identity`; the harness's and the
older launchers' lists of model-server processes do not know `q4_engine`; the three copies of the Docker
checks (SGLang, qwen4_fast, this) want to be one file.

## Adding an mlx-serve combination

`lib/mlxserve.sh` is the fourth backend: [mlx-serve](https://github.com/ddalcu/mlx-serve),
a native Zig/MLX server for Apple silicon (not the PyPI package of the same
name). One exists, `qwen/3.8/flash-next/macos/128GB/mlxserve-pi`, and it
is **not yet measured by this repo**.

A combination on this backend supplies, as data in `config.sh`:

| Variable | What it is |
|---|---|
| `MLXSERVE_VERSION`, `MLXSERVE_TARBALL_SHA256` | the release to fall back to, and the sha256 GitHub publishes for its `mlx-serve-bin-macos-arm64.tar.gz`. An installed `mlx-serve` at least this new is used instead; an older one is left alone |
| `MODEL_REPO`, `MODEL_REVISION`, `MODEL_WEIGHTS_DIR`, `MODEL_SHA256`, `MODEL_DISK_KB` | as for SGLang; the weights go into mlx-serve's own store, `~/.mlx-serve/models/<MODEL_WEIGHTS_DIR>`, and disk space is checked before downloading |
| `MLXSERVE_OS_RESERVE_GIB`, `MLXSERVE_PREFLIGHT_HEADROOM_MIB` | `--os-reserve-gib`, and the room the launcher's memory refusal demands above `need_mib` |

`profiles.tsv` for this backend is
`name|ctx|mtp|kv_quant|max_tokens|need_mib|basis|summary`.

Two mlx-serve behaviours shaped the launcher, both read from its source:

- **The model id is the model directory's basename**, and there is **no
  server-side thinking default** — a request naming neither `enable_thinking`
  nor `reasoning_effort` gets the architecture's default, which for Qwen3.8
  Flash-Next is off, unless the checkpoint's `generation_config.json` declares
  `default_chat_template_kwargs.enable_thinking`. OpenCode sends neither. So
  `lib/runtime/server-mlxserve.sh` serves `$ROOT/served/<alias>/`: symlinks to
  the pack plus a `generation_config.json` carrying that key from `THINKING`.
  The pack is never modified.
- **There is no server-side reasoning effort.** `REASONING_EFFORTS` lists only
  what the server does with a request that names none (`low` for Qwen3.8),
  and anything else is refused rather than silently ignored.

Because a 128 GB Mac kernel-panicked with two large MLX workloads resident,
this launcher **refuses** (rather than warns) when another model server is
running or free memory is short; `ALLOW_COEXIST=1` and `FORCE_LOW_MEM=1`
override. `/health` answers before the model has loaded, so the smoke test
waits for `"state":"ready"` in `/v1/models`, then checks MTP via `/props`,
prefix-cache reuse via `cached_tokens`, and a structured tool call.
`tests/mlxserve-test.sh` covers all of it against stubs.

## Adding a Strix Halo combination

`lib/accel/strix-halo.sh` is the third accelerator: AMD's Ryzen AI Max
(Radeon 8060S, gfx1151), unified memory on Linux. One combination uses it,
`qwen/3.8/flash-next/ubuntu/strix-halo-128GB/llamacpp-pi`, **not yet
measured by this repo**. What is different from CUDA:

- **`ACCEL_MEM_MIB` is the GTT limit**, not RAM and not the BIOS "VRAM"
  figure. The GPU reaches system memory through GTT, capped by the kernel's
  TTM page limit, which defaults to about half of RAM. The adapter reads
  amdgpu's `mem_info_gtt_total` (falling back to `ttm.pages_limit`), refuses
  below `MIN_DEVICE_MEM_MIB` with the exact fix (`amd-ttm --set N`, or the
  `ttm.pages_limit` value), and never edits boot configuration itself.
- **`GPU_API`** picks the build: `vulkan` (the adapter's default,
  `-DGGML_VULKAN=ON`), `rocm` (HIP for gfx1151, needs a host ROCm) or `both`
  (one binary with each). It is part of the build key, so switching rebuilds.
  A `both` build sees the GPU twice, so the adapter exports
  `ACCEL_GPU_BACKENDS` into the manifest and the launcher pins one device
  with `--device` (and `--spec-draft-device` for an MTP head), chosen per run
  by `GPU_BACKEND` and defaulting to the combination's `GPU_BACKEND_DEFAULT`.
- **`amdgpu.lockup_timeout`**: qualification warns when it is missing from
  the kernel command line, because since Linux 7.0 amdgpu kills a GPU job
  after 2 s and long Vulkan runs die with `DeviceLostError`.
- **`TESTED_ON`** lists the machines (`<vendor>-<product>` slugs) a
  combination's numbers came from. The adapter matches the running machine's
  DMI product name against it and says so plainly when it is a different box
  with the same chip. The path's machine segment covers every Strix Halo of
  that memory size; this is where the exact box is recorded.
- Also read: `MIN_KERNEL_VERSION` (default 6.18.4), `MIN_OS_RESERVE_MIB`,
  `STRIX_HALO_GTT_TARGET_GIB` (what the refusal tells you to set).

Six optional llama.cpp hooks came with it, each defaulting to the previous
behaviour, and carried to the runtime through `install.env`:

| Hook | What |
|---|---|
| `LLAMA_BATCH` | `-b` for llama-server; was hard-coded to 1024 |
| `LLAMA_EXTRA_ARGS` | flags a combination always passes (`--no-mmap --ctx-checkpoints 8` here) |
| `SPEC_NGRAM_ARGS` | n-gram speculation when there is no MTP head. The launcher probes `llama-server --help` for the flag first and starts without it on an older build; `SPEC_NGRAM=0` turns it off per run |
| `SPEC_DRAFT_P_MIN` | `--spec-draft-p-min` for an MTP draft: how sure the head must be before a drafted token is kept. Unset leaves llama.cpp's default |

At run time, `SPEC_DRAFT_N_MAX` and `SPEC_DRAFT_P_MIN` override the values in
`install.env`, and `SPEC_MTP=0` starts without the MTP head, for an A/B.
| `IDLE_TIMEOUT_DEFAULT`, `SERVER_START_TIMEOUT_DEFAULT` | session defaults for a model that takes minutes to load |

A Hub repo that keeps a quant's shards in a subdirectory works as it is: list
the first shard as the `model` asset and the rest under any other role, with
the subdirectory in the filename. The manifest keeps paths relative to
`MODEL_DIR` (`_model_rel` in `lib/launcher.sh`) rather than flattening them to
a basename. `tests/strix-halo-test.sh` covers all of this against a faked
sysfs and a llama-server that echoes its argv.

## Honesty

This repo's whole value is that its numbers are real. Two rules:

- **Measured numbers only.** Every figure in a `profiles.tsv`, a `help.txt` or
  a combination `README.md` must come from a run you did on that hardware. If a
  number is extrapolated, the line it appears on must say so — the existing
  16GB quant table is the pattern to copy.
- **Refuse rather than half-install.** If the hardware does not qualify, exit
  with numbers and a suggested alternative. A partial install that OOMs 20 GB
  into a download is worse than a clear refusal.

---

## Testing a new combination

```bash
./tests/run-tests.sh                                   # syntax, portability, selection
./install.sh --list                                    # does selection see it?
./install.sh --dry-run                                 # would it be chosen here?
SKIP_SMOKE_TEST=1 ./install-<combination>.sh           # everything but the model load
./install-<combination>.sh                             # full run, asserts generation
SKIP_SMOKE_TEST=1 ./install-<combination>.sh           # again: must be a no-op
<install-id>-server --help                             # profile table renders
./start.sh --list                                      # is it discoverable?
<install-id>-<client> --server-only && <install-id>-<client> --status
<install-id>-<client> --stop
```

Run the installer **twice**. The second run is the one that catches a
combination that re-downloads weights it already has, and re-running is the
supported way to regenerate the runtime after a config change.

`SKIP_BACKEND_UPDATE=1` keeps the backend checkout you already have, which
makes iterating on config changes fast.
