/* data/engines.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  /* group: which root of the lineage the engine belongs to (section 4). */
  IEC.data.engines = [
 {
  "id": "llamacpp",
  "name": "llama.cpp",
  "group": "llama"
 },
 {
  "id": "strata",
  "name": "Strata",
  "group": "strata"
 },
 {
  "id": "tqllm",
  "name": "tqLLM",
  "group": "llama"
 },
 {
  "id": "qwen4fast",
  "name": "qwen4_fast",
  "group": "standalone"
 },
 {
  "id": "litert",
  "name": "LiteRT-LM",
  "group": "standalone"
 },
 {
  "id": "aldrise",
  "name": "Aldrise",
  "group": "nvfp4"
 },
 {
  "id": "magnitude",
  "name": "Magnitude",
  "group": "standalone"
 },
 {
  "id": "perence",
  "name": "Perence",
  "group": "nvfp4"
 },
 {
  "id": "qwengine",
  "name": "qwengine",
  "group": "nvfp4"
 },
 {
  "id": "basalt",
  "name": "Basalt",
  "group": "strata"
 },
 {
  "id": "basalt-ada",
  "name": "Basalt-Ada",
  "group": "strata"
 },
 {
  "id": "radiance",
  "name": "Radiance Omni",
  "group": "standalone"
 },
 {
  "id": "yasakani",
  "name": "Yasakani",
  "group": "standalone"
 },
 {
  "id": "maya",
  "name": "Maya",
  "group": "strata"
 },
 {
  "id": "sushi",
  "name": "sushi",
  "group": "mac"
 },
 {
  "id": "tensorfold",
  "name": "TensorFold",
  "group": "standalone"
 },
 {
  "id": "omlx",
  "name": "oMLX",
  "group": "mac"
 },
 {
  "id": "mtplx",
  "name": "MTPLX",
  "group": "mac"
 },
 {
  "id": "splash",
  "name": "Splash",
  "group": "mac"
 },
 {
  "id": "qwen4metal4",
  "name": "qwen4-metal4",
  "group": "mac"
 },
 {
  "id": "uzu",
  "name": "uzu",
  "group": "standalone"
 },
 {
  "id": "vllm",
  "name": "vLLM",
  "group": "standalone"
 },
 {
  "id": "sglang",
  "name": "SGLang",
  "group": "standalone"
 }
];

  IEC.data.tables["field"] = {
 "id": "field",
 "title": "The field at a glance",
 "columns": [
  "Engine",
  "Goal in a phrase",
  "Language",
  "Backends",
  "Concurrency model",
  "Speculation",
  "Conversation memory (KV) strategy",
  "Licence",
  "Evidence"
 ],
 "engineCol": 0,
 "rows": [
  {
   "cells": [
    "**llama.cpp**",
    "run every model on everything",
    "C++",
    "CUDA, Metal, Vulkan, CPU and more",
    "slots with continuous batching [S `common/arg.cpp:2531-2562`]",
    "MTP head as a second context [S `common/speculative.cpp:3269-3315`]",
    "ten precisions from f32 to q4_0 [S `common/arg.cpp:281-292`]; RAM prompt cache with 32 checkpoints a slot [S `common/common.h:667,670`]; slot files on disk",
    "MIT",
    "measured, 4 hardware classes; Qwen4 parts of source read"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "**Strata**",
    "one stack from 6 GB cards to 1M windows; many opt-in kernels",
    "C++, CUDA, Python server",
    "CUDA sm_75 and up, ROCm, experimental Intel and Metal [S `engine/cmake/backends/cuda.cmake:20-62`]",
    "up to 64 slots [S `engine/include/strata/kernels/window_limits.hpp:25`]; 8 rows a decode step in the released CUDA build [S `engine/CMakeLists.txt:128,134-141`]",
    "MTP, DFlash2, suffix lookup, picked by a measured cost policy [S `engine/src/spec/draft_policy.cpp:588-627`]",
    "fp16, int8, fp8, k8v4, q4_0; authoritative copy in pinned host RAM with pages on the card [S `engine/include/strata/kernels/kv_stream.hpp:3-21`]",
    "MIT",
    "measured on RTX 3090 and 4090; source read"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "**tqLLM**",
    "the same text on every run, from standard weight files, on cards from 16 GB up and on Macs [D `docs/ARCHITECTURE.md`, `docs/SUPPORTED.md`, v3.1.0]",
    "C++, CUDA, Metal",
    "CUDA for RTX 30, 40 and 50 cards and the DGX Spark's GB10, from one official image for x86-64 and arm64 [D; M 11 Dec, registry manifests]; a Mac build on a patched MLX [D `docs/ARCHITECTURE.md`]",
    "`--np N`: N requests verified in one batch on one engine thread, the window divided evenly between them [D `docs/reference/options.md`]; up to 128 accepted [S `fn_engine_load.cpp:62`]. Measured with the drafter on: two callers wrote less in total than one on an RTX 3090 (114.7 against 173.3 tok/s at a 32,768 window), not explained; with the drafter off two wrote more (213.9 against 157.6) [M 11 Dec, Appendix A.1]",
    "the model's own MTP head, on by default, three drafts a step and up to five with one request [S `src/models/qwen/qwen4exp/fn_engine.hpp:40`, `decode_rules.hpp:1080`]; runs of text copied from the prompt as drafts [S `decode_rules.hpp:1044-1050`]; a DFlash2 drafter as a separate file [D]. Greedy output with drafts equals plain greedy decoding [D `docs/ARCHITECTURE.md`]",
    {
     "t": "bf16, or 8-bit, or 8-bit keys with 4-bit values, chosen by the loader for long windows [S `fn_engine_load.cpp:731-756`]; KV on the card, old pages moved to host memory after a long prompt [D `docs/ARCHITECTURE.md`]; prompt cache on by default; other conversations' states parked in host memory so their next turn resumes (`--prompt-park`) [D `docs/reference/options.md`; M 11 Dec: two conversations alternating on one slot both resumed in 0.30 to 0.35 s]",
     "marks": [
      {
       "st": "not-present",
       "what": "an authoritative copy of KV in host memory with pages on the card (Strata's arrangement)",
       "basis": "D `docs/ARCHITECTURE.md` at v3.1.0, attention section: KV is held on the card and only old pages move to host memory. A design choice, not a gap."
      }
     ]
    },
    "Apache-2.0",
    "measured on RTX 3090 and DGX Spark; documents, notices and parts of source read at v3.1.0"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "**qwen4_fast** (CUDA)",
    "very fast output for one conversation",
    "CUDA C++, Python server",
    "CUDA; a separate NVFP4 track for Blackwell",
    "**one conversation** [S `csrc/engine_iq.cu:2791-2792`]",
    {
     "t": "DFlash2 block drafter and prompt-lookup copying; **no MTP** [S]; makers claim bit-exact and exact sampling [D README]",
     "marks": [
      {
       "st": "not-present",
       "what": "drafting with the model's MTP head",
       "basis": "S `csrc/engine_iq.cu`. A design choice, not a gap: which drafter is better for this model has not been measured by us."
      }
     ]
    },
    {
     "t": "bf16, fp8, int8, int4 on the card; ~~**no prefix cache upstream**~~ (superseded 13 Dec: upstream main has an opt-in one since pull request #22) **no prefix cache in any release, v0.4.0 and earlier** [S same lines; I: v0.4.0 predates the merge]",
     "marks": [
      {
       "st": "not-present",
       "what": "a prefix cache in a release (v0.4.0 and earlier)",
       "basis": "S `csrc/engine_iq.cu:2791-2792`; M 9 Dec. Added by the patches measured here (section 1), which are not a release. A revised form is on upstream main since 13 Dec, in no release yet."
      }
     ]
    },
    "Apache-2.0",
    "measured on 3 cards; source read and patched by us"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "**qwen4_fast** (Metal)",
    "the same engine on Apple silicon",
    "Objective-C++, Metal",
    "hand-written Metal kernels only [S `csrc/metal/engine_metal.mm:4-5`]",
    "one conversation",
    "DFlash2, suffix automaton [S `csrc/metal/sam_lookup.hpp:3-4`]",
    "int8 or bf16; PLE and cold experts read from SSD [S `csrc/metal/nvme_store.hpp:2-4`]",
    "Apache-2.0",
    "measured on M5 Max; source read"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "**LiteRT-LM**",
    "Google's on-device runtime",
    "C++, Python CLI",
    "CPU, GPU, \"npu\" (TensorRT-RTX on NVIDIA) [S `python/litert_lm/interfaces.py:89-109`]",
    "**one conversation, one request at a time** [S `python/litert_lm_cli/commands/serve/util.py:55,248-249`]",
    {
     "t": "none in the pack we ran [M 8 Dec]",
     "marks": [
      {
       "st": "pending",
       "what": "whether the runtime can draft for this model",
       "basis": "The pack we ran had no drafter [M 8 Dec]; section 8 lists speculation for this model as not yet read."
      }
     ]
    },
    "one cached conversation, reused only on an exact extension [S `util.py:111-112,494-530`]",
    "Apache-2.0",
    "measured on RTX 3090 and 4090; serve code read"
   ],
   "engines": [
    "litert"
   ]
  },
  {
   "cells": [
    "**Aldrise**",
    "fastest reading and serving on a DGX Spark",
    "CUDA C++, Python server",
    "CUDA sm_121a and sm_120a only [S `Makefile:2`]",
    "continuous batching to 64 [S `src/q4_engine.cu:738`]",
    "its own 16-token drafter or DFlash2, plus suffix-automaton copy [S `src/q4_engine.cu:5929,6702`]",
    "FP8 default; 8 prefix slots; **snapshots to NVMe** [S `src/q4_engine.cu:496-506,1900-2123`]",
    "Apache-2.0",
    {
     "t": "measured on DGX Spark; source read Also two dbench runs, the second stopped by us, and a replay study of a repeated-call loop [M 11 to 12 Dec, section 6A and Appendix A.13].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "**Magnitude**",
    "fit the machine it finds: tiers, tuning, memory that yields",
    "Rust, with CUDA, Metal and Vulkan kernels",
    "CPU, Metal, CUDA, Vulkan [D `inference/README.md:5-6`]",
    "one physical batch in flight, with fairness [D `inference/docs/engine/scheduling.md:3`]",
    "DFlash2 [S `inference/catalog/models.json:485-496`]",
    "dense, affine k8v4, rotated k4v4 [S `inference/engine/state/src/codec.rs:147-166`]; in-memory prefix cache",
    "Apache-2.0",
    {
     "t": "~~two requests measured on DGX Spark; source read~~ (superseded 12 Dec) sweeps measured on RTX 3090 and DGX Spark [M 11 to 12 Dec, Appendix A.1 and A.4]; source read",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "**Perence**",
    "many callers on Blackwell, from a flat weight image",
    "Rust, CUDA kernels",
    "sm_120a, sm_121a [D README:125-129]",
    {
     "t": "one-caller fast path, then a paged pool to 64 slots [S `prefix_and_caches.rs:2427`] Measured on the grid: one caller writes 60 to 83 tok/s at 8K to 127K fills; per-caller writing falls to 7 to 35 tok/s at four callers; the answer check failed in 5 cells, all at 16 or 32 callers [M 11 Dec, DGX Spark, Appendix A.9].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    },
    "DFlash2, MTP, hashed 3-gram and 6-gram lookup [S `suffix_drafter.rs:1-21`]",
    "FP8 or BF16, 16-token pages, radix-tree prefix cache, `.q4state` snapshots [S `kv_pool.rs:11-17`, `radix.rs:90`, `state_snapshot.rs:1,15`]",
    "MIT",
    {
     "t": "first start (the test client's own prompts) and the grid measured on DGX Spark; source read",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    }
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "cells": [
    "**qwengine**",
    "NVFP4 on older cards too, with a learned drafting controller",
    "C++20, CUDA",
    "sm_80 to sm_120a [S `CMakeLists.txt:4-10`]",
    "1 to 8 slots, batched decode [S `types.h:123-125`]",
    "MTP, tree MTP, DFlash2, lookup, auto [S `types.h:44-51`]",
    "K8V8, K8V4, BF16; 64-token pages shared by hash; host checkpoints [S `page_pool.h:3-14`]",
    "Apache-2.0",
    "source read; built for sm_86 (RTX 3090 class) on 13 Dec 2026 with its makers' preset, not yet run on a card [M, build only]"
   ],
   "engines": [
    "qwengine"
   ]
  },
  {
   "cells": [
    "**Basalt**",
    "Blackwell and DGX Spark, NVFP4 pack, experts spill to RAM",
    "C++, CUDA, Python server",
    "sm_120, sm_121 [S `CMakeLists.txt:72-75`]",
    "1 to 64 running [D `docs/models/qwen4-35b-a3b.md:89`]",
    "DFlash2 default, MTP, suffix lookup [D same page :88,119]",
    "fp16, int8, nvfp4; host-RAM streaming [S `kv_stream.cu:115-182`]; RAM checkpoints, optional disk",
    "MIT",
    "source read; not yet measured"
   ],
   "engines": [
    "basalt"
   ]
  },
  {
   "cells": [
    "**Basalt-Ada**",
    "Basalt on RTX 40-series",
    "as Basalt",
    "adds sm_89 [S `cmake/target_arch.cmake:25-27`]",
    "as Basalt [I: fork]",
    "as Basalt [I]",
    "adds k8v4 paged streaming [D README:12]",
    "MIT",
    "fork delta read; not yet measured"
   ],
   "engines": [
    "basalt-ada"
   ]
  },
  {
   "cells": [
    "**Radiance Omni**",
    "an AMD engine with a Blackwell plugin",
    "C++, HIP, CUDA",
    "AMD RDNA 2 to 4, CPU, sm_120 [S `libbw/CMakeLists.txt:53-59`]",
    "32 sequences default [D `GUIDE.md:130`]",
    "MTP, DFlash2, suffix [D README:73]",
    "bf16, i8, i6r, i4r, fp8; host-RAM streaming [D `KV-STREAMING.md:1-6`]",
    "Apache-2.0",
    "docs and some source read; not yet measured"
   ],
   "engines": [
    "radiance"
   ]
  },
  {
   "cells": [
    "**Yasakani**",
    "1M context inside 24 GB",
    "C++, CUDA, Python",
    "CUDA sm_70 to sm_121, ROCm, opt-in Vulkan [D `docs/ARCHITECTURE.md:156-166`]",
    {
     "t": "**one request at a time** for this model [D `docs/FAQ.md:528`]",
     "marks": [
      {
       "st": "not-present",
       "what": "more than one request at a time for this model",
       "basis": "D `docs/FAQ.md:528`"
      }
     ]
    },
    "DFlash2, n-gram lookup; rejection sampling [S `src/qwen4/engine_qwen4.hpp:1009-1012`]",
    "rotated 4-bit at 5,760 bytes a token [S `python/yasakani/resource_plan.py:58-59`]; host-RAM conversation cache",
    "Apache-2.0",
    "source read; not yet measured"
   ],
   "engines": [
    "yasakani"
   ]
  },
  {
   "cells": [
    "**Maya**",
    "identical arithmetic on every vendor's GPU",
    "C++, CUDA, HIP, SYCL",
    "CUDA, ROCm, Intel Arc, CPU [D `docs/qwen4moe/GPU_DESIGN.md:33`]",
    "up to 1,024 conversations [S `src/qwen4moe/q4_main.cpp:534-538`]",
    "MTP and lookup; rejection sampling [S `src/qwen4moe/q4_draft.h:7-25`]",
    "F16 or Q8; restore points; conversations saved to a file at quit [D `docs/qwen4moe/STATE.md`]",
    "MIT, but the Qwen4 engine carries an attribution licence [S `LICENSES.md:1-30`]",
    "source read; not yet measured"
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "**sushi**",
    "Apple silicon from 16 GB up, streaming from SSD",
    "Zig, Metal",
    "its own Metal engine [D README:5]",
    "joined decode rows, 32 on M5 [S `src/qwen4/qwen4_sched.zig:66-71`]; default 1 caller",
    {
     "t": "MTP default; prompt-lookup drafts [D `docs/engine-mtp.md:213-217`]",
     "marks": [
      {
       "st": "pending",
       "what": "whether DFlash2 is refused in source",
       "basis": "Stated by the makers only (section 3.3)."
      }
     ]
    },
    "16, 8, 6 or 4 bits; **content-addressed SSD prefix cache** [D `docs/engine-prefix-cache.md`]",
    "MIT (with a notice paragraph) [S `LICENSE:1-33`]",
    "measured on M5 Max; source read"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "**TensorFold**",
    "one engine family across Metal, CUDA and Vulkan",
    "Zig, Metal, CUDA",
    "hand Metal kernels, CUDA, Vulkan, ROCm [S `zig/kernels/`]",
    "up to 128 parallel streams in shared windows [S `native_host.zig:23`, `batch_state.zig:1`]",
    "MTP depth 4, DFlash2, copied drafts [S `native_host.zig:14,29,202`]",
    {
     "t": "bf16 only; RAM prompt cache; no disk tier for this model [S `native_host.zig:18-19`]",
     "marks": [
      {
       "st": "not-present",
       "what": "a disk tier for this model",
       "basis": "S `native_host.zig:18-19`"
      }
     ]
    },
    "Apache-2.0",
    "measured on M5 Max; source read"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "**oMLX**",
    "the MLX server with every option",
    "Python, Swift",
    "MLX plus custom Metal kernels [S `pyproject.toml:45-47`]",
    "continuous batching, 8 requests default [S `omlx/settings.py:353`]",
    "MTP, DFlash2, context copy [S `omlx/patches/mlx_lm_mtp/batch_generator.py:54-60,908`]",
    "2 to 8 bit options; **SSD cache on by default** [S `omlx/settings.py:418-419`]",
    "Apache-2.0",
    "measured on M5 Max; source read"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "**MTPLX**",
    {
     "t": "fastest single stream on a Mac A vertical stack: its own packs, and its own converter (\"Forge\") for building one from a checkpoint [M 12 Dec, section 7.4].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "Python, Swift, Objective-C++",
    "MLX, replayed by its own Metal executor [S `native/engine/engine.h:1-10`]",
    "serial by default; presets for more [S `mtplx/cli.py:1002-1127`]",
    "DFlash2 block drafts by default at 36 GB and up [D README:28]",
    "off, q8, q4 [S `mtplx/memory_plan.py:171`]; SSD session cache on by default [D README, 3.0.0; `serve --help`: `--ssd-session-cache {off,on,write-only}`], with a 100 GiB limit in a run of ours; its folder held 97.8 GiB in 551,754 files after two 12-story agent runs and a partial one (not attributed run by run), which a benchmark never reads back [M 12 Dec, M5 Max, 3.0.0]",
    "Apache-2.0, with a required \"Powered by\" notice [S `NOTICE`]",
    {
     "t": "measured on M5 Max (cool and empty, and in agent work); source read A first grid, on 3.0.1 with one caller, was taken on 12 Dec [M 12 Dec, Appendix A.5].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "**Splash**",
    "an Apple silicon engine built around each model: a trained DFlash2 draft paired with Metal kernels for that model's shapes [D README, 1.8.0]",
    "C++, Metal, a Python server [D `docs/internals.md`]",
    {
     "t": "Metal on an M3 or newer with macOS 26.4 or later; kernels ship precompiled [D README]. \"Eligible models use the Neural Engine for prefill when faster\"; `--disable-ane` reads on the GPU alone [D README] Not for this model: Neural Engine prefill is for dense FFNs only, and its status reported it off on the first start [D `docs/internals.md`; M 12 Dec].",
     "folded": "results of 12 Dec 2026, folded in on 12 Dec"
    },
    "batches concurrent requests; 4 at once by default, 1 to 8 (`--max-concurrent-requests`) [D `docs/server.md`]",
    {
     "t": "a DFlash2 draft matched to the model family, selected automatically [D README]",
     "marks": [
      {
       "st": "pending",
       "what": "whether it also drafts with the model's MTP head",
       "basis": "Not read."
      }
     ]
    },
    "INT8 by default, BF16, or NVFP4 for this model; cached prefixes reused; an SSD cache of up to 32 GiB, not kept across restarts unless asked; for this model the KV of a long request can stay on the SSD [D README, `docs/server.md`]",
    "Apache-2.0",
    {
     "t": "documents read at 1.8.0 [D]; a first start on the M5 Max with one caller and a 32K window, with the previous release's draft [M 12 Dec, Appendix A.15, A.16]",
     "folded": "results of 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "**qwen4-metal4**",
    "this one model on Apple silicon, as fast as the M5's matrix unit allows: its own Metal 4 kernels on a runtime taken from mometal [D README and `THIRD_PARTY_NOTICES.md` at `76923b3`]",
    "C++20, Objective-C++, Metal; Python for launching and for its weight converter [S]",
    "Metal 4 `matmul2d` kernels on an M5, a Metal 3 fallback for M1 to M4 that its makers parity-tested but did not benchmark [D README]. Its Neural Engine prefill path is skipped on an M5 by default [S `src/core/runtime.mm:80-88`]. Shaders are compiled from source at first start when the Metal offline toolchain is absent [S `CMakeLists.txt:170-172`]. At prefill only the routed experts and the hyper-connection mixers reach `matmul2d`: with its Tile288 weight cache on (default on large Macs) the dense projections take a simdgroup kernel, as do attention and the GDN recurrence [S `src/blocks/linear_exec.mm:355-464`, read 14 Dec; section 3, prefill]",
    "one request at a time: a single lock serialises every request's model access [S `src/server/server.cpp:1154`]. Its makers' \"4x concurrency\" figures are four requests queued through that one stream [I: from the lock]",
    "RadixArk's DFlash2 drafter (the drafting code adapted from mometal), a streak-adaptive draft length, prompt lookup on by default, and a 2-branch tree verify for greedy requests only. Greedy: a draft is kept only if it equals the target's argmax; sampled: rejection sampling against the drafter's own distribution [S `qwen4_spec.mm:793-990`, `sampler.cpp:686-832`]. Not bit-identical to the plain path: its own tree-verify parity test reports differences of 5e-5 to 1.9e-4 [D README]",
    "8-bit by default (`--kv-bits`), paged and grown as used up to a 1,048,576-token default window (`--max-seq`); radix KV cache and RAM snapshots from mometal; disk prefix cache only when a folder is given [S `qwen4.hpp:235-242`, `prefix_cache.hpp`]",
    "MIT, with mometal's MIT notice kept (the repository host reports no licence because of the added line [I])",
    {
     "t": "~~documents and parts of the source read at `76923b3` on 13 Dec [S/D]; build, first start and grid on the M5 Max queued, nothing measured yet~~ (superseded 13 and 14 Dec) grid on the M5 Max to a 1M window measured [M 13 Dec, Appendix A.19, A.20]; documents, then the prefill kernels and their dispatch read at `76923b3` [S 13 and 14 Dec]",
     "folded": "reading of 14 Dec 2026, folded in on 14 Dec"
    }
   ],
   "engines": [
    "qwen4metal4"
   ],
   "folded": "reading of 13 Dec 2026, folded in on 13 Dec"
  },
  {
   "cells": [
    "**uzu**",
    "a Rust engine for Apple silicon",
    "Rust",
    "Metal",
    {
     "t": "not yet read",
     "st": "pending"
    },
    {
     "t": "not yet read",
     "st": "pending"
    },
    {
     "t": "not yet read",
     "st": "pending"
    },
    "MIT",
    "README claims support [D]; not run"
   ],
   "engines": [
    "uzu"
   ]
  },
  {
   "cells": [
    "**vLLM** (stock, with the model makers' FP8 file)",
    "data-centre server; here the many-callers baseline",
    "Python, C++",
    "CUDA; published images for x86-64 and arm64 [M 11 Dec, registry manifests]",
    "requests batched together out of one shared pool of conversation memory; no caller limit set in its recipe (vLLM's default is 128) [D recipe]",
    "the model's own 3-token MTP drafter, on in its recipe [D recipe]",
    {
     "t": "8-bit or 4-bit conversation memory by flag [D recipe]",
     "marks": [
      {
       "st": "pending",
       "what": "prefix reuse and persistence",
       "basis": "Not read."
      }
     ]
    },
    "Apache-2.0",
    "recipe and pull requests read 11 Dec; not run. No release serves the model yet: the recipe asks for 0.36.0 or later \"(not released yet — nightly wheel)\" and the latest release was 0.35.0 [D recipe; M 11 Dec, releases page]. The FP8 file is 56.07 GiB [M 11 Dec, model host API], so of our hardware only the DGX Spark can hold it. A contributor's figures on a DGX Spark: 32.2, 134 and 209 output tok/s at 1, 8 and 32 callers, 256-token replies, thinking off [D vLLM pull request 71760; theirs, not ours]"
   ],
   "engines": [
    "vllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "**vLLM, a patched recipe for 24 GB** (`ChriZzn/Qwen4-35B-A3B-RTX3090`)",
    "the model inside one 24 GB card under vLLM",
    "Python: thirteen patches on a published vLLM image [D README:164-199 at `b76710d`]",
    "CUDA; its fast kernels test for the RTX 3090's architecture and nothing else [S patches 0002, 0003, 0012]",
    "16 requests at once sharing one pool [D]",
    "DFlash2 drafter on [D]",
    "4-bit store with a 491,520-token request limit, or FP8 with 262,144 [D]",
    "Apache-2.0",
    "repository read at `b76710d`, 11 Dec; ~~not run~~ run 12 Dec on an RTX 3090: our build of the recipe loaded the file in 3 min 43 s, accepted the 491,520 limit with a 504,721-token pool in 23.7 GB of card memory, answered right, and read 6,260 / wrote 216 tok/s at an 8K fill with one caller [M 12 Dec, A.17]. Its GPTQ INT4 file is 31.19 GiB, of which an 11.5 GB n-gram table stays in pinned host memory [M 11 Dec, model host API; D]. The weights are stored for rotated inputs, so only this recipe's patched build reads them correctly [D; S patch 0008]. Its makers call it \"not lossless\": the same top token as the original at 92.9 % of positions [D; theirs]"
   ],
   "engines": [
    "vllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "**SGLang**",
    "data-centre server",
    "Python, C++",
    "CUDA; published images for x86-64 and arm64 [M 11 Dec, registry manifests]",
    "continuous batching",
    {
     "t": "not yet read",
     "st": "pending"
    },
    {
     "t": "not yet read",
     "st": "pending"
    },
    "Apache-2.0",
    "cookbook page read 11 Dec; not run and not queued. Its DGX Spark section gives the FP8 file as about 56 GiB including a 19 GiB table [D]"
   ],
   "engines": [
    "sglang"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
