> **Notice (11 Dec 2026).** The maintained version of this report is now the HTML folder beside it: [`inference-engine-comparisons/index.html`](inference-engine-comparisons/index.html).
> This file is the snapshot of 11 Dec 2026 and is no longer updated.

# Inference engines for Qwen4-35B-A3B: what each does, and a design that takes the best of each

**Last updated: 11 Dec 2026** (version 1). A living report: section 9 says how to add to it, and the changelog at the
bottom says what each update added.

## 1. Purpose, and how to read this

**The hypothesis:** can a new inference engine be created that brings the best of all the other engines? About twenty
engines now serve Qwen4-35B-A3B on consumer hardware. Most were written for this one model in the last three months,
several in the last week. This report compares them and proposes a design that grafts the best ideas together
(section 7).

**The model, as the engines' source describes it:** 40 layers, of which 30 are recurrent "GDN" layers and 10 are
attention layers; 256 routed experts per layer with 8 used per token, plus a shared expert; attention that reads a
selected 2,048 earlier tokens (in groups of 4) chosen by an indexer, called "QSA" by several engines; a
per-layer-embedding ("PLE") table of about 11 GB looked up by a hash of recent tokens; and drafters for speculative
decoding (an MTP head and a separate DFlash2 block drafter)
[S Aldrise `src/q4_plan.h:21-33,56-77`; S qwen4_fast `csrc/engine_iq.cu:1463`; S TensorFold
`zig/src/families/qwen4/native_admission.zig:17`]. One engine's source disagrees on the expert count (section 8).

**Who "we" are.** The authors of this repository. We run these engines on our own machines, named here only by hardware
class, and record each measurement with its date and conditions. "Measured by us" means that and nothing more: one small
set of machines, often one run per cell.

**Our patches.** Three of the measurements below are of changes we wrote to one engine, qwen4_fast, and not of the engine
as its makers ship it. Wherever one is meant, it is named as follows:

