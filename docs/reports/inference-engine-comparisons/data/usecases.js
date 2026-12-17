/* data/usecases.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  IEC.data.tables["usecase-24gb"] = {
 "id": "usecase-24gb",
 "title": "Use cases: RTX 3090 and RTX 4090",
 "columns": [
  "Use case",
  "Decided by",
  "Leads, measured by us",
  "Claimed and not yet tested here"
 ],
 "rows": [
  {
   "cells": [
    "One answer to a short or medium prompt (to about 30K)",
    "writing, then reading speed",
    {
     "t": "**qwen4_fast**: 343 to 352 tok/s writing, 11,700 reading on the 4090; 276 to 296 and 5,400 on the 3090 [M 9 to 10 Dec] Also measured on the RTX 3090, each on its own terms: **tqLLM** 3.1.0 on the same weight file, 175 to 210 tok/s in conversation and 294 to 314 on short code prompts, reading 4,300 to 4,500; **Magnitude** 0.3.22 on its own pack, about 150 in conversation (prose) and 283 to 381 on code, reading 2,900 to 4,100 [M 11 Dec, Appendix A.1].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "Strata's Balanced pack with DFlash2: 224 on a 4090 [D]; qwengine: 199 to 541 on a 48 GB Ampere card depending on the text [D] vLLM with a patched recipe for one 24 GB card: prose 225 to 235, code 370 to 378 tok/s on an RTX 3090 with a re-encoded 4-bit file its makers call not lossless [D]; ours on an RTX 3090, short prompts, greedy: prose 217 to 259, code 392 to 413, and 789 tok/s in total for 8 callers at an 8K fill [M 12 Dec, A.17].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ]
  },
  {
   "cells": [
    "One answer over a very large input (250K to 1M)",
    "whether the window fits, then reading speed",
    {
     "t": "**qwen4_fast** (1M on the 3090 at 2,440 tok/s with 4-bit KV; 512K on the 4090 at 7,570) and **Strata** (1M on the 3090 at 1,960 to 2,100) [M 9 to 10 Dec] Magnitude loaded a 1M window on the RTX 3090 but slowed sharply past a 69K fill there (reading 1,121 tok/s and a 251 s next turn at 278K) [M 11 Dec]. tqLLM was run to its makers' largest window for the card, 262,144 [M 11 Dec].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "Yasakani: 1M in 23.05 GiB [D]"
   ]
  },
  {
   "cells": [
    "A long working session on one conversation",
    "next-turn time",
    {
     "t": "**qwen4_fast with the prefix-cache patch (pull request #8)**: 0.2 to 0.5 s to 128K, 2.5 to 3.3 s at 1M (3090) [M 10 Dec]; 387 tok/s in agent work (4090) [M]. Without the change: **llama.cpp** with 4-bit KV (256K, 0.2 to 0.4 s) and **Strata** (to 1M, 0.3 to 2.0 s) [M] On the RTX 4090 the patched build's next turn is 0.13 to 0.26 s to 127K [M 11 Dec, Appendix A.12]. Without any change of ours, on the RTX 3090 at a 32,768 window: Magnitude 0.07 to 0.09 s, tqLLM 0.21 to 0.23 s, and tqLLM kept two alternating conversations resumable on one slot [M 11 Dec].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    },
    ""
   ]
  },
  {
   "cells": [
    "Many short jobs at once",
    "total tok/s",
    {
     "t": "**llama.cpp**: 529 at 8 callers on the 4090. On the 3090, Strata (370 at 4) and llama.cpp (350 at 8) are level [M 9 to 11 Dec] tqLLM on the RTX 3090 with the drafter off: 279 at 4 callers; with its drafter on, more callers wrote less in total than one (unexplained) [M 11 Dec].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "Strata pull request 9141: 2,309 at 32 on an RTX 5090 [D]"
   ]
  },
  {
   "cells": [
    "Several jobs, each with a long context",
    "how the window is given out",
    "**Strata**: two callers at 1M each on the 3090 [M 10 Dec]. Otherwise not settled",
    "Perence: 64 slots of 64K to 128K [S], on Blackwell only"
   ]
  },
  {
   "cells": [
    "Output that mostly repeats its input",
    "draft acceptance",
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "qwen4_fast's suffix lookup [D]; Strata's suffix drafter [S]"
   ]
  },
  {
   "cells": [
    "A card with 12 GB or less",
    "whether it runs",
    "not measured: no such card. llama.cpp with layers in RAM is the measured floor",
    "qwen4_fast 8 and 12 GB tiers [D]; Strata on 6 to 16 GB [D]; Magnitude; Maya"
   ]
  }
 ]
};

  IEC.data.tables["usecase-5090"] = {
 "id": "usecase-5090",
 "title": "Use cases: RTX 5090 laptop",
 "columns": [
  "Use case",
  "Leads, measured by us",
  "Not yet"
 ],
 "rows": [
  {
   "cells": [
    "One answer, short to very large",
    "**qwen4_fast**: 257 to 269 tok/s writing, 6,100 to 6,700 reading, 1M window [M 9 Dec]",
    {
     "t": "Strata did not start (our setup, not diagnosed); Basalt, Perence, Radiance Omni not run Strata: the pull request's engine needs NVIDIA driver 580.65 or newer and the machine had 573.13 [M 11 Dec]; inferred to be why the release did not start either [I].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    }
   ]
  },
  {
   "cells": [
    "Long session; many callers",
    "**llama.cpp**: next turn 0.3 to 0.5 s; 360 tok/s at 8 callers [M 9 Dec]",
    "qwen4_fast with the prefix cache not run on this machine"
   ]
  }
 ]
};

  IEC.data.tables["usecase-spark"] = {
 "id": "usecase-spark",
 "title": "Use cases: DGX Spark",
 "columns": [
  "Use case",
  "Leads, measured by us",
  "Claimed and not yet tested here"
 ],
 "rows": [
  {
   "cells": [
    "One answer, any input size to 1M",
    {
     "t": "**Aldrise**: 7,070 to 8,160 tok/s reading to 128K, 6,600 at 1M; 139 to 152 writing on prose [M 11 Dec]. Different weights from llama.cpp (2,260 reading, 62 to 80 writing) The single-caller figures side by side, with each engine's file and window, are in the table below this one.",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "~~Magnitude: 2,893 reading at 8.6K, 142 writing on a code task [M 11 Dec, one request each: not a ranking]~~ (struck 12 Dec: the 142 was one short code prompt set beside other engines' in-conversation prose figures.) Magnitude in conversation: 61 to 72 tok/s writing and 2,800 to 3,500 reading at 8K to 29K fills; on short prompts, code 97 to 111 and prose 52 to 58 [M 12 Dec]. tqLLM: 76 to 82 writing on the same file as llama.cpp, reading 3,500 to 4,500; its makers' 165.6 was not reached (best 117 on a short code prompt) [M 11 to 12 Dec; D]. vLLM with the model makers' FP8 file: a contributor's 32.2 tok/s for one caller [D; not run].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ]
  },
  {
   "cells": [
    "Long session",
    {
     "t": "**Aldrise**: next turn 0.07 to 0.21 s to 128K, 1.4 s at 1M, snapshots reused after a restart [M 11 Dec] Also measured: Magnitude 0.12 to 0.26 s to 127K; tqLLM 0.33 to 0.39 s to 138K [M 12 Dec].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    ""
   ]
  },
  {
   "cells": [
    "Many short jobs",
    {
     "t": "At 8 callers with 8K conversations: **Aldrise** 241 and **llama.cpp** 217 [M], close, on different weights. At 32 callers with short prompts: **Perence** 613 [M 11 Dec, a different test: not comparable with the 8-caller row] Perence on the grid with 8K conversations wrote 24.4 tok/s per caller at 8 callers and 9.6 at 32 [M 11 Dec, per caller, not totals; Appendix A.9]. At 8 callers with 8K conversations tqLLM totals 103 (151 with its drafter off) and Magnitude 71 [M 12 Dec, Appendix A.4].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    },
    {
     "t": "Aldrise 562 at 8 [D]; vLLM and SGLang with the FP8 file not run vLLM stock: a contributor's 134 at 8 callers and 209 at 32, 256-token replies [D vLLM pull request 71760].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ]
  },
  {
   "cells": [
    "Several long contexts at once",
    {
     "t": "not settled: Aldrise failed at 4 callers with 127K each [M 11 Dec]. Perence answered 8 callers with 32K prompts over 3 rounds, 0 wrong of 24, but the prompts were read one after another and replies were 3 to 12 tokens: a weak test [M 11 Dec] Perence on the grid: per-caller writing fell from 82.6 tok/s for one caller to 20.3 at four and 7.4 at 32 with 33K conversations, and the answer check failed in 5 cells, all at 16 or 32 callers [M 11 Dec, Appendix A.9]. Magnitude with 8 callers at a 131,072 window: 13 to 17 tok/s each; with 69K-token conversations 4 of the 8 returned the item asked for from mid-conversation [M 12 Dec].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    },
    ""
   ]
  }
 ]
};

  IEC.data.tables["usecase-m5"] = {
 "id": "usecase-m5",
 "title": "Use cases: M5 Max",
 "columns": [
  "Use case",
  "Leads, measured by us",
  "Notes"
 ],
 "rows": [
  {
   "cells": [
    "One answer to a short prompt",
    {
     "t": "**MTPLX**: 208 tok/s cool and empty. sushi and oMLX: 149 to 164 cool at an 8K fill, 108 to 120 sustained [M 9 to 10 Dec] MTPLX 3.0.1 in conversation, on the first grid of this engine: 110 to 136 tok/s writing and 4,300 to 5,200 reading at 8K to 127K fills [M 12 Dec, High Power mode; the other engines' power mode was not recorded]. splash 1.8.0, first start: 187 to 200 tok/s writing at 8K to 29K fills with one caller, and 369 to 375 on short code prompts, with the previous release's draft [M 12 Dec, High Power mode, Appendix A.15, A.16]. splash 1.8.0 with its own draft, one caller: 182 to 202 tok/s writing and 3,950 to 5,070 reading at 8K to 127K fills [M 14 Dec, High Power mode, A.19].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "different packs and prompt sizes; not one ranking"
   ]
  },
  {
   "cells": [
    "One answer over a large input",
    {
     "t": "**sushi**: 2,285 tok/s reading at 1M, and the only Mac engine with a short next turn there (3.3 s) [M 10 Dec] MTPLX 3.0.1: 2,526 reading at a 504K fill and 2,343 at 565K in a 1M window, next turn 0.8 s [M 12 Dec]. splash 1.8.0: 2,562 reading at a 1,023,882 fill, 132 writing, next turn 0.29 s; qwen4-metal4: 1,766, 177, 0.21 [M 13 to 14 Dec, A.20].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "oMLX reaches 1M with a ~~552 s~~ 373 s next turn (0.8.5 [M 9 Dec], then 0.8.6rc2 with DFlash2 [M 17 Dec]: still a full re-read)"
   ]
  },
  {
   "cells": [
    "Long session",
    {
     "t": "**TensorFold 1.4.2**: next turn 0.12 to 0.2 s, 105 to 111 tok/s sustained on the 4-bit file [M 10 Dec] MTPLX 3.0.1: next turn 0.15 to 0.38 s to 127K [M 12 Dec]. qwen4_fast's Metal build with the Metal prefix-cache patch: 0.37 to 0.46 s at 47K against 57 s without [M 12 Dec]. splash 1.8.0: next turn 0.05 s at 8K to 29K fills in a 32K window [M 12 Dec]; 0.05 to 0.47 s at every fill to 1.02M with its own draft [M 14 Dec, A.20].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "the only Mac engine measured in agent work is MTPLX: 123 writing, 97 whole request [M 10 to 11 Dec] MTPLX 3.0.0 has two complete dbench runs, both 71 of 75 cumulative (section 6A) [M 11 to 12 Dec].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ]
  },
  {
   "cells": [
    "Many short jobs",
    {
     "t": "**sushi**: 296 at 8 callers; TensorFold 241; oMLX 226 [M 10 Dec] splash 1.8.0 with 8 lanes: 438 to 500 in total at 8 callers, 57 to 82 each, at 8K to 127K fills [M 14 Dec, High Power, thermal heavy, A.21].",
     "folded": "results of 14 Dec 2026, folded in on 14 Dec"
    },
    ""
   ]
  },
  {
   "cells": [
    "A Mac with 16 GB",
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "sushi's 2.25-bit pack [D]; qwen4_fast Metal 16 GB tier [D]"
   ]
  },
  {
   "cells": [
    "Measured once, not yet swept",
    {
     "t": "~~Splash 1.8.0: one first start, one caller, 32K window (Appendix A.15, A.16); more callers, longer windows and quality not yet run~~ Swept 14 Dec (A.19 to A.21). Splash 1.8.0 quality (a dbench series) not yet run",
     "st": "not-measured"
    },
    "it reads standard GGUF and MLX files; its makers' figures are for other models [D]"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
