/* data/innovations.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  IEC.data.innovations = [
 {
  "id": "decode-once-gemm",
  "n": 1,
  "kind": "algorithm",
  "title": "Decode once per chunk, then one tensor-core GEMM",
  "oneLine": "Quantised weights are expanded to fp16 once for a whole chunk of tokens and multiplied by the vendor's matrix product, instead of being decoded again inside the inner loop for every tile.",
  "holders": [
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "CUDA build: `csrc/engine_iq.cu:689-690,693-704`"
   },
   {
    "e": "strata",
    "tag": "S",
    "note": "fallback path: `engine/src/prefill/gemm.cu:1297,1504`"
   },
   {
    "e": "sushi",
    "tag": "S",
    "note": "wide prefill: `src/exl3/trunk_gemm.zig:1-4`"
   },
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "Metal build decodes inside the kernel loop: `csrc/metal/kernels_iq.metal:319-330`",
    "absent": true
   },
   {
    "e": "mtplx",
    "tag": "S",
    "note": "dequantises in registers inside the accelerator kernel, by design: `mtplx/kernels/hc_prefill_nax.py:14-27`",
    "absent": true
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "medium",
   "why": "Expanding a block of quantised weights to a dense matrix and handing it to a vendor GEMM is, we believe, established practice in numerical code. Three engines with no code link do it (qwen4_fast, Strata as a fallback, sushi); the report holds no commit dates for any of them, so it cannot say who did it first in this field. qwen4_fast's lines were checked twice; the other two were read once.",
   "prior": "Believed to be established practice (dequantise, then BLAS-style GEMM). No specific earlier work is named because we have not checked one."
  },
  "decisions": [
   "D2",
   "D17"
  ],
  "idea": "Decode each weight matrix once per chunk, then one tensor-core GEMM",
  "who": "qwen4_fast CUDA [S]; Strata as a fallback path; sushi for wide prefill",
  "effect": "qwen4_fast reads 1.6 times llama.cpp on an RTX 3090 and 1.8 times on an RTX 4090, same file [M 9 to 10 Dec]. Cause not isolated On Apple silicon, decode-once alone (simdgroup multiply kept) made qwen4_fast's dense Metal kernels 1.12 to 1.26 times faster at 128-token chunks, bit-identical in a synthetic self-check [M 11 Dec, M2 16 GB, synthetic matrices, no model]: there the multiply unit matters more than the decode count.",
  "cost": "a 48 MiB workspace [S `csrc/engine_iq.cu:468`]; a different numeric path for chunks over 64 tokens, so a resumed read must be aligned to chunk boundaries to stay identical [M 10 Dec: our first patch differed on 5 of 6 turns until aligned]"
 },
 {
  "id": "host-kv-paging",
  "n": 2,
  "kind": "data structure",
  "title": "KV in pinned host RAM, pages on the card",
  "oneLine": "The authoritative copy of the conversation memory lives in pinned system memory. The card holds only the pages attention needs now, behind a residency map, and evicts with a clock hand.",
  "holders": [
   {
    "e": "strata",
    "tag": "S",
    "note": "`engine/include/strata/kernels/kv_stream.hpp:3-21`: 4-cell pages, clock eviction, at least 20,480 cells"
   },
   {
    "e": "basalt",
    "tag": "S",
    "note": "`kv_stream.cu:115-182`"
   },
   {
    "e": "basalt-ada",
    "tag": "D",
    "note": "adds k8v4 paged streaming, README:12"
   },
   {
    "e": "radiance",
    "tag": "D",
    "note": "`KV-STREAMING.md:1-6`"
   }
  ],
  "novelty": {
   "rating": "original",
   "confidence": "low",
   "why": "Strata is the root of its line and nothing the report read precedes it there. Basalt shares commit history with Strata [S] and host-authoritative KV with clock eviction is listed among their shared designs, so in Basalt and Basalt-Ada it is inherited. Radiance Omni documents the same idea [D]; the report cannot say whether it came before or after Strata's. The parts are old: demand paging and clock eviction are textbook operating-system techniques.",
   "prior": "Demand paging and clock (second-chance) page replacement, from operating systems."
  },
  "decisions": [
   "D7"
  ],
  "idea": "Authoritative KV in pinned host RAM, pages on the card resolved inside the captured graph",
  "who": "Strata [S]; Basalt, Radiance Omni",
  "effect": "1M window on a 24 GB card at 88 tok/s writing with a 2.0 s next turn [M 10 Dec, RTX 3090]",
  "cost": "about 10.5 GB of pinned RAM per million tokens at int8 [I from bytes per token]; under WSL only about 1 GB can be pinned, so it is off there [D]"
 },
 {
  "id": "cost-policy",
  "n": 3,
  "kind": "algorithm",
  "title": "Pick the drafter by measured tokens per millisecond",
  "oneLine": "While serving, the engine measures what each drafter yields per millisecond and switches to the one that pays. Strata takes a lookup draft only if it beats MTP by 3 %.",
  "holders": [
   {
    "e": "strata",
    "tag": "S",
    "note": "`engine/src/spec/draft_policy.cpp:588-627`"
   },
   {
    "e": "qwengine",
    "tag": "S",
    "note": "an online cost model that learns latency and acceptance and probes other widths: `speculation.h:3-50`"
   },
   {
    "e": "basalt",
    "tag": "S",
    "note": "`draft_policy.hpp:8-17`"
   },
   {
    "e": "sushi",
    "tag": "D",
    "note": "adaptive depth from a measured cost table: `docs/engine-mtp.md:264,301`"
   },
   {
    "e": "mtplx",
    "tag": "D",
    "note": "tunes once and saves the winner: README:244-252"
   },
   {
    "e": "magnitude",
    "tag": "S",
    "note": "tunes once and saves"
   }
  ],
  "novelty": {
   "rating": "shared",
   "confidence": "low",
   "why": "Strata and qwengine both choose among drafters from live measurements and share no code that the report found; it has no dates to order them. Basalt's policy file is among the designs it shares with Strata by history [S], so there it is inherited. Choosing among strategies by measured pay-off is, we believe, ordinary adaptive-control practice.",
   "prior": "Believed to be established practice (online selection among strategies by measured cost)."
  },
  "pendingMechanism": "How qwengine's controller probes other widths, and how Strata builds its cost tables, were read once and are not drawn in detail.",
  "decisions": [
   "D6"
  ],
  "idea": "Choosing the drafter by measured tokens per millisecond, while running",
  "who": "Strata [S], qwengine [S], Basalt [S]; MTPLX and Magnitude tune once and save",
  "effect": "not measured by us",
  "cost": "output depends on timing unless cost tables are fixed [S Strata], which complicates reproducible tests"
 },
 {
  "id": "nvme-snapshots",
  "n": 4,
  "kind": "data structure",
  "title": "Prefix snapshots on NVMe that survive a restart",
  "oneLine": "A conversation's state is written to disk in the background and mapped back on the next start, so a returning conversation does not pay to be read again.",
  "holders": [
   {
    "e": "aldrise",
    "tag": "S",
    "note": "`.asnap` files, written in the background, restored by mapping: `src/q4_engine.cu:1900-2123`"
   },
   {
    "e": "sushi",
    "tag": "D",
    "note": "content-addressed blocks, budget capped at 20 GiB"
   },
   {
    "e": "omlx",
    "tag": "S",
    "note": "SSD cache on by default: `omlx/settings.py:418-419`"
   },
   {
    "e": "mtplx",
    "tag": "S",
    "note": "SSD session cache: `mtplx/cli.py`"
   },
   {
    "e": "maya",
    "tag": "D",
    "note": "conversations saved to a file at quit"
   },
   {
    "e": "perence",
    "tag": "S",
    "note": "`.q4state` snapshots: `state_snapshot.rs:1,15`"
   },
   {
    "e": "llamacpp",
    "tag": "S",
    "note": "slot files"
   },
   {
    "e": "strata",
    "tag": "D",
    "note": "a parked-conversation cache with an SSD tier"
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "medium",
   "why": "Saving a prompt cache to disk exists in the general-purpose engine (llama.cpp's slot files [S]) and in most of the field in some form. Aldrise's version (background writes, restore by mapping) is the one we measured across a restart; whether that form is its own we cannot say, because its engine file was forked from an engine we have not read [S].",
   "prior": "Believed to be established practice (persisting a cache to disk and mapping it back)."
  },
  "pendingMechanism": "The on-disk layout of each engine's snapshot was not compared.",
  "decisions": [
   "D12"
  ],
  "idea": "Prefix snapshots on NVMe that survive a restart",
  "who": "Aldrise [S]; sushi, oMLX, MTPLX, Maya in other forms",
  "effect": "next turn 0.07 s at 8K and 1.4 s at 1M on the Spark [M 11 Dec]. Reuse across restarts: observed [M 11 Dec]",
  "cost": "disk that grows without a cap unless bounded: oMLX's reached 115 GiB in one run [M 9 Dec]"
 },
 {
  "id": "state-checkpoints",
  "n": 5,
  "kind": "data structure",
  "title": "Recurrent-state checkpoints as the unit of prefix reuse",
  "oneLine": "The 30 recurrent layers cannot be rewound, so engines that reuse a prefix save their state at intervals. A new turn resumes from the last checkpoint at or before the point where the text diverges.",
  "holders": [
   {
    "e": "sushi",
    "tag": "D",
    "note": "every 8,192 tokens: `docs/engine-prefix-cache.md`"
   },
   {
    "e": "llamacpp",
    "tag": "S",
    "note": "32 checkpoints a slot: `common/common.h:667,670`"
   },
   {
    "e": "qwen4fast",
    "tag": "M",
    "note": "only with the prefix-cache patch (pull request #8), not a release: checkpoints at chunk boundaries, 73 MiB each"
   },
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "no release (v0.4.0 and earlier) has a checkpoint; each re-reads every turn. Upstream main has an opt-in chain of checkpoints since 13 Dec (pull request #22), not measured by us",
    "absent": true
   }
  ],
  "novelty": {
   "rating": "shared",
   "confidence": "medium",
   "why": "The model forces the idea: any engine that wants prefix reuse must snapshot the recurrent state. llama.cpp and sushi both do it and share no code that the report found; no dates order them. The prefix-cache patch applies the same idea to a third engine; reuse in llama.cpp was measured working the day before the patch was [M 9 Dec; M 10 Dec]. What the patch had to add was learned by failing: checkpoints must sit on prefill-chunk boundaries or replies stop being identical [M 10 Dec]. That makes the patch an inherited idea, not an original one; upstream merged a revised form on 13 Dec (pull request #22).",
   "prior": "Believed to be established practice (checkpointing the state of a recurrence so it can be resumed)."
  },
  "decisions": [
   "D12"
  ],
  "idea": "A checkpoint of the recurrent state as the unit of prefix reuse",
  "who": "sushi (8,192-token grid) [D], llama.cpp (32 per slot) [S], the prefix-cache patch for qwen4_fast, pull request #8 (73 MiB per checkpoint) [M]",
  "effect": "on qwen4_fast: next turn of a 47K conversation 8.4 s -> 0.5 s with byte-identical replies; two conversations can alternate [M 11 Dec, RTX 3090] On an RTX 4090 with qwen4_fast v0.3.1 + prefix-cache and thinking-budget patches: next turn 0.13 to 0.26 s to 127K against 0.76 to 11.1 s for the release, reading and writing unchanged [M 11 Dec, Appendix A.12]. The KV follow-up stayed byte-identical with int4 and bf16 KV and with a 282.9K conversation (78.9 s to 1.3 s) [M 11 Dec, RTX 3090].",
  "cost": "73 MiB per checkpoint; 5 to 6 GiB of host RAM per parked conversation at our sizes [I]. One unexplained divergence with the KV follow-up: 1 of 64 resumed replies differed in non-speculative mode, against 0 of 105 without the KV restore; not attributable (Fisher exact p about 0.38) [M 11 Dec]"
 },
 {
  "id": "kernel-autotune",
  "n": 6,
  "kind": "architecture",
  "title": "A time-boxed kernel search at first load",
  "oneLine": "On first start the engine times candidate kernels on the machine it finds, keeps the fastest within a time box, and caches the choice keyed by hardware and driver.",
  "holders": [
   {
    "e": "magnitude",
    "tag": "S",
    "note": "`kernel_cache.rs:1-28`; the makers state a 60 s box [D]"
   },
   {
    "e": "maya",
    "tag": "S",
    "note": "a calibration file invalidated by a hardware or driver change"
   },
   {
    "e": "mtplx",
    "tag": "D",
    "note": "`mtplx tune` measures each drafting depth and saves the winner"
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "medium",
   "why": "Timing candidate kernels on the target machine and caching the winner is long-established in numerical libraries. Magnitude, Maya and MTPLX each apply it to this model without a code link between them that the report found.",
   "prior": "ATLAS (automatically tuned linear algebra) and FFTW's measuring planner."
  },
  "pendingMechanism": "Which candidates Magnitude searches over, and how it bounds the search, were not read. The figure shows only what the cache file and the makers' statement support.",
  "decisions": [
   "D14"
  ],
  "idea": "A time-boxed kernel search at first load, cached on disk",
  "who": "Magnitude [S `kernel_cache.rs:1-28`; D 60 s]; Maya (a calibration file invalidated by hardware or driver change) [S]; MTPLX (`tune`) [D]",
  "effect": "~~not measured by us (Magnitude: one request, 142 tok/s on code, Spark [M 11 Dec])~~ (struck 12 Dec: a single short code prompt says nothing about the tuning.) What the tuning saves at start is measured: Magnitude was ready after 385 s on a fresh state and 69 s with its tuned state kept on an RTX 3090, 218 s and 45 s on a DGX Spark [M 11 to 12 Dec, 0.3.22]. Observed at Magnitude's first start on a DGX Spark: it tuned kernels against a time box and persisted them [M 11 Dec]. What the search gained over fixed defaults was not measured.",
  "cost": "a slower first start; results that differ by machine"
 },
 {
  "id": "expert-tiers",
  "n": 7,
  "kind": "data structure",
  "title": "Ranked experts across device, host and file",
  "oneLine": "Each expert is placed by how often the router picks it: hot ones on the device, the rest in pinned RAM or on file. The router's own output is used to fetch the next ones before they are needed.",
  "holders": [
   {
    "e": "magnitude",
    "tag": "S",
    "note": "three tiers; placement by expected uses; prefetch from an interest ledger fed by router hints: `experts/mod.rs:1-28`, `reuse.rs:1-27`, `interest.rs:1-23`"
   },
   {
    "e": "strata",
    "tag": "S",
    "note": "ranked on the card, all in pinned RAM, CPU computes misses: `expert_cache.hpp:3-22`; file tier with router-predicted prefetch on Linux [D]"
   },
   {
    "e": "maya",
    "tag": "S",
    "note": "card, pinned RAM and drive tiers in a measured hot order: `q4_dev_tiers.h:5-24`"
   },
   {
    "e": "basalt",
    "tag": "S",
    "note": "heat-driven swaps: `src/core/expert_tier.cpp`"
   },
   {
    "e": "sushi",
    "tag": "S",
    "note": "per-layer LRU with prefetch workers: `src/expert_io.zig:261-262,489`"
   },
   {
    "e": "qwen4fast",
    "tag": "D",
    "note": "hot experts on the card, cold ones on the CPU (8 and 12 GB tiers)"
   },
   {
    "e": "omlx",
    "tag": "S",
    "note": "a resident fraction in LRU slots, the rest read from file"
   },
   {
    "e": "llamacpp",
    "tag": "S",
    "note": "whole layers on the CPU, plus an optional device cache of recent experts"
   },
   {
    "e": "tqllm",
    "tag": "D",
    "note": "slots on the card, the whole set packed in pinned host memory, next layer predicted"
   }
  ],
  "novelty": {
   "rating": "shared",
   "confidence": "low",
   "why": "The Strata line (Strata, Basalt, Maya) shares an adaptive expert cache by history [S]; Magnitude and sushi each have their own with no code link found. The report cannot order them. Tiered storage with prefetch is old; using the model's router as the predictor is specific to mixture-of-experts models, and Magnitude's interest ledger is the fullest form we read.",
   "prior": "Tiered caches with prefetching (believed to be established practice)."
  },
  "pendingMechanism": "The PLE table (about 11 GB) is handled the same way in several engines (never resident; uncached reads plus a row cache) and is not drawn separately.",
  "decisions": [
   "D11"
  ],
  "idea": "Ranked single experts across device, host and file tiers, with prefetch from the router",
  "who": "Magnitude [S], Strata [S/D], Maya [S], Basalt [S], sushi [S]",
  "effect": "claimed to run 8 to 16 GB devices at usable speed [D]. Not measured by us. The naive alternative is measured and poor (section 3.3) Magnitude on a DGX Spark kept everything resident and streamed nothing in 128 GB [M 11 Dec], so its tiers were not exercised; a sweep on a 24 GB card is being prepared.",
  "cost": "CPU work for misses; host RAM for the full expert set (about 23 GiB in qwen4_fast's 8 GB tier [D])"
 },
 {
  "id": "gpu-split",
  "n": 8,
  "kind": "architecture",
  "title": "Split the GPU between reading and writing",
  "oneLine": "The card is divided into two contexts so that reading another caller's long prompt cannot freeze the streams that are writing.",
  "holders": [
   {
    "e": "strata",
    "tag": "D",
    "note": "pull request 9141, open: CUDA green contexts"
   },
   {
    "e": "perence",
    "tag": "S",
    "note": "a file for it exists; not read further"
   }
  ],
  "novelty": {
   "rating": "shared",
   "confidence": "low",
   "why": "Green contexts are a CUDA feature, not an engine's invention. Two engines apply them to the reader-against-writers problem; one is a makers' claim in an open pull request and the other is a file we did not open, so the report cannot say who did it first or how alike they are.",
   "prior": "CUDA green contexts (a platform feature)."
  },
  "pendingMechanism": "How the cores are divided, and whether the division changes at run time, has not been read in either engine. The figure draws the claimed effect only.",
  "decisions": [
   "D9"
  ],
  "idea": "Splitting the GPU between reading and writing (CUDA green contexts)",
  "who": "Strata pull request 9141 [D], Perence [S file exists]",
  "effect": "claimed: longest freeze of active streams 168 ms -> 74 ms while another caller's 16K prompt is read, RTX 5090 [D] Ours: we ran the pull request on an RTX 3090 at 1 to 8 callers for throughput (Appendix A.10) and did not measure freezes, so both figures here remain its makers' [D]. Whether Perence's split was active in our grid of 11 Dec was not read: pending analysis.",
  "cost": "CUDA 13; fewer GPU cores for reading"
 },
 {
  "id": "fp4-activations",
  "n": 9,
  "kind": "algorithm",
  "title": "4-bit activations as well as weights, for reading",
  "oneLine": "On Blackwell cards both operands of the matrix product are 4-bit floats, so reading runs on FP4 tensor-core products. The results are no longer bit-identical.",
  "holders": [
   {
    "e": "perence",
    "tag": "S",
    "note": "activations quantised to 4 bits at batch 16 and more: `moe_and_layers.rs:1150-1152`"
   },
   {
    "e": "basalt",
    "tag": "S",
    "note": "FP4 products for reads of 1,024 tokens and more [D]"
   },
   {
    "e": "qwen4fast",
    "tag": "D",
    "note": "Blackwell track; not read by us"
   },
   {
    "e": "strata",
    "tag": "D",
    "note": "pull request 9141, \"tier 2\""
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "low",
   "why": "Quantising activations along with weights is a long-standing idea in quantisation research; what is new is the hardware that multiplies 4-bit floats directly. Four engines use it and the report cannot order them.",
   "prior": "Weight-and-activation quantisation (believed to be established practice); FP4 products are a Blackwell hardware feature."
  },
  "pendingMechanism": "Where activations are clipped and rescaled was read in Perence only, once.",
  "decisions": [
   "D10"
  ],
  "idea": "4-bit activations as well as weights for reading (FP4 products)",
  "who": "Perence [S], Basalt [S/D], qwen4_fast Blackwell track [D], Strata pull request 9141 \"tier 2\" [D]",
  "effect": "claimed: 33 to 65 % faster reading on an RTX 5090 [D]",
  "cost": "Blackwell only; results are no longer bit-identical; one tool-call failure traced to clipped attention weights and later fixed [D]"
 },
 {
  "id": "elastic-memory",
  "n": 10,
  "kind": "architecture",
  "title": "KV and experts trade card memory at run time",
  "oneLine": "Card memory is one pool. When conversations grow, expert slots are given up for KV pages; when they shrink, experts come back.",
  "holders": [
   {
    "e": "strata",
    "tag": "S",
    "note": "`strata-q4-lite`: `engine/src/q4lite/q4_elastic.hpp:3-13`"
   },
   {
    "e": "strata",
    "tag": "D",
    "note": "pull request 9141"
   }
  ],
  "novelty": {
   "rating": "original",
   "confidence": "low",
   "why": "Read in one engine family only (Strata's second engine and an open pull request). No other engine in the report trades between the two at run time; Magnitude's ledger tracks both but we did not read it trading. One header was read once.",
   "prior": "None known to us."
  },
  "pendingMechanism": "The rule that decides when to trade, and what it does to callers in flight, was not read. Our one series on this engine fell with callers, cause unknown.",
  "decisions": [
   "D13"
  ],
  "idea": "Conversation memory and experts trading card memory at run time",
  "who": "`strata-q4-lite` [S `engine/src/q4lite/q4_elastic.hpp:3-13`]; Strata pull request 9141 [D]",
  "effect": "claimed: 8 callers at 128K keep all experts on a 32 GB card, 3.05 times decode speed [D] Ours, for the pull request as a whole and not for this idea alone: with its exact switches and its slot-KV, arena and stack switches, total writing on an RTX 3090 was 3 to 10 % above the release at 1 to 8 callers with 33K fills, drafter off [M 11 Dec, Appendix A.10].",
  "cost": "not measured by us; our one series on `strata-q4-lite` fell with callers"
 },
 {
  "id": "memory-bill",
  "n": 11,
  "kind": "architecture",
  "title": "A static memory bill before load",
  "oneLine": "Before loading anything the engine adds up weights, KV pool, drafter and workspaces for the requested window and refuses a start that cannot fit.",
  "holders": [
   {
    "e": "sushi",
    "tag": "D",
    "note": "`docs/engine-memory-admission.md`"
   },
   {
    "e": "magnitude",
    "tag": "S",
    "note": "a per-store memory ledger [S/D]"
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "low",
   "why": "Admission control against a computed budget is, we believe, ordinary systems practice. sushi's is documented by its makers and Magnitude's ledger was read once; no link between them was found.",
   "prior": "Believed to be established practice (admission control from a static budget)."
  },
  "decisions": [
   "D13"
  ],
  "idea": "A static memory bill before load",
  "who": "sushi [D], Magnitude (ledger) [S/D]",
  "effect": "sushi passed every one of 131 grid cells, including 1M [M 10 Dec]",
  "cost": "windows are fixed at load"
 },
 {
  "id": "launch-replay",
  "n": 12,
  "kind": "architecture",
  "title": "Replay the framework's own GPU launches",
  "oneLine": "A native executor records the Metal launches that MLX makes for one step and replays them directly, removing framework overhead without rewriting the model.",
  "holders": [
   {
    "e": "mtplx",
    "tag": "S",
    "note": "`native/engine/engine.h:1-10`"
   }
  ],
  "novelty": {
   "rating": "original",
   "confidence": "low",
   "why": "Seen in one engine only, and nothing in its lineage as the report draws it (oMLX, sushi, MLX itself) is described doing it. Ten lines of one header were read, so this is a statement about what we found, not about priority.",
   "prior": "None known to us in this field."
  },
  "pendingMechanism": "What is recorded, when a recording is invalidated, and why the first rounds of each request fall back to an older path [M] were not read.",
  "decisions": [],
  "idea": "Replaying the framework's own GPU launches",
  "who": "MTPLX [S]",
  "effect": "208 tok/s cool and empty on the M5 Max against 149 to 164 for sushi and oMLX at an 8K fill [M 10 Dec; different packs and prompt sizes]",
  "cost": "its first rounds per request fall back to an older path [M]; in agent work it wrote 123 [M]"
 },
 {
  "id": "joined-rows",
  "n": 13,
  "kind": "algorithm",
  "title": "Bit-identical joined rows",
  "oneLine": "When several callers share one decode step, each caller's tokens are the same as if it had been served alone.",
  "holders": [
   {
    "e": "sushi",
    "tag": "D",
    "note": "each joined row bit-identical to solo"
   },
   {
    "e": "tensorfold",
    "tag": "S"
   },
   {
    "e": "omlx",
    "tag": "S",
    "note": "row-exact verify, from a source comment: `batch_generator.py:54-60`"
   }
  ],
  "novelty": {
   "rating": "shared",
   "confidence": "low",
   "why": "A guarantee more than a mechanism. sushi and oMLX exchange kernels, so one may have it from the other; TensorFold shares almost no code with either. The report cannot order them and has verified none of the three.",
   "prior": "None named."
  },
  "pendingMechanism": "How each engine keeps a row independent of its neighbours (per-row arithmetic order, position-keyed draws) was not compared. The figure shows the property, not an implementation.",
  "decisions": [
   "D16"
  ],
  "idea": "Bit-identical joined rows (a caller's tokens do not depend on who else is being served)",
  "who": "sushi [D], TensorFold [S], oMLX [S comment]",
  "effect": "not verified by us",
  "cost": "none known"
 },
 {
  "id": "blind-cache",
  "n": 14,
  "kind": "data structure",
  "title": "An encrypted, erasable RAM cache for prefixes",
  "oneLine": "A prefix cache whose contents are encrypted in memory and can be erased on demand. Of interest where conversations hold personal data.",
  "holders": [
   {
    "e": "perence",
    "tag": "S",
    "note": "`ephemeral_blind_cache.rs` exists; not read"
   }
  ],
  "novelty": {
   "rating": "unrated",
   "confidence": "low",
   "why": "Only the file's existence is known. No rating is given until it has been read.",
   "prior": "Not assessed."
  },
  "pendingMechanism": "Everything: the file was not read. The figure draws only the claim in its name.",
  "decisions": [],
  "idea": "An encrypted, erasable RAM cache for prefixes",
  "who": "Perence [S `ephemeral_blind_cache.rs` exists]",
  "effect": "not read",
  "cost": "not read. Of interest where conversations hold personal data"
 },
 {
  "id": "prefill-chunking",
  "n": null,
  "kind": "algorithm",
  "title": "Prefill in chunks, sized to the memory free",
  "oneLine": "The prompt is read a chunk of tokens at a time. Bigger chunks read faster and hold the GPU longer; engines pick the size from a tier table or from what is free.",
  "who": "Every engine read. Chunk sizes range from 16 rows (TensorFold) to 32,768 (Aldrise's maximum); the prefill table in section 3.3 has each. Strata's `auto` picks the largest chunk up to 8,192 that its expert cache can lend buffers for [S `engine/src/program/generate.cpp:4218-4250`].",
  "effect": "In llama.cpp, 1,024 read 14 % faster than 512 on an RTX 4090 and did not load at 128K [M 10 Dec]. Not isolated in any other engine (X2).",
  "cost": "Workspace memory per chunk; a big chunk freezes other callers (D3 against D8). Makers report that an 8,192 chunk changed a long answer [D]: whether chunk size is output-neutral in each kernel is open (X3).",
  "holders": [
   {
    "e": "strata",
    "tag": "S",
    "note": "`auto`, borrowing expert-cache buffers"
   },
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "tiers by card memory and window: `csrc/engine_iq.cu:819`"
   },
   {
    "e": "aldrise",
    "tag": "S",
    "note": "4,096 default, 32,768 maximum"
   },
   {
    "e": "llamacpp",
    "tag": "M",
    "note": "512 default; 1,024 measured"
   },
   {
    "e": "perence",
    "tag": "S"
   },
   {
    "e": "qwengine",
    "tag": "S"
   },
   {
    "e": "sushi",
    "tag": "S"
   },
   {
    "e": "mtplx",
    "tag": "S"
   },
   {
    "e": "omlx",
    "tag": "S"
   },
   {
    "e": "yasakani",
    "tag": "S"
   },
   {
    "e": "maya",
    "tag": "S"
   },
   {
    "e": "tensorfold",
    "tag": "S"
   },
   {
    "e": "litert",
    "tag": "S",
    "note": "fixed by the compiled pack"
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "medium",
   "why": "Reading a prompt in batches is common to every engine in the report, the general-purpose ones included. The one refinement we read in a single engine is Strata's `auto`, which sizes the chunk from buffers its expert cache can lend; whether others do the same under another name was not checked.",
   "prior": "Batched prompt evaluation (established practice in every engine read)."
  },
  "decisions": [
   "D3"
  ]
 },
 {
  "id": "chunked-gdn",
  "n": null,
  "kind": "algorithm",
  "title": "Chunked parallel form for the recurrent layers",
  "oneLine": "The 30 recurrent GDN layers are processed 64 tokens at a time in a parallel form the engines call \"WY\", instead of one token after another.",
  "who": "qwen4_fast on CUDA (chunk 64) [S `csrc/engine_iq.cu:2037`], Perence (chunk-64 kernels) [S `moe_and_layers.rs:6220-6260`], qwengine (chunk 64 plus a recurrent tail) [S `gdn.h:34-35`], TensorFold [S `gdn_chunk_nax.metal:1`]; a file for it exists in MTPLX [S, not read]; opt-in in Strata [S `engine/src/prefill/kernels.cu:1323-1338`]. Serial instead: qwen4_fast on Metal [S, lab reading 11 Dec], sushi in exact 12-token blocks [S].",
  "effect": "Not isolated. All four fast readers on CUDA use it [S], and qwen4_fast's serial Metal build is the slow one [M]; that is an association, not a measured cause (X2).",
  "cost": "Exactness against the serial scan is not established: Strata keeps the chunked form opt-in; qwengine claims its verify form (\"record and fold\") is bit-identical to sequential steps [S `gdn.h:23-27`] (X3).",
  "holders": [
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "CUDA"
   },
   {
    "e": "perence",
    "tag": "S"
   },
   {
    "e": "qwengine",
    "tag": "S"
   },
   {
    "e": "tensorfold",
    "tag": "S"
   },
   {
    "e": "mtplx",
    "tag": "S",
    "note": "file exists, not read"
   },
   {
    "e": "strata",
    "tag": "S",
    "note": "opt-in"
   },
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "Metal build is serial",
    "absent": true
   },
   {
    "e": "sushi",
    "tag": "S",
    "note": "exact sequential kernel in 12-token blocks, by design",
    "absent": true
   }
  ],
  "novelty": {
   "rating": "shared",
   "confidence": "low",
   "why": "Five engines with no code link among them that the report found use a chunk of 64, which suggests a common origin outside them (the model's reference code, or a paper); the report has not read one and cannot say. No engine is credited.",
   "prior": "Not established by us. The name suggests the WY representation from numerical linear algebra; that is our guess, not something read in source."
  },
  "pendingMechanism": "How the chunk is computed in parallel (the algebra of the \"WY\" form) is not described in the report. The figure shows only the scheduling difference: token by token against 64 at a time with state passed between chunks.",
  "decisions": [
   "D4",
   "D17"
  ]
 },
 {
  "id": "lookup-window",
  "n": null,
  "kind": "algorithm",
  "title": "Prompt-lookup copying with a window that doubles",
  "oneLine": "When the last few tokens match somewhere earlier in the conversation, the engine bets the text continues as it did there. Each fully accepted bet doubles the next one, 8 to 128, and the model verifies every token.",
  "who": "qwen4_fast: a hash index of every 4-gram in the conversation, window 8 doubling on full acceptance to 16, 32, 64, 128 [S `csrc/engine_iq.cu:2954-2976` at v0.4.0], plus a suffix-automaton lookup. Lookup or copy drafting in some form: Strata (3-gram and 6-gram) [S], Perence (hashed) [S], qwengine [S], Aldrise (suffix automaton) [S], Yasakani [S], Maya [S], TensorFold [S], oMLX [S], sushi [D], Basalt [D].",
  "effect": "A source comment in qwen4_fast claims 1,100 to 1,600 tok/s on code edits [D]. Not measured by us: we have not measured how much of its output comes from lookup (X12), nor acceptance on text that repeats its input. On prose, copied drafts alone gained nothing in TensorFold (110 against 112) [M 9 to 10 Dec].",
  "cost": "A rejected bet spends a verify pass. Rows spent on one conversation's drafts are rows not given to other callers (D5 against D8).",
  "holders": [
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "doubling window 8 to 128"
   },
   {
    "e": "strata",
    "tag": "S"
   },
   {
    "e": "perence",
    "tag": "S"
   },
   {
    "e": "qwengine",
    "tag": "S"
   },
   {
    "e": "aldrise",
    "tag": "S"
   },
   {
    "e": "yasakani",
    "tag": "S"
   },
   {
    "e": "maya",
    "tag": "S"
   },
   {
    "e": "tensorfold",
    "tag": "S"
   },
   {
    "e": "omlx",
    "tag": "S"
   },
   {
    "e": "sushi",
    "tag": "D"
   },
   {
    "e": "basalt",
    "tag": "D"
   },
   {
    "e": "tqllm",
    "tag": "S",
    "note": "`decode_rules.hpp:1044-1050`; also copies from the last four requests [M 11 Dec]"
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "medium",
   "why": "Drafting by copying from the prompt is known outside these engines as prompt-lookup decoding, and most of the field has it. What we read only in qwen4_fast is how far it is turned up: a window that doubles to 128 rows on one conversation. The report calls that a positioning choice more than an invention [I], and we did not read the other engines' window logic closely enough to say none of them grows it.",
   "prior": "Prompt-lookup decoding."
  },
  "decisions": [
   "D5"
  ]
 },
 {
  "id": "block-drafter-tree",
  "n": null,
  "kind": "algorithm",
  "title": "Block drafter with tree verification",
  "oneLine": "A small separate model (DFlash2, 5 layers) proposes a block of tokens at once. The engine lays the likeliest alternatives out as a small tree and the full model checks all branches in one pass, keeping the longest branch it agrees with.",
  "who": "DFlash2 is loaded by qwen4_fast [S], Strata [S], Aldrise [S], Magnitude [S], Perence [S], qwengine [S], Yasakani [S], TensorFold [S], oMLX [S], MTPLX [D], Basalt [D], Radiance Omni [D]. Trees: qwen4_fast (width at most 4; verify passes of 4, 6 or 8) [S `csrc/engine_iq.cu`, about lines 2990-3072 at fork commit `9f4f8e7`], qwengine (tree MTP) [S `types.h:44-51`], MTPLX (chains or trees) [D]. sushi's Metal engine refuses DFlash2 [D].",
  "effect": "qwen4_fast with its drafters on against off: 176 to 276 tok/s on an RTX 3090 (57 %), 204 to 348 on an RTX 4090 (71 %) [M 9 to 10 Dec, grid prose, one caller, 8K fill]. That is DFlash2 and lookup together; their shares are not separated (X12).",
  "cost": "The drafter's weights in memory; verify rows for every branch. Exactness under sampling needs rejection sampling, which several engines state [S/D] and none has had verified by us (X5).",
  "holders": [
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "DFlash2 with a small tree"
   },
   {
    "e": "qwengine",
    "tag": "S",
    "note": "tree MTP and DFlash2"
   },
   {
    "e": "mtplx",
    "tag": "D",
    "note": "chains or trees"
   },
   {
    "e": "strata",
    "tag": "S"
   },
   {
    "e": "aldrise",
    "tag": "S"
   },
   {
    "e": "magnitude",
    "tag": "S"
   },
   {
    "e": "perence",
    "tag": "S"
   },
   {
    "e": "yasakani",
    "tag": "S"
   },
   {
    "e": "tensorfold",
    "tag": "S"
   },
   {
    "e": "omlx",
    "tag": "S"
   },
   {
    "e": "basalt",
    "tag": "D"
   },
   {
    "e": "radiance",
    "tag": "D"
   },
   {
    "e": "sushi",
    "tag": "D",
    "note": "DFlash2 refused on its Metal engine",
    "absent": true
   },
   {
    "e": "splash",
    "tag": "M",
    "note": "a DFlash2 draft per model family [D]; run 12 Dec with the previous release's draft: acceptance 0.336 over the session, 4.9 to 5.1 tokens a cycle on code, 2.5 on prose (Appendix A.16)"
   },
   {
    "e": "qwen4metal4",
    "tag": "S",
    "note": "RadixArk's DFlash2 with a 2-branch tree for greedy requests only; a sampled request verifies one chain by rejection sampling [S `qwen4_spec.mm:793-990`]. Not run yet"
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "medium",
   "why": "Speculative decoding with a draft model, and verifying a tree of candidates in one pass, are published techniques. The DFlash2 drafter is a shared file that a dozen engines load, not any engine's invention. Engines differ in tree shape and depth, which the report treats as tuning.",
   "prior": "Speculative decoding with a draft model; tree-structured verification."
  },
  "pendingMechanism": "How DFlash2 produces a block internally is the drafter's business and was not read.",
  "decisions": [
   "D5"
  ]
 },
 {
  "id": "shared-verify-window",
  "n": null,
  "kind": "architecture",
  "title": "One window of rows shared by drafts and callers",
  "oneLine": "Each decode step runs a fixed window of rows through one pre-captured GPU graph. A row can carry a draft token for one caller or the next token of another caller, so drafts and callers compete for the same rows.",
  "who": "Strata: T rows in one captured graph, 8 rows a step in the released CUDA build [S `verify.hpp:3-8`, `engine/CMakeLists.txt:128,134-141`]. qwen4_fast: up to 128 rows, all for one conversation, graphs captured for every verify width at start [S `csrc/engine_iq.cu:811,2783`]. llama.cpp: slots with continuous batching [S]. TensorFold: up to 128 streams in shared windows [S]. sushi: joined decode rows, 32 on M5 [S]. Aldrise, Perence, qwengine: batched decode [S].",
  "effect": "llama.cpp gives rows to callers and scaled 2.8 times from 1 to 8 callers on an RTX 4090 [M 9 to 10 Dec]. qwen4_fast gives every row to one conversation and wrote the fastest single stream we measured on 24 GB cards [M]. Strata's release, capped at 8 rows, was flat from 4 callers [M 11 Dec]. Strata's main with the 64-row option and its pull request 9141, at 1 to 8 callers on an RTX 3090 with the drafter off: 8 callers still total less than 4 at 33K fills in every build (247 against 278 with the request's switches; 239 against 253 for the release) [M 11 Dec, Appendix A.10]. The request's 2,309 tok/s at 32 callers stays its makers' claim [D]: we stopped at 8, and with the drafter off we did not test its division of the window.",
  "cost": "A row is spent once. Strata does not draft with several callers [D]; TensorFold drafts only when one stream is active [S]. Whether the trade is forced is open: dividing the window per caller by measured acceptance is what Strata's unmerged pull request 9141 appears to attempt [D; I], and nobody has measured it (X7, X12).",
  "holders": [
   {
    "e": "strata",
    "tag": "S"
   },
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "one conversation"
   },
   {
    "e": "llamacpp",
    "tag": "S",
    "note": "continuous batching"
   },
   {
    "e": "tensorfold",
    "tag": "S"
   },
   {
    "e": "sushi",
    "tag": "S"
   },
   {
    "e": "aldrise",
    "tag": "S"
   },
   {
    "e": "perence",
    "tag": "S"
   },
   {
    "e": "qwengine",
    "tag": "S"
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "medium",
   "why": "Batching several callers into one decode step is standard in serving. Capturing a GPU graph per window width is an implementation technique two unrelated engines share (qwen4_fast and Strata), order unknown. The idea that would be new, dividing one window between drafts and callers by acceptance, exists only as a proposal in this report and as an unmerged pull request we have not run.",
   "prior": "Continuous batching in model servers."
  },
  "decisions": [
   "D8"
  ]
 },
 {
  "id": "sparse-attention",
  "n": null,
  "kind": "algorithm",
  "title": "Sparse attention through an indexer",
  "oneLine": "Each attention layer reads a fixed budget of 2,048 earlier tokens, in groups of 4, chosen by an indexer, however long the conversation is.",
  "who": "The model itself. Every engine read implements the indexer; several call it \"QSA\" [S Aldrise `src/q4_plan.h:21-33,56-77`; S qwen4_fast `csrc/engine_iq.cu:1463`; S TensorFold `native_admission.zig:17`].",
  "effect": "Writing speed falls slowly with context in every engine, and 1M windows are possible at all: for example 88 tok/s at 1M on an RTX 3090 with Strata [M 10 Dec].",
  "cost": "None chosen by an engine: it is how the model is defined.",
  "holders": [
   {
    "e": "aldrise",
    "tag": "S"
   },
   {
    "e": "qwen4fast",
    "tag": "S"
   },
   {
    "e": "tensorfold",
    "tag": "S"
   },
   {
    "e": "tqllm",
    "tag": "D",
    "note": "past 2,048 remembered tokens by default"
   },
   {
    "e": "splash",
    "tag": "D",
    "note": "for this model; lets KV stay on the SSD"
   }
  ],
  "novelty": {
   "rating": "model",
   "confidence": "high",
   "why": "This is the model's architecture, not an engine idea. It is on this list because several engines' other ideas (paged KV, host-authoritative KV) only work because attention reads a bounded set of tokens.",
   "prior": "A property of the model."
  },
  "pendingMechanism": "How the indexer scores and selects groups was not read; the figure shows selection by an indexer without claiming how it chooses.",
  "decisions": [
   "D7"
  ]
 },
 {
  "id": "kv-precision",
  "n": null,
  "kind": "data structure",
  "title": "KV precision tiers",
  "oneLine": "Conversation memory is stored at 16, 8 or about 4 bits. Fewer bits per token means a longer window in the same memory.",
  "who": "Bytes per token for the 10 attention layers: about 20,480 to 21,120 at 16 bits, 10,240 to 11,800 at 8 bits, 5,760 to 8,160 mixed or 4-bit (table in section 3.3). Strata, qwen4_fast, qwengine, Basalt, Yasakani, Aldrise, Perence, llama.cpp (ten precisions [S]), Magnitude (affine k8v4, rotated k4v4 [S]), Radiance Omni [D], sushi [D], oMLX [S], MTPLX [S]. Perence refuses 4-bit [S].",
  "effect": "Low precision buys window, not speed: on the DGX Spark 8-bit cost llama.cpp 5 % of writing speed and 4-bit 13 % [M 9 Dec]. It is what puts 1M tokens on a 24 GB card [M].",
  "cost": "Answer quality: not measured at any precision by anyone in this report (X1). The one dbench series so far ran int8 only (section 6A).",
  "holders": [
   {
    "e": "strata",
    "tag": "S"
   },
   {
    "e": "qwen4fast",
    "tag": "S"
   },
   {
    "e": "yasakani",
    "tag": "S",
    "note": "rotated 4-bit, 5,760 bytes a token"
   },
   {
    "e": "magnitude",
    "tag": "S",
    "note": "rotated k4v4"
   },
   {
    "e": "qwengine",
    "tag": "S"
   },
   {
    "e": "llamacpp",
    "tag": "S"
   },
   {
    "e": "aldrise",
    "tag": "D"
   },
   {
    "e": "basalt",
    "tag": "D"
   },
   {
    "e": "perence",
    "tag": "S",
    "note": "8-bit and 16-bit only"
   },
   {
    "e": "radiance",
    "tag": "D"
   },
   {
    "e": "sushi",
    "tag": "D"
   },
   {
    "e": "omlx",
    "tag": "S"
   },
   {
    "e": "mtplx",
    "tag": "S"
   },
   {
    "e": "tqllm",
    "tag": "S",
    "note": "bf16, 8-bit, 8-bit keys with 4-bit values, chosen by the loader"
   },
   {
    "e": "splash",
    "tag": "D",
    "note": "INT8 default, BF16, NVFP4"
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "medium",
   "why": "A quantised KV cache is in the general-purpose engine with ten precisions [S] and in nearly every engine here. Rotating values before 4-bit quantisation appears in Yasakani [S], Magnitude [S] and Radiance Omni [D] with no code link found; the report cannot order them.",
   "prior": "Quantised KV caches (established practice in this field)."
  },
  "pendingMechanism": "What \"rotated\" does to the values before quantising was not read; the figure shows only the byte cost per token.",
  "decisions": [
   "D7"
  ]
 },
 {
  "id": "paged-kv-pool",
  "n": null,
  "kind": "data structure",
  "title": "A paged KV pool with pages shared by content",
  "oneLine": "KV is cut into fixed pages held in one pool. Two conversations that begin with the same tokens point at the same pages, found by a hash of the page or a radix tree over token prefixes.",
  "who": "qwengine: 64-token pages shared by hash, with pinned-host checkpoints [S `page_pool.h:3-14`]. Perence: 16-token pages, a radix-tree prefix cache [S `kv_pool.rs:11-17`, `radix.rs:90`], 64 slots.",
  "effect": "qwengine has not been run. Perence is measured on the grid (DGX Spark, 64 slots sharing one pool of 49,152 pages, 7,800 MiB [M 11 Dec, engine log]): one caller writes 60 to 83 tok/s; per-caller writing falls to 7 to 35 tok/s at four callers and 7 to 10 at 32; in 5 cells, all at 16 or 32 callers, one or two callers did not get their own answer back [M 11 Dec, Appendix A.9]. With short prompts it totalled 613 tok/s at 32 callers with 0 wrong of 32 [M 11 Dec, first start, the test client's own prompts]. None of this isolates the pool from the rest of the engine.",
  "cost": "Not read: what a shared page costs when one conversation is edited, and how pages are reclaimed. Observed in Perence: a conversation's checkpoint is saved after the reply, so an immediate follow-up re-reads the prompt [M 11 Dec, engine log]. What the wrong replies at 16 and 32 callers contain has not been read: pending analysis.",
  "holders": [
   {
    "e": "qwengine",
    "tag": "S"
   },
   {
    "e": "perence",
    "tag": "S",
    "note": "source read; measured on the grid [M 11 Dec]"
   }
  ],
  "novelty": {
   "rating": "established",
   "confidence": "low",
   "why": "Paged KV memory and prefix sharing through a radix tree are, we believe, known from data-centre model servers. qwengine and Perence overlap most of any pair in the field and differ in language; the report found no code link and cannot say which had the pool first.",
   "prior": "Paged attention memory and radix-tree prefix caches in data-centre servers (vLLM and SGLang are the ones we have in mind; neither was read for this report)."
  },
  "pendingMechanism": "Eviction and copy-on-write behaviour were not read; the figure shows sharing only.",
  "decisions": [
   "D8",
   "D12"
  ]
 },
 {
  "id": "matmul2d",
  "n": null,
  "kind": "algorithm",
  "title": "Apple's accelerator `matmul2d` instead of simdgroup multiply",
  "oneLine": "From the M5 on, each GPU core has a matrix-multiply unit. A hand-written Metal kernel reaches it only through Metal 4 TensorOps `matmul2d`; the older `simdgroup_matrix` path does not use it.",
  "who": "MTPLX: 14 kernel files call `matmul2d` on 64x64, 128x64 and 32x64 tiles, with a fallback for M1 to M4 [S MTPLX 3.0.0, file names read, one file read]. MLX itself dispatches to it on M5-generation GPUs with macOS 26.2 or newer [S; added Nov 2025]. qwen4_fast's Metal engine uses simdgroup only [S]. sushi, TensorFold and oMLX's own kernels: not read. Work of ours to read through `matmul2d` in qwen4_fast's Metal build is in progress: nothing measured, pending.",
  "effect": "Apple's demo shows the simdgroup version at 0 % accelerator use and TensorOps \"over four times faster\" [D]. Nothing of ours isolates it: that it explains part of the gap between about 800 and 3,000 tok/s reading on an M5 Max is inferred [I].",
  "cost": "Hardware with the unit: M5, M5 Pro and M5 Max per Apple [D]; other chips pending confirmation. MTPLX keeps a fallback path for M1 to M4 [S]. Results follow the accelerator's accumulation order: deterministic, not bit-identical to the simdgroup path [D; I].",
  "holders": [
   {
    "e": "mtplx",
    "tag": "S",
    "note": "its own accelerator kernels"
   },
   {
    "e": "omlx",
    "tag": "S",
    "note": "through MLX's matmul; its own kernels not read"
   },
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "released Metal build: simdgroup only. A branch of ours reads through `matmul2d` at 2.7 times the speed and changes replies [M 12 Dec]",
    "absent": true
   },
   {
    "e": "tqllm",
    "tag": "S",
    "note": "Mac build: a staged tile reimplemented from Splash's design, per its `NOTICE`; the kernel not read"
   },
   {
    "e": "splash",
    "tag": "S",
    "note": "`docs/internals.md`; run once on 12 Dec (Appendix A.16). Source read 14 Dec at `9075511`: all prefill products on `matmul2d`, with an int8 x int8 tile for dense and expert projections above 64 rows [S `kernels/common/gguf_prefill_int8_tile.h:58-66`]"
   },
   {
    "e": "qwen4metal4",
    "tag": "S",
    "note": "double-buffered `matmul2d` prefill kernels for MoE, hyper-connections and dense projections, with a Metal 3 fallback [D README and notices at `76923b3`]; compiled at run time with Metal language 4.0 where no offline toolchain is installed [S `metal_ctx.mm`]. Read 14 Dec: the MoE and hyper-connection kernels are used at prefill; the dense-projection kernel is not while its Tile288 weight cache is on, the default on large Macs, which routes dense projections to a simdgroup kernel first [S `src/blocks/linear_exec.mm:355-464`; M 13 Dec, its start log]"
   }
  ],
  "novelty": {
   "rating": "refinement",
   "confidence": "low",
   "why": "The unit and its one entry point are Apple's. MLX, the framework MTPLX runs on, has dispatched to it since November 2025 [S]. MTPLX wrote its own kernels for it that dequantise in registers inside the accelerator kernel, which the framework path does not do; that is a refinement of something its base already had. The report has no date for MTPLX's kernels, and one of the 14 files was read.",
   "prior": "Metal 4 TensorOps (a platform feature); MLX's accelerator GEMM."
  },
  "decisions": [
   "D17"
  ]
 },
 {
  "id": "thinking-budget",
  "n": null,
  "kind": "architecture",
  "title": "A server-side thinking budget",
  "oneLine": "The server counts thinking tokens. When a budget is spent it closes the thinking block and lets the model continue to the answer, instead of letting the reply run into its length limit and be thrown away.",
  "who": "No released engine that we read does this by default. qwen4_fast passes the effort level to the chat template and has no budget [S `tools/serve.py` 796-812, 829-866, 2443-2445]; with the thinking-budget patch (off by default, not a release; section 1, \"Patches to qwen4_fast\") it does. **Added 13 Dec:** upstream merged the patch into main as pull request #14 on 13 Dec; no release has it yet. MTPLX accepts a budget from the client and applies none when the client sends none [S `mtplx/server/openai.py`, 3.0.0]. Most other engines: not read. **Added 12 Dec:** that sentence no longer holds as written. tqLLM ships a server default and a per-request budget [D; M 11 Dec], Aldrise a built-in cap and loop guard [S], and Splash documents a budget [D].",
  "effect": "Without a budget, a planning reply was cut off at the 32,768-token limit and its thinking was not carried into the next request, so the model began the same plan again [M 10-11 Dec]. With the patch: replaying the failing requests, thinking ran to the limit with no action in 4 of 4 without a budget, and 28 of 28 forced closes continued to a tool call with budgets of 4,000 to 16,000 [M 11 Dec, RTX 3090 and RTX 4090]. On dbench stories 1 and 2, three runs with a budget of 12,000: cumulative 19, 18 and 20 of 20, 0 of 578 replies cut off, the budget fired 7 times; the same two stories without it scored 6, 6 and 0 of 20 [M 11 Dec, RTX 4090]. Two stories of eleven: a full five-run series is running.",
  "cost": "A re-read of 1 to 3.7 s after each forced close [M 11 Dec]. Writing speed with the flag set was inside run-to-run scatter [M 11 Dec, RTX 4090]. What closing the block early costs in answer quality on problems that need the thinking is not measured.",
  "holders": [
   {
    "e": "qwen4fast",
    "tag": "M",
    "note": "only with the thinking-budget patch, which is not a release (on upstream main since 13 Dec)"
   },
   {
    "e": "mtplx",
    "tag": "S",
    "note": "a client-supplied budget only"
   },
   {
    "e": "qwen4fast",
    "tag": "S",
    "note": "no release (v0.4.0 and earlier) has a budget",
    "absent": true
   },
   {
    "e": "tqllm",
    "tag": "M",
    "note": "a server default and a per-request budget; at 64 tokens the reply went on to its answer [M 11 Dec, two requests]"
   },
   {
    "e": "aldrise",
    "tag": "S",
    "note": "a fixed cap of 12,288 thinking tokens and a loop guard, built in; the cut is not signalled to its server"
   },
   {
    "e": "splash",
    "tag": "D",
    "note": "a thinking-token budget is documented; not read further"
   }
  ],
  "novelty": {
   "rating": "proposal",
   "confidence": "low",
   "why": "This began as our proposal in the changelog of 11 Dec and is now a patch, measured on two dbench stories; it is not in any released engine that we read (merged into qwen4_fast main on 13 Dec, not yet released). A client-supplied budget exists in MTPLX. Thinking control has been read in two engines only, so one of the others may already have a server-side budget. The rating stays \"proposed here\" because the idea came from this report, not because it is shown to be new.",
   "prior": "Client-set thinking budgets (present in MTPLX)."
  },
  "pendingMechanism": "How the patch chooses where to close the block, and what that costs in quality, are being measured: the figure shows the budget as a single threshold, which is what the patch's description says.",
  "decisions": [
   "thinking-budget"
  ]
 },
 {
  "id": "exactness-tiers",
  "n": null,
  "kind": "architecture",
  "title": "An exactness contract with named tiers",
  "oneLine": "Every speed feature is labelled by what it does to the output. Tier 0 is bit-identical to an undrafted, unbatched reference; anything else is opt-in and reported in the response.",
  "who": "Strata's pull request 9141 names a tier 1 and a tier 2 [D]. Maya specifies \"canonical\" arithmetic that gives the same answer on every vendor's GPU [D], checked against llama.cpp [S]. sushi states that joined rows are bit-identical to solo [D]. The single contract across all of them is this report's proposal (D16).",
  "effect": "Not measured. Our only exactness evidence is identical replies at temperature 0 between stock and patched qwen4_fast [M 10 to 11 Dec], which tests our patch and not any maker's claim. The pull request's exact (\"tier 1\") switches were run for speed on an RTX 3090 and every cell passed its answer check [M 11 Dec, Appendix A.10]; an answer check is not a test of bit-identity.",
  "cost": "Whether tier 0 can hold under batching and timing-driven drafting at once is open (D16).",
  "holders": [
   {
    "e": "strata",
    "tag": "D",
    "note": "pull request 9141: tier 1 and tier 2"
   },
   {
    "e": "maya",
    "tag": "D",
    "note": "canonical arithmetic"
   },
   {
    "e": "sushi",
    "tag": "D",
    "note": "joined rows bit-identical"
   }
  ],
  "novelty": {
   "rating": "proposal",
   "confidence": "low",
   "why": "Pieces exist in three engines, all as makers' statements we have not verified. Naming the tiers once and reporting them per response is proposed here; it is not claimed as new to the world.",
   "prior": "Not assessed."
  },
  "decisions": [
   "D16"
  ]
 }
];

  /* Ideas named in the tables or the graft that have no card of their own. */
  IEC.data.uncarded = [
 {
  "idea": "One engine process fed token ids, with a thin server in front",
  "where": "D15; section 3.1",
  "why": "An architecture shape shared by Strata, qwen4_fast, Aldrise and Basalt. Nothing to animate beyond a box diagram."
 },
 {
  "idea": "A flat weight image mapped at start (Perence `.q4bin`)",
  "where": "D1; section 3.1",
  "why": "Read once [S `flat_image.rs:1-11`]; its effect on load time is not measured."
 },
 {
  "idea": "A prefix cache valued by reading time saved per byte (Magnitude)",
  "where": "section 7.2; section 3.3",
  "why": "One header read [S `prefix_cache.rs:1-24`]; the valuation rule was not read."
 },
 {
  "idea": "Rejection sampling so drafted output keeps the sampling distribution",
  "where": "section 3.3, decode table",
  "why": "Stated by several engines; covered in the block-drafter card's cost line."
 },
 {
  "idea": "The PLE table read from SSD with a row cache",
  "where": "section 3.3, experts table; D11",
  "why": "Folded into the expert-tiers card."
 },
 {
  "idea": "CUDA graphs captured for every verify width at start",
  "where": "section 3.1",
  "why": "Folded into the shared-window card."
 },
 {
  "idea": "Suffix-automaton lookup",
  "where": "section 3.3, decode table",
  "why": "Folded into the lookup-window card."
 },
 {
  "idea": "GDN verification by \"record and fold\" (qwengine)",
  "where": "D4",
  "why": "Folded into the chunked-GDN card; mechanism not read."
 }
];
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