| Name used in this report | What it is | Where it is |
|---|---|---|
| **The prefix-cache patch (pull request #8)** | Stock qwen4_fast re-reads the whole conversation on every turn. The patch keeps checkpoints of the engine's recurrent state at chunk boundaries, so the next turn of the same conversation resumes from the last one. Replies are byte-identical to the unpatched engine. It serves one conversation at a time | Proposed upstream, open: <https://github.com/chenwainuo/qwen4_fast/pull/8> (commit `9f4f8e7`) |
| **Its follow-up (KV kept in host RAM)** | Each cached conversation also keeps its own attention memory in pinned system memory, so two or more conversations can alternate without losing their place | A branch of our fork of the engine (`boxabirds/qwen4_fast`), `prefix-cache-kv`, commit `406aaf0`. Not proposed upstream yet: one unexplained fault is under test |
| **The Metal prefix-cache patch** | The same idea for the engine's Apple silicon build, which had no cache at all | Unpublished. Proven on one M5 Max with one KV precision |

A figure "with the prefix-cache patch" is therefore not a figure for released qwen4_fast, and a reader running the release
will not reproduce it.

**Evidence tags.** Every factual claim carries one:

| Tag | Meaning |
|---|---|
| **[M date]** | Measured by us. Hardware is named by class only. Conditions are in Appendix A or beside the number |
| **[S]** | Read in the engine's source, at the commit in the table below, with file and line |
| **[D]** | Stated by the makers (README, docs, release notes, pull-request text). **Not verified by us** |
| **[I]** | Inferred. The sentence says from what |

Rules this report keeps:

- A maker's number is never presented as ours, and never placed beside ours without saying so.
- Two numbers are compared only when their conditions match, or the sentence names the difference (prompt kind,
  context fill, one request or a sweep, drafter on or off, thinking on or off, thermal state, weight file).
- "Not yet read" and "not yet measured" are written out. Section 8 lists the gaps.
- Nothing here measures answer quality. Engines run different encodings of the weights, and some change what the model
  computes. Speed without a quality check is half a result.

**Three speeds.** The same engine on the same machine has three different figures, and they must not be mixed:

| Name | What it is |
|---|---|
| Headline | the maker's published figure, under the maker's conditions |
| Cool and empty | ours: one caller, a prompt of about 55 tokens, one 1,200-token reply, thinking off, machine not yet warm |
| In agent work | ours: one coding agent building a web application over 11 stories, prompts with a median of 56,000 to 66,000 tokens in a 131,072 window, thinking low, for hours. Two forms: writing only, and whole request |

**Sources read for this version** (all on 11 Dec 2026). For qwen4_fast the lines cited were checked by the author of
this version. For every other engine the source was read by one reading pass and has not been checked line by line a
second time: treat those [S] tags as "read once".

| Engine | Repository | Commit or tag read | Version we measured |
|---|---|---|---|
| qwen4_fast | `chenwainuo/qwen4_fast` | `v0.4.0` (`a44fa90`) | 0.3.1 and v0.4.0, stock and with our prefix-cache change |
| Strata | `Niko1221/Strata` | main `7db50583` (9 Dec); tag `v0.2.29` is `3f72fa28` | 0.2.29 |
| llama.cpp | `ggml-org/llama.cpp` | master `0a78c1a3` | build 12973 (older than the commit read) |
| LiteRT-LM | `google-ai-edge/LiteRT-LM` | main `f51417ed` | nightly 0.21.0.dev20261203 |
| Aldrise | `Aldrise/aldrise-qwen4-spark` | `v5.9.2` (`42ec68eb`) | 5.9.2 |
| Magnitude | `magnitudedev/magnitude` | cli 0.3.22 (`3cfc213a`) | 0.3.22 (two requests) |
| Perence | `PcificLtd/perence` | main `c1e4bd91` | commit `0a29cc6`, built from source (a different commit from the one read) |
| qwengine | `joeldeteves/qwengine` (a fork of `satellitedown/qwengine`) | main `7c5b43aa` | not yet |
| Basalt | `jesdga95/basalt` | main `673cffd5` | not yet |
| Basalt-Ada | `KurrynDev13/Basalt-Ada` | main `4dfb546f` | not yet |
| Radiance Omni | `rkcth/radiance-omni` | main `a89dcfcc` | not yet |
| Yasakani | `yasakani-dev/yasakani` | `v0.7.3` (`0f750293`) | not yet |
| Maya | `mw00/project-maya` | `v1.2.8` (`78a56599`) | not yet |
| sushi | `beamivalice/sushi` | `v1.9.3` (`5aa963c3`) | 1.9.3 |
| TensorFold | `ashhart/TensorFold` | `v1.4.2` (`4781e283`) | 1.4.0 and 1.4.2 |
| oMLX | `jundot/omlx` | `v0.8.6rc1` (`9f86abb6`) | 0.8.5 (older than the tag read) |
| MTPLX | `youssofal/MTPLX` | `v3.0.0` (`18332ba9`) | 3.0.0 |
| uzu | `trymirai/uzu` | 0.7.13 (`d1876f74`), file names only | not yet |

Activity counts in this report (commits since 11 Nov 2026, contributors) are from the GitHub API at each default
branch on 11 Dec 2026, not at the pinned commit.

## 2. The field at a glance

"Callers" means conversations served at the same time. "Exact" means the makers state that drafted output equals
undrafted output; we have verified that only where an [M] says so.

| Engine | Goal in a phrase | Language | Backends | Concurrency model | Speculation | Conversation memory (KV) strategy | Licence | Evidence |
|---|---|---|---|---|---|---|---|---|
| **llama.cpp** | run every model on everything | C++ | CUDA, Metal, Vulkan, CPU and more | slots with continuous batching [S `common/arg.cpp:2531-2562`] | MTP head as a second context [S `common/speculative.cpp:3269-3315`] | ten precisions from f32 to q4_0 [S `common/arg.cpp:281-292`]; RAM prompt cache with 32 checkpoints a slot [S `common/common.h:667,670`]; slot files on disk | MIT | measured, 4 hardware classes; Qwen4 parts of source read |
| **Strata** | one stack from 6 GB cards to 1M windows; many opt-in kernels | C++, CUDA, Python server | CUDA sm_75 and up, ROCm, experimental Intel and Metal [S `engine/cmake/backends/cuda.cmake:20-62`] | up to 64 slots [S `engine/include/strata/kernels/window_limits.hpp:25`]; 8 rows a decode step in the released CUDA build [S `engine/CMakeLists.txt:128,134-141`] | MTP, DFlash2, suffix lookup, picked by a measured cost policy [S `engine/src/spec/draft_policy.cpp:588-627`] | fp16, int8, fp8, k8v4, q4_0; authoritative copy in pinned host RAM with pages on the card [S `engine/include/strata/kernels/kv_stream.hpp:3-21`] | MIT | measured on RTX 3090 and 4090; source read |
| **qwen4_fast** (CUDA) | very fast output for one conversation | CUDA C++, Python server | CUDA; a separate NVFP4 track for Blackwell | **one conversation** [S `csrc/engine_iq.cu:2791-2792`] | DFlash2 block drafter and prompt-lookup copying; **no MTP** [S]; makers claim bit-exact and exact sampling [D README] | bf16, fp8, int8, int4 on the card; **no prefix cache upstream** [S same lines] | Apache-2.0 | measured on 3 cards; source read and patched by us |
| **qwen4_fast** (Metal) | the same engine on Apple silicon | Objective-C++, Metal | hand-written Metal kernels only [S `csrc/metal/engine_metal.mm:4-5`] | one conversation | DFlash2, suffix automaton [S `csrc/metal/sam_lookup.hpp:3-4`] | int8 or bf16; PLE and cold experts read from SSD [S `csrc/metal/nvme_store.hpp:2-4`] | Apache-2.0 | measured on M5 Max; source read |
| **LiteRT-LM** | Google's on-device runtime | C++, Python CLI | CPU, GPU, "npu" (TensorRT-RTX on NVIDIA) [S `python/litert_lm/interfaces.py:89-109`] | **one conversation, one request at a time** [S `python/litert_lm_cli/commands/serve/util.py:55,248-249`] | none in the pack we ran [M 8 Dec] | one cached conversation, reused only on an exact extension [S `util.py:111-112,494-530`] | Apache-2.0 | measured on RTX 3090 and 4090; serve code read |
| **Aldrise** | fastest reading and serving on a DGX Spark | CUDA C++, Python server | CUDA sm_121a and sm_120a only [S `Makefile:2`] | continuous batching to 64 [S `src/q4_engine.cu:738`] | its own 16-token drafter or DFlash2, plus suffix-automaton copy [S `src/q4_engine.cu:5929,6702`] | FP8 default; 8 prefix slots; **snapshots to NVMe** [S `src/q4_engine.cu:496-506,1900-2123`] | Apache-2.0 | measured on DGX Spark; source read |
| **Magnitude** | fit the machine it finds: tiers, tuning, memory that yields | Rust, with CUDA, Metal and Vulkan kernels | CPU, Metal, CUDA, Vulkan [D `inference/README.md:5-6`] | one physical batch in flight, with fairness [D `inference/docs/engine/scheduling.md:3`] | DFlash2 [S `inference/catalog/models.json:485-496`] | dense, affine k8v4, rotated k4v4 [S `inference/engine/state/src/codec.rs:147-166`]; in-memory prefix cache | Apache-2.0 | two requests measured on DGX Spark; source read |
| **Perence** | many callers on Blackwell, from a flat weight image | Rust, CUDA kernels | sm_120a, sm_121a [D README:125-129] | one-caller fast path, then a paged pool to 64 slots [S `prefix_and_caches.rs:2427`] | DFlash2, MTP, hashed 3-gram and 6-gram lookup [S `suffix_drafter.rs:1-21`] | FP8 or BF16, 16-token pages, radix-tree prefix cache, `.q4state` snapshots [S `kv_pool.rs:11-17`, `radix.rs:90`, `state_snapshot.rs:1,15`] | MIT | first start measured on DGX Spark (the test client's own prompts, not the grid); source read |
| **qwengine** | NVFP4 on older cards too, with a learned drafting controller | C++20, CUDA | sm_80 to sm_120a [S `CMakeLists.txt:4-10`] | 1 to 8 slots, batched decode [S `types.h:123-125`] | MTP, tree MTP, DFlash2, lookup, auto [S `types.h:44-51`] | K8V8, K8V4, BF16; 64-token pages shared by hash; host checkpoints [S `page_pool.h:3-14`] | Apache-2.0 | source read; not yet measured |
| **Basalt** | Blackwell and DGX Spark, NVFP4 pack, experts spill to RAM | C++, CUDA, Python server | sm_120, sm_121 [S `CMakeLists.txt:72-75`] | 1 to 64 running [D `docs/models/qwen4-35b-a3b.md:89`] | DFlash2 default, MTP, suffix lookup [D same page :88,119] | fp16, int8, nvfp4; host-RAM streaming [S `kv_stream.cu:115-182`]; RAM checkpoints, optional disk | MIT | source read; not yet measured |
| **Basalt-Ada** | Basalt on RTX 40-series | as Basalt | adds sm_89 [S `cmake/target_arch.cmake:25-27`] | as Basalt [I: fork] | as Basalt [I] | adds k8v4 paged streaming [D README:12] | MIT | fork delta read; not yet measured |
| **Radiance Omni** | an AMD engine with a Blackwell plugin | C++, HIP, CUDA | AMD RDNA 2 to 4, CPU, sm_120 [S `libbw/CMakeLists.txt:53-59`] | 32 sequences default [D `GUIDE.md:130`] | MTP, DFlash2, suffix [D README:73] | bf16, i8, i6r, i4r, fp8; host-RAM streaming [D `KV-STREAMING.md:1-6`] | Apache-2.0 | docs and some source read; not yet measured |
| **Yasakani** | 1M context inside 24 GB | C++, CUDA, Python | CUDA sm_70 to sm_121, ROCm, opt-in Vulkan [D `docs/ARCHITECTURE.md:156-166`] | **one request at a time** for this model [D `docs/FAQ.md:528`] | DFlash2, n-gram lookup; rejection sampling [S `src/qwen4/engine_qwen4.hpp:1009-1012`] | rotated 4-bit at 5,760 bytes a token [S `python/yasakani/resource_plan.py:58-59`]; host-RAM conversation cache | Apache-2.0 | source read; not yet measured |
| **Maya** | identical arithmetic on every vendor's GPU | C++, CUDA, HIP, SYCL | CUDA, ROCm, Intel Arc, CPU [D `docs/qwen4moe/GPU_DESIGN.md:33`] | up to 1,024 conversations [S `src/qwen4moe/q4_main.cpp:534-538`] | MTP and lookup; rejection sampling [S `src/qwen4moe/q4_draft.h:7-25`] | F16 or Q8; restore points; conversations saved to a file at quit [D `docs/qwen4moe/STATE.md`] | MIT, but the Qwen4 engine carries an attribution licence [S `LICENSES.md:1-30`] | source read; not yet measured |
| **sushi** | Apple silicon from 16 GB up, streaming from SSD | Zig, Metal | its own Metal engine [D README:5] | joined decode rows, 32 on M5 [S `src/qwen4/qwen4_sched.zig:66-71`]; default 1 caller | MTP default; prompt-lookup drafts [D `docs/engine-mtp.md:213-217`] | 16, 8, 6 or 4 bits; **content-addressed SSD prefix cache** [D `docs/engine-prefix-cache.md`] | MIT (with a notice paragraph) [S `LICENSE:1-33`] | measured on M5 Max; source read |
| **TensorFold** | one engine family across Metal, CUDA and Vulkan | Zig, Metal, CUDA | hand Metal kernels, CUDA, Vulkan, ROCm [S `zig/kernels/`] | up to 128 parallel streams in shared windows [S `native_host.zig:23`, `batch_state.zig:1`] | MTP depth 4, DFlash2, copied drafts [S `native_host.zig:14,29,202`] | bf16 only; RAM prompt cache; no disk tier for this model [S `native_host.zig:18-19`] | Apache-2.0 | measured on M5 Max; source read |
| **oMLX** | the MLX server with every option | Python, Swift | MLX plus custom Metal kernels [S `pyproject.toml:45-47`] | continuous batching, 8 requests default [S `omlx/settings.py:353`] | MTP, DFlash2, context copy [S `omlx/patches/mlx_lm_mtp/batch_generator.py:54-60,908`] | 2 to 8 bit options; **SSD cache on by default** [S `omlx/settings.py:418-419`] | Apache-2.0 | measured on M5 Max; source read |
| **MTPLX** | fastest single stream on a Mac | Python, Swift, Objective-C++ | MLX, replayed by its own Metal executor [S `native/engine/engine.h:1-10`] | serial by default; presets for more [S `mtplx/cli.py:1002-1127`] | DFlash2 block drafts by default at 36 GB and up [D README:28] | off, q8, q4 [S `mtplx/memory_plan.py:171`]; SSD session cache on by default | Apache-2.0, with a required "Powered by" notice [S `NOTICE`] | measured on M5 Max (cool and empty, and in agent work); source read |
| **uzu** | a Rust engine for Apple silicon | Rust | Metal | not yet read | not yet read | not yet read | MIT | README claims support [D]; not run |
| **vLLM, SGLang** | data-centre servers | Python, C++ | CUDA | continuous batching | not yet read | not yet read | Apache-2.0 | not run: the FP8 file needs about 40 GB |

Others that exist and are not profiled here: a Linux and a Mac port of Yasakani, Squid (8 GB laptop cards, needs
AVX-512 VNNI), Paiton (one AMD card), and about ten more single-purpose engines found by a repository search on
11 Dec 2026 (OpenVINO, Hexagon NPU, x86 assembly, Tesla P100 and others). None has been opened.

## 3. Comparisons

### 3.1 Architecture

| Engine | Process shape | Where the model code lives | What stands out |
|---|---|---|---|
| llama.cpp | one C++ server process | a graph builder for this model, `src/models/qwen4exp.cpp`, 1,643 lines [S] | general graph and backends; this model is one file among many |
| Strata | Python server driving tokenizer-less engine subprocesses over a line protocol [S `engine/src/q4lite/q4_serve.hpp:1-4`, `terminal/serve/server.py:6`] | two engines in one repository: the GGUF engine and `strata-q4-lite` for its own packs [S `engine/src/q4lite/CMakeLists.txt:1-9`] | the widest hardware range; hundreds of opt-in switches |
| qwen4_fast | Python server, one native engine subprocess [S `tools/serve.py:39`] | one 3,385-line CUDA file per weight track plus kernel headers; one 2,317-line Metal file | CUDA graphs captured for every verify width at start [S `csrc/engine_iq.cu:2783`] |
| Aldrise | FastAPI server talking to the engine over a Unix socket [S `server/server_ipc.py:7`] | one engine file of over 10,000 lines | separate weight sets for reading and writing [D README:89-99] |
| Magnitude | one Rust program; kernels compiled by its own "Seismic" compiler [D `inference/README.md`] | per-family crates (`families/qwen4exp`) [S] | scheduler, memory ledger and tuner are engine parts, not scripts |
| Perence | one Rust server with 11 crates; kernels are prebuilt CUDA binaries [S `Cargo.toml:3-15`] | Rust orchestration, CUDA kernels | flat weight image mapped at start [S `flat_image.rs:1-11`] |
| qwengine | one C++ server (cpp-httplib) [S `http_server.cpp:161-173`] | `src/{kernels,model,engine,serve}` | reads the published safetensors directly [D README:5] |
| Basalt family | Python server, C++ engine | per-model directories | started as a fork of Strata (section 4) |
| Maya | C++ engine with a written specification checked against llama.cpp [S `ref/llama.cpp-qwen4/README.md`] | `src/qwen4moe/` | one kernel source compiled for four vendors [D] |
| sushi | one Zig binary with a compiled Metal library [S `build.zig:156-157`] | `src/qwen4` | a static memory bill computed before load [D `docs/engine-memory-admission.md`] |
| TensorFold | one Zig binary; "serving needs no Python or MLX" [D README:12-14] | about 190 files in `zig/src/families/qwen4` [S] | the same family code over Metal, CUDA and Vulkan [S `engine.zig:10`] |
| oMLX | Python on MLX, with patches and a vendored model tree of about 17,000 lines [S `omlx/patches/mlx_vlm_qwen4_exp_compat/`] | Python | the most configurable; most speed features off by default [D, lab reading 9 Dec] |
| MTPLX | Python on MLX, plus a native executor that records MLX's Metal launches and replays them [S `native/engine/engine.h:1-10`] | Python and Objective-C++ | removes framework overhead without rewriting the model |
| LiteRT-LM | a Python `HTTPServer` around a compiled model pack [S `util.py:55`] | inside the pack | fixed-size prefill signatures compiled ahead [S `interfaces.py:471-476`] |

**What this shows.** Three shapes recur. (1) A general framework with this model added (llama.cpp, oMLX, LiteRT-LM,
vLLM). (2) A single-model engine with hand-written kernels and a thin server (qwen4_fast, Aldrise, Perence, qwengine,
Yasakani). (3) A multi-model engine built from per-family kernels (Strata, Basalt, Maya, Magnitude, TensorFold, sushi).
The fastest single-stream figures we measured come from shape 2 (qwen4_fast). The best multi-caller scaling we
measured comes from shape 1 (llama.cpp). The widest feature sets are in shape 3. No engine we measured leads on all
three.

### 3.2 Language and build

Bytes by language are from the GitHub API on 11 Dec 2026 and count everything in the repository (tests, tools,
generated tables), so they overstate engine size. Lines of code have not been counted.

| Engine | Main languages by bytes | Build | Commits since 11 Nov | Contributors | Notes |
|---|---|---|---|---|---|
| llama.cpp | C++ (whole project) | CMake | not counted | not counted | |
| Strata | C++ 39.8 MB, Python 22.2 MB, CUDA 13.9 MB | CMake, C++20 | 4,948 | 388 | 907 open pull requests |
| qwen4_fast | CUDA 2.4 MB, Python 0.75 MB, C++ 0.22 MB, Metal 0.21 MB | one `nvcc` command; only outside dependency is cuBLAS [S, lab build 10 Dec] | 93 | 1 | repository created 6 Dec 2026 |
| Aldrise | CUDA 2.6 MB, C++ 0.25 MB, Python 0.16 MB | Makefile, nvcc, cuBLAS | 6 | 1 | repository created 8 Dec 2026 |
| Magnitude | Rust 58.6 MB, TypeScript 11.5 MB, CUDA 2.9 MB, C++ 2.8 MB, Metal 1.4 MB | Cargo and bun; packaged runs need no compiler [D] | 1,645 | 21 | |
| Perence | Rust 9.9 MB, CUDA 1.6 MB | Cargo; kernels by `nvcc -cubin` | 120 (all since 4 Dec) | 1 | |
| qwengine | CUDA 1.5 MB, C++ 1.4 MB | CMake presets | 67 (since 4 Dec) | 2 on the fork | |
| Basalt | C++ 16.8 MB, Python 5.0 MB, CUDA 5.0 MB | CMake | 3,487 | over 100 | |
| Basalt-Ada | as Basalt | CMake | not counted | 3 fork authors seen | 196 commits ahead of Basalt, 218 behind |
| Radiance Omni | C++ 44.7 MB, HIP 11.5 MB, CUDA 1.6 MB | CMake; kernels as plugins | 756 | 36 | |
| Yasakani | Python 7.3 MB, CUDA 3.5 MB, C++ 2.8 MB | CMake | 428 | 14 | |
| Maya | C++ 18.2 MB, CUDA 12.5 MB, Python 10.1 MB | CMake | 1,853 | 168 | |
| sushi | Zig 52.1 MB, Metal 0.45 MB | Zig build | 1,729 | 55 | |
| TensorFold | Zig 106 MB, TypeScript 16.7 MB, Metal 7.0 MB, CUDA 5.1 MB | Zig build | 10,645 | 218 | |
| oMLX | Python 27.5 MB, Swift 2.5 MB | setuptools | 580 | 443 | |
| MTPLX | Python 47.3 MB, Swift 7.2 MB, Objective-C++ 0.5 MB | Python package plus CMake | 1,626 | 53 | |

**What this shows.**

- **Kernels are CUDA or Metal everywhere.** The host language varies: C++ (most), Rust (Perence, Magnitude, uzu), Zig
  (sushi, TensorFold), Python (oMLX, MTPLX, and the server of Strata, Basalt, qwen4_fast, Aldrise).
- **Size does not track speed.** qwen4_fast is about 2.4 MB of CUDA from one contributor and writes the fastest
  single stream we measured on 24 GB cards. Aldrise is 2.6 MB from one contributor and reads fastest on the Spark.
- **The Python-server engines keep the engine a separate process** fed token ids. That makes the engine easy to
  replace and is why we could add a prefix cache to qwen4_fast by changing one engine file and one header.
- **Commit counts in the thousands a month** (Strata, TensorFold, Basalt) mean a version pin goes stale in days. Every
  measurement in this report names its version for that reason.

### 3.3 Algorithms

#### Prefill (reading the prompt)

| Engine | Chunk (tokens read per step) | Weights during prefill | Matrix product | GDN layers over a chunk |
|---|---|---|---|---|
| qwen4_fast, CUDA | 2,048 on 20 GB and more for windows to 262K, 1,024 to 524K, 512 above [S `csrc/engine_iq.cu:819`] | **each matrix decoded once per chunk to fp16** [S `:689-690`] | cuBLAS tensor-core GEMM [S `:693-704`] | chunked "WY" form, chunk 64 [S `:2037`] |
| qwen4_fast, Metal | 128 on 20 GB and more, else 64 [S `csrc/metal/engine_metal.mm:528-530`] | 3-bit codebook decoded inside the kernel loop [S `csrc/metal/kernels_iq.metal:319-330`] | hand Metal kernels | serial over tokens [S, lab reading 11 Dec] |
| Strata | `auto`: largest up to 8,192 that the expert cache can lend buffers for; its control app uses 4,096 [S `engine/src/program/generate.cpp:4218-4250`; D] | fused int8 tensor-core kernels decode in-kernel [S `engine/src/prefill/moe_fused_iq.cu:4-21`]; otherwise fp16 then cuBLAS [S `engine/src/prefill/gemm.cu:1297,1504`] | both | serial scan by default; chunked form is opt-in [S `engine/src/prefill/kernels.cu:1323-1338`] |
| llama.cpp | 512 default; 1,024 read 14 % faster on an RTX 4090 and did not load at 128K [M 10 Dec] | not yet read | its own backends | not yet read |
| Aldrise | 4,096 default, 32,768 maximum [S `src/q4_engine.cu:675`] | FP8 dense, 3.25 bpw experts decoded in-kernel [I: file layout], optional NVFP4 prefill copy [D] | cuBLAS and hand kernels | not yet read |
| Perence | 2,048 on discrete cards of 28 GiB and more [S `config_and_types.rs:1052-1077`] | stay NVFP4; **activations also quantised to 4 bits** at batch 16 and more [S `moe_and_layers.rs:1150-1152`] | cuBLASLt FP4 GEMM | chunk-64 kernels [S `moe_and_layers.rs:6220-6260`] |
| qwengine | 4,096 [S `types.h:128`] | experts decoded on the fly to BF16 [S `moe.h:190`] | hand tensor-core kernels | chunk 64 plus a recurrent tail [S `gdn.h:34-35`] |
| Basalt | not found for this model | FP4 products for reads of 1,024 tokens and more [D] | hand kernels | not yet read |
| Yasakani | up to 512 on CUDA [S `src/qwen4/engine_qwen4.hpp:1864-1869`] | computes on compressed codes [D] | hand kernels | not yet read |
| Maya | 512 when set to auto [S `src/qwen4moe/q4_main.cpp:522-533`] | GGUF bytes decoded in registers [D] | hand kernels | not yet read |
| sushi | 512 to 8,192, default 4,096 [S `src/settings_resolve.zig:66-79`] | wide prefill decodes a bank once to f16, then GEMM [S `src/exl3/trunk_gemm.zig:1-4`] | hand Metal kernels | exact sequential kernel in 12-token blocks [S `src/kernels/gdn_pipelined.metal:1-5`] |
| TensorFold | 16-row serving window; wider windows only with an opt-in Metal 4 path [S `native_admission.zig:32,78`, `native_host.zig:165-169`] | weight-only quantisation, activations BF16 or FP32 [S `quant.zig:1`] | hand Metal kernels | chunked parallel form, chunk 64 [S `zig/kernels/metal/qwen4/gdn_chunk_nax.metal:1`] |
| oMLX | 2,048 [S `omlx/scheduler.py:2106`] | MLX quantised matmul plus custom kernels [I: patch names] | MLX | pipelined exact recurrence [I: sushi's notice says it was ported from oMLX] |
| MTPLX | 2,048; 4,096 with 48 GB or more [S `mtplx/generation.py:2709-2711`, 3.0.0] | **Not decoded to memory.** Dense BF16/FP16 weights go to the accelerator as they are; 8-bit and 4-bit affine weights are dequantised in registers inside the accelerator kernel, tile by tile [S `mtplx/kernels/hc_prefill_nax.py:14-27`, 3.0.0; read for the hyper-connection kernel only] | its own Metal kernels calling Apple's `matmul2d` (the M5 GPU's Neural Accelerators) on 64x64, 128x64 and 32x64 tiles, with a non-accelerator fallback for M1 to M4; 14 kernel files carry the `nax` suffix, among them attention, MoE and 8-bit matmul [S `mtplx/kernels/*nax*.py`, 3.0.0; file names read, one file read] | a chunked parallel form on the accelerator exists [S file `mtplx/kernels/gdn_chunked_wy_nax.py`, 3.0.0; not read] |
| LiteRT-LM | fixed by the pack (for example 1,024) [S `interfaces.py:471-476`] | inside the pack | TensorRT-RTX | inside the pack |

Reading speed we measured, same weight file (Unsloth UD-IQ4_XS) on the same card, one caller, a 32K prompt
[M 9 to 10 Dec]:

| Card | qwen4_fast 0.3.1 | Strata 0.2.29 (KV int8) | llama.cpp b12973 (no drafter) | LiteRT-LM (a different pack) |
|---|---|---|---|---|
| RTX 3090 | 5,420 | 4,850 | 3,480 | 1,880 |
| RTX 4090 | 11,800 | not measured at 32K | 6,420 | 3,340 |

On the M5 Max the picture reverses: qwen4_fast's Metal build reads 650 to 960 tok/s [M 10 to 11 Dec] where sushi,
oMLX and TensorFold read 2,800 to 5,000 at 8K to 32K [M 9 to 10 Dec]. The weight files differ, so this is a comparison
of engines as shipped, not of kernels.

**What this shows.** Two things separate fast readers from slow ones in the source. (1) Whether quantised weights are
decoded once per chunk and handed to a tensor-core matrix product, or decoded inside the inner loop. qwen4_fast does
the first on CUDA and the second on Metal, and its own two builds sit at opposite ends of our reading table. (2)
Whether the 30 recurrent layers are processed in a chunked parallel form or token by token. qwen4_fast (CUDA),
Perence, qwengine and TensorFold use the chunked form; Strata keeps it opt-in; qwen4_fast (Metal) is serial. We have
not isolated either effect by experiment (section 7, X2 and X3).

#### Decode and speculation

| Engine | Drafters | How a draft is chosen | Verification | Exactness the makers state |
|---|---|---|---|---|
| qwen4_fast | **Drafts with DFlash2 and with copying; it does not use the model's MTP head** (a choice, not a gap: which drafter is better for this model has not been measured by us). Two guessers [S `csrc/engine_iq.cu`, about lines 2990-3072 at commit `9f4f8e7` of the fork behind qwen4_fast pull request #8 (section 1, "Our patches")]: (1) DFlash2, a 5-layer block drafter, used with a small tree (width at most 4; verify passes of 4, 6 or 8); (2) prompt-lookup copying from a hash index of every 4-gram in the conversation [S `:2954-2976` at v0.4.0], plus a suffix-automaton lookup and grafting of 6 to 11-gram suffix matches | on a lookup match it bets the text continues as before; the window starts at 8 and doubles on full acceptance to 16, 32, 64, 128 [S `:2976`] | up to 128 rows in one captured graph on 20 GB and more [S `:811`] | verification is exact: no difference from non-speculative output [S comment; D README]. A source comment claims 1,100 to 1,600 tok/s on code edits [D]. Ours: identical replies at temperature 0 between stock and patched builds [M 10 to 11 Dec], which tests our patch, not their claim |
| Strata | MTP, DFlash2, 3-gram and 6-gram suffix lookup [S `engine/include/strata/spec/suffix_drafter.hpp:3-22`] | lookup is taken only if its expected tokens per measured millisecond beat MTP's by 3 % [S `engine/src/spec/draft_policy.cpp:588-627`] | T rows in one captured graph [S `engine/include/strata/core/verify.hpp:3-8`] | greedy bit-identical [S comment]. Because timing picks the window, output repeats only with fixed cost tables [S `draft_policy.hpp:21-26`]. No sampled guarantee found |
| llama.cpp | MTP head, plus draft options | fixed depth; depth 2 beat 3, 4 and 6 on an RTX 4090 [M 10 Dec] | second context | not yet read |
| Aldrise | own 16-token drafter, DFlash2, suffix automaton | not yet read | block verification called "0-TV" [D README:7] | exact relative to its quantised target [D]. **But its shipped script caps routed experts** (`--moe-sam-ecap 32`) [S `scripts/serve_tp1.sh:80`], so the target may not be the unmodified model [I] |
| Perence | DFlash2, MTP (3 steps default), hashed lookup | adaptive depth [S `dflash2.rs:89`] | longest matching prefix; rejection sampling when sampling [S `spec_and_grammar.rs:2317-2320`] | "lossless" [D] |
| qwengine | MTP, tree MTP, DFlash2, lookup | an online cost model that learns latency and acceptance and probes other widths [S `speculation.h:3-50`] | longest argmax match; speculative sampling [S `head.h:183-194`] | GDN verify is "record and fold", bit-identical to sequential steps [S `gdn.h:23-27`] |
| Basalt | DFlash2 default, MTP, suffix lookup | online draft policy [S `draft_policy.hpp:8-17`] | as Strata [I: shared history] | greedy bitwise the same; not when batched with spilled experts [D] |
| Yasakani | DFlash2, n-gram lookup | not yet read | rejection sampling [S `engine_qwen4.cpp:3958`] | lossless under sampling [D] |
| Maya | MTP, lookup | not yet read | rejection sampling [S `q4_draft.h:7-25`] | greedy equals plain decoding [S comment] |
| sushi | MTP (to 8 drafts), prompt lookup; DFlash2 refused on its Metal engine [D] | adaptive depth from a measured cost table [D `docs/engine-mtp.md:264,301`] | one rule: argmax below temperature 0.01, position-keyed draws above [S `src/sampler.zig:23-25`] | each joined row bit-identical to solo [D] |
| TensorFold | MTP depth 4, DFlash2, copied drafts | fixed | every accepted draft equals the undrafted token [D `docs/run-guide.md:72-76`] | exact; MTP drafts only when one stream is active on Metal [S `native_host.zig:31-33`] |
| oMLX | MTP, DFlash2, context copy | not yet read | row-exact verify for this family [S `batch_generator.py:54-60`] | greedy equals drafter-off byte for byte [S comment] |
| MTPLX | DFlash2 chains or trees | `mtplx tune` measures each depth and saves the winner [D README:244-252] | rejection sampling with residual correction [D] | lossless at any temperature [D]; a lossy mode exists and is opt-in [S `mtplx/cli.py:1451-1472`] |

What the drafter is worth, measured [M 9 to 10 Dec, grid prose, one caller, 8K fill]:

| Engine, card | Drafter off | Drafter on | Gain |
|---|---|---|---|
| qwen4_fast 0.3.1, RTX 3090 | 176 | 276 | 57 % |
| qwen4_fast 0.3.1, RTX 4090 | 204 | 348 | 71 % |
| llama.cpp b12973, RTX 3090 (MTP depth 2) | 116 | 144 | 24 % |
| llama.cpp b12973, RTX 4090 | 137 | 178 | 30 % |
| llama.cpp b12973, DGX Spark | 62 | 80 | 29 % |
| TensorFold 1.4.2, M5 Max, 4-bit (copied drafts only) | 110 | 112 | none on prose |

**What this shows.** Every engine drafts and verifies; they differ in what proposes the draft and in who decides. The
largest measured gain is qwen4_fast's. Its parts are not unique to it: the DFlash2 drafter is the same one Strata,
Magnitude, Perence and others load, and prompt-lookup copying exists in most engines. What differs is how far they are
turned up: a 128-token verify pass spent on one conversation. That reads as a positioning choice for edit-heavy agent
work more than an invention [I]. **Why qwen4_fast is fast is an open question.** We have not measured how much of its
output comes from lookup, from the drafter, or from neither, and we have not shown that serving one conversation is
the cause (section 7, X12). Three engines (Strata, qwengine, Basalt)
choose among drafters by measured cost per token rather than by a fixed setting. Gains depend on the text: the grid's
prose is the hard case, code and copied text accept far more (Aldrise wrote 142 to 154 on prose and 268 on a code task
[M 11 Dec]). We have not measured acceptance on text that repeats its input.

#### Conversation memory (KV), attention and prefix reuse

Bytes of conversation memory per token, for the 10 attention layers:

| Engine | 16-bit | 8-bit | Mixed or 4-bit | Source |
|---|---|---|---|---|
| Strata | 20,480 | 10,560 (int8, fp8) | 8,160 (k8v4), 5,760 (q4_0) | [D `docs/QWEN4_35B.md:85-86`; S `generate.cpp:1291`] |
| qwen4_fast | 20,810 | 11,210 | 6,090 (int4) | [S, lab reading 11 Dec] |
| Yasakani | 21,120 | | 5,760 (rotated 4-bit) | [S `resource_plan.py:58-59`] |
| Aldrise | | 10,240 (FP8) | | [D README:98] |
| qwengine | 20,480 | 10,320 (K8V8) | 8,040 (K8V4) | [S `types.h:24-25`, times 10 layers: I] |
| Basalt | | 11,800 (int8) | 7,000 (nvfp4) | [D] |
| Perence | | about 10,000 (FP8) | 4-bit refused [S `kv_pool.rs:11-17`] | [I from a source comment: 786,432 tokens in about 7.6 GiB] |
| llama.cpp | 26.2 KiB of card memory per token, all included | about 14 KiB predicted | about 7.4 KiB predicted | [M 8 Dec, RTX 3090, derived from a window sweep; the 8-bit and 4-bit figures are [I]] |

| Engine | Where KV lives | Prefix reuse between turns | Survives a restart | Largest window we ran |
|---|---|---|---|---|
| Strata | pinned host RAM is authoritative; the card holds 4-cell pages behind a residency map with clock eviction, at least 20,480 cells [S `kv_stream.hpp:3-21`] | RAM checkpoints, a parked-conversation cache with an SSD tier, slot files [D `docs/DETAILS.md:855-940`] | yes [D] | 1M on an RTX 3090: 1,960 read, 88 write, next turn 2.0 s [M 10 Dec] |
| qwen4_fast | on the card | **none upstream**: every turn re-reads the conversation [S; M 9 Dec]. With the prefix-cache patch (qwen4_fast pull request #8; section 1, "Our patches"): next turn 0.2 to 0.5 s to 128K [M 10 Dec] | no | 1M on an RTX 3090 (int8, int4, fp8); 512K on an RTX 4090 [M 9 Dec] |
| llama.cpp | on the card or split | RAM prompt cache, 32 checkpoints a slot; **reuse after a mid-conversation edit is switched off for this model** because its position encoding cannot shift [S `src/llama-kv-cache.cpp:1249-1251`, `tools/server/server-context.cpp:1452-1461`] | slot files [S] | 128K at 16 bits and 256K at 8 or 4 bits on 24 GB; 1M on the Spark [M 9 to 10 Dec] |
| Aldrise | on the device | 8 prefix slots, 12 GiB cap [S `src/q4_engine.cu:496-506`] | **yes: `.asnap` files, written in the background, restored by mapping** [S `:1900-2123`] | 1M on the Spark: 6,600 read, 122 write, next turn 1.4 s [M 11 Dec] |
| sushi | unified memory | SSD tier on by default: content-addressed blocks, budget capped at 20 GiB; recurrent-state checkpoints every 8,192 tokens [D `docs/engine-prefix-cache.md`] | yes [D] | 1M on the M5 Max: 2,285 read, 92 write, next turn 3.3 s [M 10 Dec] |
| oMLX | unified memory | SSD tier "auto", half of free space; RAM tier off by default [S `omlx/settings.py:418-419`] | yes [D] | 1M on the M5 Max, but the next turn took 552 s [M 9 Dec]; its disk cache reached 115 GiB during that run [M 9 Dec] |
| TensorFold | unified memory, bf16 | RAM prompt cache, 16 GiB by default [D] | no for this model [S] | 1M loaded; fill measured to 565K [M 10 Dec] |
| MTPLX | unified memory | warm session bank and an SSD session cache [S `mtplx/cli.py`] | yes [D] | not measured |
| Perence | paged pool on the card | radix-tree prefix cache; `.q4state` snapshots; an SSD vault is defined but no use of it was found in the server [S `radix.rs:90`, `ssd_vault.rs:15-17`] | snapshots [S] | not measured |
| qwengine | 64-token pages on the card | pages shared by hash; pinned-host checkpoints [S `page_pool.h:3-14`] | not found | not measured |
| Basalt, Radiance Omni | host RAM authoritative with a resident map [S Basalt `kv_stream.cu:115-182`; D Radiance] | RAM checkpoints, optional disk [D] | optional [D] | not measured |
| Yasakani | on the card, rotated 4-bit | host-RAM conversation cache [D] | not found | not measured (its claim: 1M in 24 GB [D]) |
| Maya | on the card | restore points; conversations saved at quit [D] | yes [D] | not measured |
| Magnitude | per-store ledger | in-memory prefix cache valued by prefill saved [S `prefix_cache.rs:1-24`] | not found | context compaction at 90 % of the window [M 11 Dec, observed] |
| LiteRT-LM | inside the pack | one conversation; another caller wipes it [M 8 Dec] | no | 262K [M 9 Dec] |

**What this shows.**

- **The sparse attention is the model's, not an engine trick.** Every engine read implements the indexer and reads a
  fixed budget of earlier tokens. That is why writing speed falls slowly with context in all of them, and why 1M
  windows are possible at all.
- **A prefix cache for this model needs checkpoints of the recurrent state**, because the 30 GDN layers cannot be
  rewound. The engines that reuse a prefix all snapshot that state at intervals: sushi every 8,192 tokens, llama.cpp
  32 per slot, our qwen4_fast change at chunk boundaries (73 MiB each). qwen4_fast upstream has no checkpoint and so
  no reuse.
- **Next-turn time is the figure that decides agent work**, and it is where engines differ by three orders of
  magnitude: 0.07 s (Aldrise at 8K) to 1,039 s (stock qwen4_fast at 1M) [M].
- **Low-precision KV buys window, not speed.** On the Spark, where memory is not short, 8-bit cost llama.cpp 5 % of
  writing speed and 4-bit 13 % [M 9 Dec]. What it costs in answer quality is not measured by anyone in this report.

#### Mixture-of-experts handling and the PLE table

| Engine | Experts that do not fit on the device | Hot-expert logic | PLE table (about 11 GB) |
|---|---|---|---|
| Strata | all experts in pinned RAM; ranked ones on the card; **the CPU computes misses** [S `engine/include/strata/core/expert_cache.hpp:3-22`]; a file tier with router-predicted prefetch on Linux [D] | adaptive swaps; prefill borrows the top cache slots and refills them [S `generate.cpp:1031-1032`] | never resident: unbuffered 4 KiB SSD reads with a row cache [S `engine/include/strata/ngram/ple_reader.hpp:3-16`] |
| qwen4_fast | hot experts on the card, cold ones computed by AVX2 code on the CPU (8 and 12 GB tiers) [D README; S `csrc/cpu_moe_iq.hpp` exists] | an adaptive cache that reports hits and swaps [S `csrc/engine_iq.cu:1879-1880`] | host RAM on CUDA; SSD reads with an LRU on Metal [S `csrc/metal/nvme_store.hpp:2-4`] |
| llama.cpp | whole expert layers on the CPU (`--n-cpu-moe`) [S `common/arg.cpp:2741-2763`] | an optional device cache of recently used host experts (`--moe-cache-mib`, default off) [S `src/llama-moe-cache.h:44-51`] | host lookup, rows gathered per token [S `src/models/qwen4exp.cpp:1404-1406,1549`] |
| Magnitude | three tiers: device, host, file [S `inference/engine/executor/src/experts/mod.rs:1-28`] | placement ranked by expected uses; prefetch from an interest ledger fed by router hints [S `experts/reuse.rs:1-27`, `experts/interest.rs:1-23`] | host table or a streamed row cache [S `streamed_table.rs:1-28`] |
| Maya | card, pinned RAM and drive tiers in a measured hot order [S `src/qwen4moe/q4_dev_tiers.h:5-24`] | a per-machine profile | gathered on the host; never uploaded [D] |
| Basalt | experts that do not fit stay in RAM [D] | heat-driven swaps into the card [S `src/core/expert_tier.cpp`] | read from SSD with a row cache [S `ple_reader.cpp:43,106`] |
| sushi | streamed through a per-layer LRU under a memory budget; positioned reads coalesced to 64 MiB [S `src/expert_io.zig:261-262,489`] | prefetch workers [S `src/expert_stream/prefetch.zig:25,27`] | never resident: uncached reads and a row cache [S `src/engram_store.zig:2`] |
| oMLX | optional offload: a resident fraction in LRU slots, the rest read from the original file [S `omlx/patches/moe_expert_offload.py:1-10`] | LRU | mapped automatically when the file exceeds 70 % of RAM [S] |
| MTPLX | not found | not found | read-only mapping with residency checks and parallel cold reads [S `native/engine/ple_ssd.h:4-20`] |
| Aldrise, Perence, qwengine, Yasakani | **everything resident** [S Aldrise `src/q4_weight_loader.cpp:1188-1201`; I for the others: no spill path found] | Perence has hot-expert reordering with no caller found [S `expert_layout.rs:1`] | Aldrise copies it to the GPU; Perence and qwengine map it; Yasakani keeps it in host RAM [S, files as cited in section 2] |
| TensorFold | SSD experts exist for another model only [D] | not for this model | mapped table with page advice [S `ple_rows.zig:1`] |

What we measured of the naive approach [M 9 Dec, llama.cpp b12973, whole expert layers on the CPU, MTP drafter, 8K fill]:

| Card | 0 of 41 layers in RAM | 8 of 41 | 20 of 41 | 41 of 41 |
|---|---|---|---|---|
| RTX 3090: read / write tok/s | 3,470 / 144 | 1,225 / 79 | 596 / 51 | 275 / 31 |
| RTX 4090: read / write tok/s | 6,760 / 178 | 2,370 / 125 | 169 / 68 | not summarised |

**What this shows.** Moving whole layers of experts off the card halves writing speed and cuts reading by three to
forty times. The engines built for small cards do not move layers: they rank individual experts by how often the
router picks them, keep the hot ones on the device, and compute or stream the cold ones. Their makers claim far better
results than the table above (for example qwen4_fast's 154 tok/s on an 8 GB card [D]). **We have measured none of the
ranked-expert engines on a small card**, and no lab machine has less than 24 GB.

#### Weight encodings

| Family | Bits a weight | Who reads it | Notes |
|---|---|---|---|
| Unsloth GGUF (UD-IQ4_XS and others) | about 4.3 for IQ4_XS [I: 29.8 GiB file] | llama.cpp, Strata, qwen4_fast (repacked without loss [D]), Maya, Basalt-Ada (converted), Magnitude (some) | the one file several engines share: our like-for-like comparisons use it |
| GSQ-RCO GGUF (IQ2, IQ3) | 2 to 3 | Strata, Maya, Magnitude, qwen4_fast | calibrated low-bit files from another publisher [D] |
| NVFP4 (published safetensors, or each maker's pack) | 4, with FP4 tensor-core products on Blackwell | qwengine, Perence, Basalt, Aldrise (as a prefill copy), Magnitude, qwen4_fast's Blackwell track | allows 4-bit activations too, which changes results [S Perence; D Strata PR] |
| Maker's own low-bit packs | 3.25 (Aldrise QTIP), 2.25 to 4 (sushi STQ), Strata packs (4.85 for "Balanced"), Yasakani `.yskn`, Radiance trellis codes | that engine only | cannot be compared like for like with anything |
| MLX affine 4-bit and 8-bit | 4, 8 | oMLX, TensorFold, (MTPLX has its own packs) | the shared file on Apple silicon |
| LiteRT pack | not read | LiteRT-LM | |

### 3.4 Driving goals

| Engine | The goal its design serves | What it gave up for it | Evidence of the goal |
|---|---|---|---|
| qwen4_fast | fastest output for one conversation | it serves one conversation and had no prefix cache until patched. Whether the speed requires either is not established | 343 to 352 tok/s on an RTX 4090, 276 to 296 on an RTX 3090, prose [M 9 to 10 Dec]; makers' headline 564 to 780 "average" on those cards [D] |
| Strata | cover every card and every window size | simplicity: its recommended setup differs per card and has hundreds of switches | 1M on 24 GB [M]; community receipts from 6 GB laptops to the Spark [D] |
| llama.cpp | generality | single-stream speed on this model | best multi-caller scaling we measured: 188 / 276 / 398 / 529 tok/s at 1 / 2 / 4 / 8 callers on an RTX 4090 [M 9 to 10 Dec] |
| Aldrise | reading and serving speed on one machine class | portability (two CUDA targets); possibly the unmodified model (expert caps) [I] | 8,000 tok/s reading flat to 138K on the Spark [M 11 Dec] |
| Magnitude | adapt to whatever machine and memory pressure it finds | not yet clear | kernel search at first load, memory ledger, three expert tiers [S]. Its "low-resource" position is our reading of its design, not a tested claim |
| Perence | many callers on Blackwell | older cards; 4-bit KV | 64 slots [S]. On the Spark: 613 tok/s total writing at 32 callers with short prompts, 0 wrong of 32, against the makers' 520 [D]; one stream 66 to 73 against the makers' 99 to 103 [D] [M 11 Dec, first start]. An issue reporting garbled answers under concurrency was closed on 9 Dec [D] |
| Yasakani | the largest window in 24 GB | concurrency (one request at a time) | 5,760 bytes a token [S]; 1M in 23.05 GiB [D] |
| Maya | the same answer on every vendor's hardware | not yet clear | "canonical" arithmetic [D]; a specification kept against llama.cpp [S] |
| sushi | Macs down to 16 GB | DFlash2 on its Metal engine | a 2.25-bit pack streamed from SSD for 16 GB Macs [D]; best multi-caller totals we measured on the M5 Max [M 10 Dec] |
| TensorFold | one code base for every backend | KV precision options and disk persistence for this model | lowest next-turn time on the Mac, 0.12 to 0.2 s [M 10 Dec] |
| oMLX | a configurable MLX server | speed by default: drafting and KV compression are off unless set per model [D] | reaches 1M; next turn at 1M was a full re-read [M 9 Dec] |
| MTPLX | fastest single stream on a Mac | callers (serial by default) | 208 tok/s cool and empty [M 10 Dec]; 123 in agent work [M 10 to 11 Dec] |
| LiteRT-LM | a portable compiled pack | callers and prefix reuse, by design [S] | writing barely falls with context: 153 to 135 tok/s from 8K to 128K on an RTX 4090 [M 9 Dec] |

**What this shows.** The goals appear to conflict in pairs. Verification rows can carry drafts for one caller or
tokens for several: Strata does not draft with several callers [D] and TensorFold drafts only when one stream is
active [S]. Whether that trade is forced is open: a verify window divided per caller (deep for a caller who is
copying, shallow otherwise) is what Strata's unmerged pull request 9141 appears to attempt [D; I]. The largest window wants 4-bit KV; the highest-fidelity answer wants 16-bit. Reading
speed wants big chunks; other callers want the GPU back between chunks. A design that "takes the best of each" has to
decide these per request, not at build time. Section 7 is organised around that.

### 3.5 Concurrency

Totals in tok/s across N different 8K-token conversations at once, grid prose, 600-token replies, wall time including
each caller's wait [M, dates as shown]. Makers' figures are in the last column and are **not comparable**: their
conditions differ or are not stated.

| Engine, hardware, weights | 1 | 2 | 4 | 8 | 16 | 32 | Model, from source | Makers' figure [D] |
|---|---|---|---|---|---|---|---|---|
| llama.cpp b12973, RTX 4090, UD-IQ4_XS, MTP [9 to 10 Dec] | 188 | 276 | 398 | 529 | | | slots, continuous batching | |
| llama.cpp b12973, RTX 3090, UD-IQ4_XS, no drafter [9 Dec] | 114 | 184 | 262 | 350 | | | | |
| llama.cpp b12973, DGX Spark, UD-IQ4_XS, MTP [9 Dec] | 84 | 128 | 168 | 217 | | | | |
| Strata 0.2.29, RTX 3090, UD-IQ4_XS, no drafter; best cell across its three KV settings [9 to 11 Dec]. In the int8 series alone: 347 at 8, 319 at 16, 298 at 32 | 188 | 261 | 370 | 368 | 319 | 298 | the release is capped at a window of 8 rows a step; more callers are served in groups | 618 -> 2,309 at 32 callers on an RTX 5090 with a 64-row build and 95-token replies (open pull request 9141) |
| `strata-q4-lite` 0.1.77, RTX 4090, Balanced pack, MTP [10 Dec] | 114 | 79 | 43 | 16 | | | behaved as one conversation | 185 single stream on this card |
| qwen4_fast 0.3.1, RTX 4090 [9 Dec] | 246 | 245 | 240 | 242 | | | queues | |
| LiteRT-LM, RTX 4090 [9 Dec] | 102 | 102 | 103 | | | | queues, and wipes the other caller's cache | |
| Aldrise 5.9.2, DGX Spark, 3.25 bpw [11 Dec] | 141 | 143 | 190 | 241 | | | continuous batching to 64 | 562 at 8 callers |
| sushi 1.9.3, M5 Max, STQ 4 bpw [10 Dec] | 154 | 192 | 251 | 296 | | | joined rows | |
| oMLX 0.8.5, M5 Max, 4-bit [10 Dec] | 155 | 180 | 190 | 226 | | | continuous batching | |
| TensorFold 1.4.2, M5 Max, 4-bit [10 Dec] | 107 | 137 | 186 | 241 | | | shared windows | |
| Perence `0a29cc6`, DGX Spark, NVFP4, DFlash2 [11 Dec]. **Not the grid**: the test client's own prompts, temperature 0, thinking off | 66 to 73 | | | | | 613 with short prompts; 166 with 4K prompts and 256-token replies | paged pool to 64 | 99 to 103 single stream, 520 at 32 callers |

**What this shows.**

- **llama.cpp scales best of what we measured**: 2.8 times from 1 to 8 callers on the RTX 4090. Strata on the RTX 3090
  reaches 2.0 times at 4 callers and then falls. Aldrise reaches 1.7 times at 8.
- **Strata's released build is flat from 4 callers and falls past 8** (347 at 8, 319 at 16, 298 at 32 [M 11 Dec]): the
  release is capped at a window of 8. That matches its source: 8 verification rows a step in the
  released CUDA build, with more slots served in pipelined groups. The pull request that claims 2,309 tok/s uses a
  64-row build, batch-aware drafting and shorter replies. We have not built or run it.
- **Two engines that support many callers on paper fell with callers in our runs**: `strata-q4-lite` on its own pack,
  and Aldrise at long fills (4 callers failed at a 127K fill, 8 at 64K) [M]. Both need a second look at our settings
  before they are held against the engines.
- **Per-caller windows differ.** llama.cpp divides its window or shares a pool; Strata, TensorFold and sushi give each
  caller the whole window and pay in memory. Strata held two callers at 1M each on an RTX 3090 (42 to 46 tok/s each,
  next turn 4.8 s) [M 9 to 10 Dec].

## 4. Near-duplicates: which engines are almost the same thing

| Group | Members | Evidence | Could they merge? |
|---|---|---|---|
| **The Strata line** | Strata, Basalt, Basalt-Ada, Maya | Basalt's first commit exists in Strata's history with the same hash [S, GitHub API]; Basalt's docs say it "started as a fork of Strata" [D `docs/about.md`]; Basalt-Ada is a GitHub fork of Basalt, 196 commits ahead and 218 behind [S API]; Maya's README says "Started from Strata" [D]. Shared designs: a 3-gram and long-gram suffix drafter, an online draft policy file, host-authoritative KV with clock eviction, an adaptive expert cache, an SSD PLE reader with a row cache [S, files cited in section 3] | Basalt-Ada into Basalt: its delta is an sm_89 code path and a converter [S compare]. Basalt back into Strata is harder: Basalt's reading path is built on FP4 products and its own pack. Maya has diverged furthest (four vendors, canonical arithmetic) |
| **The NVFP4 single-model engines** | qwengine, Perence, Aldrise, Basalt's FP4 path, qwen4_fast's Blackwell track | all compute on NVFP4 weights; qwengine and Aldrise both read the same published NVFP4 file and name the same DFlash2 drafter [D]; qwengine's notice lists four earlier engines it derives from [D NOTICE]; Aldrise's engine file says it was forked from an engine for the previous model [S `src/q4_engine.cu:2-4`]. Perence shows no code lineage, but its lookup drafter has the same 3-gram and 6-gram shape as Strata's [S; similarity only: I] | qwengine and Perence overlap most: paged KV pools shared by hash or radix tree, slots, chunk-64 GDN, the same weights. They differ in language (C++ against Rust) and in 4-bit activations (Perence only) |
| **The MLX kernel exchange** | sushi, oMLX, MTPLX | sushi is a detached fork of an MLX server and ports kernels from oMLX and MTPLX [S sushi `NOTICE:150-273`]; MTPLX vendors oMLX's attention kernel [S MTPLX `NOTICE`]; oMLX credits MTPLX's verify kernels [D oMLX README:503-515]. The same GDN kernel (12-token pipelined blocks) appears in sushi and oMLX [S] | they already share kernels by copying. They differ in the layer above: Zig with a static memory plan (sushi), Python on MLX (oMLX), Python plus a replay executor (MTPLX). A shared kernel library would remove the copying |
| **Two Zig and Metal engines** | sushi, TensorFold | same language and backend, but **no shared pack format and almost no shared code**: one tree policy ported [S sushi `NOTICE:36-39`]. They chose differently on GDN (sequential blocks against chunked parallel form) and on KV (4 precisions against bf16 only) | not near-duplicates despite appearances. A direct comparison of their GDN kernels on the same weights would be informative |
| **qwen4_fast and Strata** | | no shared code found [S Strata search]. They read the same GGUF files, qwen4_fast benchmarks itself against Strata [D README], and both capture CUDA graphs for a window of verification rows. qwen4_fast's suffix automaton is adapted from another project [S `csrc/metal/sam_lookup.hpp:4`] | competitors with the same inputs: the cleanest pair for like-for-like experiments |
| **Ports** | Yasakani and its Linux and Mac ports | found by search only [D] | not read |

**What this shows.** The field is smaller than its list. Four roots account for most of it: the Strata line, the NVFP4
single-model engines, the MLX kernel pool, and llama.cpp (which Strata, Basalt, Maya, Radiance and Magnitude's
converter all vendor or build on for file formats [S notices]). qwen4_fast, TensorFold, Magnitude and Aldrise are the
ones with the least borrowed structure.

## 5. Disproportionate innovation

Ideas that do more than their size suggests. "Effect" is tagged as measured by us or claimed.

| # | Idea | Who has it | Effect | What it costs |
|---|---|---|---|---|
| 1 | **Decode each weight matrix once per chunk, then one tensor-core GEMM** | qwen4_fast CUDA [S]; Strata as a fallback path; sushi for wide prefill | qwen4_fast reads 1.6 times llama.cpp on an RTX 3090 and 1.8 times on an RTX 4090, same file [M 9 to 10 Dec]. Cause not isolated | a 48 MiB workspace [S `csrc/engine_iq.cu:468`]; a different numeric path for chunks over 64 tokens, so a resumed read must be aligned to chunk boundaries to stay identical [M 10 Dec: our first patch differed on 5 of 6 turns until aligned] |
| 2 | **Authoritative KV in pinned host RAM, pages on the card resolved inside the captured graph** | Strata [S]; Basalt, Radiance Omni | 1M window on a 24 GB card at 88 tok/s writing with a 2.0 s next turn [M 10 Dec, RTX 3090] | about 10.5 GB of pinned RAM per million tokens at int8 [I from bytes per token]; under WSL only about 1 GB can be pinned, so it is off there [D] |
| 3 | **Choosing the drafter by measured tokens per millisecond, while running** | Strata [S], qwengine [S], Basalt [S]; MTPLX and Magnitude tune once and save | not measured by us | output depends on timing unless cost tables are fixed [S Strata], which complicates reproducible tests |
| 4 | **Prefix snapshots on NVMe that survive a restart** | Aldrise [S]; sushi, oMLX, MTPLX, Maya in other forms | next turn 0.07 s at 8K and 1.4 s at 1M on the Spark [M 11 Dec]. Reuse across restarts: observed [M 11 Dec] | disk that grows without a cap unless bounded: oMLX's reached 115 GiB in one run [M 9 Dec] |
| 5 | **A checkpoint of the recurrent state as the unit of prefix reuse** | sushi (8,192-token grid) [D], llama.cpp (32 per slot) [S], the prefix-cache patch for qwen4_fast, pull request #8 (73 MiB per checkpoint) [M] | on qwen4_fast: next turn of a 47K conversation 8.4 s -> 0.5 s with byte-identical replies; two conversations can alternate [M 11 Dec, RTX 3090] | 73 MiB per checkpoint; 5 to 6 GiB of host RAM per parked conversation at our sizes [I] |
| 6 | **A time-boxed kernel search at first load, cached on disk** | Magnitude [S `kernel_cache.rs:1-28`; D 60 s]; Maya (a calibration file invalidated by hardware or driver change) [S]; MTPLX (`tune`) [D] | not measured by us (Magnitude: one request, 142 tok/s on code, Spark [M 11 Dec]) | a slower first start; results that differ by machine |
| 7 | **Ranked single experts across device, host and file tiers, with prefetch from the router** | Magnitude [S], Strata [S/D], Maya [S], Basalt [S], sushi [S] | claimed to run 8 to 16 GB devices at usable speed [D]. Not measured by us. The naive alternative is measured and poor (section 3.3) | CPU work for misses; host RAM for the full expert set (about 23 GiB in qwen4_fast's 8 GB tier [D]) |
| 8 | **Splitting the GPU between reading and writing (CUDA green contexts)** | Strata pull request 9141 [D], Perence [S file exists] | claimed: longest freeze of active streams 168 ms -> 74 ms while another caller's 16K prompt is read, RTX 5090 [D] | CUDA 13; fewer GPU cores for reading |
| 9 | **4-bit activations as well as weights for reading (FP4 products)** | Perence [S], Basalt [S/D], qwen4_fast Blackwell track [D], Strata pull request 9141 "tier 2" [D] | claimed: 33 to 65 % faster reading on an RTX 5090 [D] | Blackwell only; results are no longer bit-identical; one tool-call failure traced to clipped attention weights and later fixed [D] |
| 10 | **Conversation memory and experts trading card memory at run time** | `strata-q4-lite` [S `engine/src/q4lite/q4_elastic.hpp:3-13`]; Strata pull request 9141 [D] | claimed: 8 callers at 128K keep all experts on a 32 GB card, 3.05 times decode speed [D] | not measured by us; our one series on `strata-q4-lite` fell with callers |
| 11 | **A static memory bill before load** | sushi [D], Magnitude (ledger) [S/D] | sushi passed every one of 131 grid cells, including 1M [M 10 Dec] | windows are fixed at load |
| 12 | **Replaying the framework's own GPU launches** | MTPLX [S] | 208 tok/s cool and empty on the M5 Max against 149 to 164 for sushi and oMLX at an 8K fill [M 10 Dec; different packs and prompt sizes] | its first rounds per request fall back to an older path [M]; in agent work it wrote 123 [M] |
| 13 | **Bit-identical joined rows** (a caller's tokens do not depend on who else is being served) | sushi [D], TensorFold [S], oMLX [S comment] | not verified by us | none known |
| 14 | **An encrypted, erasable RAM cache for prefixes** | Perence [S `ephemeral_blind_cache.rs` exists] | not read | not read. Of interest where conversations hold personal data |

**The most leverage for the least code**, on present evidence: items 1 and 5 together. One engine file and one header
turned the fastest single-stream engine we measured from the worst at agent work into one that ran it at 387 tok/s
[M 10 to 11 Dec, RTX 4090].

## 6. Best for which use case

Use cases are our own (three questions: how much is read before writing; does the work return to the same
conversation; how many run at once). "Leads" means among engines we measured on that class. Speed only: no quality.

### RTX 3090 and RTX 4090, 24 GB

| Use case | Decided by | Leads, measured by us | Claimed and not yet tested here |
|---|---|---|---|
| One answer to a short or medium prompt (to about 30K) | writing, then reading speed | **qwen4_fast**: 343 to 352 tok/s writing, 11,700 reading on the 4090; 276 to 296 and 5,400 on the 3090 [M 9 to 10 Dec] | Strata's Balanced pack with DFlash2: 224 on a 4090 [D]; qwengine: 199 to 541 on a 48 GB Ampere card depending on the text [D] |
| One answer over a very large input (250K to 1M) | whether the window fits, then reading speed | **qwen4_fast** (1M on the 3090 at 2,440 tok/s with 4-bit KV; 512K on the 4090 at 7,570) and **Strata** (1M on the 3090 at 1,960 to 2,100) [M 9 to 10 Dec] | Yasakani: 1M in 23.05 GiB [D] |
| A long working session on one conversation | next-turn time | **qwen4_fast with the prefix-cache patch (pull request #8)**: 0.2 to 0.5 s to 128K, 2.5 to 3.3 s at 1M (3090) [M 10 Dec]; 387 tok/s in agent work (4090) [M]. Without the change: **llama.cpp** with 4-bit KV (256K, 0.2 to 0.4 s) and **Strata** (to 1M, 0.3 to 2.0 s) [M] | |
| Many short jobs at once | total tok/s | **llama.cpp**: 529 at 8 callers on the 4090. On the 3090, Strata (370 at 4) and llama.cpp (350 at 8) are level [M 9 to 11 Dec] | Strata pull request 9141: 2,309 at 32 on an RTX 5090 [D] |
| Several jobs, each with a long context | how the window is given out | **Strata**: two callers at 1M each on the 3090 [M 10 Dec]. Otherwise not settled | Perence: 64 slots of 64K to 128K [S], on Blackwell only |
| Output that mostly repeats its input | draft acceptance | not measured | qwen4_fast's suffix lookup [D]; Strata's suffix drafter [S] |
| A card with 12 GB or less | whether it runs | not measured: no such card. llama.cpp with layers in RAM is the measured floor | qwen4_fast 8 and 12 GB tiers [D]; Strata on 6 to 16 GB [D]; Magnitude; Maya |

### RTX 5090 laptop, 24 GB (under WSL)

| Use case | Leads, measured by us | Not yet |
|---|---|---|
| One answer, short to very large | **qwen4_fast**: 257 to 269 tok/s writing, 6,100 to 6,700 reading, 1M window [M 9 Dec] | Strata did not start (our setup, not diagnosed); Basalt, Perence, Radiance Omni not run |
| Long session; many callers | **llama.cpp**: next turn 0.3 to 0.5 s; 360 tok/s at 8 callers [M 9 Dec] | qwen4_fast with the prefix cache not run on this machine |

Part of this machine's sweep ran power-capped. Treat its figures as provisional.

### DGX Spark, 128 GB

| Use case | Leads, measured by us | Claimed and not yet tested here |
|---|---|---|
| One answer, any input size to 1M | **Aldrise**: 7,070 to 8,160 tok/s reading to 128K, 6,600 at 1M; 139 to 152 writing on prose [M 11 Dec]. Different weights from llama.cpp (2,260 reading, 62 to 80 writing) | Magnitude: 2,893 reading at 8.6K, 142 writing on a code task [M 11 Dec, one request each: not a ranking] |
| Long session | **Aldrise**: next turn 0.07 to 0.21 s to 128K, 1.4 s at 1M, snapshots reused after a restart [M 11 Dec] | |
| Many short jobs | At 8 callers with 8K conversations: **Aldrise** 241 and **llama.cpp** 217 [M], close, on different weights. At 32 callers with short prompts: **Perence** 613 [M 11 Dec, a different test: not comparable with the 8-caller row] | Aldrise 562 at 8 [D]; vLLM and SGLang with the FP8 file not run |
| Several long contexts at once | not settled: Aldrise failed at 4 callers with 127K each [M 11 Dec]. Perence answered 8 callers with 32K prompts over 3 rounds, 0 wrong of 24, but the prompts were read one after another and replies were 3 to 12 tokens: a weak test [M 11 Dec] | |

### M5 Max, 128 GB

| Use case | Leads, measured by us | Notes |
|---|---|---|
| One answer to a short prompt | **MTPLX**: 208 tok/s cool and empty. sushi and oMLX: 149 to 164 cool at an 8K fill, 108 to 120 sustained [M 9 to 10 Dec] | different packs and prompt sizes; not one ranking |
| One answer over a large input | **sushi**: 2,285 tok/s reading at 1M, and the only Mac engine with a short next turn there (3.3 s) [M 10 Dec] | oMLX reaches 1M with a 552 s next turn |
| Long session | **TensorFold 1.4.2**: next turn 0.12 to 0.2 s, 105 to 111 tok/s sustained on the 4-bit file [M 10 Dec] | the only Mac engine measured in agent work is MTPLX: 123 writing, 97 whole request [M 10 to 11 Dec] |
| Many short jobs | **sushi**: 296 at 8 callers; TensorFold 241; oMLX 226 [M 10 Dec] | |
| A Mac with 16 GB | not measured | sushi's 2.25-bit pack [D]; qwen4_fast Metal 16 GB tier [D] |

Sustained speed on this machine is 71 % (sushi), 73 % (oMLX) and 86 % (TensorFold) of its cool speed [M 10 Dec].

## 7. The graft: a candidate design

**The claim to test:** one engine can lead on single-stream writing, reading, next-turn time, multi-caller totals and
window size at once, because the engines that lead on each do so with ideas that do not exclude one another. Where
they do exclude one another, the choice is made per request at run time.

### 7.1 Design decisions

| # | Decision | Taken from | Evidence it works | Conflicts with | Open question |
|---|---|---|---|---|---|
| D1 | Read existing public weight files byte for byte (GGUF first, published NVFP4 second). No private pack as the default | llama.cpp, Maya, qwen4_fast (lossless repack) | like-for-like comparisons exist only where engines share a file | D10: FP4 reading needs NVFP4; low-RAM tiers want lower bits | does a flat mapped image as a cache (Perence `.q4bin`) cut load time enough to be worth a second copy on disk? Not measured |
| D2 | Prefill: decode each matrix once per chunk to fp16 and call a tensor-core GEMM; fused in-kernel int8 path where memory is short | qwen4_fast CUDA; Strata | 1.6 to 1.8 times llama.cpp reading on the same file [M] | D12: exact resume needs chunk-aligned checkpoints | which of chunk size, decode-once and GDN form carries the gain? (X2) |
| D3 | Chunk size chosen from free memory at each request, large when alone, small when others are writing | Strata `--prefill auto`; qwen4_fast tiers; Strata's yield option | 1,024 against 512 read 14 % faster in llama.cpp [M]; freeze figures [D] | D8: a big chunk freezes other callers | makers report that an 8,192 chunk changed a long answer [D]: is chunk size output-neutral in each kernel? (X3) |
| D4 | GDN layers in chunked parallel form (chunk 64) for reading; record-and-fold for verification | qwen4_fast CUDA, Perence, qwengine, TensorFold | all four fast readers on CUDA use it [S]; qwen4_fast's serial Metal build is the slow one [M] | exactness against the sequential form | is it bit-identical to the serial scan? Strata keeps it opt-in; qwengine claims its verify form is [S] (X3) |
| D5 | Speculation: block drafter (DFlash2), prompt-lookup copying with a window that doubles on acceptance, suffix automaton, and the MTP head where it pays, all behind one exact acceptance rule | qwen4_fast (DFlash2 and lookup, no MTP); Strata and llama.cpp (MTP); sushi's single rule | 57 to 71 % over no drafter on prose [M] | D8: verification rows are also caller rows | which guesser produces the accepted tokens in agent work? (X12). No engine's exactness claim has been verified by us beyond temperature 0 on one engine (X5) |
| D6 | The drafter and its depth chosen by measured tokens per millisecond, with a fixed-table mode for tests | Strata `DraftPolicy`, qwengine controller | not measured by us | reproducibility | does an online policy beat the best fixed setting on agent work? (X6) |
| D7 | KV: sparse attention as the model defines; int8 or fp8 default; 4-bit and mixed as options; authoritative copy in pinned host RAM with pages on the card | Strata; Yasakani's rotated 4-bit as the option | 1M on 24 GB at 88 tok/s [M]; 5 % and 13 % writing cost for 8 and 4 bits [M, Spark] | quality: unmeasured at every precision | what does each precision cost in answer quality? (X1) |
| D8 | Concurrency: a paged KV pool with pages shared by content hash; continuous batched decode; one window of rows shared between callers and drafts; a fast path when one caller is active | llama.cpp (scaling), qwengine and Perence (paged pools), Strata (row window), Perence (one-caller fast path) | llama.cpp 2.8 times at 8 callers [M]; qwengine and Perence unmeasured | D5: drafts and callers compete for rows | can one verify window be divided per caller, deep for a caller who is copying and shallow otherwise? Strata stops drafting at 2 callers [D]; its pull request 9141 (64-row window, batch-aware drafting) appears to attempt the division [D; I] (X7, X12) |
| D9 | Keep writers responsive while another caller's prompt is read: split the GPU, or yield between sub-chunks | Strata pull request 9141, Perence | claimed only [D] | D3 | does a green-context split help on 24 GB cards, or only on the 5090 it was measured on? (X8) |
| D10 | An opt-in "fast read" tier (4-bit activations, FP4 products) that is never the default and is labelled as changing results | Perence, Basalt, Strata pull request 9141 | claimed 33 to 65 % [D] | D1; exactness | Blackwell only. Is the quality cost visible in a benchmark? (X1) |
| D11 | Experts: every expert ranked by router use; hot ones on the device, the rest in pinned RAM computed by the CPU or streamed from file with router-predicted prefetch. PLE never resident: uncached reads plus a row cache | Strata, Magnitude, Maya, sushi | the naive form is measured and poor [M]; the ranked form is claimed [D] | none on 24 GB with a 4-bit file, where everything fits | **no measurement of ours supports this yet** (X9) |
| D12 | Prefix reuse: checkpoints of the recurrent state on a token grid aligned to prefill chunks; a radix or hash index over token prefixes; parked conversations keep KV in host RAM; an NVMe tier with a size cap | sushi (grid), Perence and qwengine (index), the two qwen4_fast prefix-cache patches (pull request #8: aligned checkpoints; its follow-up: KV kept in host RAM), Aldrise (`.asnap`) | 8.4 s -> 0.5 s with identical replies [M]; 0.07 s next turn on Aldrise [M] | memory: 73 MiB a checkpoint; disk growth | what grid spacing? What happens on a mid-conversation edit, which llama.cpp cannot reuse for this model [S]? (X4) |
| D13 | Memory: a static bill at load (weights, KV pool, drafter, workspaces), then elastic trading between expert slots and KV pages at run time | sushi and Magnitude (bill, ledger), `strata-q4-lite` (trading) | sushi 131 of 131 cells passed [M]; trading unmeasured | simplicity | does trading cause the multi-caller collapse we saw on `strata-q4-lite`, or was that our settings? (X7) |
| D14 | Self-tuning: a time-boxed kernel and chunk search at first start, cached by hardware and driver identity | Magnitude, Maya | not measured by us | reproducibility across machines | how much does it find over fixed defaults? (X6) |
| D15 | Shape: one engine process fed token ids over a small protocol, with sessions as a first-class notion; a thin server in front speaking the chat, messages and responses APIs | Strata, qwen4_fast (process split); Perence and Magnitude (Rust host) | the split let us patch qwen4_fast in one file [M] | none | host language. Kernels are CUDA and Metal whatever is chosen; Rust and C++ hosts both exist in the field. A port of proven kernels is acceptable to begin with |
| D16 | An exactness contract with named tiers: tier 0 is bit-identical to an undrafted, unbatched reference; anything else is opt-in and reported in the response | Strata pull request 9141 (tier 1 and tier 2), Maya (canonical arithmetic), sushi (joined rows) | Strata's community receipts [D]; our temperature-0 trials on qwen4_fast [M] | D10, D4, D6 | whether tier 0 can hold under batching and timing-driven drafting at once |
| D17 | Apple silicon as a second kernel set under the same host: decode-once wide prefill and a chunked GDN kernel | sushi (wide prefill), TensorFold (chunked GDN on Metal) | sushi and TensorFold read 3 to 6 times qwen4_fast's Metal build [M; different weights] | thermal: sustained speed is 71 to 86 % of cool [M] | which of the two Metal GDN approaches is faster on the same weights? (X10) |

### 7.2 Conflicts that the design must resolve at run time

| Conflict | The two sides | Proposed rule (to be tested) |
|---|---|---|
| Rows for drafts or for callers | qwen4_fast spends up to 128 rows on one conversation [S]; llama.cpp gives rows to callers. Whether this is a real conflict is open | one caller: all rows draft. More callers: each caller's share of the window follows its measured acceptance, so a caller who is copying gets depth and the others get little |
| Big chunks or responsive writers | 2,048 to 8,192 for reading speed; sub-chunk yields for latency | chunk from free memory when alone; capped and split when any caller is writing |
| Window or fidelity | 4-bit KV for 1M on 24 GB; 16-bit for exactness | precision per conversation, chosen from the window asked for; reported in the response |
| Speed or exactness | FP4 activations, expert caps, chunked GDN | tier 0 by default; every departure is named |
| Reuse or memory | checkpoints and parked KV cost RAM and disk | a cache valued by reading time saved per byte (Magnitude's prefix cache does this [S]) with hard caps |

### 7.3 Open questions and the experiments that would settle them

Ordered by dependency: an experiment appears after the ones whose results it needs. No durations are given.

| # | Experiment | Settles | Depends on |
|---|---|---|---|
| X1 | Quality by weight file and KV precision: run the agent benchmark on one engine (llama.cpp or Strata) with UD-IQ4_XS at 16-bit, 8-bit and 4-bit KV | whether low-precision KV and low-bit files are usable for agent work. Every speed claim in this report waits on it | nothing |
| X2 | Attribute qwen4_fast's reading lead: in its source, vary chunk size (512, 1,024, 2,048), swap decode-once for in-kernel decode, and switch the chunked GDN form off, one at a time, same file and card | which part of D2 to D4 carries the 1.6 to 1.8 times | nothing (we already build it from source) |
| X3 | Output neutrality of chunk size and GDN form: temperature 0, compare token streams across chunk sizes and across serial and chunked GDN, on qwen4_fast and Strata | whether D3 and D4 can sit in tier 0 | X2's builds |
| X4 | Prefix cache under agent traffic: replay a recorded agent session (edits in the middle, compaction, tool results) against llama.cpp, Strata, Aldrise and patched qwen4_fast; record hits, next-turn time and memory | checkpoint spacing and the index for D12; what a mid-conversation edit costs | nothing |
| X5 | Verify exactness claims: for each engine that claims it, drafter on against drafter off at temperature 0, and a distribution test under sampling with fixed seeds | which engines' speculation belongs in tier 0 | nothing |
| X6 | Online policy against fixed settings: Strata with its cost policy on and with fixed tables, on agent work and on text that repeats its input | D6, D14; also fills the "repeats its input" use case | X5 for the engines used |
| X7 | Multi-caller behaviour as intended by the makers: Strata's 64-row build and pull request 9141; Perence at 1 to 32 callers on the Spark; Aldrise again at long fills; `strata-q4-lite` with its batch settings read first | D8, D13; whether our falling totals were settings or engines | reading each engine's batch settings in full first |
| X8 | Reader and writers together: 3 streams writing while a 16K prompt is admitted, on 24 GB cards, with and without the GPU split | D9 | X7 |
| X9 | Ranked experts on a small card: cap a 24 GB card's memory with each engine's reserve option (12 and 16 GB), run qwen4_fast, Strata, Magnitude and Maya | D11. A capped card is not a small card: say so in the result | nothing; a real 12 GB card would be better |
| X10 | Metal GDN and prefill: sushi against TensorFold on the same MLX 4-bit file where both load it; then a decode-once prefill and chunk-64 GDN in qwen4_fast's Metal build | D17 | X2's findings |
| X12 | Where accepted tokens come from: on an agent-work run with qwen4_fast, count the share of emitted tokens accepted via lookup, via the DFlash2 drafter, and via neither; repeat with the verify window capped at 8, 16 and 32 | why qwen4_fast is fast, and how much of a shared window a copying caller needs (D5, D8) | nothing (the engine logs acceptance; the counters may need adding) |
| X11 | A first graft, smallest form: qwen4_fast (D2, D4, D5) with the prefix-cache patch of pull request #8 (D12) plus a session notion in its protocol and a second conversation slot | whether single-stream speed survives the first step toward D8 | X2, X3, X4, X12 |

## 8. Gaps

What this version has not read or measured. "Read once" means section 1's caveat applies.

| Engine | Not yet read | Not yet measured |
|---|---|---|
| llama.cpp | GDN and prefill code paths; whether the device expert cache handles this model; the MTP acceptance rule; lines of code | a Mac run (the like-for-like line with the cards); 8-bit and 4-bit KV on the RTX 3090; the device expert cache beyond one tuning run; the build we measured is older than the source read |
| Strata | whether `--prefill auto` is the default for this model; sampled exactness; release build flags; which of its engines serves this model on Metal | its recommended Balanced pack beyond one card and 278K; DFlash2; the tuning step; the 64-row build and pull request 9141; the RTX 5090 laptop (did not start); the Spark; 16 and 32 callers on anything but one series |
| qwen4_fast | the NVFP4 track (`csrc/engine.cu`); the CPU expert path; the Metal claims in section 3.3 were read by us on 11 Dec and only spot-checked for this report | fp8 and bf16 KV in agent work; `--mode dflash2`; small-card tiers; the prefix cache on the RTX 4090 and 5090 laptop grids; a second run of agent work; why int8 KV reads 1M at less than half the int4 speed |
| LiteRT-LM | KV type, expert handling and speculation for this model | the RTX 5090 laptop at full power; a newer nightly |
| Aldrise | GDN prefill; how drafts are chosen; what the expert caps do to output; the makers' weight bundle | quality of its 3.25 bpw weights with expert caps; its headline 562 at 8 callers under its conditions; long fills with several callers (two failures to explain) |
| Magnitude | prefill chunk size; KV bytes per token; whether this model gets the 8-bit and 4-bit KV codec in practice; its container image | everything but two requests: a grid, callers, windows, SSD streaming, the tuning's effect |
| Perence | whether the SSD vault and expert reordering are used; the PLE path on large cards; the source read (`c1e4bd91`) is not the commit measured (`0a29cc6`) | the grid (so nothing of ours is comparable with other engines yet); 2 to 16 callers; long prompts read at the same time; why one stream is below the makers' figure; anything off the Spark |
| qwengine | disk persistence; memory planning beyond the embedding table | everything. It has an Ampere preset for the RTX 3090 |
| Basalt, Basalt-Ada | prefill chunk and GDN handling for this model; the server | everything |
| Radiance Omni | the Blackwell plugin is labelled "phase 1" by its makers and every published figure of theirs for this model is on an AMD card [D]; chunk sizes; exactness | everything |
| Yasakani | expert placement; whether its 4-bit KV is exact as claimed | everything, first of all 1M in 24 GB |
| Maya | how much of its design document is implemented at the tag read; server routes | everything. It has no documented way to run in a container |
| sushi | CPU fallback; cache eviction order; which statements in its docs (written for a larger model) hold for this one | 4-bit KV; the in-memory prefix tier; its 2.25-bit and 3-bit packs; a 16 GB Mac; agent work |
| TensorFold | default prefill width without the opt-in path; prompt-cache eviction | agent work; why our sampling-temperature figures do not match its makers' (they report a faster path at temperature 0) |
| oMLX | the dequantisation path per kernel; which GDN route this model takes | drafters on (every feature we did not enable); the version read is newer than the one measured |
| MTPLX | weight decoding; GDN over a chunk; default KV precision; expert streaming | a grid (reading, next turn, callers, windows); its 4-bit packs; separating heat from context in its agent-work figure |
| uzu | everything beyond file names | everything |
| vLLM, SGLang | everything | everything; the FP8 file fits only the Spark |
| The model | one engine's defaults say 512 experts with 10 used per token [S MTPLX `mtplx/backends/qwen4_defaults.py:11-13`]; three others say 256 and 8 [S]. Not resolved. The model card itself has not been read for this report | |

**Gaps that cut across engines, in order of how much they limit this report:**

1. **No quality measurement at all.** Different weight files, KV precisions, expert caps and 4-bit activations are
   compared on speed only.
2. **Half the field is unmeasured** (qwengine, Basalt, Basalt-Ada, Radiance Omni, Yasakani, Maya, uzu, vLLM,
   SGLang), and Magnitude, MTPLX and Perence have only a few requests or a first start each.
3. **No engine's exactness claim is verified** beyond our own temperature-0 trials on qwen4_fast.
4. **Small devices are unmeasured**: nothing below 24 GB of GPU memory or 128 GB of unified memory.
5. **Source for all engines but qwen4_fast was read once**, and lines of code were not counted.
6. **Most cells are one run.** Thermal state is recorded on the Mac and partly on the cards.
7. **No measurement on text that repeats its input**, where drafters differ most.

## 9. How to add to this report

After any experiment, reading or version change:

1. **Add the measurement** to Appendix A under its hardware class, with the tag, the date, the engine version, the
   weight file and the conditions. Then update the engine's row in section 2 ("Evidence") and any comparison table in
   section 3 that the number belongs in.
2. **Never delete a superseded number.** Strike it (`~~188~~`) and write why beside it ("re-measured at full power",
   "wrong window"). A reader must be able to see what changed.
3. **Never mix conditions.** A number goes in an existing table only if its conditions match that table's header.
   Otherwise it gets its own row with its conditions written out.
4. **A maker's figure stays [D]** until we reproduce it under the maker's conditions. If we reproduce it, add an [M]
   beside it; do not replace it.
5. **If the result changes a design decision**, update that row in section 7.1 (evidence, conflict, open question)
   and mark the experiment in 7.3 as done with its date and result in one line.
6. **If the result closes a gap**, move it out of section 8. If it opens one, add it.
7. **When source is re-read at a new commit**, update the commit in section 1's table and re-check every [S] for that
   engine that cites a line number.
8. **Add a changelog entry**: the date, what was added, and which experiment or reading it came from.
9. **This repository is public.** Hardware is named by class only. No machine names, addresses, user names or paths.
10. **No durations.** Say what an experiment depends on, not how long it will take.

## Appendix A. Our measurements, by engine and hardware class

All rows are **[M]**, taken by one harness between 8 and 11 Dec 2026. Read the conditions before comparing rows.

**Conditions of the grid** (unless a row says otherwise):

- One server per configuration, started at the stated window. A fresh conversation of synthetic prose notes is read.
  Reading speed = prompt tokens over time to the first piece of the reply, so 5 to 10 % below an engine's own counter.
- The same conversation is then sent again for a 600-token reply. Writing speed = tokens after the first over writing
  time, median across callers. Next turn = time to the first piece when the conversation, the reply and one short new
  turn are sent.
- Temperature 1.0 (the model publisher's setting). Thinking off where the engine allowed it; llama.cpp, LiteRT-LM and
  the first Strata series ran with the server's default.
- "Callers" totals = all reply tokens over wall time for N different 8K-token conversations sent at once. The wall
  time includes each caller's wait for a first piece. Cells are the best of the windows run.
- Engines use **different encodings of the weights**. A speed difference between two engines is not like for like
  unless the rows name the same file.
- Other cells are medians over the windows that held that fill. One run per cell.

### A.1 RTX 3090, 24 GB

| Engine, version, file | Settings | Read tok/s at 8K / 32K / 128K | Write tok/s at 8K / 32K / 128K | Next turn at 8K / 128K | Totals at 1 / 2 / 4 / 8 callers | Largest window that worked | Date |
|---|---|---|---|---|---|---|---|
| llama.cpp b12973, UD-IQ4_XS | KV 16-bit, no drafter | 3,780 / 3,480 / 3,390 | 116 / 112 / 98 | 0.28 s / 0.39 s | 115 / 184 / 262 / 350 | 128K (256K does not load) | 9 Dec |
| llama.cpp b12973, UD-IQ4_XS | KV 16-bit, MTP drafter depth 2 | 3,470 / 3,220 / 3,080 | 144 / 143 / 115 | 0.26 s / 0.35 s | 148 / 206 / 285 / 340 | 128K | 9 Dec |
| llama.cpp b12973, UD-IQ4_XS | 8 of 41 expert layers in host RAM, drafter | 1,225 / 1,236 / - | 79 / 78 / - | 0.71 s / - | 82 / 109 / 140 / 169 | not summarised | 9 Dec |
| llama.cpp b12973, UD-IQ4_XS | 20 of 41 expert layers in host RAM, drafter | 596 / 619 / - | 51 / 50 / - | 1.28 s / - | 54 / 65 / 79 / 102 | not summarised | 9 Dec |
| llama.cpp b12973, UD-IQ4_XS | 41 of 41 expert layers in host RAM, drafter | 275 / 285 / - | 31 / 31 / - | 2.13 s / - | 32 / 42 / 46 / - | not summarised | 9 Dec |
| Strata 0.2.29, UD-IQ4_XS | KV int8, no drafter | 4,270 / 4,850 / 4,250 | 184 / 176 / 156 | 0.32 s / 0.58 s | 186 / 260 / 370 / 349; 16 callers 319; 32 callers 298 | 1M with 1 and 2 callers. 250K: 3,660 read, 140 write. 1M: 1,960 read, 88 write, next turn 2.0 s | 9 to 11 Dec |
| Strata 0.2.29, UD-IQ4_XS | KV q4_0, no drafter | 3,990 / 4,440 / 4,020 | 181 / 179 / 157 | 0.31 s / 0.52 s | 188 / 261 / 363 / 368 | 1M: 2,100 read, 90 write, next turn 1.6 s | 9 Dec |
| Strata 0.2.29, UD-IQ4_XS | KV fp16, no drafter | 3,370 / 3,500 / 2,970 | 184 / 178 / 154 | 0.33 s / 0.79 s | 184 / 261 / 343 / 331 | 1M: 1,400 read, 89 write, next turn 3.3 s | 9 to 10 Dec |
| qwen4_fast 0.3.1, UD-IQ4_XS repacked | KV int8, drafter on | 5,330 / 5,420 / 4,590 | 276 / 286 / 271 | **1.6 s / 30 s** (re-reads every turn) | one conversation at a time | 1M: 1,015 read, 142 write, next turn 1,039 s | 9 Dec |
| qwen4_fast 0.3.1, UD-IQ4_XS repacked | KV int8, no drafter | 5,520 / 5,430 / 4,590 | 176 / 173 / 160 | 1.6 s / 30 s | one at a time | 1M | 9 Dec |
| qwen4_fast 0.3.1, UD-IQ4_XS repacked | KV int4 or fp8, drafter on | 5,400 to 5,480 / 5,440 to 5,470 / 4,600 to 4,760 | 277 to 283 / 276 to 285 / 277 to 281 | 1.6 s / 29 to 30 s | one at a time | 1M: 2,440 read, 199 to 218 write, next turn 417 s | 9 Dec |
| qwen4_fast 0.3.1, UD-IQ4_XS repacked | KV bf16, drafter on | 5,320 / 5,540 / 4,550 | 281 / 277 / 240 | 1.6 s / 30 s | one at a time | 512K | 9 Dec |
| qwen4_fast v0.4.0 with our prefix-cache change | KV int8, drafter on | 5,320 / 5,460 / 4,560 | 296 / 285 / 297 | **0.21 s / 0.53 s** | one at a time | 1M: 1,017 read, 150 write, next turn 3.3 s | 10 Dec |
| qwen4_fast v0.4.0 with our prefix-cache change | KV int4, drafter on | 5,210 / 5,370 / 4,800 | 290 / 299 / 288 | 0.21 s / 0.58 s | one at a time | 1M: 2,420 read, 189 write, next turn 2.5 s | 10 Dec |
| LiteRT-LM 0.21.0.dev20261203, Google's pack | TensorRT-RTX backend, no drafter | 2,300 / 1,880 / 1,240 | 111 / 113 / 104 | 0.27 s / 0.41 s | 69 / 69 / 69 / - (queues) | 262K (fill to 138K in the grid; to 250K in the earlier sweep of 8 Dec) | 9 Dec |

Notes for this card. It slowed itself for heat in bursts during the sweep of 9 Dec, so its figures include that. Also
measured on 11 Dec, one prompt of 47K: qwen4_fast read about 5,500 tok/s. qwen4_fast's 1M reading speed with int8 KV
(1,015 tok/s) is less than half its int4 and fp8 figure (2,440): not explained.

### A.2 RTX 4090, 24 GB

| Engine, version, file | Settings | Read tok/s at 8K / 32K / 128K | Write tok/s at 8K / 32K / 128K | Next turn at 8K / 128K | Totals at 1 / 2 / 4 / 8 callers | Largest window that worked | Date |
|---|---|---|---|---|---|---|---|
| llama.cpp b12973, UD-IQ4_XS | KV 16-bit, no drafter | 6,460 / 6,420 / 6,460 | 137 / 125 / 109 | 0.27 s / 0.34 s | 135 / 205 / 291 / 389 | 128K | 9 Dec |
| llama.cpp b12973, UD-IQ4_XS | KV 16-bit, MTP drafter depth 2 | 6,760 / 6,300 / 5,290 | 178 / 177 / 119 | 0.19 s / 0.36 s | **188 / 276 / 398 / 529** (the 8-caller cell at a 64K server window, 8K each) | 128K | 9 to 10 Dec |
| llama.cpp b12973, UD-IQ4_XS | KV q8_0, no drafter | 6,530 / 6,510 / 6,030 | 136 / 115 / 87 | 0.16 s / 0.26 s | 133 / 202 / 250 / 364 | 256K: 4,980 read, 64 write | 9 to 10 Dec |
| llama.cpp b12973, UD-IQ4_XS | KV q4_0, MTP drafter | 5,830 / 5,870 / 4,970 | 158 / 136 / 100 | 0.17 s / 0.31 s | 159 / 199 / 295 / 351 | 256K: 3,980 read, 72 write, next turn 0.37 s | 9 to 10 Dec |
| llama.cpp b12973, UD-IQ4_XS | 20 of 41 expert layers in host RAM, drafter | 169 / 178 / - | 68 / 66 / - | 3.9 s / - | 76 / 88 / 98 / - | not summarised | 9 Dec |
| qwen4_fast 0.3.1, UD-IQ4_XS repacked | KV int8, drafter on | 10,700 / 11,800 / 10,900 | 348 / 350 / 352 | **0.76 s / 12.5 s** (re-reads) | 246 / 245 / 240 / 242 (queues) | 262K: 9,350 read, 310 write | 9 Dec |
| qwen4_fast 0.3.1, UD-IQ4_XS repacked | KV int8, no drafter | 11,600 / 11,800 / 10,900 | 204 / 201 / 194 | 0.76 s / 12.3 s | one at a time | 262K | 9 Dec |
| qwen4_fast 0.3.1, UD-IQ4_XS repacked | KV int4, drafter on | 10,800 / 11,700 / 10,300 | 343 / 327 / 394 | 0.82 s / 13.4 s | 244 / 244 / 246 / 242 (queues) | 512K: 7,570 read, 282 write, next turn 67 s | 9 Dec |
| Strata 0.2.29, UD-IQ4_XS | KV int8, no drafter | 2,380 / - / - | 225 / - / - | 0.64 s / - | 222 / 303 / - / - | 7 cells only: the series was cut short | 9 Dec |
| `strata-q4-lite` 0.1.77 (shipped with Strata 0.2.29), Balanced pack | KV int8, MTP drafter | 4,290 / 4,320 / 1,880 | 154 / 126 / 49 | 0.08 s / 0.21 s | 114 / 79 / 43 / 16 (**falls with callers**: 49 tok/s each at two) | 512K loaded; fill measured to 278K | 10 Dec |
| LiteRT-LM 0.21.0.dev20261203, Google's pack | TensorRT-RTX backend | 3,730 / 3,340 / 2,030 | 153 / 151 / 135 | 0.22 s / 0.58 s | 102 / 102 / 103 / - (queues; another caller wipes the cache) | 262K | 9 Dec |

The "queues" totals for qwen4_fast (240 to 246) are below its single-caller writing speed (348) because the total
divides by wall time, which includes the read of each 8K conversation.

In agent work on this card (one coding agent, prompts with a median of 56K to 66K tokens, thinking low, qwen4_fast with
our prefix-cache change): 387 tok/s writing only, 344 whole request [M 10 to 11 Dec, one run].

### A.3 RTX 5090 laptop, 24 GB (under WSL)

| Engine, version, file | Settings | Read tok/s at 8K / 32K / 128K | Write tok/s at 8K / 32K / 128K | Next turn at 8K / 128K | Totals at 1 / 2 / 4 / 8 callers | Largest window that worked | Date |
|---|---|---|---|---|---|---|---|
| llama.cpp b12973, UD-IQ4_XS | KV 16-bit, no drafter | 4,020 / 4,000 / 3,920 | 122 / 118 / 106 | 0.30 s / 0.45 s | 123 / 192 / 270 / 360 | 128K (256K loads and spills into system memory: 5 tok/s) | 9 Dec |
| llama.cpp b12973, UD-IQ4_XS | KV 16-bit, MTP drafter | 3,730 / 3,560 / 3,420 | 142 / 139 / 118 | 0.35 s / 0.54 s | 143 / 208 / 259 / - | 128K | 9 Dec |
| qwen4_fast 0.3.1, UD-IQ4_XS repacked | KV int8, drafter on | 6,120 / 6,370 / 5,360 | 258 / 261 / 218 | 1.4 s / 26 s (re-reads) | 171 / 174 / 177 / 172 (queues) | 1M: 1,850 read, 185 write, next turn 571 s | 9 Dec |
| qwen4_fast 0.3.1, UD-IQ4_XS repacked | KV int4 or fp8, drafter on | 6,600 to 6,660 / 6,510 to 6,590 / 5,340 to 5,710 | 257 to 269 / 261 to 263 / 258 to 271 | 1.3 s / 24 to 26 s | one at a time | 1M: 2,790 to 2,870 read, 171 to 172 write | 9 Dec |
| Strata 0.2.29 | three KV settings | did not start, 3 of 3 | | | | cause not diagnosed; probably our job's memory limit or WSL, not the engine | 9 Dec |

Caveat: part of this sweep ran with the card power-capped (about 95 to 105 W of 175 W). The rows above are the grid as
recorded; which were re-taken at full power is not separated in this version.

### A.4 DGX Spark GB10, 128 GB

| Engine, version, file | Settings | Read tok/s at 8K / 32K / 128K / 1M | Write tok/s at 8K / 32K / 128K / 1M | Next turn at 8K / 128K / 1M | Totals at 1 / 2 / 4 / 8 callers | Largest window that worked | Date |
|---|---|---|---|---|---|---|---|
| llama.cpp b12973, UD-IQ4_XS | KV 16-bit, no drafter | 2,260 / 2,150 / 1,930 / 895 | 62 / 59 / 52 / 24 | 0.35 s / 0.54 s / 1.4 s | 62 / 102 / 149 / 201 | 1M | 9 Dec |
| llama.cpp b12973, UD-IQ4_XS | KV 16-bit, MTP drafter | 2,080 / 1,990 / 1,770 / 815 | 80 / 77 / 64 / 29 | 0.37 s / 0.63 s / 1.8 s | 84 / 128 / 168 / 217 | 1M | 9 Dec |
| llama.cpp b12973, UD-IQ4_XS | KV q4_0, MTP drafter | 2,080 / 1,970 / 1,720 / 743 | 72 / 66 / 44 / 11 | 0.35 s / 0.67 s / 2.3 s | 75 / 117 / 154 / 202 | 1M | 9 Dec |
| Aldrise 5.9.2, its 3.25 bpw pack | "compact", makers' defaults, snapshots on | 7,070 / 8,160 / 8,080 / 6,600 | 143 / 152 / 139 / 122 | 0.07 s / 0.21 s / 1.4 s | 141 / 143 / 190 / 241 (batch of 8, 128K window) | 1M with one caller. At a 128K window, 4 callers failed at a 127K fill and 8 callers at 64K ("the stream carried no text") | 11 Dec |
| Magnitude 0.3.22, its NVFP4 pack | makers' defaults | 2,893 at 8.6K | 142 (a code task, not the grid's prose) | 0.16 s | not measured | not measured | 11 Dec, one request each |
| Perence `0a29cc6`, built from source; NVFP4 weights (46.9 GB) and DFlash2 drafter | profile `gb10`, 64 slots, FP8 KV, 131K window; **the test client's own prompts, temperature 0, thinking off: not the grid** | 6,760 to 6,930 at about 8K | 66 to 73, one stream | 0.08 s | 1 caller 66 to 73; 32 callers with short prompts 613; 32 callers with 4K prompts and 256-token replies 166 (2,905 counting reading). 0 wrong of 32 in both | 131K was the only window run | 11 Dec, first start |

Aldrise also wrote 268 tok/s on a code task [M 11 Dec, one request]: a different prompt from the grid's prose, so not
comparable with the 143 to 152 above. Its makers publish 562 tok/s total at 8 callers [D]; we measured 241 under the
grid's conditions, and have not read theirs.

Perence, other observations from the first start [M 11 Dec]: load takes 63 s because it repacks the model at every
start; memory in use 38 to 41 GB; 8 callers with 32K prompts over 3 rounds gave 0 wrong of 24 (a weak test: prompts were
read one after another and replies were 3 to 12 tokens); no outbound network contact was observed; it has no API key;
conversations are kept in RAM; thinking is on at high effort unless turned off. Against its makers' figures [D]: one
stream 66 to 73 against 99 to 103; reading 6,760 to 6,930 at 8K against 7,103 at 9.6K; 32 callers 613 against 520. It
is the first engine we measured whose 32-caller total exceeds its makers' claim, while its single stream is below it.

### A.5 M5 Max, 128 GB

This machine has two speeds: cool for about the first three minutes, then held back by the system for heat. Rows say
which. "Cool" cells are few (5 to 14 per series).

| Engine, version, file | Settings | State | Read tok/s at 8K / 32K / 128K | Write tok/s at 8K / 32K / 128K | Next turn at 8K / 128K | Totals at 1 / 2 / 4 / 8 callers | Largest window that worked | Date |
|---|---|---|---|---|---|---|---|---|
| oMLX 0.8.5, mlx-community 4-bit | defaults, no drafter | cool | 4,920 / 4,830 / 4,000 | 164 / 152 / 128 | 0.28 s / 0.88 s | 153 / - / - / - | | 9 Dec |
| oMLX 0.8.5, mlx-community 4-bit | defaults, no drafter | hot | 5,380 / 3,220 / 2,940 | 162 / 112 / 96 | 0.34 s / 0.99 s | 155 / 180 / 190 / 226 | 1M: 1,845 read, 50 write, **next turn 552 s** (a re-read) | 9 Dec |
| sushi 1.9.3, its STQ 4 bpw pack | `--mtp --kv-quant 8`, disk prefix cache 20 GB | cool | 5,030 / 4,600 / - | 149 / 123 / - | 0.33 s / - | 148 / 188 / - / 274 | | 10 Dec |
| sushi 1.9.3, its STQ 4 bpw pack | same | hot | 5,040 / 3,350 / 2,870 | 120 / 108 / 110 | 0.42 s / 0.68 s | 130 / 169 / 225 / 280 | 1M: 2,285 read, 92 write, next turn 3.3 s (227 s with two callers) | 10 Dec |
| TensorFold 1.4.2, mlx-community 4-bit | copied drafts off | hot | 2,790 / 2,870 / 2,640 | 110 / 111 / 105 | 0.12 s / 0.18 s | 112 / 147 / 194 / 236 | 1M loaded; fill measured to 565K | 10 Dec |
| TensorFold 1.4.2, mlx-community 8-bit | copied drafts on | cool | 4,030 / - / - | 106 / - / - | 0.27 s / - | 104 / 137 / 182 / - | | 10 Dec |
| TensorFold 1.4.2, mlx-community 8-bit | copied drafts on | hot | 2,460 / 2,810 / 2,510 | 85 / 84 / 74 | 0.13 s / 0.20 s | 94 / 110 / 174 / 191 | 512K; fill measured to 278K | 10 Dec |
| MTPLX 3.0.0, "Optimized Quality" pack (8-bit) | makers' defaults | cool, empty context | not measured by the grid | 208 (a 55-token prompt, one 1,200-token reply) | not measured | not measured | not measured | 10 Dec |
| qwen4_fast v0.4.0, Metal build | one conversation, drafter on | not recorded | 650 to 960 | 70 to 105 at a 5K to 6K fill (the engine's own counter, 200-token replies) | 7 to 9 s at 6K and 58 to 72 s at 47K stock; 0.3 to 0.5 s with the unpublished Metal prefix-cache patch (section 1, "Our patches"), replies identical | one at a time | not measured | 10 to 11 Dec |

The multi-caller totals quoted in section 3.5 for this machine (sushi 154 / 192 / 251 / 296, oMLX 155 / 180 / 190 /
226, TensorFold 1.4.2 107 / 137 / 186 / 241) and the sustained-over-cool ratios (71 %, 73 %, 86 %) are from the
dedicated cool-against-hot test of 10 Dec. The table above is from the grid and differs by up to 16 tok/s.

MTPLX in agent work (as for qwen4_fast in A.2): 123 tok/s writing only, 97 whole request [M 10 to 11 Dec, one run].
Over that run the machine reported its thermal state as nominal 66 %, moderate 11 %, heavy 23 % of the time, so the
drop from 208 mixes heat with a long conversation. Its first rounds per request fell back to an older compiled path
[M 10 to 11 Dec, from its log].

### A.6 The prefix-cache trials on qwen4_fast

| What | Hardware | Result | Date |
|---|---|---|---|
| Stock 0.3.1: next turn against cold read | RTX 3090 | equal at every fill: 1.6 s at 8K, 30 s at 128K, 143 s at 500K, 417 s at 1M (int4 KV) | 9 Dec |
| Our change, first form: the next turn of the same conversation resumes from a chunk-aligned checkpoint of the recurrent state; KV stays on the card. Offered upstream as pull request 8 | RTX 3090 | next turn 0.2 s at 8K, 0.5 s at 128K, 2.5 to 3.3 s at 1M. At temperature 0, replies identical to the unpatched build on 6 of 6 turns. An earlier, unaligned form differed on 5 of 6 | 10 Dec |
| Follow-up: each conversation's KV kept in pinned host RAM (8 slots of 73 MiB of recurrent state, an 8 GiB KV budget) | RTX 3090 | two conversations alternating: the 47K one 8.4 s -> 0.5 s, the 6K one 1.05 s -> 0.4 to 0.5 s; 7 of 7 requests byte-identical across three builds | 11 Dec |
| The same follow-up on the Metal build (uncommitted) | M5 Max | the 47K conversation 58 to 72 s -> 0.4 to 0.5 s; 7 of 7 requests byte-identical across three builds | 11 Dec |

## Changelog

| Date | What was added | From |
|---|---|---|
| 11 Dec 2026 | Version 1. Field table of 20 engines; comparisons of architecture, language, algorithms, goals and concurrency; near-duplicates; innovations; use cases by hardware class; the graft design with 17 decisions and 12 experiments; gaps; Appendix A | Our measurement grid of 8 to 11 Dec (about 4,000 cells across 5 hardware classes); the prefix-cache trials of 10 and 11 Dec; two agent-work runs of 10 and 11 Dec; first runs of Aldrise and Magnitude and a first start of Perence on 11 Dec; a reading of qwen4_fast's decode path on 11 Dec; source reading of 18 repositories on 11 Dec at the commits in section 1; the text of Strata pull request 9141 |
| 11 Dec 2026 | **Thinking control is an engine feature, and it decides agent quality.** In agent work (pi, one caller, 131K window, thinking "low", reply limit 32,768 tokens) the same model thought 2 to 4 times more per story under qwen4_fast 0.3.1 (UD-IQ4_XS weights, int8 KV) than under MTPLX 3.0.0 (its Optimized Quality pack): story 2 total 526,600 characters of thinking against 143,200 and 189,900; longest single think 132,700 against 38,100 and 34,800 **[M 10-11 Dec, RTX 4090 and M5 Max, one run and two runs]**. Under qwen4_fast the planning reply of one story took about 20,000 tokens when it finished (2 runs) and was cut off at the 32,768 limit when it did not (3 replies in 2 runs); a cut-off reply's thinking is not carried into the next request (next prompt 30,684 tokens against 29,021), so the model starts the same plan again **[M]**. In qwen4_fast the effort level is a chat-template argument only, there is no thinking-token budget, and the default sampler when the client sends none is temperature 1.0 in thinking, 0.7 otherwise, top_p 0.95, top_k 20 **[S `tools/serve.py` 796-812, 829-866, 2443-2445; fork commit 9f4f8e7, same in the 0.3.1 image]**. MTPLX accepts a client thinking budget under four spellings but applies none when the client sends none **[S `mtplx/server/openai.py` `_client_thinking_budget`, 3.0.0]**. Cause of the difference not isolated: weights, KV precision, sampler and history rendering all differ **[I]**. Graft consequence: a server-side thinking budget that closes the thinking block and continues to the answer belongs in the design; experiments planned: story reruns with the sampler pinned, with finer weights and KV, and with a thinking-capped model | dbench records of two engines; source reading |
| 11 Dec 2026 | **Apple silicon has a dedicated matrix-multiply unit from the M5 on, and only one route to it from hand-written kernels.** M5, M5 Pro and M5 Max GPUs carry a "Neural Accelerator" in each GPU core **[D Apple newsroom, 15 Oct 2025 and Mar 2026]**. A custom Metal shader reaches it only through Metal 4 TensorOps (`matmul2d` in Metal Performance Primitives, with cooperative tensors); `simdgroup_matrix` (8x8; half, float, bfloat; no integer types) and ordinary arithmetic do not use it: Apple's demo shows the simdgroup version at 0 % accelerator use and TensorOps "over four times faster", and tells authors of simdgroup kernels to move **[D Apple tech talk 111432; MSL specification 4.1 section 2.4 and table 7.3]**. `matmul2d` takes char, half and float (Metal 4), bfloat (26.1), uchar (26.4), and 4-bit, FP8 and 2-bit with scale planes (macOS 27) **[D MSL 4.1 table 7.3; WWDC 2026 session 330]**. MLX uses it: its Metal matmul dispatches to `steel_gemm_*_nax` kernels calling `matmul2d` when the GPU is M5-generation and macOS is 26.2 or newer, and to a simdgroup path otherwise **[S MLX `backend/metal/matmul.cpp`, `kernels/steel/gemm/nax.h`, `mma.h`; added Nov 2025]**. The Neural Engine is reached through Core ML only, and CPU SME through direct instructions or Accelerate; neither from shader code **[D Core ML `MLComputeUnits`; I for exclusivity]**. qwen4_fast's Metal engine uses simdgroup multiply-accumulate only **[S `csrc/metal/kernels_iq.metal`, a44fa90]**. That the accelerator explains part of the 800 against 3,000 tokens/s reading gap on an M5 Max is inferred, not measured **[I]**; which of the faster Mac engines use TensorOps has not been read. Graft consequence for D17: on Apple silicon, decode once per chunk into a dense half-precision matrix and multiply with `matmul2d`, with a simdgroup fallback before M5; results then follow the accelerator's accumulation order (deterministic, not bit-identical to the simdgroup path) | Apple documentation and MLX source, read 11 Dec 2026 |
| 11 Dec 2026 | **MTPLX reads prompts on the M5's matrix-multiply unit, with its own kernels.** The "not found" for MTPLX's prefill weights is replaced: 14 of its kernel files call Apple's `matmul2d` (hyper-connection, attention, MoE, 8-bit matmul, a chunked GDN form), with fallbacks for M1 to M4; quantised weights are dequantised in registers inside the accelerator kernel and never written out as a dense matrix **[S MTPLX 3.0.0 `mtplx/kernels/hc_prefill_nax.py:14-27` and file names; one file read]**. Separately, decoding weights once per chunk in qwen4_fast's Metal build, keeping its simdgroup multiply, is bit-identical in a synthetic self-check and makes its dense kernels only 1.12 to 1.26 times faster at 128-token chunks on an M2 (decode is about 30 % of the kernel, the multiply about 70 %) **[M 11 Dec, M2 16 GB, synthetic matrices, no model]**. Consequence for D17: on Apple silicon the multiply unit matters more than the decode count; decode-once is a prerequisite or, as MTPLX shows, can be skipped by dequantising in registers | MTPLX installed package; an unpublished change to qwen4_fast's Metal engine |
