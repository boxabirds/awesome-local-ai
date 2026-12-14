/* data/gaps.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  IEC.data.tables["gaps"] = {
 "id": "gaps",
 "title": "Gaps by engine",
 "columns": [
  "Engine",
  "Not yet read",
  "Not yet measured"
 ],
 "engineCol": 0,
 "meta": true,
 "rows": [
  {
   "cells": [
    "llama.cpp",
    "GDN and prefill code paths; whether the device expert cache handles this model; the MTP acceptance rule; lines of code",
    "a Mac run (the like-for-like line with the cards); 8-bit and 4-bit KV on the RTX 3090; the device expert cache beyond one tuning run; the build we measured is older than the source read"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Strata",
    "whether `--prefill auto` is the default for this model; sampled exactness; release build flags; which of its engines serves this model on Metal",
    {
     "t": "its recommended Balanced pack beyond one card and 278K; DFlash2; the tuning step; pull request 9141 with the drafter on, beyond 8 callers, and its freeze figures; the RTX 5090 laptop (does not start there until the NVIDIA driver is 580.65 or newer); the Spark; 16 and 32 callers on anything but one series",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    }
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM",
    "prefill chunking and the GDN form; its KV codecs; its sparse attention past 2,048 tokens and what it does to answers; the Mac build; most of the source (documents and notices were the main reading)",
    "why two callers total less than one with the drafter on; an RTX 4090 and a Mac; windows above 262,144; `--exact off`; a DFlash2 drafter; quality (no dbench run); the faulty replies at temperature 1 on the DGX Spark (2 of 19, too few to call)"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "qwen4_fast",
    "the NVFP4 track (`csrc/engine.cu`); the CPU expert path; the Metal claims in section 3.3 were read by us on 11 Dec and only spot-checked for this report",
    {
     "t": "fp8 and bf16 KV in agent work; `--mode dflash2`; small-card tiers; the prefix cache on the RTX 5090 laptop grid; a second run of agent work; why int8 KV reads 1M at less than half the int4 speed ; what caps the model's thinking in agent work (the effort level is a template argument only) ; a full dbench series with the thinking-budget patch (running); what closing the thinking block early costs on problems that need the thinking; the cause of 1 divergent reply in 64 with the KV follow-up; `matmul2d` reading in the Metal build (in progress, nothing measured) Since 12 Dec: the drafter-ring fix on cards of 10 to 15 GiB (its longer chunk was not exercised); the makers' quality gates for the `matmul2d` reading path; the Metal prefix cache with int8 and int4 KV; runs 4 and 5 of the thinking-budget series.",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    }
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "LiteRT-LM",
    "KV type, expert handling and speculation for this model",
    "the RTX 5090 laptop at full power; a newer nightly"
   ],
   "engines": [
    "litert"
   ]
  },
  {
   "cells": [
    "Aldrise",
    "GDN prefill; how drafts are chosen; what the expert caps do to output; the makers' weight bundle",
    {
     "t": "quality of its 3.25 bpw weights with expert caps; its headline 562 at 8 callers under its conditions; long fills with several callers (two failures to explain) why agent runs fall into repeated-call loops more often here than under the other engines we ran (Appendix A.13); three of five dbench runs (the series was stopped).",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "Magnitude",
    "prefill chunk size; KV bytes per token; whether this model gets the 8-bit and 4-bit KV codec in practice; its container image",
    {
     "t": "~~everything but two requests: a grid, callers, windows, SSD streaming, the tuning's effect ; a sweep on a 24 GB card at large windows (being prepared)~~ (superseded 12 Dec: sweeps on an RTX 3090 and a DGX Spark are in Appendix A) why reading falls and the next turn lengthens past a 69K fill on the RTX 3090; why the 524,288 window was unusable on the DGX Spark under a 100,000 MB limit; the 4- and 8-caller failures on the RTX 3090; SSD streaming (never forced); ~~the standard 4-bit GGUF it also loads~~ (12 Dec: UD-IQ4_XS measured at a 32K window, A.1 and A.17; larger windows and the fine-tune's file in progress); drafter acceptance, which 0.3.22 does not report; quality.",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "Perence",
    "whether the SSD vault and expert reordering are used; the PLE path on large cards; the source read (`c1e4bd91`) is not the commit measured (`0a29cc6`)",
    {
     "t": "what the wrong replies at 16 and 32 callers contain (not read yet); a second run of the grid; whether its GPU split was active in the run; why one stream is below the makers' figure; anything off the Spark",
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
    "disk persistence; memory planning beyond the embedding table",
    "everything. It has an Ampere preset for the RTX 3090"
   ],
   "engines": [
    "qwengine"
   ]
  },
  {
   "cells": [
    "Basalt, Basalt-Ada",
    "prefill chunk and GDN handling for this model; the server",
    "everything"
   ],
   "engines": [
    "basalt",
    "basalt-ada"
   ]
  },
  {
   "cells": [
    "Radiance Omni",
    "the Blackwell plugin is labelled \"phase 1\" by its makers and every published figure of theirs for this model is on an AMD card [D]; chunk sizes; exactness",
    "everything"
   ],
   "engines": [
    "radiance"
   ]
  },
  {
   "cells": [
    "Yasakani",
    "expert placement; whether its 4-bit KV is exact as claimed",
    "everything, first of all 1M in 24 GB"
   ],
   "engines": [
    "yasakani"
   ]
  },
  {
   "cells": [
    "Maya",
    "how much of its design document is implemented at the tag read; server routes",
    "everything. It has no documented way to run in a container"
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "sushi",
    {
     "t": "CPU fallback; cache eviction order; which statements in its docs (written for a larger model) hold for this one ; whether its kernels use Metal 4 TensorOps (`matmul2d`)",
     "folded": "11 Dec 2026 changelog"
    },
    "4-bit KV; the in-memory prefix tier; its 2.25-bit and 3-bit packs; a 16 GB Mac; agent work"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "TensorFold",
    {
     "t": "default prefill width without the opt-in path; prompt-cache eviction ; whether its kernels use Metal 4 TensorOps (`matmul2d`)",
     "folded": "11 Dec 2026 changelog"
    },
    "agent work; why our sampling-temperature figures do not match its makers' (they report a faster path at temperature 0)"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "oMLX",
    {
     "t": "the dequantisation path per kernel; which GDN route this model takes ; whether its kernels use Metal 4 TensorOps (`matmul2d`)",
     "folded": "11 Dec 2026 changelog"
    },
    "drafters on (every feature we did not enable); the version read is newer than the one measured"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "MTPLX",
    {
     "t": "weight decoding beyond the hyper-connection kernel (one of 14 accelerator kernel files was read); GDN over a chunk (a chunked accelerator kernel file exists and was not read); default KV precision; expert streaming",
     "folded": "11 Dec 2026 changelog"
    },
    {
     "t": "a grid (reading, next turn, callers, windows); its 4-bit packs; separating heat from context in its agent-work figure Since 12 Dec it has a one-caller grid on 3.0.1 (Appendix A.5) and two complete dbench runs; still missing: callers, its 4-bit packs, the quality of a pack built with its converter.",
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
    {
     "t": "~~all source; prefill chunking~~ (prefill path read 14 Dec) the kernel bodies beyond the int8 tile; its scheduler and command commits; an agreement measure for this model",
     "st": "pending",
     "folded": "results of 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "quality (no dbench run); more than one caller; windows above 32K; 1.8.0's own draft; `--verify-rows all`. Measured so far: one first start (Appendix A.15, A.16)",
     "st": "not-measured",
     "note": "Only one start with one caller has been run.",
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
    "qwen4-metal4",
    {
     "t": "~~the kernels~~ the bodies of its GDN and attention kernels and its decode kernels (its prefill dispatch and main matmul loops read 14 Dec); a stage profile of one prefill chunk (`MOMETAL_QWEN4_PROFILE`), and a prefill with the Tile288 cache off (`MOMETAL_NO_TILE_CACHE=1`), neither run; the Mixed-Q3 converter beyond its header and options; the drafting loop beyond the acceptance rule; its tests beyond their registration and tolerances; mometal itself",
     "st": "pending"
    },
    {
     "t": "quality (no dbench run); more than one caller (it answers one request at a time); more than one sample per cell. Measured 13 Dec: build, CTest, first start and the grid of all three lines to 1M on the M5 Max (A.19, A.20)",
     "st": "not-measured",
     "note": "Speed grid done 13 Dec; no dbench series queued."
    }
   ],
   "engines": [
    "qwen4metal4"
   ],
   "folded": "reading of 13 Dec 2026, folded in on 13 Dec"
  },
  {
   "cells": [
    "uzu",
    {
     "t": "everything beyond file names",
     "st": "pending"
    },
    "everything"
   ],
   "engines": [
    "uzu"
   ]
  },
  {
   "cells": [
    "vLLM, SGLang",
    {
     "t": "~~everything~~ (12 Dec) vLLM: its recipe and two pull requests were read, and the patched 24 GB recipe at `b76710d`; the engine's source was not. SGLang: its cookbook page only.",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "~~everything; the FP8 file fits only the Spark~~ (corrected 12 Dec: the FP8 file is 56.07 GiB, and 4-bit files for vLLM exist, one served by a patched recipe for a 24 GB card) everything. Stock vLLM waits on a build that serves the model and a DGX Spark; ~~the patched recipe waits on a first start that checks its answers~~ (12 Dec: first start on an RTX 3090 clean, answers right, A.17; its grid of windows to 491,520 and 1 to 8 callers in progress). Its pictures, its 16-caller setting and its quality on dbench are not measured.",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ],
   "engines": [
    "vllm",
    "sglang"
   ]
  },
  {
   "cells": [
    "The model",
    "one engine's defaults say 512 experts with 10 used per token [S MTPLX `mtplx/backends/qwen4_defaults.py:11-13`]; three others say 256 and 8 [S]. Not resolved. The model card itself has not been read for this report",
    ""
   ],
   "engines": []
  }
 ]
};
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
