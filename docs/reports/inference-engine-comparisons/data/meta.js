/* data/meta.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  IEC.data.meta = {
 "title": "Inference engines for Qwen4-35B-A3B: what each does, and a design that takes the best of each",
 "updated": "13 Dec 2026",
 "version": 1,
 "snapshot": "../inference-engine-comparisons.md",
 "model": "Qwen4-35B-A3B"
};

  IEC.data.tables["our-patches"] = {
 "id": "our-patches",
 "title": "Patches to qwen4_fast, and where each stands upstream",
 "columns": [
  "Name used in this report",
  "What it is",
  "Where it is"
 ],
 "meta": true,
 "rows": [
  {
   "cells": [
    "**The prefix-cache patch (pull request #8)**",
    "Stock qwen4_fast re-reads the whole conversation on every turn. The patch keeps checkpoints of the engine's recurrent state at chunk boundaries, so the next turn of the same conversation resumes from the last one. Replies are byte-identical to the unpatched engine. It serves one conversation at a time",
    {
     "t": "~~Proposed upstream, open: <https://github.com/chenwainuo/qwen4_fast/pull/8> (commit `9f4f8e7`)~~ (superseded 13 Dec) Pull request #8 (commit `9f4f8e7`) was closed unmerged. A revised prefix cache by another contributor, building on #8's chunk boundaries and drafter-ring handling and on the checkpoint design of pull request #6, was merged into upstream main as <https://github.com/chenwainuo/qwen4_fast/pull/22> (13 Dec 2026 06:58 UTC, merge commit `9885f40`). It differs from #8: one chain of checkpoints with invalidation on a cold reset or a shorter prefix, a wait for pending expert transfers before a restore, the DFlash anchor and tree reset on resume, and off unless `--prefix-cache-slots` is given [S pull request #22 description, 13 Dec]. It is in no release: the latest, v0.4.0 (10 Dec), predates it. The figures in this report are of the earlier patch, not of #22, which we have not measured",
     "folded": "upstream status of 13 Dec 2026"
    }
   ]
  },
  {
   "cells": [
    "**Its follow-up (KV kept in host RAM)**",
    {
     "t": "Each cached conversation also keeps its own attention memory in pinned system memory, so two or more conversations can alternate without losing their place A defect in how a resumed turn refilled the drafter's sliding window (its \"ring\": the last few thousand tokens the block drafter looks back over) was found and fixed on 11 Dec. A checkpoint left the ring holding whatever the prompt that made it had put there, so a later, shorter prompt sharing the same prefix resumed with a ring a cold read would not have. Replies were never affected, because every draft is verified by the model; what suffered was how many drafted tokens were accepted: 2.77 a step instead of 2.96 on one such prompt, and 2.88 instead of 3.27 on another, both restored by the fix [M 11 Dec, RTX 5090 laptop, Appendix A.6].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    },
    {
     "t": "~~A branch of our fork of the engine (`boxabirds/qwen4_fast`), `prefix-cache-kv`, commit `406aaf0`. Not proposed upstream: one unexplained divergence is under test (1 of 64 resumed replies differed in non-speculative mode; Appendix A.6)~~ (superseded 12 Dec) A branch of our fork, `prefix-cache-kv`, commit `d6ce9cc` (the earlier `406aaf0` plus the drafter-ring fix); the same fix on the pull-request branch is `c25faa2`. With a checking mode that compares every resumed state with a cold read byte for byte: 992 of 992 resumed requests identical over 192 fresh servers [M 11 to 12 Dec, RTX 5090 laptop and RTX 3090, int8 KV, 131,072 window, drafter off and on]. The one divergent reply in 64 seen on 11 Dec did not recur in 64 fresh servers under the checking mode nor in 64 more with replies decoded from the restored state, and remains unexplained (Appendix A.6). Not proposed upstream (13 Dec); pull request #22 (above) keeps one conversation's chain of checkpoints, not one per conversation [S pull request #22 description].",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec; upstream status of 13 Dec"
    }
   ]
  },
  {
   "cells": [
    "**The Metal prefix-cache patch**",
    "The same idea for the engine's Apple silicon build, which had no cache at all",
    {
     "t": "~~Unpublished. Proven on one M5 Max with one KV precision~~ (superseded 12 Dec) A branch on upstream main, not merged. Measured on one M5 Max, BF16 KV, 65,536 window: the next turn of a 47K-token conversation starts in 0.37 to 0.46 s instead of 57.3 to 57.9 s, 7 of 7 replies byte-identical with the cache off, on and under an 8 GiB budget, and a first read costs nothing measurable (654 to 674 tok/s off, 657 to 664 on) [M 12 Dec, Appendix A.6]. Not tested: other Macs; int8 and int4 KV on a real model. Not proposed upstream (13 Dec).",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ]
  },
  {
   "folded": "results of 11 Dec 2026, added after the first version of this page",
   "cells": [
    "**The thinking-budget patch**",
    "At a set number of thinking tokens the server closes the thinking block and the reply continues to its answer. Off by default",
    {
     "t": "A change to qwen4_fast's server. ~~Proposed upstream on 11 Dec 2026, open~~ (superseded 13 Dec) Proposed upstream on 11 Dec 2026 and merged into upstream main on 13 Dec 2026 (06:56 UTC, merge commit `0805b9f`): <https://github.com/chenwainuo/qwen4_fast/pull/14> (commit `20e88ee`). In no release yet: the latest, v0.4.0 (10 Dec), predates it. The dbench series in section 6A ran an earlier version of the patch (build `0.3.1-cache-think1`, built before that commit), and the later builds measured here (`0.3.1-cache-think3`) carry a version with edge-case fixes; neither is byte-identical to the merged commit [S comparison of the added lines, 13 Dec]. Independent of pull request #8 Three full dbench runs with it are in section 6A.",
     "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
    }
   ]
  },
  {
   "cells": [
    "**The Metal `matmul2d` reading path**",
    "Reads the prompt through Apple's accelerator matrix multiply (section 3.3) in the engine's Apple silicon build. Faster, and it changes replies, so it is opt-in and off by default",
    "A branch, not proposed upstream. 1,945 tok/s against 723 to 729 at a 47K prompt; the same first reply token in 36 of 52 prompts and the same first 64 tokens in 3 of 52; a build differing only in rounding differs from it by as much; perplexity 5.681 against the exact path's 5.699 on the makers' corpus [M 12 Dec, M5 Max, Appendix A.14]. The makers' own quality gates were not run: no BF16 reference and no benchmark data on the machine"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};

  IEC.data.tables["evidence-tags"] = {
 "id": "evidence-tags",
 "title": "Evidence tags",
 "columns": [
  "Tag",
  "Meaning"
 ],
 "meta": true,
 "rows": [
  {
   "cells": [
    "**[M date]**",
    "Measured by us. Hardware is named by class only. Conditions are in Appendix A or beside the number"
   ]
  },
  {
   "cells": [
    "**[S]**",
    "Read in the engine's source, at the commit in the table below, with file and line"
   ]
  },
  {
   "cells": [
    "**[D]**",
    "Stated by the makers (README, docs, release notes, pull-request text). **Not verified by us**"
   ]
  },
  {
   "cells": [
    "**[I]**",
    "Inferred. The sentence says from what"
   ]
  }
 ]
};

  IEC.data.tables["three-speeds"] = {
 "id": "three-speeds",
 "title": "Three speeds",
 "columns": [
  "Name",
  "What it is"
 ],
 "meta": true,
 "rows": [
  {
   "cells": [
    "Headline",
    "the maker's published figure, under the maker's conditions"
   ]
  },
  {
   "cells": [
    "Cool and empty",
    "ours: one caller, a prompt of about 55 tokens, one 1,200-token reply, thinking off, machine not yet warm"
   ]
  },
  {
   "cells": [
    "In agent work",
    "ours: one coding agent building a web application over 11 stories, prompts with a median of 56,000 to 66,000 tokens in a 131,072 window, thinking low, for hours. Two forms: writing only, and whole request"
   ]
  }
 ]
};

  IEC.data.tables["sources"] = {
 "id": "sources",
 "title": "Sources read for this version",
 "columns": [
  "Engine",
  "Repository",
  "Commit or tag read",
  "Version we measured"
 ],
 "engineCol": 0,
 "meta": true,
 "rows": [
  {
   "cells": [
    "qwen4_fast",
    "`chenwainuo/qwen4_fast`",
    "`v0.4.0` (`a44fa90`)",
    "0.3.1 and v0.4.0, stock and with the prefix-cache patch"
   ],
   "engines": [
    "qwen4fast"
   ]
  },
  {
   "cells": [
    "Strata",
    "`Niko1221/Strata`",
    "main `7db50583` (9 Dec); tag `v0.2.29` is `3f72fa28`",
    "0.2.29"
   ],
   "engines": [
    "strata"
   ]
  },
  {
   "cells": [
    "tqLLM",
    "`turbo-tan/tqllm`",
    "`v3.1.0` (`9510d826`): documents, `NOTICE`, `docs/CREDITS.md`, and the source lines cited",
    "3.1.0"
   ],
   "engines": [
    "tqllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "llama.cpp",
    "`ggml-org/llama.cpp`",
    "master `0a78c1a3`",
    "build 12973 (older than the commit read)"
   ],
   "engines": [
    "llamacpp"
   ]
  },
  {
   "cells": [
    "LiteRT-LM",
    "`google-ai-edge/LiteRT-LM`",
    "main `f51417ed`",
    "nightly 0.21.0.dev20261203"
   ],
   "engines": [
    "litert"
   ]
  },
  {
   "cells": [
    "Aldrise",
    "`Aldrise/aldrise-qwen4-spark`",
    "`v5.9.2` (`42ec68eb`); `v8.1.0` (`f48d9e3e`, read 16 Dec)",
    "5.9.2; 8.1.0"
   ],
   "engines": [
    "aldrise"
   ]
  },
  {
   "cells": [
    "Magnitude",
    "`magnitudedev/magnitude`",
    "cli 0.3.22 (`3cfc213a`)",
    {
     "t": "0.3.22 (two requests) Sweeps: 0.3.22.",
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
    "`PcificLtd/perence`",
    "main `c1e4bd91`",
    "commit `0a29cc6`, built from source (a different commit from the one read)"
   ],
   "engines": [
    "perence"
   ]
  },
  {
   "cells": [
    "qwengine",
    "`joeldeteves/qwengine` (a fork of `satellitedown/qwengine`)",
    "main `7c5b43aa`",
    {
     "t": "not yet",
     "st": "not-measured"
    }
   ],
   "engines": [
    "qwengine"
   ]
  },
  {
   "cells": [
    "Basalt",
    "`jesdga95/basalt`",
    "main `673cffd5`",
    {
     "t": "not yet",
     "st": "not-measured"
    }
   ],
   "engines": [
    "basalt"
   ]
  },
  {
   "cells": [
    "Basalt-Ada",
    "`KurrynDev13/Basalt-Ada`",
    "main `4dfb546f`",
    {
     "t": "not yet",
     "st": "not-measured"
    }
   ],
   "engines": [
    "basalt-ada"
   ]
  },
  {
   "cells": [
    "Radiance Omni",
    "`rkcth/radiance-omni`",
    "main `a89dcfcc`",
    {
     "t": "not yet",
     "st": "not-measured"
    }
   ],
   "engines": [
    "radiance"
   ]
  },
  {
   "cells": [
    "Yasakani",
    "`yasakani-dev/yasakani`",
    "`v0.7.3` (`0f750293`)",
    {
     "t": "not yet",
     "st": "not-measured"
    }
   ],
   "engines": [
    "yasakani"
   ]
  },
  {
   "cells": [
    "Maya",
    "`mw00/project-maya`",
    "`v1.2.8` (`78a56599`)",
    {
     "t": "not yet",
     "st": "not-measured"
    }
   ],
   "engines": [
    "maya"
   ]
  },
  {
   "cells": [
    "sushi",
    "`beamivalice/sushi`",
    "`v1.9.3` (`5aa963c3`)",
    "1.9.3"
   ],
   "engines": [
    "sushi"
   ]
  },
  {
   "cells": [
    "TensorFold",
    "`ashhart/TensorFold`",
    "`v1.4.2` (`4781e283`)",
    "1.4.0 and 1.4.2"
   ],
   "engines": [
    "tensorfold"
   ]
  },
  {
   "cells": [
    "oMLX",
    "`jundot/omlx`",
    "`v0.8.6rc1` (`9f86abb6`)",
    "0.8.5 (older than the tag read)"
   ],
   "engines": [
    "omlx"
   ]
  },
  {
   "cells": [
    "MTPLX",
    "`youssofal/MTPLX`",
    "`v3.0.0` (`18332ba9`)",
    {
     "t": "3.0.0 3.0.1 (released 11 Dec) for the grid and the converter trial of 12 Dec. Its installed 3.0.1 package read on 14 Dec: the prefill chunk constants of `generation.py`, `moe_sorted_gather.py`, and the module headers of `moe_sorted_gather_nax.py`, `prefill_moe_tiles.py`, `prefill_attention_nax.py`, `gdn_chunked_wy_nax.py`, `kv_int8_nax_attend.py`, `nax_q8_matmul.py`; with it MLX 0.32.2's `quantized_nax.h`",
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
    "`incoai/splash`",
    "`1.8.0` (`90755113`): README, `THIRD_PARTY_NOTICES`, parts of `docs/internals.md` and `docs/server.md`. Documents only. ~~Its release archive (14 Dec): the engine is a binary and a compiled Metal library with no kernel source; the Python server is source. Kernel names read from the compiled library~~ (corrected 14 Dec: the repository holds the engine's source under Apache-2.0; the release archive alone does not) Source read at `9075511` on 14 Dec: the prefill row constants (`runtime/metal/abi/ExecutionGeometry.h`, `runtime/model/RuntimeArenas.hpp`), the int8 prefill tile and quantiser, the expert int8 passes, the bf16 staged tile's header, the dense attention and GDN prefill kernels' headers, the MoE int8 threshold, and `docs/internals.md` \"Int8-activation prefill\"",
    {
     "t": "1.8.0 from its release archive, with the previous release's draft (RadixArk DFlash2) [M 12 Dec]",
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
    "`filliptm/qwen4-35b-a3b-metal-inference`",
    "`76923b3` (11 Dec 2026; the repository has no releases and was created 12 Dec): README, `COMPARISON.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `metal4_engine/README.md`, `scripts/launch.py`; the request settings of `scripts/benchmark.py` and `scripts/eval_quality.py`; in the source, the option parser, the server's request lock, the context default, the drafter acceptance rule, where it writes, and how its shaders are built. ~~Not read: the kernels~~ On 14 Dec, the prefill path: `qwen4_forward.mm` (chunk loop, command buffers), `qwen4_moe.mm`, `qwen4_branches.mm` (GDN and attention), `qwen4_load.mm` (chunk size, Tile288 cache), `src/blocks/linear_exec.mm`, `gdn_exec.mm`, `attn_exec.mm`; the main loops of `m4_moe.metal` and `m4_matmul.metal`; the end of a request in `server.cpp` and `save_ram_snapshot`; the registration and tolerances of its parity tests. Not read: the bodies of the GDN and attention kernels, the decode kernels, the converter",
    {
     "t": "~~not yet: a build, a first start and the grid on the M5 Max are queued [13 Dec]~~ (superseded 13 Dec) build, tests, first start and the grid of three lines to a 1M window on the M5 Max [M 13 Dec, Appendix A.19, A.20]",
     "folded": "results of 13 Dec 2026, folded in on 14 Dec"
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
    "`trymirai/uzu`",
    "0.7.13 (`d1876f74`), file names only",
    {
     "t": "not yet",
     "st": "not-measured"
    }
   ],
   "engines": [
    "uzu"
   ]
  },
  {
   "cells": [
    "vLLM",
    "the model's vLLM recipe page; `vllm-project/vllm` pull requests 71659 and 71760; `ChriZzn/Qwen4-35B-A3B-RTX3090`",
    "the recipe as read on 11 Dec; the patched recipe at `b76710d`",
    {
     "t": "not yet",
     "st": "not-measured"
    }
   ],
   "engines": [
    "vllm"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
