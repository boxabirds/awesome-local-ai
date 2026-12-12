/* data/near-duplicates.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  IEC.data.tables["near-duplicates"] = {
 "id": "near-duplicates",
 "title": "Near-duplicates",
 "columns": [
  "Group",
  "Members",
  "Evidence",
  "Could they merge?"
 ],
 "rows": [
  {
   "cells": [
    "**The Strata line**",
    "Strata, Basalt, Basalt-Ada, Maya",
    "Basalt's first commit exists in Strata's history with the same hash [S, GitHub API]; Basalt's docs say it \"started as a fork of Strata\" [D `docs/about.md`]; Basalt-Ada is a GitHub fork of Basalt, 196 commits ahead and 218 behind [S API]; Maya's README says \"Started from Strata\" [D]. Shared designs: a 3-gram and long-gram suffix drafter, an online draft policy file, host-authoritative KV with clock eviction, an adaptive expert cache, an SSD PLE reader with a row cache [S, files cited in section 3]",
    "Basalt-Ada into Basalt: its delta is an sm_89 code path and a converter [S compare]. Basalt back into Strata is harder: Basalt's reading path is built on FP4 products and its own pack. Maya has diverged furthest (four vendors, canonical arithmetic)"
   ]
  },
  {
   "cells": [
    "**The NVFP4 single-model engines**",
    "qwengine, Perence, Aldrise, Basalt's FP4 path, qwen4_fast's Blackwell track",
    {
     "t": "all compute on NVFP4 weights; qwengine and Aldrise both read the same published NVFP4 file and name the same DFlash2 drafter [D]; qwengine's notice lists four earlier engines it derives from [D NOTICE]; Aldrise's engine file says it was forked from an engine for the previous model [S `src/q4_engine.cu:2-4`]. Perence shows no code lineage, but its lookup drafter has the same 3-gram and 6-gram shape as Strata's [S; similarity only: I]",
     "marks": [
      {
       "st": "pending",
       "what": "code lineage for Perence",
       "basis": "The snapshot says \"shows no code lineage\" without naming a search."
      }
     ]
    },
    "qwengine and Perence overlap most: paged KV pools shared by hash or radix tree, slots, chunk-64 GDN, the same weights. They differ in language (C++ against Rust) and in 4-bit activations (Perence only)"
   ]
  },
  {
   "cells": [
    "**The MLX kernel exchange**",
    "sushi, oMLX, MTPLX",
    {
     "t": "sushi is a detached fork of an MLX server and ports kernels from oMLX and MTPLX [S sushi `NOTICE:150-273`]; MTPLX vendors oMLX's attention kernel [S MTPLX `NOTICE`]; oMLX credits MTPLX's verify kernels [D oMLX README:503-515]. The same GDN kernel (12-token pipelined blocks) appears in sushi and oMLX [S] Two more engines trade with this pool without joining it: Splash adapts the schedule of one oMLX kernel for its int8 prefill [S Splash `THIRD_PARTY_NOTICES`, 1.8.0], and tqLLM's Mac build reimplements Splash's staged `matmul2d` tile [S tqLLM `NOTICE`, v3.1.0].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "they already share kernels by copying. They differ in the layer above: Zig with a static memory plan (sushi), Python on MLX (oMLX), Python plus a replay executor (MTPLX). A shared kernel library would remove the copying"
   ]
  },
  {
   "cells": [
    "**Two Zig and Metal engines**",
    "sushi, TensorFold",
    "same language and backend, but **no shared pack format and almost no shared code**: one tree policy ported [S sushi `NOTICE:36-39`]. They chose differently on GDN (sequential blocks against chunked parallel form) and on KV (4 precisions against bf16 only)",
    "not near-duplicates despite appearances. A direct comparison of their GDN kernels on the same weights would be informative"
   ]
  },
  {
   "cells": [
    "**qwen4_fast and Strata**",
    "",
    {
     "t": "no shared code found [S Strata search]. They read the same GGUF files, qwen4_fast benchmarks itself against Strata [D README], and both capture CUDA graphs for a window of verification rows. qwen4_fast's suffix automaton is adapted from another project [S `csrc/metal/sam_lookup.hpp:4`]",
     "marks": [
      {
       "st": "not-found",
       "what": "code shared between qwen4_fast and Strata",
       "basis": "S: Strata's source was searched for it."
      }
     ]
    },
    "competitors with the same inputs: the cleanest pair for like-for-like experiments"
   ]
  },
  {
   "cells": [
    "**Ports**",
    "Yasakani and its Linux and Mac ports",
    "found by search only [D]",
    {
     "t": "not read",
     "st": "pending"
    }
   ]
  },
  {
   "cells": [
    "**Engines that read standard files and carry llama.cpp code to do it**",
    "tqLLM, Splash (beside llama.cpp itself)",
    "tqLLM copies llama.cpp's quantised matrix-multiply kernels (at llama.cpp commit `fb4b273`), its chat-template engine and its quantisation tables [S tqLLM `NOTICE`, `third_party/ggml_mmq/NOTICE`]; Splash carries its quantisation tables and follows its Metal dequantisation code [S Splash `THIRD_PARTY_NOTICES`]. Neither is a fork [M repository host API]. tqLLM's makers also name an earlier llama.cpp fork of their own [D tqLLM `docs/CREDITS.md`]",
    "no: they share a file format and the code that decodes it, not an engine. What they show is that a specialised engine can take the standard file as its input (section 7.4)"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
