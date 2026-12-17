/* data/measurements.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  IEC.data.tables["m-3090"] = {
 "id": "m-3090",
 "title": "A.1 RTX 3090, 24 GB",
 "columns": [
  "Engine, version, file",
  "Settings",
  "Read tok/s at 8K / 32K / 128K",
  "Write tok/s at 8K / 32K / 128K",
  "Next turn at 8K / 128K",
  "Totals at 1 / 2 / 4 / 8 callers",
  "Largest window that worked",
  "Date"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "grid conditions in Appendix A unless the row says otherwise"
 },
 "rows": [
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV 16-bit, no drafter",
    "3,780 / 3,480 / 3,390",
    "116 / 112 / 98",
    "0.28 s / 0.39 s",
    "115 / 184 / 262 / 350",
    "128K (256K does not load)",
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV 16-bit, MTP drafter depth 2",
    "3,470 / 3,220 / 3,080",
    "144 / 143 / 115",
    "0.26 s / 0.35 s",
    "148 / 206 / 285 / 340",
    "128K",
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "8 of 41 expert layers in host RAM, drafter",
    "1,225 / 1,236 / -",
    "79 / 78 / -",
    "0.71 s / -",
    "82 / 109 / 140 / 169",
    {
     "t": "not summarised",
     "st": "pending"
    },
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "20 of 41 expert layers in host RAM, drafter",
    "596 / 619 / -",
    "51 / 50 / -",
    "1.28 s / -",
    "54 / 65 / 79 / 102",
    {
     "t": "not summarised",
     "st": "pending"
    },
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "41 of 41 expert layers in host RAM, drafter",
    "275 / 285 / -",
    "31 / 31 / -",
    "2.13 s / -",
    "32 / 42 / 46 / -",
    {
     "t": "not summarised",
     "st": "pending"
    },
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29, UD-IQ4_XS",
    "KV int8, MTP drafter: Strata's own 375 MB `Qwen4-35B-A3B-MTP.strata` placed beside the model, served by its `.strata` engine with `--mtp` and `--spec 3`; thinking off. 25 configurations (windows 8K to 1M, 1 to 8 callers), 23 passed. Its makers say MTP is used only while one slot is active [S `strata_control/qwen4_family.py`]; its run config reads `drafting: off` in every configuration, one caller included, so the config does not show whether MTP is drafting [M 12 Dec, the grid's check of each configuration]",
    "131,072 window: 4,283 / 4,846 at 34K / 4,272 at 127K. First cell, a 4K fill in an 8K window: 4,129",
    {
     "t": "131,072 window: 235 / 211 at 34K / 115 at 127K (that cell's per-caller figure is 248; the two disagree, not looked into). One caller at an 8K fill across windows 8K to 1M: 216 to 241 against 171 to 186 drafter off (measured 9 to 10 Dec, same windows; the 8K window holds a 4K fill). First cell: 237 (drafts accepted 310 of 490 in that 600-token reply)",
     "marks": [
      {
       "st": "not-measured",
       "what": "drafter acceptance outside the first cell",
       "basis": "The grid rows do not record acceptance; it was read from the engine's log for the first cell only."
      }
     ]
    },
    "0.06 s / 0.09 s (drafter off: 0.37 s / 0.49 s, same window)",
    "235 / 247 / 325 / 340 at a 131,072 window and 8K conversations (drafter off, same window: 182 / 247 / 345 / 347). With 2 or more callers writing equals the drafter-off rows (32,768 window: 258 against 257 at 2 callers, 365 against 370 at 4), as its makers' one-slot rule predicts",
    "1M with 1 and 2 callers; 1M with 4 and 512K with 8 did not load. 1M at a 1,024K fill: 1,972 read, 105 write, next turn 0.33 s",
    "12 Dec"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29, UD-IQ4_XS",
    "KV int8, no MTP drafter (its suffix lookup drafting was on: `--spec 2` in its run config, read 12 Dec [I: same image and settings])",
    "4,270 / 4,850 / 4,250",
    "184 / 176 / 156",
    "0.32 s / 0.58 s",
    "186 / 260 / 370 / 349; 16 callers 319; 32 callers 298",
    "1M with 1 and 2 callers. 250K: 3,660 read, 140 write. 1M: 1,960 read, 88 write, next turn 2.0 s",
    "9 to 11 Dec"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29, UD-IQ4_XS",
    "KV q4_0, no MTP drafter (suffix lookup drafting on, as the int8 row)",
    "3,990 / 4,440 / 4,020",
    "181 / 179 / 157",
    "0.31 s / 0.52 s",
    "188 / 261 / 363 / 368",
    "1M: 2,100 read, 90 write, next turn 1.6 s",
    "9 Dec"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29, UD-IQ4_XS",
    "KV fp16, no MTP drafter (suffix lookup drafting on, as the int8 row)",
    "3,370 / 3,500 / 2,970",
    "184 / 178 / 154",
    "0.33 s / 0.79 s",
    "184 / 261 / 343 / 331",
    "1M: 1,400 read, 89 write, next turn 3.3 s",
    "9 to 10 Dec"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS repacked",
    "KV int8, drafter on",
    "5,330 / 5,420 / 4,590",
    "276 / 286 / 271",
    "**1.6 s / 30 s** (re-reads every turn)",
    {
     "t": "one conversation at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    "1M: 1,015 read, 142 write, next turn 1,039 s",
    "9 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS repacked",
    "KV int8, no drafter",
    "5,520 / 5,430 / 4,590",
    "176 / 173 / 160",
    "1.6 s / 30 s",
    {
     "t": "one at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    "1M",
    "9 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS repacked",
    "KV int4 or fp8, drafter on",
    "5,400 to 5,480 / 5,440 to 5,470 / 4,600 to 4,760",
    "277 to 283 / 276 to 285 / 277 to 281",
    "1.6 s / 29 to 30 s",
    {
     "t": "one at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    "1M: 2,440 read, 199 to 218 write, next turn 417 s",
    "9 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS repacked",
    "KV bf16, drafter on",
    "5,320 / 5,540 / 4,550",
    "281 / 277 / 240",
    "1.6 s / 30 s",
    {
     "t": "one at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    "512K",
    "9 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast v0.4.0 + prefix-cache patch",
    "KV int8, drafter on",
    "5,320 / 5,460 / 4,560",
    "296 / 285 / 297",
    "**0.21 s / 0.53 s**",
    {
     "t": "one at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    "1M: 1,017 read, 150 write, next turn 3.3 s",
    "10 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast v0.4.0 + prefix-cache patch",
    "KV int4, drafter on",
    "5,210 / 5,370 / 4,800",
    "290 / 299 / 288",
    "0.21 s / 0.58 s",
    {
     "t": "one at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    "1M: 2,420 read, 189 write, next turn 2.5 s",
    "10 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "LiteRT-LM 0.21.0.dev20261203, Google's pack",
    "TensorRT-RTX backend, no drafter",
    "2,300 / 1,880 / 1,240",
    "111 / 113 / 104",
    "0.27 s / 0.41 s",
    "69 / 69 / 69 / - (queues)",
    "262K (fill to 138K in the grid; to 250K in the earlier sweep of 8 Dec)",
    "9 Dec"
   ],
   "engines": [
    "litert"
   ]
  },
  {
   "cells": [
    "tqLLM 3.1.0, UD-IQ4_XS as it is",
    "its makers' image; exact mode (the default); MTP drafter at its own depth; bf16 KV; thinking off; temperature 1, prose; 131,072 window",
    "4,457 / 4,192 at 34K / 4,692 at 138K (262,144 window)",
    "184 / 190 at 34K / 169 at 138K. At a 32,768 window: 175 to 210 at 8K to 29K",
    "0.21 s / 1.31 s at 138K",
    "182 / 142 / 123 / 197 at 8K conversations. Two and four callers total less than one; not explained",
    "262,144, the largest its makers name for a 24 GB card. The probe's last step, a fill of about 97 % of the window, returned no text in every window run",
    "11 Dec"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0, UD-IQ4_XS as it is",
    "the same with the drafter off (a manifest with `drafts=0`; there is no documented switch)",
    "5,045 / 4,284 at 34K / 4,769 at 138K",
    "161 / 157 at 34K / 62 at 138K. At a 32,768 window: 157 to 159",
    "0.22 s / 0.18 s at 138K",
    "159 / 213 / 279 / 209 at 8K conversations",
    "262,144",
    "11 Dec"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0, UD-IQ4_XS as it is",
    "short prompts never sent before, greedy, 600-token replies, three each; 32,768 window",
    {
     "t": "not this test",
     "st": "not-measured"
    },
    "code 294 to 314, prose 230 to 273 with the drafter; 190 to 196 and 189 to 190 without. Its makers publish 420.5 and 299.9 on this card class, their prompts and reply lengths not stated [D `docs/BENCHMARKS.md`]. A prompt sent a second time ran at 553 (code) and 645 (prose): it copies from the last four requests, so a repeated prompt measures copying",
    "0.24 s behind 29,395 tokens; two conversations taking turns on one slot each resumed in 0.30 to 0.35 s",
    {
     "t": "not this test",
     "st": "not-measured"
    },
    {
     "t": "not this test",
     "st": "not-measured"
    },
    "11 Dec, by hand"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Magnitude 0.3.22, its NVFP4 pack",
    "its published image; DFlash2 drafter; thinking off; temperature 1, prose; 32,768 window. Ready after 385 s on a fresh state (156 s measuring the machine, 200 s loading and compiling kernels) and 69 s with the state kept",
    "4,102 / 2,940 at 29K",
    "152 / 150 at 29K. A request for code on the same server: 283 to 381; its makers publish 277 on this card class [D; conditions not stated]",
    "0.07 s / 0.09 s at 29K",
    "149 / 159 / failed / failed at a 131,072 window and 8K conversations: the 4-caller cell returned no timings and all 8 callers received HTTP 500",
    "see the next row",
    "11 Dec"
   ],
   "engines": [
    "magnitude"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Magnitude 0.3.22, its NVFP4 pack",
    "the same, larger windows, one caller",
    "131,072 window: 4,046 / 3,070 at 34K / 1,573 at 127K. It reads more slowly as the prompt grows inside one window",
    "131,072 window: 151 / 152 at 34K / 98 at 127K. 262,144 window: 107 at 8K, 57 at 260K. 1,048,576 window: 65 at 8K, 23 at 278K",
    "131,072 window: 0.10 s / 79.8 s at 127K. 1,048,576 window: 251 s at 278K",
    {
     "t": "see the row above",
     "st": "not-measured"
    },
    "1,048,576 loaded and answered to a 278K fill; at a 565K fill reading fell to 689 tok/s (3,011 earlier in the run) and the series stopped. At 524,288 a 262K fill timed out. Its own table has system memory coming in from a 262,144 window on this card [D; stated by the engine]",
    "11 Dec"
   ],
   "engines": [
    "magnitude"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Magnitude 0.3.22, Unsloth UD-IQ4_XS read in place (a third-party GGUF, not its pack)",
    "its published image; drafter `auto`, which chose its own DFlash2 drafter, trained on the base model, over the file's built-in MTP head; thinking off; temperature 1, prose; 32,768 window. Placement it states: at 32K \"Fits in GPU\", yet 20.6 GB on the card and 11.7 GB in system memory; at 1M \"Streams from RAM\", 12.3 GB on the card and 20 GB in system memory, 52 % of experts allowed on the card [M 12 Dec, the engine's own log]. Load 2 min 29 s, the first load of this file",
    "4,770 / 4,343 at 17K / 3,590 at 29K (its NVFP4 pack, same cells: 4,102 / 3,682 / 2,940)",
    {
     "t": "154 / 146 at 17K / 150 at 29K (its NVFP4 pack: 150 / 155 / 146)",
     "marks": [
      {
       "st": "not-found",
       "what": "drafter acceptance",
       "basis": "Magnitude 0.3.22 reports none. Searched 12 Dec: its logs (`inference.log`, `service.log`), its usage database, its CLI and its API documents. Only its evaluation harness counts acceptance, in source, not in the image."
      }
     ]
    },
    "0.07 s / 0.10 s at 29K",
    {
     "t": "sweep in progress",
     "st": "not-measured"
    },
    {
     "t": "sweep in progress (32K window done; 131K to 1M, then 2, 4, 8 callers, running)",
     "st": "not-measured"
    },
    "12 Dec"
   ],
   "engines": [
    "magnitude"
   ]
  }
 ]
};

  IEC.data.tables["m-4090"] = {
 "id": "m-4090",
 "title": "A.2 RTX 4090, 24 GB",
 "columns": [
  "Engine, version, file",
  "Settings",
  "Read tok/s at 8K / 32K / 128K",
  "Write tok/s at 8K / 32K / 128K",
  "Next turn at 8K / 128K",
  "Totals at 1 / 2 / 4 / 8 callers",
  "Largest window that worked",
  "Date"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "grid conditions in Appendix A unless the row says otherwise"
 },
 "rows": [
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV 16-bit, no drafter",
    "6,460 / 6,420 / 6,460",
    "137 / 125 / 109",
    "0.27 s / 0.34 s",
    "135 / 205 / 291 / 389",
    "128K",
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV 16-bit, MTP drafter depth 2",
    "6,760 / 6,300 / 5,290",
    "178 / 177 / 119",
    "0.19 s / 0.36 s",
    "**188 / 276 / 398 / 529** (the 8-caller cell at a 64K server window, 8K each)",
    "128K",
    "9 to 10 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV q8_0, no drafter",
    "6,530 / 6,510 / 6,030",
    "136 / 115 / 87",
    "0.16 s / 0.26 s",
    "133 / 202 / 250 / 364",
    "256K: 4,980 read, 64 write",
    "9 to 10 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV q4_0, MTP drafter",
    "5,830 / 5,870 / 4,970",
    "158 / 136 / 100",
    "0.17 s / 0.31 s",
    "159 / 199 / 295 / 351",
    "256K: 3,980 read, 72 write, next turn 0.37 s",
    "9 to 10 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "20 of 41 expert layers in host RAM, drafter",
    "169 / 178 / -",
    "68 / 66 / -",
    "3.9 s / -",
    "76 / 88 / 98 / -",
    {
     "t": "not summarised",
     "st": "pending"
    },
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS repacked",
    "KV int8, drafter on",
    "10,700 / 11,800 / 10,900",
    "348 / 350 / 352",
    "**0.76 s / 12.5 s** (re-reads)",
    "246 / 245 / 240 / 242 (queues)",
    "262K: 9,350 read, 310 write",
    "9 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS repacked",
    "KV int8, no drafter",
    "11,600 / 11,800 / 10,900",
    "204 / 201 / 194",
    "0.76 s / 12.3 s",
    {
     "t": "one at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    "262K",
    "9 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS repacked",
    "KV int4, drafter on",
    "10,800 / 11,700 / 10,300",
    "343 / 327 / 394",
    "0.82 s / 13.4 s",
    "244 / 244 / 246 / 242 (queues)",
    "512K: 7,570 read, 282 write, next turn 67 s",
    "9 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29, UD-IQ4_XS",
    "KV int8, no drafter",
    "2,380 / - / -",
    "225 / - / -",
    "0.64 s / -",
    "222 / 303 / - / -",
    "7 cells only: the series was cut short",
    "9 Dec"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29, UD-IQ4_XS (served by its `.strata` engine)",
    "KV int8, MTP drafter: its own 375 MB `Qwen4-35B-A3B-MTP.strata` beside the model and in its prepared folder; engine with `--mtp` in every configuration, drafts accepted 62 to 69 % with one caller (engine log); thinking off. Read, write and next turn are one caller in a 131,072 window at 8K / 34K / 127K fills. The first start, with a fresh state folder, ran with the drafter off and was refused by the grid's check, nothing measured",
    "1,834 / 2,612 / 2,401 (32,768 window at an 8K fill: 2,236; about half the RTX 3090's 4,337 in that cell, as without the drafter on 9 Dec: not explained)",
    "291 / 258 / 232 (drafter off on 9 Dec, 32,768 window: 217 at 8K)",
    "0.08 s / 0.11 s (drafter off on 9 Dec: 0.7 s at 8K)",
    "291 / 287 / 319 / 353 at an 8K fill, 131,072 window; 434 at 4 callers in a 32,768 window, the most. 8 callers at 127K and 4 callers at 131K (256K window) failed: \"the engine stopped\", cause not established",
    "1M with one caller, filled to 1,024K: 826 read, 129 write, next turn 0.32 s, 23,233 MiB. Not run at the sweep's time limit: 256K with 8 callers, 512K and 1M with 2 to 8",
    "13 Dec"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "`strata-q4-lite` 0.1.77 (shipped with Strata 0.2.29), Balanced pack",
    "KV int8, MTP drafter",
    "4,290 / 4,320 / 1,880",
    "154 / 126 / 49",
    "0.08 s / 0.21 s",
    "114 / 79 / 43 / 16 (**falls with callers**: 49 tok/s each at two)",
    "512K loaded; fill measured to 278K",
    "10 Dec"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "LiteRT-LM 0.21.0.dev20261203, Google's pack",
    "TensorRT-RTX backend",
    "3,730 / 3,340 / 2,030",
    "153 / 151 / 135",
    "0.22 s / 0.58 s",
    "102 / 102 / 103 / - (queues; another caller wipes the cache)",
    "262K",
    "9 Dec"
   ],
   "engines": [
    "litert"
   ]
  },
  {
   "engines": [
    "qwen4fast"
   ],
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "qwen4_fast 0.3.1 with the prefix-cache patch and the thinking-budget patch",
    "KV int8, drafter on",
    "11,170 / 11,795 at 33K / 11,567 at 127K",
    "329 / 321 at 33K / 328 at 127K",
    "**0.13 s / 0.26 s** at 127K",
    {
     "t": "one at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    "131K was the only window run (A.12)",
    "11 Dec"
   ]
  },
  {
   "engines": [
    "tqllm"
   ],
   "folded": "results of 12 Dec 2026, first configuration of a grid still running",
   "cells": [
    "tqLLM 3.1.0, UD-IQ4_XS as it is",
    "its makers' image; exact mode; MTP drafter at its own depth; KV its own choice (bf16 at this window); thinking off; 32,768 window",
    "6,798 / 6,610 at 17K / 1,935 at 29K (15.2 s; a third of the RTX 3090's 4,331. Its log: with 2,456 MB free against 2,947 MB for a full context, a long prompt borrows expert banks and refills them after) / 131K window, run past the grid's reading rule: 2,115 at 34K, 2,526 at 69K",
    "230 / 226 at 17K / 224 at 29K / 172 at 69K (131K window)",
    "0.16 s / 3.13 s at 69K",
    {
     "t": "grid running",
     "st": "pending"
    },
    "131K: to a 69K fill (read 2,526, write 172, next turn 3.13 s); at about 127K it refuses: \"prompt leaves no room for generation in the configured context\". 262K pending",
    "12 Dec"
   ]
  }
 ]
};

  IEC.data.tables["m-5090"] = {
 "id": "m-5090",
 "title": "A.3 RTX 5090 laptop, 24 GB",
 "columns": [
  "Engine, version, file",
  "Settings",
  "Read tok/s at 8K / 32K / 128K",
  "Write tok/s at 8K / 32K / 128K",
  "Next turn at 8K / 128K",
  "Totals at 1 / 2 / 4 / 8 callers",
  "Largest window that worked",
  "Date"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "grid conditions; part of this sweep ran power-capped"
 },
 "rows": [
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV 16-bit, no drafter",
    "4,020 / 4,000 / 3,920",
    "122 / 118 / 106",
    "0.30 s / 0.45 s",
    "123 / 192 / 270 / 360",
    "128K (256K loads and spills into system memory: 5 tok/s)",
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV 16-bit, MTP drafter",
    "3,730 / 3,560 / 3,420",
    "142 / 139 / 118",
    "0.35 s / 0.54 s",
    "143 / 208 / 259 / -",
    "128K",
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS repacked",
    "KV int8, drafter on",
    "6,120 / 6,370 / 5,360",
    "258 / 261 / 218",
    "1.4 s / 26 s (re-reads)",
    "171 / 174 / 177 / 172 (queues)",
    "1M: 1,850 read, 185 write, next turn 571 s",
    "9 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS repacked",
    "KV int4 or fp8, drafter on",
    "6,600 to 6,660 / 6,510 to 6,590 / 5,340 to 5,710",
    "257 to 269 / 261 to 263 / 258 to 271",
    "1.3 s / 24 to 26 s",
    {
     "t": "one at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    "1M: 2,790 to 2,870 read, 171 to 172 write",
    "9 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29",
    "three KV settings",
    {
     "t": "did not start, 3 of 3",
     "st": "na",
     "note": "The engine did not start in 3 of 3 attempts, so there is nothing to report in this column. The cause is in the last cell of the row."
    },
    {
     "t": "",
     "st": "na",
     "note": "The engine did not start (see the Settings cell)."
    },
    {
     "t": "",
     "st": "na",
     "note": "The engine did not start (see the Settings cell)."
    },
    {
     "t": "",
     "st": "na",
     "note": "The engine did not start (see the Settings cell)."
    },
    {
     "t": "~~cause not diagnosed; probably our job's memory limit or WSL, not the engine~~ Diagnosed later on 11 Dec for the pull request's engine: it refuses to start because it needs NVIDIA driver 580.65 or newer and this machine had 573.13 [M 11 Dec]. That the release's CUDA 13 engine failed for the same reason is inferred [I].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    },
    "9 Dec"
   ],
   "engines": [
    "strata"
   ]
  }
 ]
};

  IEC.data.tables["m-spark"] = {
 "id": "m-spark",
 "title": "A.4 DGX Spark GB10, 128 GB",
 "columns": [
  "Engine, version, file",
  "Settings",
  "Read tok/s at 8K / 32K / 128K / 1M",
  "Write tok/s at 8K / 32K / 128K / 1M",
  "Next turn at 8K / 128K / 1M",
  "Totals at 1 / 2 / 4 / 8 callers",
  "Largest window that worked",
  "Date"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "grid conditions unless the row says otherwise"
 },
 "rows": [
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV 16-bit, no drafter",
    "2,260 / 2,150 / 1,930 / 895",
    "62 / 59 / 52 / 24",
    "0.35 s / 0.54 s / 1.4 s",
    "62 / 102 / 149 / 201",
    "1M",
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV 16-bit, MTP drafter",
    "2,080 / 1,990 / 1,770 / 815",
    "80 / 77 / 64 / 29",
    "0.37 s / 0.63 s / 1.8 s",
    "84 / 128 / 168 / 217",
    "1M",
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "llama.cpp b12973, UD-IQ4_XS",
    "KV q4_0, MTP drafter",
    "2,080 / 1,970 / 1,720 / 743",
    "72 / 66 / 44 / 11",
    "0.35 s / 0.67 s / 2.3 s",
    "75 / 117 / 154 / 202",
    "1M",
    "9 Dec"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "Aldrise 5.9.2, its 3.25 bpw pack",
    "\"compact\", makers' defaults, snapshots on",
    "7,070 / 8,160 / 8,080 / 6,600",
    "143 / 152 / 139 / 122",
    "0.07 s / 0.21 s / 1.4 s",
    "141 / 143 / 190 / 241 (batch of 8, 128K window)",
    "1M with one caller. At a 128K window, 4 callers failed at a 127K fill and 8 callers at 64K (\"the stream carried no text\")",
    "11 Dec"
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "Aldrise 8.1.0 (`f48d9e3`), RadixArk NVFP4 checkpoint + its makers' V8 files (osaq295 experts)",
    "makers' start script: window 1M, batch 8, KV fp8, 12 experts in thinking; thinking off for the grid",
    "13,230 / 14,340 / 14,980 / 11,610",
    "140 / 134 / 122 / 75",
    "0.04 s / 0.05 s / 0.11 s",
    "140 / not run / 202 / 221 (8K fill, 1M window)",
    "1M with one caller. 4 callers passed at 138K each and failed at 262K each, 8 passed at 34K and failed at 131K each: both where the callers together reach the 1M window; the failed streams carried no text and no error",
    "16 Dec"
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "Magnitude 0.3.22, its NVFP4 pack (first requests by hand, 11 Dec)",
    {
     "t": "makers' defaults Observed at first start: everything was resident and nothing was streamed in 128 GB, so its low-resource design was not exercised; it tuned kernels against a time box and persisted them; it ran background measurement jobs; it compacts context at 90 % of the window; it checks for updates online; thinking defaults to high [M 11 Dec, observed].",
     "folded": "results of 11 Dec 2026, added after the first version of this page"
    },
    "2,893 at 8.6K",
    {
     "t": "~~142 (a code task, not the grid's prose) Aldrise wrote 268 tok/s on the same task on the same machine class [M 11 Dec, one request; thinking settings not confirmed equal].~~ (struck 12 Dec: one short code prompt each, which stood beside other engines' in-conversation prose figures. Neither figure is comparable with the rows around it.) In conversation Magnitude writes 61 to 72 tok/s at 8K to 29K fills: the rows below [M 12 Dec].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "0.16 s",
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "11 Dec, one request each"
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "Magnitude 0.3.22, its NVFP4 pack (the sweep)",
    "its published image; DFlash2 drafter; thinking off; temperature 1, prose; the job given 100,000 MB of the machine's memory. Ready after 218 s on a fresh state (61 s measuring the machine, 143 s loading) and 45 s with the state kept",
    "3,402 / 2,697 at 34K / 1,608 at 127K / not reached (131,072 window). 32,768 window: 3,465 / 2,831 at 29K",
    "67 / 65 at 34K / 51 at 127K / not reached. 32,768 window: 72 / 61 at 17K / 62 at 29K. Short fresh prompts, 600 tokens: code 97 to 111, prose 52 to 58",
    "0.12 s / 0.26 s at 127K / not reached",
    "66 / 76 / 103 / 71 at a 131,072 window and 8K conversations. At 8 callers each wrote 13 to 17 tok/s at every fill; with 69K-token conversations 4 of 8 callers returned the item asked for from mid-conversation (6 of 8 at 127K), and the next turn took 33 s",
    "262,144 passed to a 260K fill (reading 1,000, writing 51, next turn 0.45 s; the item asked for from mid-conversation was not returned). At 524,288 fills to 278K passed, then reading fell to 522 tok/s at a 504K fill (3,075 earlier in the run), which our grid counts as unusable; 1,048,576 was therefore not run. Its makers' table puts every window to 1M in memory on this machine [D; stated by the engine]. Our observation with a 100,000 MB limit; cause not established. Several callers at 262,144 and above: sweep in progress, 12 Dec",
    "12 Dec"
   ],
   "engines": [
    "magnitude"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0, UD-IQ4_XS as it is",
    "its makers' image (arm64); exact mode; MTP drafter at its own depth; bf16 KV; thinking off; temperature 1, prose; 131,072 window; the job given 100,000 MB",
    "3,424 / 4,452 at 34K / 4,067 at 138K (262,144 window) / not run. 32,768 window: 3,474 / 4,507 at 29K",
    "78 / 76 at 34K / 28 at 138K / not run. 32,768 window: 76 / 82 at 17K / 80 at 29K",
    "0.35 s / 0.33 s at 138K / not run",
    "77 / 85 / 101 / 103 at 8K conversations",
    "262,144: its documents name no larger window for this model on this machine class [D `docs/SUPPORTED.md`, `guides/gb10-big-moe.md`]. The probe's last step, a fill of about 97 % of the window, returned no text in every window run",
    "12 Dec"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0, UD-IQ4_XS as it is",
    "the same with the drafter off",
    "3,495 / 4,575 at 34K / 4,359 at 138K / not run",
    "65 / 64 at 34K / 60 at 138K / not run",
    "0.34 s / 0.39 s at 138K / not run",
    "65 / 93 / 106 / 151 at 8K conversations",
    "262,144",
    "12 Dec"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0, UD-IQ4_XS as it is",
    "short prompts never sent before, greedy, 600-token replies, three each (other prompts than the RTX 3090's, which were not kept)",
    {
     "t": "not this test",
     "st": "not-measured"
    },
    "code 96 to 104, prose 82 to 86 at the drafter's own depth (5); code 104 to 117, prose 88 to 91 at `--draft-max 7`; 74 without the drafter. Its makers publish 165.6 at depth 7 and 4,816 reading at 124K on this machine class, prompts not stated [D `docs/BENCHMARKS.md`]: the writing figure was not reached",
    {
     "t": "not this test",
     "st": "not-measured"
    },
    {
     "t": "not this test",
     "st": "not-measured"
    },
    "By hand at temperature 1: of 19 long replies 2 were faulty (one empty, one beginning with broken words, both behind 28K to 29K fills) and 2 run codes came back without their prefix; none in the RTX 3090's watched cells. Too few to call a difference",
    "11 Dec, by hand"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Perence `0a29cc6`, built from source; NVFP4 weights (46.9 GB) and DFlash2 drafter",
    "profile `gb10`, 64 slots, FP8 KV, 131K window; **the test client's own prompts, temperature 0, thinking off: not the grid**",
    "6,760 to 6,930 at about 8K",
    "66 to 73, one stream",
    "0.08 s",
    "1 caller 66 to 73; 32 callers with short prompts 613; 32 callers with 4K prompts and 256-token replies 166 (2,905 counting reading). 0 wrong of 32 in both",
    "131K was the only window run",
    "11 Dec, first start"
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
    "Perence `0a29cc6`, built from source; NVFP4 weights and DFlash2 drafter: **the grid**",
    "64 slots sharing one KV pool (`kv_pages=49152`, 7,800 MiB [M 11 Dec, engine log]; slots do not each hold a full window [I]), FP8 KV, 131,072 window, thinking off (0 thought tokens, verified), grid sampling, answers checked: each caller must return a code unique to its own conversation",
    "5,700 to 6,500, one caller",
    "80.9 / 82.6 at 33K / 60.0 at 127K / -",
    "0.10 s / 0.82 s at 127K / -",
    "**per caller, not totals**, at 8K fills: 80.9 / 55.3 / 35.2 / 24.4. The whole grid is in A.9",
    "131K was the only window run. The answer check failed in 5 cells, all at 16 or 32 callers (A.9)",
    "11 Dec"
   ]
  }
 ]
};

  IEC.data.tables["m-m5"] = {
 "id": "m-m5",
 "title": "A.5 M5 Max, 128 GB",
 "columns": [
  "Engine, version, file",
  "Settings",
  "State",
  "Read tok/s at 8K / 32K / 128K",
  "Write tok/s at 8K / 32K / 128K",
  "Next turn at 8K / 128K",
  "Totals at 1 / 2 / 4 / 8 callers",
  "Largest window that worked",
  "Date"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "grid conditions; thermal state per row"
 },
 "rows": [
  {
   "cells": [
    "oMLX 0.8.5, mlx-community 4-bit",
    "defaults, no drafter",
    "cool",
    "4,920 / 4,830 / 4,000",
    "164 / 152 / 128",
    "0.28 s / 0.88 s",
    "153 / - / - / -",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "9 Dec"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.5, mlx-community 4-bit",
    "defaults, no drafter",
    "hot",
    "5,380 / 3,220 / 2,940",
    "162 / 112 / 96",
    "0.34 s / 0.99 s",
    "155 / 180 / 190 / 226",
    "1M: 1,845 read, 50 write, **next turn 552 s** (a re-read)",
    "9 Dec"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit",
    "DFlash2 (RadixArk, 4-bit), defaults otherwise; High Power",
    "cool to 278K",
    "5,580 / 4,592 / 4,039",
    "145 / 158 / 122",
    "0.27 s / 0.95 s",
    "145 / 196 / 193 / 222",
    "1M: 2,605 read, 43 write, **next turn 373 s** (still a re-read); draft acceptance 61 %",
    "17 Dec"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit",
    "defaults, no drafter; High Power",
    "hot",
    "3,554 / 4,210 / 4,201",
    "142 / 138 / 128",
    "0.31 s / 0.83 s",
    "142 / 195 / 296 / 334",
    "1M: 2,691 read, 41 write, next turn 384 s",
    "17 Dec"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "sushi 1.9.3, its STQ 4 bpw pack",
    "`--mtp --kv-quant 8`, disk prefix cache 20 GB",
    "cool",
    "5,030 / 4,600 / -",
    "149 / 123 / -",
    "0.33 s / -",
    "148 / 188 / - / 274",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "10 Dec"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "sushi 1.9.3, its STQ 4 bpw pack",
    "same",
    "hot",
    "5,040 / 3,350 / 2,870",
    "120 / 108 / 110",
    "0.42 s / 0.68 s",
    "130 / 169 / 225 / 280",
    "1M: 2,285 read, 92 write, next turn 3.3 s (227 s with two callers)",
    "10 Dec"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "TensorFold 1.4.2, mlx-community 4-bit",
    "copied drafts off",
    "hot",
    "2,790 / 2,870 / 2,640",
    "110 / 111 / 105",
    "0.12 s / 0.18 s",
    "112 / 147 / 194 / 236",
    "1M loaded; fill measured to 565K",
    "10 Dec"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "TensorFold 1.4.2, mlx-community 8-bit",
    "copied drafts on",
    "cool",
    "4,030 / - / -",
    "106 / - / -",
    "0.27 s / -",
    "104 / 137 / 182 / -",
    {
     "t": "",
     "st": "not-measured",
     "note": "Empty in the snapshot of 11 Dec."
    },
    "10 Dec"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "TensorFold 1.4.2, mlx-community 8-bit",
    "copied drafts on",
    "hot",
    "2,460 / 2,810 / 2,510",
    "85 / 84 / 74",
    "0.13 s / 0.20 s",
    "94 / 110 / 174 / 191",
    "512K; fill measured to 278K",
    "10 Dec"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "MTPLX 3.0.0, \"Optimized Quality\" pack (8-bit)",
    "makers' defaults",
    "cool, empty context",
    {
     "t": "not measured by the grid",
     "st": "not-measured"
    },
    "208 (a 55-token prompt, one 1,200-token reply)",
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "10 Dec"
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "MTPLX 3.0.1, \"Optimized Quality\" pack (8-bit)",
    "turbo profile, `--speculation auto`, session cache off, thinking off, temperature 1, prose; 131,072 window",
    "macOS High Power mode, read at each start. The other Mac rows did not record a power mode, so this row does not compare with them cell for cell",
    "5,173 / 4,648 at 34K / 4,305 at 127K",
    "114 / 120 at 34K / 116 at 127K (110 to 136 across windows of 8K to 131K)",
    "0.15 s / 0.38 s at 127K",
    {
     "t": "one caller only",
     "st": "not-measured",
     "note": "~~Its default scheduler is serial~~ (wrong: Qwen4 requests are batched in 3.0.1 too, source read 15 Dec); several callers on 3.0.1 are measured in the 3.1.0 row beside it."
    },
    "1,048,576 passed to a 565K fill (reading 2,343, writing 95, next turn 0.82 s); the probe's last step, a fill of the whole window, returned no text. At 524,288 a 504K fill read at 2,526",
    "12 Dec"
   ],
   "engines": [
    "mtplx"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "MTPLX 3.1.0, \"Optimized Quality\" pack (8-bit), the same pack file as the 3.0.1 row (loads unchanged)",
    "as the 3.0.1 row: turbo profile, `--speculation auto`, session cache off, thinking off; 131,072 window",
    "macOS High Power mode, read at each start; measured three days after the 3.0.1 row on the same machine",
    "5,009 / 4,516 at 34K / 4,282 at 127K",
    "117 / 110 at 34K / 124 at 127K",
    "0.28 s / 0.46 s at 127K (slower than 3.0.1 at every fill)",
    "117 / 159 / 219 / 240 at an 8K fill (3.0.1 on the same day: - / 146 / 203 / 223). Simultaneous requests are batched in both releases; with 4 or 8 callers at fills of 34K to 127K both fall to 9 to 43 in total",
    "1,048,576 passed to a 1,024K fill (reading 1,499, writing 55, next turn 2.86 s), where 3.0.1 returned no text. A fine-tune forged into the same pack format was refused at that fill for memory (a 507 naming 17 GiB short) and passed 565K",
    "15 Dec"
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "qwen4_fast v0.4.0, Metal build",
    "one conversation, drafter on",
    {
     "t": "not recorded",
     "st": "not-measured"
    },
    {
     "t": "650 to 960 Through our opt-in `matmul2d` path: 1,945 at 47K against 723 to 729; replies change (A.14) [M 12 Dec].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "70 to 105 at a 5K to 6K fill (the engine's own counter, 200-token replies)",
    {
     "t": "7 to 9 s at 6K and 58 to 72 s at 47K stock; 0.3 to 0.5 s with the unpublished Metal prefix-cache patch (section 1, \"Patches to qwen4_fast\"), replies identical Measured again on 12 Dec: 57.3 to 57.9 s against 0.37 to 0.46 s at 47K, 7 of 7 replies byte-identical; a first read costs nothing measurable (A.6).",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "one at a time",
     "st": "na",
     "note": "The engine serves one conversation, so a total across callers does not apply [S, section 2]."
    },
    {
     "t": "not measured",
     "st": "not-measured"
    },
    "10 to 11 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, with the previous release's default draft (RadixArk DFlash2): 1.8.0's own draft was not available",
    "`--max-context 32K`, `--reasoning-effort none` (thinking off), every other setting at its default (`--verify-rows auto`, KV int8); temperature 1, prose; 32,768 window",
    "macOS High Power mode; thermal state nominal in every row. As for MTPLX 3.0.1, the other Mac rows recorded no power mode",
    "5,432 / 4,470 at 29K / not run",
    "200 / 187 at 29K / not run",
    "0.05 s / not run",
    {
     "t": "one caller only",
     "st": "not-measured",
     "note": "Only one caller was run; the engine batches 4 at once by default."
    },
    "32K, the window asked; not probed above it (its own plan said the model's 1,048,576 would fit)",
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["m-prefix"] = {
 "id": "m-prefix",
 "title": "A.6 The prefix-cache trials on qwen4_fast",
 "columns": [
  "What",
  "Hardware",
  "Result",
  "Date"
 ],
 "evidence": {
  "tag": "M",
  "note": "prefix-cache trials on qwen4_fast"
 },
 "rows": [
  {
   "cells": [
    "Stock 0.3.1: next turn against cold read",
    "RTX 3090",
    "equal at every fill: 1.6 s at 8K, 30 s at 128K, 143 s at 500K, 417 s at 1M (int4 KV)",
    "9 Dec"
   ]
  },
  {
   "cells": [
    "Our change, first form: the next turn of the same conversation resumes from a chunk-aligned checkpoint of the recurrent state; KV stays on the card. Offered upstream as pull request 8",
    "RTX 3090",
    "next turn 0.2 s at 8K, 0.5 s at 128K, 2.5 to 3.3 s at 1M. At temperature 0, replies identical to the unpatched build on 6 of 6 turns. An earlier, unaligned form differed on 5 of 6",
    "10 Dec"
   ]
  },
  {
   "cells": [
    "Follow-up: each conversation's KV kept in pinned host RAM (8 slots of 73 MiB of recurrent state, an 8 GiB KV budget)",
    "RTX 3090",
    "two conversations alternating: the 47K one 8.4 s -> 0.5 s, the 6K one 1.05 s -> 0.4 to 0.5 s; 7 of 7 requests byte-identical across three builds",
    "11 Dec"
   ]
  },
  {
   "cells": [
    "The same follow-up on the Metal build (uncommitted)",
    "M5 Max",
    {
     "t": "~~the 47K conversation 58 to 72 s -> 0.4 to 0.5 s; 7 of 7 requests byte-identical across three builds~~ (measured again 12 Dec, BF16 KV, 65,536 window, temperature 0) next turn of a 47K conversation 57.3 to 57.9 s -> 0.37 to 0.46 s; 7 of 7 requests byte-identical with the cache off, on, and under an 8 GiB budget with two conversations alternating; first read of 46,990 tokens 654 to 674 tok/s with the cache off and 657 to 664 on (five alternating reads); the cache's own calls 4.8 ms. The drafter's state after a resume equalled a cold read's in 24 of 24 requests, a shorter prompt included",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "11 to 12 Dec"
   ]
  },
  {
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "Follow-up with KV int4",
    "RTX 3090",
    "next turn of a 46.7K conversation 8.4 s -> 0.5 s; replies byte-identical",
    "11 Dec"
   ]
  },
  {
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "Follow-up with KV bf16, a 141.5K-token conversation",
    "RTX 3090",
    "32.4 s -> 0.7 s; replies byte-identical",
    "11 Dec"
   ]
  },
  {
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "Follow-up with a 282.9K-token conversation in a 524,288 window",
    "RTX 3090",
    "78.9 s -> 1.3 s; 3.48 GB kept; replies byte-identical",
    "11 Dec"
   ]
  },
  {
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "Follow-up under budgets too small for both conversations",
    "RTX 3090",
    "hits only where a conversation still fits; replies identical",
    "11 Dec"
   ]
  },
  {
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "Follow-up in non-speculative mode",
    "RTX 3090",
    {
     "t": "**1 of 64 resumed replies differed from the reference**; 0 of 105 differed without the KV restore. Fisher exact p is about 0.38, so the difference cannot be attributed to the restore. Unexplained. A checking mode that compares a resumed state with a fresh read byte for byte is being built Retried on 12 Dec with the checking mode: see the last rows of this table.",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    "11 Dec"
   ]
  },
  {
   "cells": [
    "The drafter-ring defect, before the fix: a resumed turn left the drafter's sliding window as the checkpoint's prompt had filled it",
    "RTX 5090 laptop",
    "the checking mode on the unfixed build: 12 of 12 resumed prompts differed from a cold read in drafter state, on 4 fresh servers; every reply identical all the same. Cost: 2.77 drafted tokens accepted a step against 2.96 on a 4,427-token prompt sharing a prefix with an earlier, longer one, and 2.88 against 3.27 on a 45,396-token one",
    "11 Dec"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "With the fix, every resumed state compared with a cold read byte for byte (int8 KV, 131,072 window, temperature 0, drafter off and on; one conversation, two alternating, and a conversation whose window starts inside a chunk)",
    "RTX 5090 laptop and RTX 3090",
    "**992 of 992 resumed requests identical over 192 fresh servers** (368 over 64 on the laptop, 624 over 128 on the RTX 3090). Acceptance restored (2.96 and 3.27). On the RTX 3090 the engine read in 2,048-token chunks, so the part of the fix for chunks longer than the drafter's window (cards of 10 to 15 GiB) did not run and is not tested",
    "11 to 12 Dec"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "The unpatched engine, three fresh starts, one 6,215-token request",
    "RTX 5090 laptop",
    "the drafter's ring differed on 1 of the 3 starts; replies and acceptance identical. An overlapping memory copy in the unpatched engine is the suspected cause [I: from reading the copy; not isolated by a test]",
    "11 Dec"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "The 1-in-64 divergent reply of 11 Dec, retried with the fixed build: two alternating conversations, non-speculative mode, 8 GiB budget",
    "RTX 3090",
    "64 fresh servers in the checking mode: 256 of 256 states identical and replies as the uncached recording on 64 of 64. 64 more with replies decoded from the restored state: identical on 64 of 64. The unfixed build was not run again, so the divergence is neither reproduced nor explained",
    "12 Dec"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["m-thinking"] = {
 "id": "m-thinking",
 "title": "A.7 Thinking in agent work",
 "engineCol": 0,
 "folded": "11 Dec 2026 changelog",
 "evidence": {
  "tag": "M",
  "note": "10-11 Dec; pi, one caller, 131K window, thinking \"low\", reply limit 32,768 tokens"
 },
 "columns": [
  "Engine, version, file",
  "Hardware",
  "Runs",
  "Story 2: characters of thinking",
  "Longest single think",
  "Date"
 ],
 "rows": [
  {
   "engines": [
    "qwen4fast"
   ],
   "cells": [
    "qwen4_fast 0.3.1, UD-IQ4_XS, int8 KV",
    "RTX 4090",
    "one run",
    "526,600",
    "132,700",
    "10-11 Dec"
   ]
  },
  {
   "engines": [
    "mtplx"
   ],
   "cells": [
    "MTPLX 3.0.0, Optimized Quality pack",
    "M5 Max",
    "two runs",
    "143,200 and 189,900",
    "38,100 and 34,800",
    "10-11 Dec"
   ]
  }
 ],
 "note": "Different hardware, weights, KV precision, sampler and history rendering: the cause of the difference is not isolated [I]."
};

  IEC.data.tables["m-decode-once"] = {
 "id": "m-decode-once",
 "title": "A.8 Decode-once in qwen4_fast's Metal build, synthetic",
 "engineCol": 0,
 "folded": "11 Dec 2026 changelog",
 "evidence": {
  "tag": "M",
  "note": "11 Dec, M2 16 GB, synthetic matrices, no model"
 },
 "columns": [
  "Engine, change",
  "Hardware",
  "Result",
  "Date"
 ],
 "rows": [
  {
   "engines": [
    "qwen4fast"
   ],
   "cells": [
    "qwen4_fast Metal build, an unpublished patch: weights decoded once per chunk, simdgroup multiply kept",
    "M2, 16 GB",
    "bit-identical in a synthetic self-check; dense kernels 1.12 to 1.26 times faster at 128-token chunks; decode is about 30 % of the kernel, the multiply about 70 %",
    "11 Dec"
   ]
  }
 ],
 "note": "Not a model run and not an M5: it bounds what decode-once alone buys with the simdgroup multiply."
};

  IEC.data.tables["m-perence-grid"] = {
 "id": "m-perence-grid",
 "title": "A.9 Perence on the grid, DGX Spark: writing tok/s per caller, by callers and fill",
 "folded": "results of 11 Dec 2026, added after the first version of this page",
 "evidence": {
  "tag": "M",
  "note": "11 Dec; commit `0a29cc6` built from source, NVFP4 weights and DFlash2 drafter; 64 slots sharing one KV pool (`kv_pages=49152`, 7,800 MiB (engine log); slots do not each hold a full window, inferred), FP8 KV, 131,072 window, thinking off (0 thought tokens, verified), grid sampling, answers checked: each caller must return a code unique to its own conversation"
 },
 "columns": [
  "Callers at once",
  "8K fill",
  "16K fill",
  "33K fill",
  "68K fill",
  "127K fill"
 ],
 "rows": [
  {
   "engines": [
    "perence"
   ],
   "cells": [
    "1",
    "80.9 (next turn 0.10 s)",
    "79.2 (0.16 s)",
    "82.6 (0.48 s)",
    "60.6 (0.30 s)",
    "60.0 (0.82 s)"
   ]
  },
  {
   "engines": [
    "perence"
   ],
   "cells": [
    "2",
    "55.3 (0.76 s)",
    "50.9 (2.59 s)",
    "40.7 (2.84 s)",
    "30.5 (6.34 s)",
    "22.4 (13.2 s)"
   ]
  },
  {
   "engines": [
    "perence"
   ],
   "cells": [
    "4",
    "35.2 (1.42 s)",
    "30.4 (2.65 s)",
    "20.3 (5.92 s)",
    "12.9 (12.29 s)",
    "7.1 (25.19 s)"
   ]
  },
  {
   "engines": [
    "perence"
   ],
   "cells": [
    "8 (next turn 1.34 to 25.11 s across the row)",
    "24.4",
    "15.9",
    "11.5",
    "7.8",
    "7.0"
   ]
  },
  {
   "engines": [
    "perence"
   ],
   "cells": [
    "16",
    {
     "t": "16.3; **answer check failed**",
     "marks": [
      {
       "st": "pending",
       "what": "what the wrong replies contain",
       "basis": "One or two callers in this cell did not return their own code. The replies have not been read yet: garbled, empty, or another caller's."
      }
     ]
    },
    "9.6",
    "7.7",
    "7.4",
    {
     "t": "7.0; **answer check failed**",
     "marks": [
      {
       "st": "pending",
       "what": "what the wrong replies contain",
       "basis": "One or two callers in this cell did not return their own code. The replies have not been read yet: garbled, empty, or another caller's."
      }
     ]
    }
   ]
  },
  {
   "engines": [
    "perence"
   ],
   "cells": [
    "32",
    "9.6",
    "7.4",
    {
     "t": "7.4; **answer check failed**",
     "marks": [
      {
       "st": "pending",
       "what": "what the wrong replies contain",
       "basis": "One or two callers in this cell did not return their own code. The replies have not been read yet: garbled, empty, or another caller's."
      }
     ]
    },
    {
     "t": "7.4; **answer check failed**",
     "marks": [
      {
       "st": "pending",
       "what": "what the wrong replies contain",
       "basis": "One or two callers in this cell did not return their own code. The replies have not been read yet: garbled, empty, or another caller's."
      }
     ]
    },
    {
     "t": "7.1; **answer check failed**",
     "marks": [
      {
       "st": "pending",
       "what": "what the wrong replies contain",
       "basis": "One or two callers in this cell did not return their own code. The replies have not been read yet: garbled, empty, or another caller's."
      }
     ]
    }
   ]
  }
 ],
 "note": "Figures are writing speed for each caller, not totals; the time in brackets is the next turn. Reading: 5,700 to 6,500 tok/s for one caller. A conversation's checkpoint is saved after the reply, so an immediate follow-up re-reads the prompt [M 11 Dec, engine log `session_cache_reused_tokens=0`]. The first-start figure in A.4 (613 tok/s in total at 32 callers, 0 wrong of 32) was taken with short prompts and holds for short prompts only."
};

  IEC.data.tables["m-strata-pr"] = {
 "id": "m-strata-pr",
 "title": "A.10 Strata: the release, main with the 64-row option, and pull request 9141, RTX 3090",
 "folded": "results of 11 Dec 2026, added after the first version of this page",
 "evidence": {
  "tag": "M",
  "note": "11 Dec; drafter off, KV int8, 131,072 window, 1 to 8 callers; every cell passed its answer check"
 },
 "columns": [
  "Build",
  "Total writing tok/s at 33K fills, 1 / 2 / 4 / 8 callers",
  "The same at 8K fills",
  "Reading, one caller, 33K, tok/s"
 ],
 "rows": [
  {
   "engines": [
    "strata"
   ],
   "cells": [
    "Release 0.2.29",
    "175 / 213 / 253 / 239",
    "182 / 247 / 345 / 347",
    "4,882"
   ]
  },
  {
   "engines": [
    "strata"
   ],
   "cells": [
    "The project's main at `7db5058`, built with the 64-row window option",
    "175 / 214 / 260 / 239",
    "182 / 246 / 336 / 346",
    "4,918"
   ]
  },
  {
   "engines": [
    "strata"
   ],
   "cells": [
    "Pull request 9141 (`3a91848c`), no switches",
    "176 / 220 / 254 / not run",
    "181 / 247 / 343 / not run",
    "5,144"
   ]
  },
  {
   "engines": [
    "strata"
   ],
   "cells": [
    "Pull request 9141 with its exact (\"tier 1\") switches for this GPU generation and its slot-KV, arena and stack switches",
    "183 / 221 / 278 / 247",
    "183 / 252 / 354 / 351",
    "5,161"
   ]
  }
 ],
 "note": "On this card the request with its exact switches wrote 3 to 10 % more than the release and read about 6 % faster, consistent with the request's own RTX 3090 tester (+6.7 % [D]); with no switches it equals main, as its makers say [D]. Eight callers still total less than four at 33K fills in every build. **Limits of this test:** the drafter was off, and much of the request concerns drafting; freezes during a read were not measured; we stopped at 8 callers, so the request's 2,309 tok/s at 32 callers [D, RTX 5090 desktop, 95-token replies] was not tested."
};

  IEC.data.tables["m-thinking-budget"] = {
 "id": "m-thinking-budget",
 "title": "A.11 The thinking-budget trials on qwen4_fast",
 "folded": "results of 11 Dec 2026, added after the first version of this page",
 "evidence": {
  "tag": "M",
  "note": "11 Dec; qwen4_fast 0.3.1 with the prefix-cache patch and the thinking-budget patch, neither of which is the released engine"
 },
 "columns": [
  "What",
  "Hardware",
  "Result",
  "Date"
 ],
 "rows": [
  {
   "engines": [
    "qwen4fast"
   ],
   "cells": [
    "Replay of the failing requests, no budget",
    "RTX 3090 and RTX 4090",
    "thinking ran to the 32,768-token reply limit with no action in 4 of 4",
    "11 Dec"
   ]
  },
  {
   "engines": [
    "qwen4fast"
   ],
   "cells": [
    "The same requests with budgets of 4,000 to 16,000 thinking tokens",
    "RTX 3090 and RTX 4090",
    "28 of 28 forced closes continued to a tool call; the re-read after a close cost 1 to 3.7 s",
    "11 Dec"
   ]
  },
  {
   "engines": [
    "qwen4fast"
   ],
   "cells": [
    "dbench, stories 1 and 2 only, three runs, budget 12,000",
    "RTX 4090",
    "cumulative 19, 18 and 20 of 20 (new work 15, 14 and 16 of 16); 0 of 578 replies cut off; the budget fired 7 times. Without the budget, the three runs of the halted series: 6, 6 and 0 of 20. The runs are in section 6A",
    "11 Dec"
   ]
  },
  {
   "engines": [
    "qwen4fast"
   ],
   "cells": [
    "Speed with the budget flag set, one caller, 8K to 127K fills",
    "RTX 4090",
    "wrote 338 to 359 tok/s, inside the run-to-run scatter of the build without the flag (A.12)",
    "11 Dec"
   ]
  },
  {
   "cells": [
    "dbench, the full pack, budget 12,000 (series in progress, 3 of 5 complete)",
    "RTX 4090",
    "run 1: new work 66 of 71, cumulative 70 of 75. Run 2: 66 of 71 and 72 of 75 (2 repairs). Run 3: 63 of 71 and 71 of 75 (4 repairs). Run 4 has started; run 5 is queued. Without the budget the two finished runs scored 57 of 71 and 69 of 75, and 51 of 71 and 64 of 75, with story 2 lost in both. Each figure from the run's own summary; the runs are in section 6A",
    "11 to 12 Dec"
   ],
   "engines": [
    "qwen4fast"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ],
 "note": "What closing the thinking block early costs on problems that need the thinking is not measured. A full five-run dbench series with a budget of 12,000 started on 11 Dec."
};

  IEC.data.tables["m-fixed-build"] = {
 "id": "m-fixed-build",
 "title": "A.12 qwen4_fast v0.3.1 + prefix-cache and thinking-budget patches against the release, RTX 4090",
 "folded": "results of 11 Dec 2026, added after the first version of this page",
 "evidence": {
  "tag": "M",
  "note": "KV int8, drafter on, 131,072 window, one caller; each cell is reading tok/s / writing tok/s / next turn"
 },
 "columns": [
  "Build",
  "8K fill",
  "33K fill",
  "68K fill",
  "127K fill",
  "Date"
 ],
 "rows": [
  {
   "engines": [
    "qwen4fast"
   ],
   "cells": [
    "qwen4_fast 0.3.1 with the prefix-cache patch and the thinking-budget patch (\"the fixed build\")",
    "11,170 / 329 / 0.13 s",
    "11,795 / 321 / 0.22 s",
    "11,756 / 358 / 0.25 s",
    "11,567 / 328 / 0.26 s",
    "11 Dec"
   ]
  },
  {
   "engines": [
    "qwen4fast"
   ],
   "cells": [
    "Released qwen4_fast 0.3.1",
    "11,248 / 353 / 0.76 s",
    "11,864 / 344 / 2.99 s",
    "11,724 / 338 / 5.95 s",
    "11,525 / 356 / 11.11 s",
    "9 Dec"
   ]
  }
 ],
 "note": "Reading is unchanged and writing is within run-to-run scatter (a second pass of the fixed build with the budget flag set wrote 338 to 359). The next turn on a full window goes from 11.1 s to 0.26 s."
};

  IEC.data.tables["m-aldrise-loop"] = {
 "id": "m-aldrise-loop",
 "title": "A.13 A repeated-call loop in agent work under Aldrise: what was tried, and what each test ruled out",
 "columns": [
  "Question",
  "Test",
  "Result",
  "What it rules out"
 ],
 "evidence": {
  "tag": "M",
  "note": "Measured by us on a DGX Spark, 11 to 12 Dec 2026, Aldrise 5.9.2 at `42ec68e`, its 3.25 bits-per-weight pack, one stream, 131,072 window, effort low, client pi; one row on an RTX 5090 laptop."
 },
 "rows": [
  {
   "cells": [
    "What happened",
    "two dbench runs of the same pack",
    "in both runs of the series (section 6A), story 3 ended with one tool call repeated until the harness's rule of 8 identical calls stopped it (new work 0 of 7 both times), and story 4 fell into a short-cycle loop (second run: 1,181 calls before we stopped it). The first run finished: new work 51 of 71, cumulative 63 of 75. The second after story 3: cumulative 0 of 27 [M 11 to 12 Dec, each run's own summary]",
    "nothing yet: this is the observation"
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Is the sampler sampling?",
    "one request captured from inside the loop (86,891 prompt tokens, 98 earlier turns) replayed 20 times; control prompts beside it",
    "the loop request: 1 distinct reply in 20. Control prompts on the same server: 8 to 20 distinct replies in 20 [M 11 Dec]",
    "a stuck sampler: it varies when the prompt leaves room"
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Is it a setting of the engine?",
    "the same 20 replays with the drafter off; with relaxed verification off (`--judge-max-bridges 0`); with the prefix cache off; and started from its makers' own script",
    "1 distinct reply in 20 in each of the four [M 11 Dec]",
    "the drafter, the relaxed verification, the cache, and our launcher"
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Can sampling settings break it?",
    "temperature 1.5; temperature 1 with top_p 1 and top_k 0; a new seed on every request",
    "temperature 1.5: 1 distinct in 10. Temperature 1, top_p 1, top_k 0: 19 of 20 identical. A new seed each time: 1 distinct in 10 [M 11 Dec]",
    "resampling as a cure: the engine cannot sample its way out, which is why detection across replies belongs outside it (section 7.1)"
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Is it the 3.25-bit pack?",
    "the same request sent to a second engine with a 4-bit file (qwen4_fast + prefix-cache and thinking-budget patches, UD-IQ4_XS, int8 KV, drafter on)",
    "one reply 30 of 30 times, the same tool call as under Aldrise (20 at its default sampling, 10 at temperature 0.6); a control prompt gave 10 distinct replies in 10 [M 12 Dec, RTX 5090 laptop]",
    "the pack alone, and the engine alone: the visible history of text and tool calls is enough to hold the loop on this model"
   ],
   "engines": [
    "aldrise",
    "qwen4fast"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Is it the cut-short thinking in the history?",
    "the engine's guard ends repetitive thinking mid-sentence and the client stores the stump. The same request with every earlier turn's thinking trimmed to its last whole sentence plus a closing note; trimmed with no note; and with all earlier thinking removed",
    "with the note: 1 distinct reply in 20, and the model wrote the note itself in all 20. No note: the same tool call 20 of 20 (3 distinct replies). All thinking removed: the same tool call 20 of 20 (2 distinct) [M 12 Dec]",
    "cut-short thinking as what sustains a loop once it has begun"
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Does trimming from the first reply keep a run out of the loop?",
    "one partial rerun of stories 3 and 4 with the trim on from the start and no note",
    "the client never held an unfinished thought (93 replies trimmed). Story 3, lost twice before, was completed: new work 5 of 7, cumulative 25 of 27. Story 4 looped all the same: the model reproduced the previous reply's thinking to the letter 13 times, and the harness stopped it at 8 identical calls (new work 4 of 4, cumulative 28 of 31, 1 regression) [M 12 Dec, the run's own summary]",
    "cut-short thinking as a necessary cause. **One run:** it does not show whether the trim makes a loop less likely"
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Why more often under Aldrise than under the other engines we ran through the same stories?",
    "source reading for what differs",
    "not established. What differs and was read: relaxed verification on by default; thinking sampled at 0.93 whatever positive temperature the request sets; sampling from the 32 most likely tokens; guards that look inside one reply only [S `src/q4_engine.cu:762, 775, 6265, 6968-6990`, `scripts/serve_tp1.sh:75`]. The first was tested above and is not it; the others were not isolated. Its maker replied to our report on 12 Dec that a fix was already in progress [D the project's issue 6; content of the fix not known]",
    "nothing: this is the open question"
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["m-metal-matmul2d"] = {
 "id": "m-metal-matmul2d",
 "title": "A.14 Reading through Apple's `matmul2d` in qwen4_fast's Metal build",
 "columns": [
  "What",
  "Result",
  "Date"
 ],
 "evidence": {
  "tag": "M",
  "note": "Measured by us on an M5 Max, 128 GB, 12 Dec 2026; a branch of ours, opt-in, against the released exact path at `a44fa90`."
 },
 "rows": [
  {
   "cells": [
    "Reading speed at a 47K prompt",
    "1,945 tok/s through `matmul2d` against 723 to 729 on the released path",
    "12 Dec"
   ],
   "engines": [
    "qwen4fast"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "The makers' own corpus (12 sequences, 5,961 scored positions), exact path as the reference",
    "mean KLD 0.014, the same top token at 95.8 % of positions, perplexity 5.681 against 5.699. For scale, the makers publish 0.143 and 86.6 % for these weights against BF16 [D `benchmarks/quality/kld_vs_bf16.json`; theirs]",
    "12 Dec"
   ],
   "engines": [
    "qwen4fast"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "52 harder prompts of 251 to 46,999 tokens",
    "the same top token at 88 % of positions; the same first reply token in 36 of 52; the same first 64 tokens in 3 of 52",
    "12 Dec"
   ],
   "engines": [
    "qwen4fast"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Control: two builds of the fast path that differ only in rounding",
    "they differ from each other by as much as either differs from the exact path (mean KLD 0.43 against 0.44), and their perplexities fall either side of the exact path's (75.4 and 72.9 against 73.8). So on this model a last-bit difference is amplified, and \"bit-identical\" and \"as good\" are separate questions",
    "12 Dec"
   ],
   "engines": [
    "qwen4fast"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "The makers' quality gates",
    {
     "t": "not run: no BF16 reference and no benchmark data on the machine. The path stays off by default",
     "st": "not-measured"
    },
    "12 Dec"
   ],
   "engines": [
    "qwen4fast"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["m-m5-one-caller"] = {
 "id": "m-m5-one-caller",
 "title": "A.15 One caller at fills of 8K, 16K and about 29K, M5 Max 128 GB: splash beside MTPLX, oMLX and sushi",
 "columns": [
  "Engine, version, file, draft",
  "Date and machine state",
  "Read tok/s at 8K / 16K / 29K",
  "Write tok/s at 8K / 16K / 29K",
  "Next turn at 8K / 16K / 29K",
  "How it differs from the splash row"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "the grid's conditions (head of Appendix A), one caller, one sample per cell, thinking off, prose at temperature 1; fills of 8.3K, 16.7K and 29.4K tokens (oMLX's third is 33.7K). Same Mac in every row"
 },
 "rows": [
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, RadixArk's DFlash2 draft (the default until 1.8.0; 1.8.0's own draft, a 790 MB fine-tune of it, was not available)",
    "12 Dec; High Power mode; thermal state nominal, never slowed",
    "5,432 / 5,047 / 4,470",
    "200 / 192 / 187",
    "0.05 / 0.05 / 0.05 s",
    "the reference row: 32K window, `--verify-rows auto`, KV int8, `--reasoning-effort none`"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "MTPLX 3.0.1, its makers' \"Optimized Quality\" pack (8-bit body), its own block drafter (`--speculation auto`)",
    "12 Dec, the same day; High Power mode; never slowed",
    "5,206 / 4,595 / 4,596",
    "87 / 119 / 127",
    "0.21 / 0.21 / 0.19 s",
    "a different weight file (an 8-bit body against 4-bit) and its own drafter; turbo profile, session cache off, one request at a time; 32K window"
   ],
   "engines": [
    "mtplx"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "oMLX 0.8.5, mlx-community 4-bit (the same file as splash), no drafter",
    "9 Dec; power mode not recorded; not slowed at one caller",
    "4,916 / 5,014 / 4,830 at 33.7K",
    "153 / 151 / 141 at 33.7K",
    "0.28 / 0.38 / 0.53 s at 33.7K",
    "the same weight file, but no drafter; no window setting (its 262,144-token grid), so the third fill is 33.7K; three days earlier; power mode not recorded"
   ],
   "engines": [
    "omlx"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "sushi 1.9.3, its own STQ 4 bpw pack, its MTP draft layer (`--mtp --kv-quant 8`)",
    "10 Dec; power mode not recorded; thermal state heavy in every row",
    "3,309 / 3,686 / 3,598",
    "105 / 107 / 113",
    "0.38 / 0.69 / 0.45 s",
    "a different weight file and draft; 8-bit KV; measured while the Mac read thermally heavy, so held back for heat; 32K window; two days earlier"
   ],
   "engines": [
    "sushi"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["m-splash-first-start"] = {
 "id": "m-splash-first-start",
 "title": "A.16 splash 1.8.0: the first start on an M5 Max, 128 GB",
 "columns": [
  "What",
  "Result",
  "Date"
 ],
 "evidence": {
  "tag": "M",
  "note": "Measured by us: one watched start, 12 Dec 2026, macOS High Power mode; splash 1.8.0 from its release archive (checksum matched), mlx-community 4-bit, RadixArk's DFlash2 draft (the previous release's default), 32K window, thinking off; one sample each"
 },
 "rows": [
  {
   "cells": [
    "Ready",
    "21 s from the command: 13 s reading each file once for its digest, weights loaded in 1.5 s, a warmup of 7 s",
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Memory",
    "Metal 23.0 GB at ready, 24.1 GB at its peak after every request. Routed experts all resident (17,281 MiB); the PLE table streamed from the SSD (10,986 MiB stay on disk, a 199 MiB row cache); the vision tower loaded (902 MB)",
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Short prompts, greedy, thinking off, one at a time",
    "code 369 and 375 tok/s (4.9 and 5.1 tokens per draft cycle); prose 204 and 218 (2.5 per cycle). Short prompts run well above the grid's prose on every engine measured both ways, so these are not set beside the grid rows",
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Draft acceptance",
    "0.336 over the whole session (2,394 tokens accepted), from the engine's own status",
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Prefix reuse",
    "the repeat of a 29,392-token conversation reused 29,376 tokens and the next turn of 30,010 reused 29,984; first token 25 ms. Nothing was written to the SSD cache",
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Tool call",
    "correct: one OpenAI-style function tool at temperature 0, streamed as tool-call pieces",
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Neural Engine prefill",
    "not used for this model: its status reports it off because \"the target's FFN layers are not all dense\". Its documents split prefill onto the Neural Engine for dense FFNs only [D `docs/internals.md`, \"Neural Engine prefill\"]",
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Greedy determinism",
    "given up by default for speed: `--verify-rows auto` \"is faster but makes greedy and seeded outputs vary from run to run\"; `all` repeats them [D `docs/server.md`]. Measured: two identical temperature-0 requests differed from the first token, for code and for prose. `--verify-rows all` was not tried",
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Not measured",
    {
     "t": "quality (no dbench run); more than one caller; windows above 32K; 1.8.0's own draft; `--verify-rows all`; `--language-only`; the SSD cache under memory pressure",
     "st": "not-measured"
    },
    "12 Dec"
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["m-3090-drafters"] = {
 "id": "m-3090-drafters",
 "title": "A.17 One caller with a drafter on an RTX 3090: one cell, seven setups",
 "columns": [
  "Engine, version, file",
  "Drafter",
  "Read tok/s",
  "Write tok/s",
  "Next turn",
  "Card memory",
  "Date"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "Measured by us on the grid: 32,768 window, an 8K-token conversation (8,321 to 8,325 tokens), one caller, thinking off, temperature 1, prose, one sample per cell"
 },
 "rows": [
  {
   "cells": [
    "qwen4_fast + prefix-cache patch (the series of 10 Dec; the record labels it 0.3.1), UD-IQ4_XS repacked",
    "its block drafter (hybrid); KV int8",
    "5,396",
    "291.1",
    "0.29 s",
    "20,980 MiB",
    "10 Dec"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "vLLM with the patched 24 GB recipe at `b76710d` (vLLM 0.1.dev26393, our build of its 13 patches), its makers' re-encoded GPTQ INT4 file, not the Unsloth file",
    "DFlash2 (INT8), as shipped; KV 4-bit (`rtx_kv4`), one 505K-token pool for 16 sequences; request limit 491,520",
    "6,260",
    "215.9",
    "0.17 s",
    "23,924 MiB",
    "12 Dec"
   ],
   "engines": [
    "vllm"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29, UD-IQ4_XS (served by its `.strata` engine)",
    "MTP: its own 375 MB `.strata` file beside the model; KV int8",
    "4,337",
    "241.3",
    "0.06 s",
    "21,438 MiB",
    "12 Dec"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "Strata 0.2.29, UD-IQ4_XS",
    "no MTP drafter (its suffix lookup on); KV int8",
    "4,389",
    "185.6",
    "0.30 s",
    "20,484 MiB",
    "9 Dec"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM 3.1.0, UD-IQ4_XS as it is",
    "the model's MTP head, exact mode; KV auto",
    "4,454",
    "173.3",
    "0.21 s",
    "22,242 MiB",
    "11 Dec"
   ],
   "engines": [
    "tqllm"
   ]
  },
  {
   "cells": [
    "Magnitude 0.3.22, UD-IQ4_XS read in place",
    "its own DFlash2, trained on the base model (chosen by `auto` over the file's MTP head)",
    "4,770",
    "153.5",
    "0.07 s",
    "23,112 MiB",
    "12 Dec"
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "Magnitude 0.3.22, its NVFP4 pack",
    "the same DFlash2",
    "4,102",
    "150.2",
    "0.07 s",
    "23,164 MiB",
    "11 Dec"
   ],
   "engines": [
    "magnitude"
   ]
  }
 ]
};
  IEC.data.tables["m-metal4-claims"] = {
 "id": "m-metal4-claims",
 "title": "A.18 qwen4-metal4: its makers' figures and the conditions they give (M5 Max, 128 GB)",
 "columns": [
  "Their line",
  "Their figure",
  "Conditions they give",
  "Beside our grid"
 ],
 "evidence": {
  "tag": "D",
  "note": "Stated by its makers in README and `COMPARISON.md` at `76923b3`; not measured by us. Every figure is greedy (temperature 0, seed 42), 256-token replies, prompt cache off [S `scripts/benchmark.py`]"
 },
 "rows": [
  {
   "cells": [
    "Stage 5: 4-bit with DFlash2 (a commit before the release)",
    "257.2 tok/s median decode, 317.5 peak, 471.2 coding peak; 15/16 on their 16-task gate",
    "HTTP, display idle",
    "the README's headline, but **not the pinned release**; short prompts, greedy"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "Stage 6 release: 4-bit with DFlash2 and the 2-branch tree verify",
    "316.6 tok/s median and 327.5 peak in its CLI; 127.2 median and 324.8 peak over HTTP; 398.4 coding peak in the CLI",
    "CLI: `qwen4-metal4 bench`, a 128-token prompt and 256 generated. HTTP: with a desktop renderer holding about 40 % of the GPU",
    "the release's own HTTP median is half its CLI median; they attribute the gap to the renderer [D]"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "Stage 6: surgical Mixed-Q3 (116 of 120 routed-expert projections at 3 bits, 14.49 GB) with DFlash2",
    "228.2 tok/s CLI median, 348.6 HTTP peak, 536.4 HTTP coding peak at 86 % acceptance; 15/16",
    "under the same renderer load; back to back with the 4-bit line",
    "queued here after the 4-bit grid, the drafter line only"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "Stage 5: quality-gated Mixed-Q3 (gate and up at 3 bits, 15.62 GB) with DFlash2",
    "234.6 tok/s HTTP median, 507.8 coding peak; 15/16",
    "under renderer load",
    "not the setting the release's launcher makes"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "Stage 4B: 4-bit, no drafter",
    "182.2 tok/s HTTP median; reading 2,619 tok/s at a 4K prompt and 2,431 at 12K",
    "HTTP, display idle",
    "their only plain HTTP figure without load; their longest prompt is 24K (the retrieval task)"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "\"4x Conc\"",
    "205.6 tok/s (Stage 5), 120.6 (Stage 6, under load)",
    "four requests at once",
    "its server answers one request at a time [S `server.cpp:1154`], so this is four requests queued [I: from the lock]"
   ],
   "engines": [
    "qwen4metal4"
   ]
  }
 ]
};

  IEC.data.tables["m-m5-same-cell"] = {
 "id": "m-m5-same-cell",
 "title": "A.19 One caller, the same cells on the M5 Max (128 GB): a 131K window at fills of 8.3K, 33.7K and 127K",
 "columns": [
  "Engine, version, file, drafter",
  "Date, power mode, thermal state",
  "Read tok/s at 8.3K / 33.7K / 127K",
  "Write tok/s per caller at 8.3K / 33.7K / 127K",
  "Next turn at 8.3K / 33.7K / 127K",
  "How it differs"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "the grid's conditions (head of Appendix A): one caller, one sample per cell, thinking off, prose at temperature 1. Writing is per caller: tokens after the first over the time from the first to the last, so the wait for the first piece is not in it. The thermal state is the grid's own reading at each cell. Same Mac in every row"
 },
 "rows": [
  {
   "cells": [
    {
     "t": "qwen4-metal4 `76923b3`, mlx-community 4-bit, RadixArk's DFlash2 (its makers' default line)"
    },
    "13 Dec; High Power mode; no thermal warning recorded",
    "2,838 / 2,493 / 2,404",
    "212 / 200 / 174",
    "0.05 / 0.07 / 0.10 s",
    "the same weight file as oMLX and splash; the same drafter file as splash's row; KV 8-bit; built with the Metal offline toolchain, so its Metal 4 shaders are precompiled (without it they failed to compile at run time, 13 Dec). Sampled at temperature 1 over HTTP with the display idle, where its makers' 316.6 tok/s is greedy in their CLI at a 128-token prompt and their HTTP 127.2 is under renderer load (A.18): not the same conditions. Its reading is about half the other Mac engines'; their plain reading (A.18, 2,619 at 4K, 2,431 at 12K) is close to ours"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "qwen4-metal4 `76923b3`, mlx-community 4-bit, no drafter (its plain line: `--no-dflash --mtp off`)",
    "13 Dec; High Power mode; thermal heavy in every cell (run after the drafter line's 1M window)",
    "2,380 / 2,440 / 2,388",
    "170 / 167 / 163",
    "0.05 / 0.07 / 0.09 s",
    "the same file as oMLX, both without a drafter: writes faster than oMLX (164 / 152 / 128 at 138K, four days earlier) and reads at about half. Against its own drafter line: the drafter adds 42 / 33 / 11 tok/s writing, about 24 % / 20 % / 7 %, one sample each"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "qwen4-metal4 `76923b3`, Mixed-Q3 made on the node from the same 4-bit file by its makers' converter (116 routed-expert projections at 3 bits; 32.15 GB of shards became 28.26 GB), RadixArk's DFlash2",
    "13 Dec; High Power mode; thermal moderate at 8.3K, heavy at 33.7K and 127K",
    "2,734 / 2,490 / 2,335",
    "213 / 217 / 197",
    "0.05 / 0.06 / 0.08 s",
    "its makers' Mixed-Q3 line (A.18), drafter line only. Against the 4-bit drafter line in the same cells: writing +1 / +17 / +23 tok/s, reading level; one sample each, so a difference under about 10 % is not shown to be real. Quality of the 3-bit file not measured here"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "MTPLX 3.0.1, its makers' \"Optimized Quality\" pack (8-bit body), its own block drafter (`--speculation auto`)",
    "12 Dec; High Power mode; not slowed at 8.3K and 33.7K, thermal moderate at 127K",
    "5,173 / 4,648 / 4,305",
    "114 / 120 / 116",
    "0.15 / 0.19 / 0.38 s",
    "another weight file (an 8-bit body) and drafter; turbo profile, session cache off"
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "MTPLX 3.0.1, a Swift fine-tune packed by MTPLX's converter, the same drafting",
    "12 Dec; High Power mode; not slowed at 8.3K and 33.7K, thermal heavy at 127K",
    "5,050 / 4,511 / 4,261",
    "106 / 122 / 105",
    "0.21 / 0.24 / 0.36 s",
    "a fine-tune of the model, not the base"
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.5, mlx-community 4-bit, no drafter",
    "9 Dec; power mode not recorded; not slowed",
    "4,916 / 4,830 / 4,002 at 138K",
    "164 / 152 / 128 at 138K",
    "0.28 / 0.53 / 0.88 s at 138K",
    "no window setting (its 262,144-token grid), so the third fill is 138K; no drafter; four days earlier"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "sushi 1.9.3, its own STQ 4 bpw pack, its MTP draft layer, 8-bit KV",
    "10 Dec; power mode not recorded; thermal heavy in every cell",
    "5,025 / 3,197 / 2,844",
    "125 / 99 / 111",
    "0.45 / 0.49 / 0.80 s",
    "another weight file and drafter; held back for heat"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "~~splash 1.8.0, mlx-community 4-bit, RadixArk's DFlash2 (the previous release's draft)~~ superseded 14 Dec by the two rows below: the first start's 32K window left the 127K cell unmeasured, and the draft was borrowed",
    "12 Dec; High Power mode; not slowed",
    "~~5,432 / 4,470 at 29.4K / not measured~~",
    "~~202 / 189 at 29.4K / not measured~~",
    "~~0.05 / 0.05 s at 29.4K / not measured~~",
    "a 32K window, so 29.4K stands for 33.7K. Kept for its date: the grid of 14 Dec measured 5,454 / 187 at 8.3K and 4,506 at 29.4K in a 32K window with 1.8.0's own draft, so its own draft did not change these cells"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai, a long-context fine-tune of RadixArk's; 1.8.0's default), 4 lanes",
    "14 Dec; High Power mode; no thermal warning recorded",
    "5,066 / 4,364 / 3,953",
    "202 / 183 / 182",
    "0.05 / 0.06 / 0.10 s",
    "the same weight file as qwen4-metal4's default line and oMLX. Reads about as fast as MTPLX and writes about as fast as qwen4-metal4's drafter line in these cells; the draft accepted 36 % of what it drafted in this configuration (its own status page)"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, RadixArk's DFlash2 (its default until 1.8.0), 4 lanes",
    "14 Dec; High Power mode; thermal moderate in every cell (run after the several-caller line)",
    "4,063 / 4,179 / 3,890",
    "171 / 178 / 171",
    "0.05 / 0.05 / 0.07 s",
    "the same draft file as qwen4-metal4's default line. Writing 4 to 15 % below its own draft's row, but this row ran warmer and its reading is lower too (a draft does not change reading), so the gap is not shown to be the draft; draft acceptance 35 % against 36 %"
   ],
   "engines": [
    "splash"
   ]
  }
 ]
};
  IEC.data.tables["m-m5-long-window"] = {
 "id": "m-m5-long-window",
 "title": "A.20 One caller, a 1,048,576 window on the M5 Max (128 GB): every fill, read tok/s / write tok/s per caller / next turn s",
 "columns": [
  "Engine, version, file, drafter",
  "Date, power mode, thermal state",
  "8.3K",
  "16.7K",
  "33.7K",
  "68.6K",
  "138K",
  "278K",
  "565K",
  "1.02M",
  "Notes"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "the grid's conditions (head of Appendix A): one caller, one sample per cell, thinking off, prose at temperature 1, the window set to 1,048,576 and the fills raised until one fails. Writing is per caller, as in A.19. Same Mac in every row; dates, files and drafters differ"
 },
 "rows": [
  {
   "cells": [
    "qwen4-metal4 `76923b3`, mlx-community 4-bit, RadixArk's DFlash2 (its makers' default line)",
    "13 Dec; High Power; thermal heavy in every cell",
    "2,426 / 196 / 0.05",
    "2,413 / 273 / 0.05",
    "2,486 / 216 / 0.07",
    "2,446 / 182 / 0.07",
    "2,396 / 194 / 0.08",
    "2,277 / 191 / 0.10",
    "2,053 / 186 / 0.20",
    "1,766 / 177 / 0.21",
    "every fill passed. 273 at 16.7K is one sample well above its neighbours (the request's own rate was 185): treat it as an outlier. Every window from 8K to 1M passed on this line too, 36 cells"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "qwen4-metal4 `76923b3`, mlx-community 4-bit, no drafter (its plain line)",
    "13 Dec; High Power; thermal heavy in every cell",
    "2,370 / 170 / 0.06",
    "2,385 / 169 / 0.07",
    "2,417 / 168 / 0.07",
    "2,422 / 166 / 0.07",
    "2,376 / 162 / 0.08",
    "2,255 / 156 / 0.51",
    "2,038 / 146 / 0.15",
    "1,756 / 134 / 0.27",
    "every fill and every window passed, 36 cells. At 1.02M the request took about four times its streaming time (whole-request rate 32.6 tok/s against 134 while streaming); the same gap appears once at 68.6K in the 262K window and at 504K in the 524K window. Cause not looked at"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "qwen4-metal4 `76923b3`, Mixed-Q3 made on the node from the same 4-bit file (its makers' converter), RadixArk's DFlash2",
    "13 Dec; High Power; thermal heavy in every cell",
    "2,365 / 205 / 0.05",
    "2,357 / 222 / 0.05",
    "2,393 / 202 / 0.07",
    "2,390 / 209 / 0.08",
    "2,344 / 214 / 0.11",
    "2,228 / 192 / 0.11",
    "2,010 / 194 / 0.19",
    "1,733 / 168 / 0.30",
    "every fill and every window passed, 36 cells. Against the 4-bit drafter line: writing from 6 % below to 15 % above (above at five of the eight fills, below at 33.7K and 1.02M; 16.7K is the 4-bit line's outlier), so no writing gain is shown from one sample each; reading 2 to 4 % below at every fill"
   ],
   "engines": [
    "qwen4metal4"
   ]
  },
  {
   "cells": [
    "MTPLX 3.0.1, its makers' Optimized-Quality pack (8-bit body), its own block drafter",
    "12 Dec; High Power; thermal moderate 16.7K to 138K, heavy otherwise",
    "4,222 / 110 / 0.18",
    "4,399 / 112 / 0.17",
    "4,494 / 110 / 0.29",
    "4,405 / 128 / 0.31",
    "4,244 / 111 / 0.32",
    "3,751 / 104 / 0.56",
    "2,343 / 95 / 0.82",
    "FAIL at about 1,044,480: the stream carried no text",
    "another weight file and drafter; the day before"
   ],
   "engines": [
    "mtplx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.5, mlx-community 4-bit, no drafter",
    "9 Dec; power mode not recorded; thermal heavy in every cell",
    "5,383 / 162 / 0.34",
    "3,130 / 116 / 0.52",
    "3,224 / 112 / 0.66",
    "3,107 / 251 / 0.50",
    "2,935 / 96 / 0.99",
    "2,650 / 88 / 1.46",
    "2,277 / 71 / 2.77",
    "1,845 / 50 / 552",
    "the same file as qwen4-metal4's 4-bit lines; no window setting, so its 1M grid; four days earlier. 251 at 68.6K is one sample far above its neighbours"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit, RadixArk's DFlash2 (loaded 4-bit by oMLX's default)",
    "17 Dec; High Power; no thermal warning to 278K, heavy at 565K and 1.02M",
    "5,580 / 145 / 0.27",
    "4,875 / 170 / 0.36",
    "4,592 / 158 / 0.42",
    "4,399 / 140 / 0.55",
    "4,039 / 122 / 0.95",
    "3,861 / 125 / 1.54",
    "3,329 / 46 / 5.06",
    "2,605 / 43 / 373",
    "a release candidate, the first oMLX line with DFlash. Draft acceptance 61 % over this line's 27 requests (the engine's own per-request log). Against 0.8.5 (no drafter, power mode unrecorded): reads 4 % (8.3K) to 56 % (16.7K) faster at every fill; the next turn at 1.02M is still a re-read (373 s against 552 s). Writing collapses past 278K (46 and 43), as in the plain line"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit, no drafter (DFlash and MTP off)",
    "17 Dec; High Power; thermal heavy at 8.3K to 33.7K and from 565K, moderate between",
    "3,554 / 142 / 0.31",
    "3,984 / 141 / 0.39",
    "4,210 / 138 / 0.45",
    "4,421 / 121 / 0.40",
    "4,201 / 128 / 0.83",
    "3,939 / 110 / 1.67",
    "3,262 / 42 / 5.20",
    "2,691 / 41 / 384",
    "the same release and file without a drafter, the line after the DFlash2 line on the same day. DFlash2 wrote 2 to 20 % more at 8.3K to 68.6K and nothing at 138K or beyond (122 against 128); the two lines ran in different thermal states (this one hot from its first cell, the drafter line cool to 278K), so the gap at small fills is not the drafter's alone, and the plain line's low reading at 8.3K (3,554) is the heat's"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 4 lanes",
    "14 Dec; High Power; thermal heavy in every cell",
    "5,426 / 198 / 0.05",
    "4,724 / 157 / 0.06",
    "3,865 / 180 / 0.06",
    "3,740 / 157 / 0.07",
    "3,572 / 179 / 0.12",
    "3,338 / 160 / 0.14",
    "2,983 / 149 / 0.47",
    "2,562 / 132 / 0.29",
    "every fill and every window from 8K to 1M passed, 36 cells. At 1M its status page showed the whole KV in memory, nothing on the SSD. Against qwen4-metal4's drafter line at 1.02M: reads 45 % faster, writes 25 % slower, both with a sub-second next turn. Draft acceptance 33 % in this configuration"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, RadixArk's DFlash2 (its default until 1.8.0), 4 lanes",
    "14 Dec; High Power; thermal heavy in every cell",
    "3,924 / 177 / 0.05",
    "4,008 / 178 / 0.06",
    "3,943 / 174 / 0.06",
    "3,817 / 154 / 0.07",
    "3,674 / 156 / 0.11",
    "3,422 / 159 / 0.10",
    "3,013 / 154 / 0.27",
    "2,560 / 134 / 0.43",
    "every fill and window passed, 36 cells. Level with its own draft from 138K to 1.02M, both heavy; at the short fills the two lines differ in reading as much as in writing, so that difference is heat, not the draft"
   ],
   "engines": [
    "splash"
   ]
  }
 ]
};
  IEC.data.tables["m-m5-callers"] = {
 "id": "m-m5-callers",
 "title": "A.21 Several callers on the M5 Max (128 GB): splash 1.8.0 with 8 lanes; oMLX 0.8.6rc2 with and without its drafter",
 "columns": [
  "Engine, version, file, drafter",
  "Callers, window, fills",
  "Read tok/s, all callers",
  "Write tok/s, all callers",
  "Write tok/s per caller",
  "Next turn s"
 ],
 "engineCol": 0,
 "evidence": {
  "tag": "M",
  "note": "splash rows: 14 Dec 2026, macOS High Power mode, thermal heavy in every cell; the grid's conditions (head of Appendix A): one sample per cell, thinking off, prose at temperature 1; `--max-concurrent-requests 8` (its default is 4) so that 8 callers are all answered together. Each caller has its own conversation at the fill. Draft acceptance 45 to 46 % in these configurations (its own status page), against 29 to 36 % with one caller. oMLX 0.8.6rc2 rows: 17 Dec 2026, High Power, thermal heavy in most cells (moderate in a few), the same grid conditions, `--max-concurrent-requests 8` (the job's setting); draft acceptance 57 to 58 % with several callers (the engine's own per-request log). With several callers its drafter costs writing: plain wrote more in total in all 12 cells with 8 callers and 10 of 12 with 4"
 },
 "rows": [
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 8 lanes",
    "2 callers, 32K window, fills 8.3K / 16.7K / 29.4K",
    "4,204 / 4,072 / 3,981",
    "258 / 280 / 275",
    "140 / 144 / 142",
    "0.05 / 0.05 / 0.06"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 8 lanes",
    "4 callers, 32K window, fills 8.3K / 16.7K / 29.4K",
    "4,235 / 4,119 / 4,010",
    "392 / 334 / 379",
    "106 / 116 / 102",
    "0.06 / 0.06 / 0.06"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 8 lanes",
    "8 callers, 32K window, fills 8.3K / 16.7K / 29.4K",
    "4,255 / 4,110 / 3,995",
    "500 / 399 / 464",
    "65 / 82 / 80",
    "0.05 / 0.05 / 0.06"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 8 lanes",
    "2 callers, 64K window, fills 8.3K / 16.7K / 33.7K / 64.2K",
    "4,443 / 4,069 / 3,978 / 3,863",
    "258 / 244 / 260 / 160",
    "139 / 130 / 140 / 146",
    "0.05 / 0.06 / 0.06 / 0.07"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 8 lanes",
    "4 callers, 64K window, fills 8.3K / 16.7K / 33.7K / 64.2K",
    "4,228 / 4,135 / 3,993 / 3,834",
    "379 / 309 / 340 / 336",
    "108 / 108 / 118 / 95",
    "0.05 / 0.06 / 0.06 / 0.07"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 8 lanes",
    "8 callers, 64K window, fills 8.3K / 16.7K / 33.7K / 64.2K",
    "4,231 / 4,090 / 3,950 / 3,821",
    "495 / 459 / 471 / 413",
    "67 / 79 / 64 / 63",
    "0.05 / 0.06 / 0.06 / 0.07"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 8 lanes",
    "2 callers, 128K window, fills 8.3K / 16.7K / 33.7K / 68.6K / 127K",
    "4,120 / 4,074 / 3,963 / 3,855 / 3,713",
    "279 / 268 / 258 / 176 / 269",
    "144 / 140 / 133 / 197 / 138",
    "0.05 / 0.05 / 0.13 / 0.07 / 0.13"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 8 lanes",
    "4 callers, 128K window, fills 8.3K / 16.7K / 33.7K / 68.6K / 127K",
    "4,254 / 4,118 / 3,990 / 3,828 / 3,672",
    "401 / 392 / 317 / 391 / 304",
    "106 / 107 / 114 / 102 / 119",
    "0.06 / 0.06 / 0.06 / 0.08 / 0.11"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "splash 1.8.0, mlx-community 4-bit, its own DFlash2 draft (incoai), 8 lanes",
    "8 callers, 128K window, fills 8.3K / 16.7K / 33.7K / 68.6K / 127K",
    "4,254 / 4,114 / 3,976 / 3,829 / 3,681",
    "474 / 462 / 460 / 445 / 438",
    "63 / 76 / 70 / 68 / 57",
    "0.05 / 0.05 / 0.06 / 0.08 / 0.12"
   ],
   "engines": [
    "splash"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit, RadixArk's DFlash2 (4-bit), up to 8 at once (its default)",
    "2 / 4 / 8 callers, 128K window, fill 8.3K",
    "4,222 / 4,588 / 3,411",
    "196 / 193 / 222",
    "103 / 53 / 29",
    "0.28 / 0.38 / 0.27"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit, no drafter, up to 8 at once (its default)",
    "2 / 4 / 8 callers, 128K window, fill 8.3K",
    "3,440 / 4,706 / 4,611",
    "195 / 296 / 334",
    "101 / 80 / 44",
    "0.31 / 0.28 / 0.32"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit, RadixArk's DFlash2 (4-bit), up to 8 at once (its default)",
    "2 / 4 / 8 callers, 128K window, fill 33.7K",
    "4,573 / 4,293 / 4,495",
    "191 / 148 / 188",
    "103 / 57 / 30",
    "0.42 / 0.48 / 0.44"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit, no drafter, up to 8 at once (its default)",
    "2 / 4 / 8 callers, 128K window, fill 33.7K",
    "3,479 / 4,539 / 4,104",
    "180 / 222 / 328",
    "96 / 84 / 47",
    "0.43 / 0.42 / 0.50"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit, RadixArk's DFlash2 (4-bit), up to 8 at once (its default)",
    "2 / 4 / 8 callers, 128K window, fill 134K",
    "4,138 / 4,055 / 4,173",
    "108 / 87 / **31**",
    "65 / 33 / 10",
    "0.97 / 0.83 / **32.2**"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "oMLX 0.8.6rc2, mlx-community 4-bit, no drafter, up to 8 at once (its default)",
    "2 / 4 / 8 callers, 128K window, fill 134K",
    "4,013 / 3,434 / 3,807",
    "140 / 121 / **34**",
    "83 / 49 / 11",
    "0.94 / 0.83 / **32.2**"
   ],
   "engines": [
    "omlx"
   ]
  }
 ]
};
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
