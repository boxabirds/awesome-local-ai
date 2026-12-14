/* data/comparisons.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  IEC.data.tables["architecture"] = {
 "id": "architecture",
 "title": "Architecture",
 "columns": [
  "Engine",
  "Process shape",
  "Where the model code lives",
  "What stands out"
 ],
 "engineCol": 0,
 "rows": [
  {
   "cells": [
    "llama.cpp",
    "one C++ server process",
    "a graph builder for this model, `src/models/qwen4exp.cpp`, 1,643 lines [S]",
    "general graph and backends; this model is one file among many"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Strata",
    "Python server driving tokenizer-less engine subprocesses over a line protocol [S `engine/src/q4lite/q4_serve.hpp:1-4`, `terminal/serve/server.py:6`]",
    "two engines in one repository: the GGUF engine and `strata-q4-lite` for its own packs [S `engine/src/q4lite/CMakeLists.txt:1-9`]",
    "the widest hardware range; hundreds of opt-in switches"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM",
    "one C++ server (`tqserve`) holding the engine: OpenAI, Anthropic and Responses routes, a chat page and a monitor on one port [D `docs/reference/options.md`; S `tools/tqserve.cpp:990`]",
    "per-model engines in one tree (`src/models/qwen/qwen4exp/`), with weight-format readers and KV codecs shared between them [D `docs/ARCHITECTURE.md`]",
    "reads a standard GGUF as it is: nothing converted on disk, nothing downloaded by the image; the experts are packed into pinned system memory at each start (17.4 GB built in 14 s on our RTX 3090 host) [D; M 11 Dec]. Exact mode is the default. 151 of 173 pull requests merged, 65 of the 151 opened by people other than the owner [M 12 Dec, repository host API]"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "qwen4_fast",
    "Python server, one native engine subprocess [S `tools/serve.py:39`]",
    "one 3,385-line CUDA file per weight track plus kernel headers; one 2,317-line Metal file",
    "CUDA graphs captured for every verify width at start [S `csrc/engine_iq.cu:2783`]"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "Aldrise",
    "FastAPI server talking to the engine over a Unix socket [S `server/server_ipc.py:7`]",
    "one engine file of over 10,000 lines",
    "separate weight sets for reading and writing [D README:89-99]"
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "Magnitude",
    "one Rust program; kernels compiled by its own \"Seismic\" compiler [D `inference/README.md`]",
    "per-family crates (`families/qwen4exp`) [S]",
    {
     "t": "scheduler, memory ledger and tuner are engine parts, not scripts At first start it tuned kernels against a time box and persisted them, ran background measurement jobs, and checked for updates online [M 11 Dec, observed, 0.3.22]. The tuning carries between starts: 385 s to ready on a fresh state against 69 s with its state kept on an RTX 3090, and 218 s against 45 s on a DGX Spark [M 11 to 12 Dec, 0.3.22, 32,768 window].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    }
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "Perence",
    "one Rust server with 11 crates; kernels are prebuilt CUDA binaries [S `Cargo.toml:3-15`]",
    "Rust orchestration, CUDA kernels",
    "flat weight image mapped at start [S `flat_image.rs:1-11`]"
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "cells": [
    "qwengine",
    "one C++ server (cpp-httplib) [S `http_server.cpp:161-173`]",
    "`src/{kernels,model,engine,serve}`",
    "reads the published safetensors directly [D README:5]"
   ],
   "engines": [
    "qwengine"
   ]
  },
  {
   "cells": [
    "Basalt family",
    "Python server, C++ engine",
    "per-model directories",
    "started as a fork of Strata (section 4)"
   ],
   "engines": [
    "basalt",
    "basalt-ada"
   ]
  },
  {
   "cells": [
    "Maya",
    "C++ engine with a written specification checked against llama.cpp [S `ref/llama.cpp-qwen4/README.md`]",
    "`src/qwen4moe/`",
    "one kernel source compiled for four vendors [D]"
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "sushi",
    "one Zig binary with a compiled Metal library [S `build.zig:156-157`]",
    "`src/qwen4`",
    "a static memory bill computed before load [D `docs/engine-memory-admission.md`]"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "TensorFold",
    "one Zig binary; \"serving needs no Python or MLX\" [D README:12-14]",
    "about 190 files in `zig/src/families/qwen4` [S]",
    "the same family code over Metal, CUDA and Vulkan [S `engine.zig:10`]"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "oMLX",
    "Python on MLX, with patches and a vendored model tree of about 17,000 lines [S `omlx/patches/mlx_vlm_qwen4_exp_compat/`]",
    "Python",
    "the most configurable; most speed features off by default [D, lab reading 9 Dec]"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "MTPLX",
    "Python on MLX, plus a native executor that records MLX's Metal launches and replays them [S `native/engine/engine.h:1-10`]",
    "Python and Objective-C++",
    {
     "t": "removes framework overhead without rewriting the model A vertical stack: it runs its own packs, and ships a converter (\"Forge\") that builds one from a checkpoint; Forge trains nothing: it quantises the body and the MTP head already in the checkpoint, then calibrates and verifies [D MTPLX 3.0.1 `commands/forge.py`, `commands/forge_qwen4_exp.py`; M 12 Dec, one build, section 7.4].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "Splash",
    "a Python HTTP server over a native runtime; a desktop app and a command-line tool [D `docs/internals.md`, README]",
    "shared runtime, scheduler, cache and API; per-model draft and kernel sets [D README, \"Design\"]",
    "weights are converted to the kernels' layouts as they load, with no copy on disk; reads GGUF and MLX checkpoints [D README]. A Neural Engine client on a private Apple framework [D `docs/internals.md`]"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "LiteRT-LM",
    "a Python `HTTPServer` around a compiled model pack [S `util.py:55`]",
    "inside the pack",
    "fixed-size prefill signatures compiled ahead [S `interfaces.py:471-476`]"
   ],
   "engines": [
    "litert"
   ]
  }
 ]
};

  IEC.data.tables["language"] = {
 "id": "language",
 "title": "Language and build",
 "columns": [
  "Engine",
  "Main languages by bytes",
  "Build",
  "Commits since 11 Nov",
  "Contributors",
  "Notes"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "S",
  "note": "GitHub API at each default branch, 11 Dec 2026 (the prose above the table says so)"
 },
 "rows": [
  {
   "cells": [
    "llama.cpp",
    "C++ (whole project)",
    "CMake",
    {
     "t": "not counted",
     "st": "pending"
    },
    {
     "t": "not counted",
     "st": "pending"
    },
    ""
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Strata",
    "C++ 39.8 MB, Python 22.2 MB, CUDA 13.9 MB",
    "CMake, C++20",
    "4,948",
    "388",
    "907 open pull requests"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM",
    {
     "t": "byte counts not read; the repository host lists C++ as the main language",
     "st": "pending"
    },
    "CMake; an official multi-architecture container image [D `docs/ARCHITECTURE.md`; M 11 Dec]",
    {
     "t": "",
     "st": "pending"
    },
    {
     "t": "not counted",
     "st": "pending"
    },
    "first release October 2026; repository created 2 Oct 2026 [M repository host API]. 151 of 173 pull requests merged; 65 of the 151 from people other than the owner (44 collaborators, 19 contributors, 2 others) [M 12 Dec, repository host API]"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "qwen4_fast",
    "CUDA 2.4 MB, Python 0.75 MB, C++ 0.22 MB, Metal 0.21 MB",
    "one `nvcc` command; only outside dependency is cuBLAS [S, lab build 10 Dec]",
    "93",
    "1",
    "repository created 6 Dec 2026"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "Aldrise",
    "CUDA 2.6 MB, C++ 0.25 MB, Python 0.16 MB",
    "Makefile, nvcc, cuBLAS",
    "6",
    "1",
    "repository created 8 Dec 2026"
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "Magnitude",
    "Rust 58.6 MB, TypeScript 11.5 MB, CUDA 2.9 MB, C++ 2.8 MB, Metal 1.4 MB",
    "Cargo and bun; packaged runs need no compiler [D]",
    "1,645",
    "21",
    ""
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "Perence",
    "Rust 9.9 MB, CUDA 1.6 MB",
    "Cargo; kernels by `nvcc -cubin`",
    "120 (all since 4 Dec)",
    "1",
    ""
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "cells": [
    "qwengine",
    "CUDA 1.5 MB, C++ 1.4 MB",
    "CMake presets",
    "67 (since 4 Dec)",
    "2 on the fork",
    ""
   ],
   "engines": [
    "qwengine"
   ]
  },
  {
   "cells": [
    "Basalt",
    "C++ 16.8 MB, Python 5.0 MB, CUDA 5.0 MB",
    "CMake",
    "3,487",
    "over 100",
    ""
   ],
   "engines": [
    "basalt"
   ]
  },
  {
   "cells": [
    "Basalt-Ada",
    "as Basalt",
    "CMake",
    {
     "t": "not counted",
     "st": "pending"
    },
    "3 fork authors seen",
    "196 commits ahead of Basalt, 218 behind"
   ],
   "engines": [
    "basalt-ada"
   ]
  },
  {
   "cells": [
    "Radiance Omni",
    "C++ 44.7 MB, HIP 11.5 MB, CUDA 1.6 MB",
    "CMake; kernels as plugins",
    "756",
    "36",
    ""
   ],
   "engines": [
    "radiance"
   ]
  },
  {
   "cells": [
    "Yasakani",
    "Python 7.3 MB, CUDA 3.5 MB, C++ 2.8 MB",
    "CMake",
    "428",
    "14",
    ""
   ],
   "engines": [
    "yasakani"
   ]
  },
  {
   "cells": [
    "Maya",
    "C++ 18.2 MB, CUDA 12.5 MB, Python 10.1 MB",
    "CMake",
    "1,853",
    "168",
    ""
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "sushi",
    "Zig 52.1 MB, Metal 0.45 MB",
    "Zig build",
    "1,729",
    "55",
    ""
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "TensorFold",
    "Zig 106 MB, TypeScript 16.7 MB, Metal 7.0 MB, CUDA 5.1 MB",
    "Zig build",
    "10,645",
    "218",
    ""
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "oMLX",
    "Python 27.5 MB, Swift 2.5 MB",
    "setuptools",
    "580",
    "443",
    ""
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "MTPLX",
    "Python 47.3 MB, Swift 7.2 MB, Objective-C++ 0.5 MB",
    "Python package plus CMake",
    "1,626",
    "53",
    ""
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "Splash",
    {
     "t": "byte counts not read; the repository host lists C++ as the main language",
     "st": "pending"
    },
    "precompiled Metal library; a disk image or Homebrew [D README]",
    {
     "t": "",
     "st": "pending"
    },
    {
     "t": "",
     "st": "pending"
    },
    "repository created 18 Sep 2026; 1.8.0 released 9 Dec 2026 [M repository host API]"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["prefill"] = {
 "id": "prefill",
 "title": "Prefill (reading the prompt)",
 "columns": [
  "Engine",
  "Chunk (tokens read per step)",
  "Weights during prefill",
  "Matrix product",
  "GDN layers over a chunk"
 ],
 "engineCol": 0,
 "rows": [
  {
   "cells": [
    "qwen4_fast, CUDA",
    "2,048 on 20 GB and more for windows to 262K, 1,024 to 524K, 512 above [S `csrc/engine_iq.cu:819`]",
    "**each matrix decoded once per chunk to fp16** [S `:689-690`]",
    "cuBLAS tensor-core GEMM [S `:693-704`]",
    "chunked \"WY\" form, chunk 64 [S `:2037`]"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast, Metal",
    "128 on 20 GB and more, else 64 [S `csrc/metal/engine_metal.mm:528-530`]",
    {
     "t": "3-bit codebook decoded inside the kernel loop [S `csrc/metal/kernels_iq.metal:319-330`] Decoding once per chunk instead, keeping the simdgroup multiply, is bit-identical in a synthetic self-check and made the dense kernels 1.12 to 1.26 times faster at 128-token chunks (decode is about 30 % of the kernel, the multiply about 70 %) [M 11 Dec, M2 16 GB, synthetic matrices, no model; an unpublished change of ours].",
     "folded": "11 Dec 2026 changelog"
    },
    {
     "t": "hand Metal kernels They use `simdgroup` multiply-accumulate only [S `csrc/metal/kernels_iq.metal`, `a44fa90`], which does not reach the M5 GPU's Neural Accelerators [D Apple; see the Apple silicon table below]. A reading path of ours through `matmul2d` reads 1,945 tok/s against 723 to 729 at a 47K prompt and changes replies; opt-in, off by default [M 12 Dec, M5 Max, Appendix A.14].",
     "folded": "11 Dec 2026 changelog",
     "marks": [
      {
       "st": "not-present",
       "what": "Metal 4 TensorOps (`matmul2d`)",
       "basis": "S `csrc/metal/kernels_iq.metal`, `a44fa90`: simdgroup multiply-accumulate only."
      },
      {
       "st": "pending",
       "what": "reading through `matmul2d` on the M5 family",
       "basis": "Work of ours in progress on 11 Dec; nothing measured."
      }
     ]
    },
    "serial over tokens [S, lab reading 11 Dec]"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "Strata",
    "`auto`: largest up to 8,192 that the expert cache can lend buffers for; its control app uses 4,096 [S `engine/src/program/generate.cpp:4218-4250`; D]",
    "fused int8 tensor-core kernels decode in-kernel [S `engine/src/prefill/moe_fused_iq.cu:4-21`]; otherwise fp16 then cuBLAS [S `engine/src/prefill/gemm.cu:1297,1504`]",
    "both",
    "serial scan by default; chunked form is opt-in [S `engine/src/prefill/kernels.cu:1323-1338`]"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM",
    {
     "t": "a long chat is read in chunks cut at message starts when the prompt cache is on [D `docs/reference/options.md`]",
     "marks": [
      {
       "st": "pending",
       "what": "the chunk size in tokens",
       "basis": "Not read."
      }
     ]
    },
    "quantised matrix-multiply kernels copied from llama.cpp, with tile loaders changed to read its own expert layout, launched directly per expert group from the prefill path, an idea it credits to Strata [S `NOTICE`, `third_party/ggml_mmq/NOTICE`]",
    "tensor-core quantised kernels on CUDA; on Apple GPUs a staged tile with one `matmul2d` per simdgroup, an idea it credits to Splash [S `NOTICE`]",
    {
     "t": "not yet read",
     "st": "pending"
    }
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "llama.cpp",
    "512 default; 1,024 read 14 % faster on an RTX 4090 and did not load at 128K [M 10 Dec]",
    {
     "t": "not yet read",
     "st": "pending"
    },
    "its own backends",
    {
     "t": "not yet read",
     "st": "pending"
    }
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Aldrise",
    "4,096 default, 32,768 maximum [S `src/q4_engine.cu:675`]",
    "FP8 dense, 3.25 bpw experts decoded in-kernel [I: file layout], optional NVFP4 prefill copy [D]",
    "cuBLAS and hand kernels",
    {
     "t": "not yet read",
     "st": "pending"
    }
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "Perence",
    "2,048 on discrete cards of 28 GiB and more [S `config_and_types.rs:1052-1077`]",
    "stay NVFP4; **activations also quantised to 4 bits** at batch 16 and more [S `moe_and_layers.rs:1150-1152`]",
    "cuBLASLt FP4 GEMM",
    "chunk-64 kernels [S `moe_and_layers.rs:6220-6260`]"
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "cells": [
    "qwengine",
    "4,096 [S `types.h:128`]",
    "experts decoded on the fly to BF16 [S `moe.h:190`]",
    "hand tensor-core kernels",
    "chunk 64 plus a recurrent tail [S `gdn.h:34-35`]"
   ],
   "engines": [
    "qwengine"
   ]
  },
  {
   "cells": [
    "Basalt",
    {
     "t": "not found for this model",
     "st": "pending",
     "note": "The snapshot of 11 Dec said \"not found\". No search is documented for it, so it is classed as pending analysis."
    },
    "FP4 products for reads of 1,024 tokens and more [D]",
    "hand kernels",
    {
     "t": "not yet read",
     "st": "pending"
    }
   ],
   "engines": [
    "basalt"
   ]
  },
  {
   "cells": [
    "Yasakani",
    "up to 512 on CUDA [S `src/qwen4/engine_qwen4.hpp:1864-1869`]",
    "computes on compressed codes [D]",
    "hand kernels",
    {
     "t": "not yet read",
     "st": "pending"
    }
   ],
   "engines": [
    "yasakani"
   ]
  },
  {
   "cells": [
    "Maya",
    "512 when set to auto [S `src/qwen4moe/q4_main.cpp:522-533`]",
    "GGUF bytes decoded in registers [D]",
    "hand kernels",
    {
     "t": "not yet read",
     "st": "pending"
    }
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "sushi",
    "512 to 8,192, default 4,096 [S `src/settings_resolve.zig:66-79`]",
    "wide prefill decodes a bank once to f16, then GEMM [S `src/exl3/trunk_gemm.zig:1-4`]",
    {
     "t": "hand Metal kernels",
     "marks": [
      {
       "st": "pending",
       "what": "whether its kernels use Metal 4 TensorOps (`matmul2d`)",
       "basis": "Changelog 11 Dec: not read."
      }
     ]
    },
    "exact sequential kernel in 12-token blocks [S `src/kernels/gdn_pipelined.metal:1-5`]"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "TensorFold",
    "16-row serving window; wider windows only with an opt-in Metal 4 path [S `native_admission.zig:32,78`, `native_host.zig:165-169`]",
    "weight-only quantisation, activations BF16 or FP32 [S `quant.zig:1`]",
    {
     "t": "hand Metal kernels",
     "marks": [
      {
       "st": "pending",
       "what": "whether its kernels use Metal 4 TensorOps (`matmul2d`)",
       "basis": "Changelog 11 Dec: not read. Its opt-in \"Metal 4 path\" [S] has not been opened."
      }
     ]
    },
    "chunked parallel form, chunk 64 [S `zig/kernels/metal/qwen4/gdn_chunk_nax.metal:1`]"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "oMLX",
    "2,048 [S `omlx/scheduler.py:2106`]",
    "MLX quantised matmul plus custom kernels [I: patch names]",
    {
     "t": "MLX MLX's Metal matmul dispatches to `steel_gemm_*_nax` kernels calling `matmul2d` when the GPU is M5-generation and macOS is 26.2 or newer, and to a simdgroup path otherwise [S MLX `backend/metal/matmul.cpp`, `kernels/steel/gemm/nax.h`, `mma.h`; added Nov 2025].",
     "folded": "11 Dec 2026 changelog",
     "marks": [
      {
       "st": "pending",
       "what": "whether oMLX's own Metal kernels use `matmul2d`",
       "basis": "Changelog 11 Dec: which of the faster Mac engines use TensorOps has not been read."
      }
     ]
    },
    "pipelined exact recurrence [I: sushi's notice says it was ported from oMLX]"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "MTPLX",
    "2,048; 4,096 with 48 GB or more [S `mtplx/generation.py:2709-2711`, 3.0.0]",
    "**Not decoded to memory.** Dense BF16/FP16 weights go to the accelerator as they are; 8-bit and 4-bit affine weights are dequantised in registers inside the accelerator kernel, tile by tile [S `mtplx/kernels/hc_prefill_nax.py:14-27`, 3.0.0; read for the hyper-connection kernel only]",
    {
     "t": "its own Metal kernels calling Apple's `matmul2d` (the M5 GPU's Neural Accelerators) on 64x64, 128x64 and 32x64 tiles, with a non-accelerator fallback for M1 to M4; 14 kernel files carry the `nax` suffix, among them attention, MoE and 8-bit matmul [S `mtplx/kernels/*nax*.py`, 3.0.0; file names read, one file read] Read further at 3.0.1 (14 Dec, the headers of the prefill kernels): routed experts sorted by expert and multiplied by MLX's sorted `gather_qmm` on the accelerator, with its own gate/up kernel that reads token rows in place through the sort's map instead of copying them [S `mtplx/moe_sorted_gather.py:1-30`, `mtplx/kernels/moe_sorted_gather_nax.py:21-45`]; a per-expert tile kernel that lets several 16-row groups share one dequantised weight tile, widens each simdgroup's output tile to 64 so one fragment load serves two products, and double-buffers dequantisation against the multiply, checked bit for bit against MLX's kernel at first use [S `mtplx/kernels/prefill_moe_tiles.py:21-75`]; its own accelerator attention for 256-wide heads, which MLX's accelerator attention does not cover [S/D `mtplx/kernels/prefill_attention_nax.py:1-30`]. Dense projections go through MLX's quantised matmul, which on an M5 runs MLX's accelerator kernel (64x64x64 tiles, 2x2 simdgroups, activations read from device memory into accelerator fragments, only weights staged) [S MLX 0.32.2 `backend/metal/kernels/quantized_nax.h:935-1065`; I for the routing from MTPLX's call]",
     "marks": [
      {
       "st": "pending",
       "what": "the bodies of the accelerator kernels",
       "basis": "File names read at 3.0.0; module headers of six prefill kernels read at 3.0.1, not their bodies."
      }
     ]
    },
    {
     "t": "~~a chunked parallel form on the accelerator exists [S file `mtplx/kernels/gdn_chunked_wy_nax.py`, 3.0.0; not read]~~ (read 14 Dec) chunked WY form, chunk 64, float32 state kept in threadgroup memory across chunks, two `matmul2d` kernels (a per-chunk precompute and a scan over chunks, one threadgroup per value head and 32-wide value tile), chunk factors stored in half with power-of-two scaling [S `mtplx/kernels/gdn_chunked_wy_nax.py:1-45`, 3.0.1, header read]",
     "marks": [
      {
       "st": "pending",
       "what": "the kernel bodies",
       "basis": "The module header was read [S]; the Metal source in it was not."
      }
     ]
    }
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "Splash",
    {
     "t": "2,048 [S `runtime/metal/abi/ExecutionGeometry.h:48`, `runtime/model/RuntimeArenas.hpp:41`, `9075511` = 1.8.0]; one chunk a command for a resident mixture of experts, four for streamed experts or KV [S `RuntimeArenas.hpp:50, 138-143`]",
     "folded": "source read 14 Dec 2026"
    },
    "weights dequantised once per threadgroup into a staged buffer [D `docs/internals.md`, \"GGUF tiles\"; the same design is described in tqLLM's `NOTICE`] Read in source 14 Dec: the bf16 tiles dequantise each K step into a half stage and run `matmul2d` on it [S `runtime/metal/kernels/common/gguf_staged_tile.h:11-25`]. **On an M5, prefill chunks above 64 rows are not dequantised at all:** activations are rounded to int8 per row and 64-input group, the weights' 4-bit codes go straight into int8 `matmul2d` fragments with int32 sums, and each group's affine scale and zero are folded in once in fp32 [S `kernels/prefill/gguf_prefill_int8.metal:1-24, 45-60`, `kernels/common/gguf_prefill_int8_tile.h:20, 58-66, 101-107`]; the experts take the same tile once a chunk's routes average six or more an expert, 192 rows at 8 of 256 experts [S `kernels/shared/moe_int8.metal:1-12`, `runtime/ops/KernelSelection.hpp:110`]. Its makers: the int8 tile 1.13 to 2.4 times faster than the bf16 tile, the expert passes 9 % less time per 2,048-row chunk on an M5 Max, time to the first token 12 to 13 % lower on an M5 Pro and next-token KL 2.3e-3 against bf16 prefill (most likely token unchanged at all 24 prefixes), both for Qwen3.6-35B-A3B MLX 4-bit, a model of this one's expert shape, not this model; off with `--activations bf16` [D `docs/internals.md:1471-1575`]",
    {
     "t": "`matmul2d` on the GPU's accelerator; an int8-activation path whose schedule is adapted from an oMLX kernel [D `docs/internals.md`; S `THIRD_PARTY_NOTICES`] For this model the Neural Engine does not read prompts: its status reports that path off, \"the target's FFN layers are not all dense\" [M 12 Dec, M5 Max, Appendix A.16]; its documents split prefill onto the Neural Engine for dense FFNs only [D `docs/internals.md`, \"Neural Engine prefill\"]. Read in source 14 Dec: every prefill product is on `matmul2d`: dense and expert projections (bf16 staged tiles, or the int8 tile above 64 rows) and attention, 32 query rows a threadgroup over 128-key tiles with one fp32 output tensor live [S `kernels/common/gguf_staged_tile.h:11-25`, `kernels/shared/dense_attention.metal:1-18`]; no prefill kernel uses `simdgroup` 8x8 matrices (counted over `runtime/metal/kernels`).",
     "folded": "results of 12 Dec 2026, folded in on 12 Dec; source read 14 Dec 2026"
    },
    {
     "t": "~~its release archive holds the engine as a binary and a compiled Metal library, no kernel source; the library names `prefill_gdn_scan` [...] [S names in `engine/splash.metallib`, 1.8.0, read 14 Dec; I: an int8 multiply on the accelerator, from the names]~~ (corrected 14 Dec: the engine's source is public in its repository under Apache-2.0; only the release archive lacks it, and the first reading wrongly took the archive for the whole) **Not chunked:** one threadgroup carries 16 rows of a value head's 128x128 state through the whole chunk in fp32, token by token, with blocks of 16 tokens of q, k, v, decay and beta staged in threadgroup memory while the next block is prefetched; no `matmul2d` [S `runtime/metal/kernels/prefill/gdn.metal:6-19`, `runtime/metal/abi/ExecutionGeometry.h:82`, `9075511`]",
     "folded": "source read 14 Dec 2026"
    }
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "qwen4-metal4",
    "2,048 where the working set is 22 GiB or more, else 512 [S `src/models/qwen4/qwen4_load.mm:232-234`, `76923b3`]",
    "4-bit affine weights dequantised into threadgroup memory inside each kernel, block by block, never written out [S `shaders/m4_matmul.metal:140-250`, `shaders/m4_moe.metal:82-200`]. MoE: router, top-8, a one-threadgroup bucket sort by expert, then work items of 64 rows of one expert (an expert's last 1 to 32 rows go to 32-row kernels), token rows read in place through the sort's map; from 512 rows the shared expert runs beside the router and the sort [S `src/models/qwen4/qwen4_moe.mm:1-15, 414-565`]",
    "`matmul2d` (64x32 and 64x64 tiles, 4 simdgroups, 32-deep blocks double-buffered, both operands staged in threadgroup memory) for routed experts and hyper-connection mixers [S `shaders/m4_moe.metal`, `shaders/m4_hc.metal`]. **Dense projections (attention q/k/v/o, GDN input and output) do not reach the accelerator on a large Mac by default:** with its Tile288 weight cache on (default where the working set is 22 GiB or more) `encode_linear` takes the cache's `tfc_lin_t288_tiled` kernel, simdgroup 8x8, and returns before the `matmul2d` kernel [S `src/blocks/linear_exec.mm:355-411` ahead of `:462-464`; `qwen4_load.mm:384-423`; `shaders/tfc/tfc_linear.metal:2110-2135`]; its start log on the M5 Max showed that cache active, 363 entries [M 13 Dec]. Attention: simdgroup 8x8, 24 query rows a tile; dense causal only up to about 2,050 tokens of context, then 512 selected blocks of 4 tokens [S `qwen4_branches.mm:1125-1178`, `qwen4_qsa.hpp:4-6`, `qwen4_qsa.mm:249-251`]. One command buffer per two layers, one CPU wait per chunk [S `qwen4_forward.mm:165, 354-360`]",
    "chunked WY form, chunk 64, float32 state, simdgroup 8x8 kernels (no `matmul2d` in `tfc_gdn.metal`); the z projection runs beside the recurrence [S `qwen4_branches.mm:693-698, 837-858`, `src/blocks/gdn_exec.mm:154-185`]"
   ],
   "engines": [
    "qwen4metal4"
   ],
   "folded": "reading of 14 Dec 2026, folded in on 14 Dec"
  },
  {
   "cells": [
    "LiteRT-LM",
    "fixed by the pack (for example 1,024) [S `interfaces.py:471-476`]",
    {
     "t": "inside the pack",
     "st": "pending",
     "note": "The snapshot says \"inside the pack\": the compiled pack has not been opened."
    },
    "TensorRT-RTX",
    {
     "t": "inside the pack",
     "st": "pending",
     "note": "The snapshot says \"inside the pack\": the compiled pack has not been opened."
    }
   ],
   "engines": [
    "litert"
   ]
  }
 ]
};

  IEC.data.tables["read-speed"] = {
 "id": "read-speed",
 "title": "Reading speed, same weight file, 32K prompt",
 "columns": [
  "Card",
  "qwen4_fast 0.3.1",
  "Strata 0.2.29 (KV int8)",
  "llama.cpp b12973 (no drafter)",
  "LiteRT-LM (a different pack)"
 ],
 "evidence": {
  "tag": "M",
  "note": "9 to 10 Dec; same weight file, same card, one caller, a 32K prompt"
 },
 "rows": [
  {
   "cells": [
    "RTX 3090",
    "5,420",
    "4,850",
    "3,480",
    "1,880"
   ]
  },
  {
   "cells": [
    "RTX 4090",
    "11,800",
    "not measured at 32K",
    "6,420",
    "3,340"
   ]
  }
 ]
};

  IEC.data.tables["decode"] = {
 "id": "decode",
 "title": "Decode and speculation",
 "columns": [
  "Engine",
  "Drafters",
  "How a draft is chosen",
  "Verification",
  "Exactness the makers state"
 ],
 "engineCol": 0,
 "rows": [
  {
   "cells": [
    "qwen4_fast",
    {
     "t": "**Drafts with DFlash2 and with copying; it does not use the model's MTP head** (a choice, not a gap: which drafter is better for this model has not been measured by us). Two guessers [S `csrc/engine_iq.cu`, about lines 2990-3072 at commit `9f4f8e7` of the fork behind qwen4_fast pull request #8 (section 1, \"Patches to qwen4_fast\")]: (1) DFlash2, a 5-layer block drafter, used with a small tree (width at most 4; verify passes of 4, 6 or 8); (2) prompt-lookup copying from a hash index of every 4-gram in the conversation [S `:2954-2976` at v0.4.0], plus a suffix-automaton lookup and grafting of 6 to 11-gram suffix matches",
     "marks": [
      {
       "st": "not-present",
       "what": "drafting with the model's MTP head",
       "basis": "S `csrc/engine_iq.cu`. A design choice, not a gap: which drafter is better for this model has not been measured by us."
      }
     ]
    },
    "on a lookup match it bets the text continues as before; the window starts at 8 and doubles on full acceptance to 16, 32, 64, 128 [S `:2976`]",
    "up to 128 rows in one captured graph on 20 GB and more [S `:811`]",
    "verification is exact: no difference from non-speculative output [S comment; D README]. A source comment claims 1,100 to 1,600 tok/s on code edits [D]. Ours: identical replies at temperature 0 between stock and patched builds [M 10 to 11 Dec], which tests our patch, not their claim"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "Strata",
    "MTP, DFlash2, 3-gram and 6-gram suffix lookup [S `engine/include/strata/spec/suffix_drafter.hpp:3-22`]",
    "lookup is taken only if its expected tokens per measured millisecond beat MTP's by 3 % [S `engine/src/spec/draft_policy.cpp:588-627`]",
    "T rows in one captured graph [S `engine/include/strata/core/verify.hpp:3-8`]",
    {
     "t": "greedy bit-identical [S comment]. Because timing picks the window, output repeats only with fixed cost tables [S `draft_policy.hpp:21-26`]. No sampled guarantee found",
     "marks": [
      {
       "st": "pending",
       "what": "a guarantee under sampling",
       "basis": "The snapshot says \"no sampled guarantee found\"; section 8 lists sampled exactness as not yet read, so no proper search is documented."
      }
     ]
    }
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM",
    "the model's MTP head by default; DFlash2 from a separate file; runs of text copied from the prompt and from the last four requests [S `decode_rules.hpp:1044-1050`; D; M 11 Dec: a prompt sent a second time ran at 553 to 645 tok/s, so a repeated benchmark prompt measures copying]",
    "the MTP chain stops below a draft probability of 0.75; three drafts a step, adaptive to five with one request, at most 7 with five or more callers [S `decode_rules.hpp:1080`, `153-166`]",
    "verify blocks compute every row as its single step would [D `docs/ARCHITECTURE.md`]; a DFlash2 block is verified as a tree [D]",
    "exact mode is the default: the same request gives the same text on every run, whatever the draft count, batch and what is on the card [D]. Two stated limits: with the prompt cache on, a reply \"can differ in the last digits\" from the same prompt read cold; and past 2,048 remembered tokens each step attends only the blocks the model's indexers pick [D `docs/reference/options.md`]. Sampling uses at most 16 candidates [D]"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "llama.cpp",
    "MTP head, plus draft options",
    "fixed depth; depth 2 beat 3, 4 and 6 on an RTX 4090 [M 10 Dec]",
    "second context",
    {
     "t": "not yet read",
     "st": "pending"
    }
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Aldrise",
    "own 16-token drafter, DFlash2, suffix automaton",
    {
     "t": "not yet read",
     "st": "pending"
    },
    "block verification called \"0-TV\" [D README:7]",
    {
     "t": "exact relative to its quantised target [D]. **But its shipped script caps routed experts** (`--moe-sam-ecap 32`) [S `scripts/serve_tp1.sh:80`], so the target may not be the unmodified model [I] Its verification is relaxed by default: `judge_max_bridges` is 2 [S `src/q4_engine.cu:762` at `42ec68e`]. Turning it off (0) did not change the repeated reply we studied (Appendix A.13) [M 11 Dec].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "Perence",
    "DFlash2, MTP (3 steps default), hashed lookup",
    "adaptive depth [S `dflash2.rs:89`]",
    "longest matching prefix; rejection sampling when sampling [S `spec_and_grammar.rs:2317-2320`]",
    "\"lossless\" [D]"
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "cells": [
    "qwengine",
    "MTP, tree MTP, DFlash2, lookup",
    "an online cost model that learns latency and acceptance and probes other widths [S `speculation.h:3-50`]",
    "longest argmax match; speculative sampling [S `head.h:183-194`]",
    "GDN verify is \"record and fold\", bit-identical to sequential steps [S `gdn.h:23-27`]"
   ],
   "engines": [
    "qwengine"
   ]
  },
  {
   "cells": [
    "Basalt",
    "DFlash2 default, MTP, suffix lookup",
    "online draft policy [S `draft_policy.hpp:8-17`]",
    "as Strata [I: shared history]",
    "greedy bitwise the same; not when batched with spilled experts [D]"
   ],
   "engines": [
    "basalt"
   ]
  },
  {
   "cells": [
    "Yasakani",
    "DFlash2, n-gram lookup",
    {
     "t": "not yet read",
     "st": "pending"
    },
    "rejection sampling [S `engine_qwen4.cpp:3958`]",
    "lossless under sampling [D]"
   ],
   "engines": [
    "yasakani"
   ]
  },
  {
   "cells": [
    "Maya",
    "MTP, lookup",
    {
     "t": "not yet read",
     "st": "pending"
    },
    "rejection sampling [S `q4_draft.h:7-25`]",
    "greedy equals plain decoding [S comment]"
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "sushi",
    {
     "t": "MTP (to 8 drafts), prompt lookup; DFlash2 refused on its Metal engine [D]",
     "marks": [
      {
       "st": "not-present",
       "what": "DFlash2 on its Metal engine",
       "basis": "D: the makers say it is refused."
      }
     ]
    },
    "adaptive depth from a measured cost table [D `docs/engine-mtp.md:264,301`]",
    "one rule: argmax below temperature 0.01, position-keyed draws above [S `src/sampler.zig:23-25`]",
    "each joined row bit-identical to solo [D]"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "TensorFold",
    "MTP depth 4, DFlash2, copied drafts",
    "fixed",
    "every accepted draft equals the undrafted token [D `docs/run-guide.md:72-76`]",
    {
     "t": "exact; MTP drafts only when one stream is active on Metal [S `native_host.zig:31-33`]",
     "marks": [
      {
       "st": "not-present",
       "what": "MTP drafting with more than one stream active on Metal",
       "basis": "S `native_host.zig:31-33`"
      }
     ]
    }
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "oMLX",
    "MTP, DFlash2, context copy",
    {
     "t": "not yet read",
     "st": "pending"
    },
    "row-exact verify for this family [S `batch_generator.py:54-60`]",
    "greedy equals drafter-off byte for byte [S comment]"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "MTPLX",
    "DFlash2 chains or trees",
    "`mtplx tune` measures each depth and saves the winner [D README:244-252]; a pack's `mtp_depth_max` is only a ceiling: the server launches at the pack's `mtp_depth_default` (Forge's verify stamps the fastest depth it measured), else a per-family default (Qwen4 MoE: 2, `MTPLX_QWEN4_MOE_DEFAULT_DEPTH`), and an explicit `--depth` wins [S MTPLX 3.0.1 `server/openai.py`, `commands/public.py`, `commands/forge.py` `_stamp_verified_depth_default`; read 12 Dec 2026]",
    "rejection sampling with residual correction [D]",
    "lossless at any temperature [D]; a lossy mode exists and is opt-in [S `mtplx/cli.py:1451-1472`]"
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "Splash",
    {
     "t": "a DFlash2 draft per model family [D README]",
     "marks": [
      {
       "st": "pending",
       "what": "MTP drafting and prompt-lookup copying",
       "basis": "Not read."
      }
     ]
    },
    "the rows a cycle verifies are chosen by expected accepted tokens per measured cost (`--verify-rows auto`) [D `docs/server.md`]",
    "draft and target run as one command in two parts; a verify block per lane (64 rows at four lanes, 128 at eight) [D `docs/internals.md`, `docs/server.md`]",
    {
     "t": "next-token agreement with llama.cpp of 97.83 to 98.14 % on the previous 35B model, with BF16 KV and the Neural Engine off [D README; theirs] Greedy output is not repeatable by default: `--verify-rows auto` trades it for speed, `all` restores it [D `docs/server.md`]; two identical temperature-0 requests differed from the first token [M 12 Dec, M5 Max, Appendix A.16]. Draft acceptance 0.336 over a session; 4.9 to 5.1 tokens a cycle on code, 2.5 on prose [M 12 Dec, M5 Max, Appendix A.16].",
     "marks": [
      {
       "st": "pending",
       "what": "an agreement measure for this model",
       "basis": "Not measured: no reference comparison was run on the first start of 12 Dec."
      }
     ],
     "folded": "results of 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["drafter-gain"] = {
 "id": "drafter-gain",
 "title": "What the drafter is worth",
 "columns": [
  "Engine, card",
  "Drafter off",
  "Drafter on",
  "Gain"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "9 to 10 Dec, grid prose, one caller, 8K fill"
 },
 "rows": [
  {
   "cells": [
    "qwen4_fast 0.3.1, RTX 3090",
    "176",
    "276",
    "57 %"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, RTX 4090",
    "204",
    "348",
    "71 %"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, RTX 3090 (MTP depth 2)",
    "116",
    "144",
    "24 %"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, RTX 4090",
    "137",
    "178",
    "30 %"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, DGX Spark",
    "62",
    "80",
    "29 %"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "TensorFold 1.4.2, M5 Max, 4-bit (copied drafts only)",
    "110",
    "112",
    "none on prose"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "tqLLM 3.1.0, RTX 3090, short fresh prompts, greedy, 600-token replies (MTP at its own depth)",
    "190 to 196 code; 189 to 190 prose",
    "294 to 314 code; 230 to 273 prose",
    "about 1.6 times on code, 1.3 on prose [M 11 Dec; three prompts each]. Makers publish 420.5 and 299.9 on this card class with their own prompts [D `docs/BENCHMARKS.md`]: not reached"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0, DGX Spark, the same test with other prompts",
    "74 code; 74 prose",
    "96 to 104 code; 82 to 86 prose (104 to 117 and 88 to 91 at `--draft-max 7`)",
    "about 1.35 times on code, 1.15 on prose [M 11 Dec]. Makers publish 165.6 at depth 7 on this machine class [D `docs/BENCHMARKS.md`]: not reached, best 117"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0, in conversation (sampled prose, 8K to 29K fills, 32,768 window)",
    "RTX 3090: 157 to 159. DGX Spark: 64 to 66",
    "RTX 3090: 175 to 210. DGX Spark: 76 to 82",
    "10 to 33 % on the RTX 3090; 16 to 26 % on the DGX Spark [M 11 to 12 Dec, Appendix A.1 and A.4]"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["kv-bytes"] = {
 "id": "kv-bytes",
 "title": "Bytes of conversation memory per token",
 "columns": [
  "Engine",
  "16-bit",
  "8-bit",
  "Mixed or 4-bit",
  "Source"
 ],
 "engineCol": 0,
 "evidenceCol": 4,
 "rows": [
  {
   "cells": [
    "Strata",
    "20,480",
    "10,560 (int8, fp8)",
    "8,160 (k8v4), 5,760 (q4_0)",
    "[D `docs/QWEN4_35B.md:85-86`; S `generate.cpp:1291`]"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "qwen4_fast",
    "20,810",
    "11,210",
    "6,090 (int4)",
    "[S, lab reading 11 Dec]"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "Yasakani",
    "21,120",
    {
     "t": "",
     "st": "pending",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "5,760 (rotated 4-bit)",
    "[S `resource_plan.py:58-59`]"
   ],
   "engines": [
    "yasakani"
   ]
  },
  {
   "cells": [
    "Aldrise",
    {
     "t": "",
     "st": "pending",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "10,240 (FP8)",
    {
     "t": "",
     "st": "pending",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "[D README:98]"
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "qwengine",
    "20,480",
    "10,320 (K8V8)",
    "8,040 (K8V4)",
    "[S `types.h:24-25`, times 10 layers: I]"
   ],
   "engines": [
    "qwengine"
   ]
  },
  {
   "cells": [
    "Basalt",
    {
     "t": "",
     "st": "pending",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "11,800 (int8)",
    "7,000 (nvfp4)",
    "[D]"
   ],
   "engines": [
    "basalt"
   ]
  },
  {
   "cells": [
    "Perence",
    {
     "t": "",
     "st": "pending",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "about 10,000 (FP8)",
    {
     "t": "4-bit refused [S `kv_pool.rs:11-17`]",
     "st": "not-present",
     "note": "4-bit KV is refused [S `kv_pool.rs:11-17`]."
    },
    "[I from a source comment: 786,432 tokens in about 7.6 GiB]"
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "cells": [
    "llama.cpp",
    "26.2 KiB of card memory per token, all included",
    "about 14 KiB predicted",
    "about 7.4 KiB predicted",
    "[M 8 Dec, RTX 3090, derived from a window sweep; the 8-bit and 4-bit figures are [I]]"
   ],
   "engines": [
    "llamacpp"
   ]
  }
 ]
};

  IEC.data.tables["kv-where"] = {
 "id": "kv-where",
 "title": "Where KV lives, prefix reuse, persistence",
 "columns": [
  "Engine",
  "Where KV lives",
  "Prefix reuse between turns",
  "Survives a restart",
  "Largest window we ran"
 ],
 "engineCol": 0,
 "rows": [
  {
   "cells": [
    "Strata",
    "pinned host RAM is authoritative; the card holds 4-cell pages behind a residency map with clock eviction, at least 20,480 cells [S `kv_stream.hpp:3-21`]",
    "RAM checkpoints, a parked-conversation cache with an SSD tier, slot files [D `docs/DETAILS.md:855-940`]",
    "yes [D]",
    "1M on an RTX 3090: 1,960 read, 88 write, next turn 2.0 s [M 10 Dec]"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM",
    {
     "t": "on the card; old pages move to host memory after a long prompt, 32,768 positions kept on the card (16,384 on small cards) [D `docs/ARCHITECTURE.md`]",
     "marks": [
      {
       "st": "not-present",
       "what": "an authoritative host copy of KV",
       "basis": "D `docs/ARCHITECTURE.md` at v3.1.0. A design choice, not a gap."
      }
     ]
    },
    "prompt cache on by default on a discrete card; up to N other conversations parked in host memory (`--prompt-park`; 8 on our RTX 3090 start) [D `docs/reference/options.md`; M 11 Dec]. Next turn 0.21 to 0.23 s to a 34K fill on an RTX 3090 and 0.33 to 0.37 s on a DGX Spark [M 11 to 12 Dec]",
    {
     "t": "not read",
     "st": "pending"
    },
    "262,144, the largest its makers name for this model: a 138K fill read at 4,692 tok/s on an RTX 3090 and 4,067 on a DGX Spark [M 11 to 12 Dec]"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "qwen4_fast",
    "on the card",
    {
     "t": "~~**none upstream**: every turn re-reads the conversation [S; M 9 Dec].~~ (superseded 13 Dec: upstream main has an opt-in prefix cache since pull request #22, merged 13 Dec, a revised form of the patch below [S pull request #22]; not measured by us) **none in any release, v0.4.0 and earlier**: every turn re-reads the conversation [S; M 9 Dec; I: v0.4.0 predates the merge]. With the prefix-cache patch (qwen4_fast pull request #8; section 1, \"Patches to qwen4_fast\"): next turn 0.2 to 0.5 s to 128K [M 10 Dec] On an RTX 4090 with qwen4_fast v0.3.1 + prefix-cache and thinking-budget patches: next turn 0.13 to 0.26 s to 127K, against 0.76 to 11.1 s for the release [M 11 Dec, Appendix A.12].",
     "marks": [
      {
       "st": "not-present",
       "what": "prefix reuse in a release (v0.4.0 and earlier)",
       "basis": "S; M 9 Dec. Present in the patched builds measured here, and on upstream main since 13 Dec (pull request #22), in no release yet."
      }
     ],
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    },
    {
     "t": "no",
     "st": "not-present",
     "note": "Follows from the prefix-reuse cell: the released engine caches nothing between turns [S]. The cell itself carries no tag in the snapshot."
    },
    "1M on an RTX 3090 (int8, int4, fp8); 512K on an RTX 4090 [M 9 Dec]"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "llama.cpp",
    "on the card or split",
    {
     "t": "RAM prompt cache, 32 checkpoints a slot; **reuse after a mid-conversation edit is switched off for this model** because its position encoding cannot shift [S `src/llama-kv-cache.cpp:1249-1251`, `tools/server/server-context.cpp:1452-1461`]",
     "marks": [
      {
       "st": "not-present",
       "what": "reuse after a mid-conversation edit, for this model",
       "basis": "S `src/llama-kv-cache.cpp:1249-1251`, `tools/server/server-context.cpp:1452-1461`: switched off because the position encoding cannot shift."
      }
     ]
    },
    "slot files [S]",
    "128K at 16 bits and 256K at 8 or 4 bits on 24 GB; 1M on the Spark [M 9 to 10 Dec]"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Aldrise",
    "on the device",
    "8 prefix slots, 12 GiB cap [S `src/q4_engine.cu:496-506`]",
    "**yes: `.asnap` files, written in the background, restored by mapping** [S `:1900-2123`]",
    "1M on the Spark: 6,600 read, 122 write, next turn 1.4 s [M 11 Dec]"
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "sushi",
    "unified memory",
    "SSD tier on by default: content-addressed blocks, budget capped at 20 GiB; recurrent-state checkpoints every 8,192 tokens [D `docs/engine-prefix-cache.md`]",
    "yes [D]",
    "1M on the M5 Max: 2,285 read, 92 write, next turn 3.3 s [M 10 Dec]"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "oMLX",
    "unified memory",
    "SSD tier \"auto\", half of free space; RAM tier off by default [S `omlx/settings.py:418-419`]",
    "yes [D]",
    "1M on the M5 Max, but the next turn took 552 s [M 9 Dec]; its disk cache reached 115 GiB during that run [M 9 Dec]"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "TensorFold",
    "unified memory, bf16",
    "RAM prompt cache, 16 GiB by default [D]",
    {
     "t": "no for this model [S]",
     "st": "not-present",
     "note": "No disk tier for this model [S `native_host.zig:18-19`]."
    },
    "1M loaded; fill measured to 565K [M 10 Dec]"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "MTPLX",
    "unified memory",
    "warm session bank and an SSD session cache [S `mtplx/cli.py`]",
    "yes [D]",
    {
     "t": "not measured",
     "st": "not-measured"
    }
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "Splash",
    "unified memory; for this model the KV of a long request can stay on the SSD cache while memory keeps an index and the blocks a step reads [D `docs/server.md`, \"KV on the SSD\"]",
    {
     "t": "\"reuses cached prefixes\" [D README]; replay points and checkpoints [D `docs/internals.md`, section names only] In memory on the first start: a repeat of a 29,392-token conversation reused 29,376 tokens and the next turn 0.05 s [M 12 Dec, M5 Max, Appendix A.16].",
     "folded": "results of 12 Dec 2026, folded in on 12 Dec"
    },
    "only with `--persistent-cache`; off by default [D README]",
    {
     "t": "1,048,576 with one caller, every fill to 1,023,882 passed, next turn 0.29 s there, the whole KV in memory and nothing on the SSD [M 14 Dec, M5 Max 128 GB, Appendix A.20]; 128K with 2, 4 and 8 callers [M 14 Dec, A.21]. ~~32K, the window asked, at one caller (fills to 29K) [M 12 Dec, Appendix A.15]; not probed above.~~ (superseded by the grid of 14 Dec) Its makers state up to 1,048,576 tokens \"when memory permits\" [D README], and its own plan said that would fit [M 12 Dec, its status]",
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
    "Perence",
    "paged pool on the card",
    {
     "t": "radix-tree prefix cache; `.q4state` snapshots; an SSD vault is defined but no use of it was found in the server [S `radix.rs:90`, `ssd_vault.rs:15-17`] In our run a conversation's checkpoint was saved after the reply, so an immediate follow-up re-read the prompt [M 11 Dec, engine log `session_cache_reused_tokens=0`].",
     "marks": [
      {
       "st": "not-found",
       "what": "a use of the SSD vault",
       "basis": "S `ssd_vault.rs:15-17` defines it; the server code was searched for a caller and none was located. It may be reached another way."
      }
     ],
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    },
    "snapshots [S]",
    {
     "t": "131K, the only window run [M 11 Dec]",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    }
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "cells": [
    "qwengine",
    "64-token pages on the card",
    "pages shared by hash; pinned-host checkpoints [S `page_pool.h:3-14`]",
    {
     "t": "not found",
     "st": "pending",
     "note": "The snapshot of 11 Dec said \"not found\". No search is documented for it, so it is classed as pending analysis."
    },
    {
     "t": "not measured",
     "st": "not-measured"
    }
   ],
   "engines": [
    "qwengine"
   ]
  },
  {
   "cells": [
    "Basalt, Radiance Omni",
    "host RAM authoritative with a resident map [S Basalt `kv_stream.cu:115-182`; D Radiance]",
    "RAM checkpoints, optional disk [D]",
    "optional [D]",
    {
     "t": "not measured",
     "st": "not-measured"
    }
   ],
   "engines": [
    "basalt",
    "radiance"
   ]
  },
  {
   "cells": [
    "Yasakani",
    "on the card, rotated 4-bit",
    "host-RAM conversation cache [D]",
    {
     "t": "not found",
     "st": "pending",
     "note": "The snapshot of 11 Dec said \"not found\". No search is documented for it, so it is classed as pending analysis."
    },
    "not measured (its claim: 1M in 24 GB [D])"
   ],
   "engines": [
    "yasakani"
   ]
  },
  {
   "cells": [
    "Maya",
    "on the card",
    "restore points; conversations saved at quit [D]",
    "yes [D]",
    {
     "t": "not measured",
     "st": "not-measured"
    }
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "Magnitude",
    "per-store ledger",
    {
     "t": "in-memory prefix cache valued by prefill saved [S `prefix_cache.rs:1-24`] Next turn 0.07 to 0.09 s at a 32,768 window on an RTX 3090 and 0.12 to 0.14 s on a DGX Spark; on the RTX 3090 it was 80 s at a 127K fill in a 131,072 window [M 11 to 12 Dec].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "not found",
     "st": "pending",
     "note": "The snapshot of 11 Dec said \"not found\". No search is documented for it, so it is classed as pending analysis."
    },
    {
     "t": "~~context compaction at 90 % of the window [M 11 Dec, observed]~~ (corrected 12 Dec: over its API the window is a hard limit and nothing is compacted; 0.9 is the ratio it gives to agents it connects [M 11 Dec, RTX 3090]). RTX 3090: a 1,048,576 window loaded and answered to a 278K fill (reading 1,121 tok/s, writing 23, next turn 251 s), then reading fell to 689 tok/s at a 565K fill. DGX Spark: 262,144 passed to a 260K fill; at 524,288 reading fell to 522 tok/s at a 504K fill, so that window counts as unusable there [M 11 to 12 Dec, Appendix A.1 and A.4]",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "LiteRT-LM",
    "inside the pack",
    "one conversation; another caller wipes it [M 8 Dec]",
    {
     "t": "no",
     "st": "pending",
     "note": "The snapshot says \"no\" without a tag. The serve code read shows one cached conversation in memory [S, section 2]; persistence was not looked for."
    },
    "262K [M 9 Dec]"
   ],
   "engines": [
    "litert"
   ]
  }
 ]
};

  IEC.data.tables["moe"] = {
 "id": "moe",
 "title": "Mixture-of-experts handling and the PLE table",
 "columns": [
  "Engine",
  "Experts that do not fit on the device",
  "Hot-expert logic",
  "PLE table (about 11 GB)"
 ],
 "engineCol": 0,
 "rows": [
  {
   "cells": [
    "Strata",
    "all experts in pinned RAM; ranked ones on the card; **the CPU computes misses** [S `engine/include/strata/core/expert_cache.hpp:3-22`]; a file tier with router-predicted prefetch on Linux [D]",
    "adaptive swaps; prefill borrows the top cache slots and refills them [S `generate.cpp:1031-1032`]",
    "never resident: unbuffered 4 KiB SSD reads with a row cache [S `engine/include/strata/ngram/ple_reader.hpp:3-16`]"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM",
    "a bank of expert slots per layer on the card and the whole set packed in pinned system memory, rebuilt from the GGUF at each start; a miss is a copy, not a CPU computation, in exact mode [D `docs/ARCHITECTURE.md`, `docs/SUPPORTED.md`]. On our 24 GB card and on the DGX Spark every expert was resident (256 of 256 slots a layer) [M 11 Dec]",
    "the next layer's experts are predicted and fetched ahead; a prompt that needs more memory borrows the experts' and refills it afterwards, first the experts the end of the prompt used [D `docs/ARCHITECTURE.md`]",
    "held in pinned system memory (11.5 GB on our RTX 3090 host) [M 11 Dec]; on the Mac build the next chunk's rows are fetched on a host thread [D]"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "qwen4_fast",
    "hot experts on the card, cold ones computed by AVX2 code on the CPU (8 and 12 GB tiers) [D README; S `csrc/cpu_moe_iq.hpp` exists]",
    "an adaptive cache that reports hits and swaps [S `csrc/engine_iq.cu:1879-1880`]",
    "host RAM on CUDA; SSD reads with an LRU on Metal [S `csrc/metal/nvme_store.hpp:2-4`]"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "llama.cpp",
    "whole expert layers on the CPU (`--n-cpu-moe`) [S `common/arg.cpp:2741-2763`]",
    "an optional device cache of recently used host experts (`--moe-cache-mib`, default off) [S `src/llama-moe-cache.h:44-51`]",
    "host lookup, rows gathered per token [S `src/models/qwen4exp.cpp:1404-1406,1549`]"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Magnitude",
    {
     "t": "three tiers: device, host, file [S `inference/engine/executor/src/experts/mod.rs:1-28`] On a DGX Spark with 128 GB everything was resident and nothing was streamed [M 11 Dec], so the tiers were not exercised by us.",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    },
    "placement ranked by expected uses; prefetch from an interest ledger fed by router hints [S `experts/reuse.rs:1-27`, `experts/interest.rs:1-23`]",
    "host table or a streamed row cache [S `streamed_table.rs:1-28`]"
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "Maya",
    "card, pinned RAM and drive tiers in a measured hot order [S `src/qwen4moe/q4_dev_tiers.h:5-24`]",
    "a per-machine profile",
    "gathered on the host; never uploaded [D]"
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "Basalt",
    "experts that do not fit stay in RAM [D]",
    "heat-driven swaps into the card [S `src/core/expert_tier.cpp`]",
    "read from SSD with a row cache [S `ple_reader.cpp:43,106`]"
   ],
   "engines": [
    "basalt"
   ]
  },
  {
   "cells": [
    "sushi",
    "streamed through a per-layer LRU under a memory budget; positioned reads coalesced to 64 MiB [S `src/expert_io.zig:261-262,489`]",
    "prefetch workers [S `src/expert_stream/prefetch.zig:25,27`]",
    "never resident: uncached reads and a row cache [S `src/engram_store.zig:2`]"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "oMLX",
    "optional offload: a resident fraction in LRU slots, the rest read from the original file [S `omlx/patches/moe_expert_offload.py:1-10`]",
    "LRU",
    "mapped automatically when the file exceeds 70 % of RAM [S]"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "MTPLX",
    {
     "t": "not found",
     "st": "pending",
     "note": "The snapshot of 11 Dec said \"not found\". No search is documented for it, so it is classed as pending analysis."
    },
    {
     "t": "not found",
     "st": "pending",
     "note": "The snapshot of 11 Dec said \"not found\". No search is documented for it, so it is classed as pending analysis."
    },
    "read-only mapping with residency checks and parallel cold reads [S `native/engine/ple_ssd.h:4-20`]"
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "Splash",
    {
     "t": "experts can stream; only the experts the active rows route are loaded and predicted [D `docs/server.md`, `docs/internals.md`] On the M5 Max, 128 GB, all routed experts were resident (17,281 MiB, `--expert-memory auto`) [M 12 Dec, M5 Max, Appendix A.16].",
     "folded": "results of 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "not yet read",
     "st": "pending"
    },
    {
     "t": "read from the SSD through a host row cache by default (`--ple-memory`); `off` loads the whole 11.5 GB table [D `docs/server.md`] Seen on the first start: 10,986 MiB stayed on disk, a 199 MiB row cache [M 12 Dec, M5 Max, Appendix A.16].",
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
    "Aldrise, Perence, qwengine, Yasakani",
    {
     "t": "**everything resident** [S Aldrise `src/q4_weight_loader.cpp:1188-1201`; I for the others: no spill path found]",
     "marks": [
      {
       "st": "not-present",
       "what": "a spill path in Aldrise",
       "basis": "S `src/q4_weight_loader.cpp:1188-1201`: everything is resident."
      },
      {
       "st": "pending",
       "what": "a spill path in Perence, qwengine and Yasakani",
       "basis": "The snapshot infers \"everything resident\" from \"no spill path found\" without naming a search; section 8 lists Yasakani's expert placement as not read."
      }
     ]
    },
    {
     "t": "Perence has hot-expert reordering with no caller found [S `expert_layout.rs:1`]",
     "marks": [
      {
       "st": "not-found",
       "what": "a caller of Perence's hot-expert reordering",
       "basis": "S `expert_layout.rs:1` defines it; no caller was located in the source read."
      }
     ]
    },
    "Aldrise copies it to the GPU; Perence and qwengine map it; Yasakani keeps it in host RAM [S, files as cited in section 2]"
   ],
   "engines": [
    "aldrise",
    "perence",
    "qwengine",
    "yasakani"
   ]
  },
  {
   "cells": [
    "TensorFold",
    {
     "t": "SSD experts exist for another model only [D]",
     "st": "not-present",
     "note": "The makers say SSD experts exist for another model only [D]."
    },
    {
     "t": "not for this model",
     "st": "na",
     "note": "No expert spill for this model [D], so there is no hot-expert logic to describe."
    },
    "mapped table with page advice [S `ple_rows.zig:1`]"
   ],
   "engines": [
    "tensorfold"
   ]
  }
 ]
};

  IEC.data.tables["moe-naive"] = {
 "id": "moe-naive",
 "title": "Whole expert layers on the CPU (the naive approach)",
 "columns": [
  "Card",
  "0 of 41 layers in RAM",
  "8 of 41",
  "20 of 41",
  "41 of 41"
 ],
 "evidence": {
  "tag": "M",
  "note": "9 Dec, llama.cpp b12973, whole expert layers on the CPU, MTP drafter, 8K fill"
 },
 "rows": [
  {
   "cells": [
    "RTX 3090: read / write tok/s",
    "3,470 / 144",
    "1,225 / 79",
    "596 / 51",
    "275 / 31"
   ]
  },
  {
   "cells": [
    "RTX 4090: read / write tok/s",
    "6,760 / 178",
    "2,370 / 125",
    "169 / 68",
    {
     "t": "not summarised",
     "st": "pending"
    }
   ]
  }
 ]
};

  IEC.data.tables["weights"] = {
 "id": "weights",
 "title": "Weight encodings",
 "columns": [
  "Family",
  "Bits a weight",
  "Who reads it",
  "Notes"
 ],
 "rows": [
  {
   "cells": [
    "Unsloth GGUF (UD-IQ4_XS and others)",
    "about 4.3 for IQ4_XS [I: 29.8 GiB file]",
    {
     "t": "llama.cpp, Strata, qwen4_fast (repacked without loss [D]), Maya, Basalt-Ada (converted), Magnitude (some) Also tqLLM, as it is, and Splash [D; tqLLM M 11 Dec]. Magnitude reads UD-IQ4_XS in place [M 12 Dec, A.17].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "the one file several engines share: our like-for-like comparisons use it"
   ]
  },
  {
   "cells": [
    "GSQ-RCO GGUF (IQ2, IQ3)",
    "2 to 3",
    "Strata, Maya, Magnitude, qwen4_fast",
    "calibrated low-bit files from another publisher [D]"
   ]
  },
  {
   "cells": [
    "NVFP4 (published safetensors, or each maker's pack)",
    "4, with FP4 tensor-core products on Blackwell",
    "qwengine, Perence, Basalt, Aldrise (as a prefill copy), Magnitude, qwen4_fast's Blackwell track",
    "allows 4-bit activations too, which changes results [S Perence; D Strata PR]"
   ]
  },
  {
   "cells": [
    "Maker's own low-bit packs",
    "3.25 (Aldrise QTIP), 2.25 to 4 (sushi STQ), Strata packs (4.85 for \"Balanced\"), Yasakani `.yskn`, Radiance trellis codes",
    "that engine only",
    {
     "t": "cannot be compared like for like with anything Whether a user can build such a pack decides what happens when a fine-tune of the model appears: section 7.4.",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ]
  },
  {
   "cells": [
    "MLX affine 4-bit and 8-bit",
    "4, 8",
    {
     "t": "oMLX, TensorFold, (MTPLX has its own packs) Also Splash, and tqLLM's Mac build (MXFP4) [D].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "the shared file on Apple silicon"
   ]
  },
  {
   "cells": [
    "LiteRT pack",
    {
     "t": "not read",
     "st": "pending"
    },
    "LiteRT-LM",
    ""
   ]
  }
 ]
};

  IEC.data.tables["goals"] = {
 "id": "goals",
 "title": "Driving goals",
 "columns": [
  "Engine",
  "The goal its design serves",
  "What it gave up for it",
  "Evidence of the goal"
 ],
 "engineCol": 0,
 "rows": [
  {
   "cells": [
    "qwen4_fast",
    "fastest output for one conversation",
    "it serves one conversation and had no prefix cache until patched (upstream main has one since 13 Dec, in no release yet). Whether the speed requires either is not established",
    "343 to 352 tok/s on an RTX 4090, 276 to 296 on an RTX 3090, prose [M 9 to 10 Dec]; makers' headline 564 to 780 \"average\" on those cards [D]"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "Strata",
    "cover every card and every window size",
    "simplicity: its recommended setup differs per card and has hundreds of switches",
    "1M on 24 GB [M]; community receipts from 6 GB laptops to the Spark [D]"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM",
    "output that is the same on every run, from the standard file a user already has",
    "its makers' own table has another engine writing faster behind every prompt from 2K to 261K on the same card, and tqLLM reading faster from 128K [D `docs/BENCHMARKS.md`; theirs]",
    "exact mode on by default; reads the standard GGUF with nothing converted [D; M 11 Dec]"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "llama.cpp",
    "generality",
    "single-stream speed on this model",
    "best multi-caller scaling we measured: 188 / 276 / 398 / 529 tok/s at 1 / 2 / 4 / 8 callers on an RTX 4090 [M 9 to 10 Dec]"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Aldrise",
    "reading and serving speed on one machine class",
    "portability (two CUDA targets); possibly the unmodified model (expert caps) [I]",
    "8,000 tok/s reading flat to 138K on the Spark [M 11 Dec]"
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "Magnitude",
    "adapt to whatever machine and memory pressure it finds",
    {
     "t": "not yet clear",
     "st": "pending"
    },
    {
     "t": "kernel search at first load, memory ledger, three expert tiers [S]. Its \"low-resource\" position is our reading of its design, not a tested claim Not exercised on the DGX Spark: everything fitted in 128 GB [M 11 Dec].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    }
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "Perence",
    "many callers on Blackwell",
    "older cards; 4-bit KV",
    {
     "t": "64 slots [S]. On the Spark: 613 tok/s total writing at 32 callers with short prompts, 0 wrong of 32, against the makers' 520 [D]; one stream 66 to 73 against the makers' 99 to 103 [D] [M 11 Dec, first start]. An issue reporting garbled answers under concurrency was closed on 9 Dec [D] On the grid, with conversations of 8K to 127K: 60 to 83 tok/s for one caller; per-caller writing 7 to 35 at four callers and 7 to 10 at 32; the answer check failed in 5 cells, all at 16 or 32 callers [M 11 Dec, Appendix A.9]. So the 613 holds for short prompts only.",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    }
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "cells": [
    "Yasakani",
    "the largest window in 24 GB",
    "concurrency (one request at a time)",
    "5,760 bytes a token [S]; 1M in 23.05 GiB [D]"
   ],
   "engines": [
    "yasakani"
   ]
  },
  {
   "cells": [
    "Maya",
    "the same answer on every vendor's hardware",
    {
     "t": "not yet clear",
     "st": "pending"
    },
    "\"canonical\" arithmetic [D]; a specification kept against llama.cpp [S]"
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "sushi",
    "Macs down to 16 GB",
    "DFlash2 on its Metal engine",
    "a 2.25-bit pack streamed from SSD for 16 GB Macs [D]; best multi-caller totals we measured on the M5 Max [M 10 Dec]"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "TensorFold",
    "one code base for every backend",
    "KV precision options and disk persistence for this model",
    "lowest next-turn time on the Mac, 0.12 to 0.2 s [M 10 Dec]"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "oMLX",
    "a configurable MLX server",
    "speed by default: drafting and KV compression are off unless set per model [D]",
    "reaches 1M; next turn at 1M was a full re-read [M 9 Dec]"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "MTPLX",
    "fastest single stream on a Mac",
    "callers (serial by default)",
    "208 tok/s cool and empty [M 10 Dec]; 123 in agent work [M 10 to 11 Dec]"
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "Splash",
    "speed on a Mac for one model at a time, by building around that model: a trained draft and kernels for its shapes [D README]",
    {
     "t": "repeatable greedy output, by default: `--verify-rows auto` is faster and makes greedy and seeded output vary [D `docs/server.md`; M 12 Dec, two identical requests differed from the first token]",
     "folded": "results of 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "its makers' figures are for other models (the previous 35B: 175 to 209 tok/s against llama.cpp's 66 to 69 on the same GGUF) [D README; theirs]; none for this model was read Ours for this model, one caller on an M5 Max: 187 to 200 tok/s writing at fills of 8K to 29K, the fastest of the four Mac engines on those rows [M 12 Dec, Appendix A.15; different files, drafts and dates per row].",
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
    "LiteRT-LM",
    "a portable compiled pack",
    "callers and prefix reuse, by design [S]",
    "writing barely falls with context: 153 to 135 tok/s from 8K to 128K on an RTX 4090 [M 9 Dec]"
   ],
   "engines": [
    "litert"
   ]
  }
 ]
};

  IEC.data.tables["concurrency"] = {
 "id": "concurrency",
 "title": "Concurrency totals",
 "columns": [
  "Engine, hardware, weights",
  "1",
  "2",
  "4",
  "8",
  "16",
  "32",
  "Model, from source",
  "Makers' figure [D]"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "dates as shown in each row; makers' figures in the last column are [D]"
 },
 "rows": [
  {
   "cells": [
    "llama.cpp b12973, RTX 4090, UD-IQ4_XS, MTP [9 to 10 Dec]",
    "188",
    "276",
    "398",
    "529",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "slots, continuous batching",
    ""
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, RTX 3090, UD-IQ4_XS, no drafter [9 Dec]",
    "114",
    "184",
    "262",
    "350",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "",
    ""
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, DGX Spark, UD-IQ4_XS, MTP [9 Dec]",
    "84",
    "128",
    "168",
    "217",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "",
    ""
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29, RTX 3090, UD-IQ4_XS, no drafter; best cell across its three KV settings [9 to 11 Dec]. In the int8 series alone: 347 at 8, 319 at 16, 298 at 32",
    "188",
    "261",
    "370",
    "368",
    "319",
    "298",
    "the release is capped at a window of 8 rows a step; more callers are served in groups",
    "618 -> 2,309 at 32 callers on an RTX 5090 with a 64-row build and 95-token replies (open pull request 9141)"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "`strata-q4-lite` 0.1.77, RTX 4090, Balanced pack, MTP [10 Dec]",
    "114",
    "79",
    "43",
    "16",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "behaved as one conversation",
    "185 single stream on this card"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, RTX 4090 [9 Dec]",
    "246",
    "245",
    "240",
    "242",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "queues",
    ""
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "LiteRT-LM, RTX 4090 [9 Dec]",
    "102",
    "102",
    "103",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "queues, and wipes the other caller's cache",
    ""
   ],
   "engines": [
    "litert"
   ]
  },
  {
   "cells": [
    "Aldrise 5.9.2, DGX Spark, 3.25 bpw [11 Dec]",
    "141",
    "143",
    "190",
    "241",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "continuous batching to 64",
    "562 at 8 callers"
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "sushi 1.9.3, M5 Max, STQ 4 bpw [10 Dec]",
    "154",
    "192",
    "251",
    "296",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "joined rows",
    ""
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.5, M5 Max, 4-bit [10 Dec]",
    "155",
    "180",
    "190",
    "226",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "continuous batching",
    ""
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "TensorFold 1.4.2, M5 Max, 4-bit [10 Dec]",
    "107",
    "137",
    "186",
    "241",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "shared windows",
    ""
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "Perence `0a29cc6`, DGX Spark, NVFP4, DFlash2 [11 Dec]. **Not the grid**: the test client's own prompts, temperature 0, thinking off",
    "66 to 73",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "613 with short prompts; 166 with 4K prompts and 256-token replies",
    "paged pool to 64",
    "99 to 103 single stream, 520 at 32 callers"
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "engines": [
    "perence"
   ],
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "Perence `0a29cc6`, DGX Spark, NVFP4, DFlash2 [11 Dec]. **The grid, and per caller, not totals**: 8K fills, thinking off, answers checked",
    "80.9 per caller",
    "55.3 per caller",
    "35.2 per caller",
    "24.4 per caller",
    {
     "t": "16.3 per caller; **answer check failed**",
     "marks": [
      {
       "st": "pending",
       "what": "what the wrong replies contain",
       "basis": "One or two callers in this cell did not return their own code. The replies have not been read yet: garbled, empty, or another caller's."
      }
     ]
    },
    "9.6 per caller",
    "64 slots sharing one KV pool of 49,152 pages (7,800 MiB) [M 11 Dec, engine log]; slots do not each hold a full window [I]",
    "as the row above. Its makers' figures were not taken under the grid's conditions"
   ]
  },
  {
   "cells": [
    "tqLLM 3.1.0, RTX 3090, UD-IQ4_XS, MTP drafter, 131,072 window, 8K conversations [11 Dec]",
    "182",
    "142",
    "123",
    "197",
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "`--np N`: one batch, the window divided evenly [D]. Two and four callers total less than one, in every window run; not explained",
    "none published for several callers on this model"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0, RTX 3090, the same with the drafter off [11 Dec]",
    "159",
    "213",
    "279",
    "209",
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "as above",
    ""
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0, DGX Spark, UD-IQ4_XS, MTP drafter, 131,072 window, 8K conversations [12 Dec]",
    "77",
    "85",
    "101",
    "103",
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "as above. Drafter off: 65, 93, 106, 151",
    ""
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Magnitude 0.3.22, DGX Spark, its NVFP4 pack, DFlash2, 131,072 window, 8K conversations [12 Dec]",
    "66",
    "76",
    "103",
    "71",
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "one physical batch in flight, with fairness [D]. At 8 callers each wrote 13 to 17 tok/s at every fill; with 69K-token conversations 4 of the 8 returned the item asked for from mid-conversation, and 6 of 8 at 127K [M 12 Dec]",
    ""
   ],
   "engines": [
    "magnitude"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Magnitude 0.3.22, RTX 3090, the same [11 Dec]",
    "149",
    "159",
    {
     "t": "failed",
     "st": "not-measured",
     "note": "The 4-caller cell returned no timings at an 8K fill."
    },
    {
     "t": "failed",
     "st": "not-measured",
     "note": "All 8 callers received HTTP 500 at an 8K fill."
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "as above",
    ""
   ],
   "engines": [
    "magnitude"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["thinking"] = {
 "id": "thinking",
 "title": "Thinking control",
 "engineCol": 0,
 "folded": "11 Dec 2026 changelog",
 "columns": [
  "Engine",
  "How effort is set",
  "Thinking-token budget",
  "Default sampler when the client sends none",
  "Thinking measured in agent work",
  "With a budget"
 ],
 "rows": [
  {
   "engines": [
    "qwen4fast"
   ],
   "cells": [
    "qwen4_fast",
    "a chat-template argument only [S `tools/serve.py` 796-812, 829-866, 2443-2445; fork commit `9f4f8e7`, same in the 0.3.1 image]",
    {
     "t": "none in the released engine [S same lines]. With the thinking-budget patch (off by default; section 1, \"Patches to qwen4_fast\") the server closes the thinking block at a set number of thinking tokens and the reply continues to its answer. **Added 13 Dec:** the patch was merged into upstream main as pull request #14 on 13 Dec; no release has it yet (v0.4.0, 10 Dec, is the latest)",
     "folded": "results of 11 Dec 2026, added after the first version of this page",
     "marks": [
      {
       "st": "not-present",
       "what": "a thinking-token budget in a release (v0.4.0 and earlier)",
       "basis": "S `tools/serve.py` 796-812, 829-866, 2443-2445"
      }
     ]
    },
    "temperature 1.0 in thinking, 0.7 otherwise, top_p 0.95, top_k 20 [S same lines]",
    "story 2 total 526,600 characters of thinking; longest single think 132,700. The planning reply of one story took about 20,000 tokens when it finished (2 runs) and was cut off at the 32,768 limit when it did not (3 replies in 2 runs); a cut-off reply's thinking is not carried into the next request (next prompt 30,684 tokens against 29,021), so the model starts the same plan again [M 10-11 Dec, RTX 4090, one run; 0.3.1, UD-IQ4_XS weights, int8 KV; pi, one caller, 131K window, thinking \"low\", reply limit 32,768 tokens]",
    {
     "t": "Replay of the failing requests: with no budget, thinking ran to the 32,768 limit with no action in 4 of 4; with budgets of 4,000 to 16,000, 28 of 28 forced closes continued to a tool call; the re-read cost 1 to 3.7 s [M 11 Dec, RTX 3090 and RTX 4090, the thinking-budget patch]. In dbench: section 6A Three full dbench runs with a budget of 12,000 (series in progress, 3 of 5 complete): run 1 new work 66 of 71, cumulative 70 of 75; run 2 new work 66 of 71, cumulative 72 of 75; run 3 new work 63 of 71, cumulative 71 of 75; against cumulative 69 and 64 of 75 (new work 57 and 51 of 71) without it [M 11 to 12 Dec, RTX 4090, section 6A].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    }
   ]
  },
  {
   "engines": [
    "mtplx"
   ],
   "cells": [
    "MTPLX",
    {
     "t": "a server flag (`--reasoning-effort auto|low|medium|high|xhigh`) sets the level for requests that name none, and a request's own `reasoning_effort` overrides it for that request. Its request log gives what each request resolved to: with the flag at `low`, a request naming none resolved to `low` and one naming `xhigh` to `xhigh`; with the flag at `xhigh`, both resolved to `xhigh` [M 12 Dec, M5 Max; 3.0.0 with its Optimized Quality pack, and 3.0.1 with a pack of the Swift fine-tune built by its converter; one start each, a handful of requests]. The server reports the model's own default as `high` [M 12 Dec, its `/health`]. \"Codex may send `reasoning.effort: \\\"xhigh\\\"`; MTPLX resolves it against the loaded model\" [D README, 3.0.0]",
     "marks": [
      {
       "st": "pending",
       "what": "how a level changes the prompt, and what `medium` maps to for this model",
       "basis": "the source was not read for it; only the resolved level in the request log was observed"
      }
     ]
    },
    {
     "t": "accepts a client thinking budget under four spellings; applies none when the client sends none [S `mtplx/server/openai.py` `_client_thinking_budget`, 3.0.0]",
     "marks": [
      {
       "st": "not-present",
       "what": "a server-side default budget",
       "basis": "S `mtplx/server/openai.py` `_client_thinking_budget`, 3.0.0"
      }
     ]
    },
    {
     "t": "",
     "st": "pending"
    },
    "story 2 total 143,200 and 189,900 characters; longest single think 38,100 and 34,800 [M 10-11 Dec, M5 Max, two runs; 3.0.0, its Optimized Quality pack; same client settings]",
    {
     "t": "",
     "st": "not-measured",
     "note": "No run of ours sent MTPLX a budget."
    }
   ]
  },
  {
   "engines": [
    "magnitude"
   ],
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "Magnitude",
    {
     "t": "",
     "st": "pending"
    },
    {
     "t": "",
     "st": "pending"
    },
    {
     "t": "thinking defaults to high [M 11 Dec, observed at first start, 0.3.22]; the sampler was not read",
     "marks": [
      {
       "st": "pending",
       "what": "its default sampler",
       "basis": "Not read."
      }
     ]
    },
    {
     "t": "",
     "st": "not-measured"
    },
    {
     "t": "",
     "st": "not-measured"
    }
   ]
  },
  {
   "engines": [
    "perence"
   ],
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "Perence",
    {
     "t": "",
     "st": "pending"
    },
    {
     "t": "",
     "st": "pending"
    },
    {
     "t": "thinking is on at high effort unless turned off [M 11 Dec, observed at first start]",
     "marks": [
      {
       "st": "pending",
       "what": "its default sampler",
       "basis": "Not read."
      }
     ]
    },
    {
     "t": "",
     "st": "not-measured"
    },
    {
     "t": "",
     "st": "not-measured"
    }
   ]
  },
  {
   "cells": [
    "Aldrise",
    "nothing named means high [S `tokenizer-compat/chat_template.jinja:103`]; the server has no flag for a default. ~~In the image we built, a request's top-level `reasoning_effort` did not reach the prompt and only `chat_template_kwargs.reasoning_effort` changed it [M 11 Dec, DGX Spark; S `server/server_ipc.py:203-212, 1345`]~~ True of 5.9.2 in its makers' image, which lacks the package the model's own tokenizer code needs, so the server fell back to the plain template. **V8.0.1** runs in `vllm/vllm-openai:qwen4`, where the model's own tokenizer code loads: a top-level `reasoning_effort` and `chat_template_kwargs.reasoning_effort` gave the same reply at low and at high, and a request naming nothing was served at high [M 14 Dec, DGX Spark, temperature 0; S `server/server_ipc.py:1982-2011` at `ede4e1b`]",
    "the engine ends thinking itself at 12,288 thinking tokens or on a loop it detects, at most twice a reply, and at effort low also at half the reply's limit [S `src/q4_engine.cu:8032-8035, 8801-8803, 8826`]. It writes the end-of-thinking token wherever the model is and signals nothing to its server [S `src/q4_engine.cu:8030-8084, 8799-8829`; `server/server_ipc.py:1120-1131, 1387-1415`], so the thinking a client stores can stop mid-sentence. The guards count within one reply [S `src/q4_engine.cu:6968-6990`]",
    "temperature 0.6, top_p 0.95, top_k 20 [S `server/server_ipc.py:721-731`]; inside thinking its makers' script sets 0.93 whenever the request's temperature is above zero [S `scripts/serve_tp1.sh:75`, `src/q4_engine.cu:775`]. Sampling draws from the 32 most likely tokens [S `src/q4_engine.cu:6265`; I: that `top_k` 0 therefore means 32]",
    "in one dbench run the engine ended thinking itself 25 times in two stories (2 at the cap, 23 on a detected loop) [M 11 Dec, DGX Spark]. After its first cut in a story, the model ended its own thinking unfinished in 749 of 896 later replies; with the cut thoughts trimmed before the client stored them, in 2 of 97 [M 12 Dec, Appendix A.13]",
    {
     "t": "its built-in cap was not varied",
     "st": "not-measured"
    }
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM",
    "off unless asked (`--reasoning off` is the default); a request turns it on with `enable_thinking` or a `reasoning_effort` other than none, off or medium [D `docs/reference/options.md`; S `tools/serve/session.hpp:177-184`; M 11 Dec]",
    "a server default (`--reasoning-budget`) and a per-request `reasoning_budget`, with an optional message inserted when the budget ends the thinking [D `docs/reference/options.md`]. At a budget of 64 the thinking stopped mid-sentence and the reply went on to its full answer; at 48 with a tool offered it went on to the tool call [M 11 Dec, RTX 3090, two requests]",
    "greedy unless the request sets a temperature [D]",
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not in agent work",
     "st": "not-measured"
    }
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Splash",
    "follows the model's default (high for this model) unless the server sets `--default-reasoning-effort` or `--reasoning-effort`; this model's template takes `xhigh`, `high`, `low` and `off` [D `docs/server.md`]",
    {
     "t": "a thinking-token budget is documented [D `docs/server.md`, \"thinking token budget\"]",
     "marks": [
      {
       "st": "pending",
       "what": "how the budget closes a thought",
       "basis": "Section title and one sentence read; Documents read at 1.8.0 only; nothing run."
      }
     ]
    },
    {
     "t": "",
     "st": "pending"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    }
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ],
 "note": "The same model thought 2 to 4 times more per story under qwen4_fast than under MTPLX. Cause not isolated: weights, KV precision, sampler and history rendering all differ [I]. For the engines with no row here, thinking control has not been read: in the coverage matrix they are pending analysis."
};

  IEC.data.tables["apple-matmul"] = {
 "id": "apple-matmul",
 "title": "Apple silicon: routes to the matrix-multiply unit",
 "folded": "11 Dec 2026 changelog",
 "evidenceCol": 2,
 "columns": [
  "What",
  "Fact",
  "Evidence"
 ],
 "rows": [
  {
   "cells": [
    "The unit",
    {
     "t": "M5, M5 Pro and M5 Max GPUs carry a \"Neural Accelerator\" in each GPU core",
     "marks": [
      {
       "st": "pending",
       "what": "whether any other chip has the unit",
       "basis": "Apple names the M5, M5 Pro and M5 Max [D]; other chips are pending confirmation."
      }
     ]
    },
    "[D Apple newsroom, 15 Oct 2025 and Mar 2026]"
   ]
  },
  {
   "cells": [
    "The only route from a hand-written shader",
    "Metal 4 TensorOps: `matmul2d` in Metal Performance Primitives, with cooperative tensors",
    "[D Apple tech talk 111432; MSL specification 4.1 section 2.4 and table 7.3]"
   ]
  },
  {
   "cells": [
    "What does not reach it",
    "`simdgroup_matrix` (8x8; half, float, bfloat; no integer types) and ordinary arithmetic. Apple's demo shows the simdgroup version at 0 % accelerator use and TensorOps \"over four times faster\", and tells authors of simdgroup kernels to move",
    "[D Apple tech talk 111432; MSL specification 4.1 section 2.4 and table 7.3]"
   ]
  },
  {
   "cells": [
    "Data types `matmul2d` takes",
    "char, half and float (Metal 4), bfloat (26.1), uchar (26.4), and 4-bit, FP8 and 2-bit with scale planes (macOS 27)",
    "[D MSL 4.1 table 7.3; WWDC 2026 session 330]"
   ]
  },
  {
   "cells": [
    "MLX",
    "its Metal matmul dispatches to `steel_gemm_*_nax` kernels calling `matmul2d` when the GPU is M5-generation and macOS is 26.2 or newer, and to a simdgroup path otherwise",
    "[S MLX `backend/metal/matmul.cpp`, `kernels/steel/gemm/nax.h`, `mma.h`; added Nov 2025]"
   ]
  },
  {
   "cells": [
    "MTPLX",
    "14 kernel files call `matmul2d` (hyper-connection, attention, MoE, 8-bit matmul, a chunked GDN form), with fallbacks for M1 to M4; quantised weights are dequantised in registers inside the accelerator kernel and never written out as a dense matrix",
    "[S MTPLX 3.0.0 `mtplx/kernels/hc_prefill_nax.py:14-27` and file names; one file read]"
   ]
  },
  {
   "cells": [
    "qwen4_fast, Metal build",
    {
     "t": "~~simdgroup multiply-accumulate only in v0.4.0. Work of ours to read through `matmul2d` on the M5 family is in progress; nothing is measured~~ (superseded 12 Dec) The released build uses simdgroup multiply-accumulate only. A reading path of ours through `matmul2d` (opt-in, not upstream) reads a 47K prompt at 1,945 tok/s against 723 to 729. It is not bit-identical: against the exact path, the same first reply token in 36 of 52 prompts and the same 64 tokens in 3 of 52, and two builds of the fast path that differ only in rounding differ from each other by as much. On the makers' own corpus its perplexity is 5.681 against 5.699 [M 12 Dec, M5 Max, Appendix A.14]",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "[S `csrc/metal/kernels_iq.metal`, `a44fa90`; M 12 Dec]"
   ]
  },
  {
   "cells": [
    "tqLLM, Mac build",
    "a staged prefill tile with one `matmul2d` per simdgroup per step, weights dequantised once per threadgroup; reimplemented from Splash's design for its own 4-bit layout",
    "[S tqLLM `NOTICE` at v3.1.0; the kernel itself not read]"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Splash",
    "dequantises weights into threadgroup memory for `matmul2d`; an int8 path feeds `matmul2d` fragments, on a schedule adapted from an oMLX kernel. Also the only engine here that documents reading prompts on the Neural Engine, through a private framework and for dense models",
    "[D Splash 1.8.0 `docs/internals.md`; S `THIRD_PARTY_NOTICES`; M 12 Dec, one first start on an M5 Max: the Neural Engine path was off for this model, as the documents say for a mixture of experts (Appendix A.16)] Source read 14 Dec at `9075511`: on an M5 every prefill product, dense, expert and attention, is a `matmul2d` kernel, and above 64 rows dense and expert projections run int8 x int8 with int32 sums, the 4-bit weight codes fed in undecoded [S `kernels/common/gguf_prefill_int8_tile.h:58-66, 101-107`]"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec; source read 14 Dec 2026"
  },
  {
   "cells": [
    "qwen4-metal4",
    "`matmul2d` at prefill for routed experts and hyper-connection mixers only. Its dense projections have a `matmul2d` kernel too, but with its Tile288 weight cache on (the default on a Mac with a working set of 22 GiB or more, and active in our runs) they take a simdgroup 8x8 kernel instead; attention and the GDN recurrence are simdgroup 8x8 kernels. By the model's shapes the dense projections are about 53 % of the weight multiply-adds per prompt token (1.28 of 2.44 billion; the hyper-connection mixers and the attention indexer left out) [I: from the model's configuration]",
    "[S `76923b3`: `src/blocks/linear_exec.mm:355-464`, `src/models/qwen4/qwen4_load.mm:232-234, 384-423`, shader files counted for `matmul2d` and `simdgroup_*8x8`; M 13 Dec, its start log on an M5 Max: \"Tile288 dense cache ready (1.14 GiB mapped, 363 entries)\"]"
   ],
   "folded": "reading of 14 Dec 2026, folded in on 14 Dec"
  },
  {
   "cells": [
    "sushi, TensorFold, oMLX's own kernels",
    {
     "t": "",
     "st": "pending",
     "note": "Which of the faster Mac engines use TensorOps has not been read."
    },
    ""
   ]
  },
  {
   "cells": [
    "Other units",
    "the Neural Engine is reached through Core ML only, and CPU SME through direct instructions or Accelerate; neither from shader code",
    "[D Core ML `MLComputeUnits`; I for exclusivity]"
   ]
  },
  {
   "cells": [
    "Does the accelerator explain the reading gap on an M5 Max (about 800 against 3,000 tok/s)?",
    {
     "t": "inferred in part, not measured Now measured for one engine: the same build reads 2.7 times faster through `matmul2d` (1,945 against 723 to 729 tok/s at 47K) [M 12 Dec, M5 Max].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "[I]"
   ]
  }
 ]
};

  IEC.data.tables["spark-single"] = {
 "id": "spark-single",
 "title": "DGX Spark, one caller: writing speed in conversation, with each engine's file and window",
 "columns": [
  "Engine, version",
  "Weight file",
  "Window",
  "Writing tok/s, one caller",
  "Taken at",
  "Evidence"
 ],
 "engineCol": 0,
 "evidenceCol": 5,
 "rows": [
  {
   "cells": [
    "Aldrise 5.9.2",
    "its makers' 3.25 bits-per-weight pack",
    "131,072",
    "132 to 155",
    "8K to 127K fills, thinking off, its own drafter",
    "[M 11 Dec]"
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Perence `0a29cc6`",
    "NVFP4 (46.9 GB) with DFlash2",
    "131,072 across 64 slots, FP8 KV",
    "60 to 83",
    "8K to 127K fills, thinking off",
    "[M 11 Dec, Appendix A.9]"
   ],
   "engines": [
    "perence"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "llama.cpp b12973",
    "Unsloth UD-IQ4_XS (4-bit GGUF)",
    "windows to 1M, 16-bit KV",
    "64 to 80 with the MTP drafter (62 to 52 without)",
    "8K to 128K fills; taken before the grid asked for thinking off",
    "[M 9 Dec, Appendix A.4]"
   ],
   "engines": [
    "llamacpp"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0",
    "Unsloth UD-IQ4_XS, as it is",
    "32,768, bf16 KV",
    "76 to 82 with the MTP drafter (64 to 66 without)",
    "8K to 29K fills, thinking off, sampled prose",
    "[M 12 Dec, Appendix A.4]"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Magnitude 0.3.22",
    "its own NVFP4 pack with DFlash2",
    "32,768",
    "61 to 72",
    "8K to 29K fills, thinking off, state kept from an earlier start",
    "[M 12 Dec, Appendix A.4]"
   ],
   "engines": [
    "magnitude"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
