/* data/graft.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  IEC.data.graft = {
 "claim": "One engine can lead on single-stream writing, reading, next-turn time, multi-caller totals and window size at once, because the engines that lead on each do so with ideas that do not exclude one another. Where they do exclude one another, the choice is made per request at run time.",
 "basisVocabulary": {
  "context": "A dbench quality series ran with this decision's mechanism in place (section 6A). No comparison isolates the decision, so this is context, not proof.",
  "speed": "Rests on speed evidence or source reading only. No quality measurement touches it yet.",
  "claimed": "Rests on makers' claims or source reading. No measurement of ours, speed or quality, supports it yet.",
  "tested": "A dbench comparison of ours, with the mechanism and without it, bears on this decision directly. Its scope is stated beside it."
 },
 "decisions": [
  {
   "id": "D1",
   "area": "Weights",
   "short": "Read public weight files byte for byte",
   "decision": "Read existing public weight files byte for byte (GGUF first, published NVFP4 second). No private pack as the default",
   "takenFrom": "llama.cpp, Maya, qwen4_fast (lossless repack)",
   "evidence": "like-for-like comparisons exist only where engines share a file",
   "conflictsWith": "D10: FP4 reading needs NVFP4; low-RAM tiers want lower bits",
   "openQuestion": "does a flat mapped image as a cache (Perence `.q4bin`) cut load time enough to be worth a second copy on disk? Not measured Added 12 Dec: does a fine-tune's speed-up carry over in general, or only for one that keeps the base model's MTP head and stays close to it?",
   "innovations": [],
   "engines": [
    "llamacpp",
    "maya",
    "qwen4fast",
    "tqllm",
    "splash",
    "mtplx",
    "magnitude"
   ],
   "experiments": [],
   "evidenceBasis": "speed",
   "qualityEvidence": [],
   "addedConsequence": {
    "from": "12 Dec 2026",
    "date": "12 Dec",
    "text": "Stated more sharply after a fine-tune of the model appeared (section 7.4): **the engine's primary input is a standard file; any private pack is a cache the engine builds itself on the user's machine.** Engines fall into three grades. (1) Reads standard files: llama.cpp, tqLLM, Splash, qwen4_fast, Strata's GGUF engine, Magnitude (a GGUF in place, beside its own pack; added 12 Dec), and the MLX engines for MLX checkpoints. (2) A private pack with a converter the user can run: MTPLX (its converter built a pack of the fine-tune here, reading about 20 GB resident where its own estimate was 143 GB). (3) A private pack made by the engine's makers only: Aldrise, as far as we read. Grade 1 ran the fine-tune the day it appeared, grade 2 after one build, grade 3 not at all. A caveat goes with it: drafters and MTP heads are fitted to a model, so loading a fine-tune does not guarantee the speed-up carries over. The first evidence is that it did, for one fine-tune on three engines [M 12 Dec, section 7.4]. **Added 12 Dec, later:** reading a standard file does not settle which drafter runs. Given a third-party GGUF, Strata 0.2.29 serves it through its own `.strata` engine and runs with its MTP drafter only if a separate 375 MB file of its own sits beside the model; without it the drafter is off and only its run config says so [M 12 Dec, A.17]. Magnitude, given the same file, picks its own base-model drafter over the file's MTP head [M 12 Dec]. So the engine should say at start which drafter it runs and why, and a benchmark should refuse a configuration whose drafter it cannot see running (our grid now does)."
   },
   "takenFromAdded": "tqLLM and Splash (standard files converted in memory at load) and MTPLX's converter, added 12 Dec"
  },
  {
   "id": "D2",
   "area": "Reading",
   "short": "Decode once per chunk, then GEMM",
   "decision": "Prefill: decode each matrix once per chunk to fp16 and call a tensor-core GEMM; fused in-kernel int8 path where memory is short",
   "takenFrom": "qwen4_fast CUDA; Strata",
   "evidence": "1.6 to 1.8 times llama.cpp reading on the same file [M]",
   "conflictsWith": "D12: exact resume needs chunk-aligned checkpoints",
   "openQuestion": "which of chunk size, decode-once and GDN form carries the gain? (X2)",
   "innovations": [
    "decode-once-gemm"
   ],
   "engines": [
    "qwen4fast",
    "strata"
   ],
   "experiments": [
    "X2"
   ],
   "evidenceBasis": "context",
   "qualityEvidence": [
    "q4f-4090-s1"
   ]
  },
  {
   "id": "D3",
   "area": "Reading",
   "short": "Chunk size from free memory, per request",
   "decision": "Chunk size chosen from free memory at each request, large when alone, small when others are writing",
   "takenFrom": "Strata `--prefill auto`; qwen4_fast tiers; Strata's yield option",
   "evidence": "1,024 against 512 read 14 % faster in llama.cpp [M]; freeze figures [D]",
   "conflictsWith": "D8: a big chunk freezes other callers",
   "openQuestion": "makers report that an 8,192 chunk changed a long answer [D]: is chunk size output-neutral in each kernel? (X3)",
   "innovations": [
    "prefill-chunking"
   ],
   "engines": [
    "strata",
    "qwen4fast"
   ],
   "experiments": [
    "X3"
   ],
   "evidenceBasis": "speed",
   "qualityEvidence": []
  },
  {
   "id": "D4",
   "area": "Reading",
   "short": "Chunked parallel GDN; record-and-fold verify",
   "decision": "GDN layers in chunked parallel form (chunk 64) for reading; record-and-fold for verification",
   "takenFrom": "qwen4_fast CUDA, Perence, qwengine, TensorFold",
   "evidence": "all four fast readers on CUDA use it [S]; qwen4_fast's serial Metal build is the slow one [M]",
   "conflictsWith": "exactness against the sequential form",
   "openQuestion": "is it bit-identical to the serial scan? Strata keeps it opt-in; qwengine claims its verify form is [S] (X3)",
   "innovations": [
    "chunked-gdn"
   ],
   "engines": [
    "qwen4fast",
    "perence",
    "qwengine",
    "tensorfold"
   ],
   "experiments": [
    "X3"
   ],
   "evidenceBasis": "speed",
   "qualityEvidence": []
  },
  {
   "id": "D5",
   "area": "Writing",
   "short": "Block drafter, lookup copying, MTP, one exact rule",
   "decision": "Speculation: block drafter (DFlash2), prompt-lookup copying with a window that doubles on acceptance, suffix automaton, and the MTP head where it pays, all behind one exact acceptance rule",
   "takenFrom": "qwen4_fast (DFlash2 and lookup, no MTP); Strata and llama.cpp (MTP); sushi's single rule",
   "evidence": "57 to 71 % over no drafter on prose [M]",
   "conflictsWith": "D8: verification rows are also caller rows",
   "openQuestion": "which guesser produces the accepted tokens in agent work? (X12). No engine's exactness claim has been verified by us beyond temperature 0 on one engine (X5)",
   "innovations": [
    "block-drafter-tree",
    "lookup-window"
   ],
   "engines": [
    "qwen4fast",
    "strata",
    "llamacpp",
    "sushi"
   ],
   "experiments": [
    "X12",
    "X5"
   ],
   "evidenceBasis": "context",
   "qualityEvidence": [
    "q4f-4090-s1"
   ]
  },
  {
   "id": "D6",
   "area": "Writing",
   "short": "Drafter chosen by measured cost",
   "decision": "The drafter and its depth chosen by measured tokens per millisecond, with a fixed-table mode for tests",
   "takenFrom": "Strata `DraftPolicy`, qwengine controller",
   "evidence": "not measured by us",
   "conflictsWith": "reproducibility",
   "openQuestion": "does an online policy beat the best fixed setting on agent work? (X6)",
   "innovations": [
    "cost-policy"
   ],
   "engines": [
    "strata",
    "qwengine"
   ],
   "experiments": [
    "X6"
   ],
   "evidenceBasis": "claimed",
   "qualityEvidence": []
  },
  {
   "id": "D7",
   "area": "Memory",
   "short": "Sparse attention; KV tiers; host-authoritative KV",
   "decision": "KV: sparse attention as the model defines; int8 or fp8 default; 4-bit and mixed as options; authoritative copy in pinned host RAM with pages on the card",
   "takenFrom": "Strata; Yasakani's rotated 4-bit as the option",
   "evidence": "1M on 24 GB at 88 tok/s [M]; 5 % and 13 % writing cost for 8 and 4 bits [M, Spark]",
   "conflictsWith": "quality: unmeasured at every precision",
   "openQuestion": "what does each precision cost in answer quality? (X1)",
   "innovations": [
    "sparse-attention",
    "kv-precision",
    "host-kv-paging"
   ],
   "engines": [
    "strata",
    "yasakani"
   ],
   "experiments": [
    "X1"
   ],
   "evidenceBasis": "context",
   "qualityEvidence": [
    "q4f-4090-s1"
   ]
  },
  {
   "id": "D8",
   "area": "Serving",
   "short": "Paged KV pool; one row window for all callers",
   "decision": "Concurrency: a paged KV pool with pages shared by content hash; continuous batched decode; one window of rows shared between callers and drafts; a fast path when one caller is active",
   "takenFrom": "llama.cpp (scaling), qwengine and Perence (paged pools), Strata (row window), Perence (one-caller fast path)",
   "evidence": "llama.cpp 2.8 times at 8 callers [M]; qwengine and Perence unmeasured **Added 11 Dec:** Perence is now measured (DGX Spark, the grid, Appendix A.9): one caller writes 60 to 83 tok/s; per-caller writing falls to 7 to 35 at four callers and 7 to 10 at 32, and the answer check failed in 5 cells, all at 16 or 32 callers [M]. Its 613 tok/s at 32 callers holds for short prompts only [M]. qwengine is still unmeasured. Strata's main with the 64-row option and its pull request 9141, at 1 to 8 callers on an RTX 3090 with the drafter off: 8 callers still total less than 4 at 33K fills [M, Appendix A.10]; the request's 2,309 tok/s at 32 callers remains its makers' claim [D] **Added 12 Dec:** the patched 24 GB vLLM recipe is the first paged, shared pool measured on an RTX 3090 (a 505K-token pool in 4-bit, rotated KV, 16 sequences, its DFlash2 drafter shortening its drafts above 3 running requests [D]): at an 8K fill 1, 2, 4 and 8 callers wrote 216, 396, 638 and 789 tok/s in total, every answer check passed, no request was pre-empted; at a 29K fill 8 callers fell to 264, the last caller's first piece after 15.3 s, its reading queued behind the others' [M 12 Dec, A.17]. On the same card Strata with its drafter off gave 8 callers less than 4 (above). This supports the pool half of the decision on a 24 GB card; it says nothing yet about one window of rows shared with drafts",
   "conflictsWith": "D5: drafts and callers compete for rows",
   "openQuestion": "can one verify window be divided per caller, deep for a caller who is copying and shallow otherwise? Strata stops drafting at 2 callers [D]; its pull request 9141 (64-row window, batch-aware drafting) appears to attempt the division [D; I] (X7, X12)",
   "innovations": [
    "shared-verify-window",
    "paged-kv-pool"
   ],
   "engines": [
    "llamacpp",
    "qwengine",
    "perence",
    "strata",
    "vllm"
   ],
   "experiments": [
    "X7",
    "X12"
   ],
   "evidenceBasis": "speed",
   "qualityEvidence": []
  },
  {
   "id": "D9",
   "area": "Serving",
   "short": "Writers stay responsive during a read",
   "decision": "Keep writers responsive while another caller's prompt is read: split the GPU, or yield between sub-chunks",
   "takenFrom": "Strata pull request 9141, Perence",
   "evidence": "claimed only [D] **Added 11 Dec:** still claimed only. We ran the pull request on an RTX 3090 for throughput and did not measure freezes during a read (Appendix A.10); whether Perence's split was active in our grid was not read",
   "conflictsWith": "D3",
   "openQuestion": "does a green-context split help on 24 GB cards, or only on the 5090 it was measured on? (X8)",
   "innovations": [
    "gpu-split"
   ],
   "engines": [
    "strata",
    "perence"
   ],
   "experiments": [
    "X8"
   ],
   "evidenceBasis": "claimed",
   "qualityEvidence": []
  },
  {
   "id": "D10",
   "area": "Reading",
   "short": "Opt-in fast-read tier (4-bit activations)",
   "decision": "An opt-in \"fast read\" tier (4-bit activations, FP4 products) that is never the default and is labelled as changing results",
   "takenFrom": "Perence, Basalt, Strata pull request 9141",
   "evidence": "claimed 33 to 65 % [D]",
   "conflictsWith": "D1; exactness",
   "openQuestion": "Blackwell only. Is the quality cost visible in a benchmark? (X1)",
   "innovations": [
    "fp4-activations"
   ],
   "engines": [
    "perence",
    "basalt",
    "strata"
   ],
   "experiments": [
    "X1"
   ],
   "evidenceBasis": "claimed",
   "qualityEvidence": []
  },
  {
   "id": "D11",
   "area": "Memory",
   "short": "Ranked experts across three tiers; PLE on file",
   "decision": "Experts: every expert ranked by router use; hot ones on the device, the rest in pinned RAM computed by the CPU or streamed from file with router-predicted prefetch. PLE never resident: uncached reads plus a row cache",
   "takenFrom": "Strata, Magnitude, Maya, sushi",
   "evidence": "the naive form is measured and poor [M]; the ranked form is claimed [D]",
   "conflictsWith": "none on 24 GB with a 4-bit file, where everything fits",
   "openQuestion": "**no measurement of ours supports this yet** (X9)",
   "innovations": [
    "expert-tiers"
   ],
   "engines": [
    "strata",
    "magnitude",
    "maya",
    "sushi"
   ],
   "experiments": [
    "X9"
   ],
   "evidenceBasis": "claimed",
   "qualityEvidence": []
  },
  {
   "id": "D12",
   "area": "Memory",
   "short": "Prefix reuse by state checkpoints; NVMe tier",
   "decision": "Prefix reuse: checkpoints of the recurrent state on a token grid aligned to prefill chunks; a radix or hash index over token prefixes; parked conversations keep KV in host RAM; an NVMe tier with a size cap",
   "takenFrom": "sushi (grid), Perence and qwengine (index), the two qwen4_fast prefix-cache patches (pull request #8: aligned checkpoints; its follow-up: KV kept in host RAM), Aldrise (`.asnap`)",
   "evidence": "8.4 s -> 0.5 s with identical replies [M]; 0.07 s next turn on Aldrise [M] **Added 11 Dec:** on an RTX 4090 with qwen4_fast v0.3.1 + prefix-cache and thinking-budget patches the next turn is 0.13 to 0.26 s to 127K against 0.76 to 11.1 s for the release, with reading and writing unchanged [M, Appendix A.12]. The KV follow-up stayed byte-identical with int4 and bf16 KV and a 282.9K conversation; 1 of 64 resumed replies differed in non-speculative mode, unexplained [M, RTX 3090, Appendix A.6]",
   "conflictsWith": "memory: 73 MiB a checkpoint; disk growth",
   "openQuestion": "what grid spacing? What happens on a mid-conversation edit, which llama.cpp cannot reuse for this model [S]? (X4)",
   "innovations": [
    "state-checkpoints",
    "nvme-snapshots",
    "paged-kv-pool"
   ],
   "engines": [
    "sushi",
    "perence",
    "qwengine",
    "qwen4fast",
    "aldrise"
   ],
   "experiments": [
    "X4"
   ],
   "evidenceBasis": "context",
   "qualityEvidence": [
    "q4f-4090-s1"
   ]
  },
  {
   "id": "D13",
   "area": "Memory",
   "short": "Static memory bill, then elastic trading",
   "decision": "Memory: a static bill at load (weights, KV pool, drafter, workspaces), then elastic trading between expert slots and KV pages at run time",
   "takenFrom": "sushi and Magnitude (bill, ledger), `strata-q4-lite` (trading)",
   "evidence": "sushi 131 of 131 cells passed [M]; trading unmeasured",
   "conflictsWith": "simplicity",
   "openQuestion": "does trading cause the multi-caller collapse we saw on `strata-q4-lite`, or was that our settings? (X7)",
   "innovations": [
    "memory-bill",
    "elastic-memory"
   ],
   "engines": [
    "sushi",
    "magnitude",
    "strata"
   ],
   "experiments": [
    "X7"
   ],
   "evidenceBasis": "speed",
   "qualityEvidence": []
  },
  {
   "id": "D14",
   "area": "Tuning",
   "short": "Time-boxed self-tuning at first start",
   "decision": "Self-tuning: a time-boxed kernel and chunk search at first start, cached by hardware and driver identity",
   "takenFrom": "Magnitude, Maya",
   "evidence": "not measured by us",
   "conflictsWith": "reproducibility across machines",
   "openQuestion": "how much does it find over fixed defaults? (X6)",
   "innovations": [
    "kernel-autotune"
   ],
   "engines": [
    "magnitude",
    "maya"
   ],
   "experiments": [
    "X6"
   ],
   "evidenceBasis": "claimed",
   "qualityEvidence": []
  },
  {
   "id": "D15",
   "area": "Shape",
   "short": "One engine process fed token ids; thin server",
   "decision": "Shape: one engine process fed token ids over a small protocol, with sessions as a first-class notion; a thin server in front speaking the chat, messages and responses APIs",
   "takenFrom": "Strata, qwen4_fast (process split); Perence and Magnitude (Rust host)",
   "evidence": "the split let us patch qwen4_fast in one file [M]",
   "conflictsWith": "none",
   "openQuestion": "host language. Kernels are CUDA and Metal whatever is chosen; Rust and C++ hosts both exist in the field. A port of proven kernels is acceptable to begin with",
   "innovations": [],
   "engines": [
    "strata",
    "qwen4fast",
    "perence",
    "magnitude"
   ],
   "experiments": [],
   "evidenceBasis": "speed",
   "qualityEvidence": []
  },
  {
   "id": "D16",
   "area": "Contract",
   "short": "Exactness contract with named tiers",
   "decision": "An exactness contract with named tiers: tier 0 is bit-identical to an undrafted, unbatched reference; anything else is opt-in and reported in the response",
   "takenFrom": "Strata pull request 9141 (tier 1 and tier 2), Maya (canonical arithmetic), sushi (joined rows)",
   "evidence": "Strata's community receipts [D]; our temperature-0 trials on qwen4_fast [M] **Added 11 Dec:** the pull request's exact (\"tier 1\") switches were run for speed on an RTX 3090 and every cell passed its answer check, which is not a test of bit-identity [M, Appendix A.10]",
   "conflictsWith": "D10, D4, D6",
   "openQuestion": "whether tier 0 can hold under batching and timing-driven drafting at once",
   "innovations": [
    "exactness-tiers",
    "joined-rows"
   ],
   "engines": [
    "strata",
    "maya",
    "sushi"
   ],
   "experiments": [],
   "evidenceBasis": "speed",
   "qualityEvidence": []
  },
  {
   "id": "D17",
   "area": "Apple silicon",
   "short": "A second kernel set for Apple silicon",
   "decision": "Apple silicon as a second kernel set under the same host: decode-once wide prefill and a chunked GDN kernel",
   "takenFrom": "sushi (wide prefill), TensorFold (chunked GDN on Metal)",
   "evidence": "sushi and TensorFold read 3 to 6 times qwen4_fast's Metal build [M; different weights]",
   "conflictsWith": "thermal: sustained speed is 71 to 86 % of cool [M]",
   "openQuestion": "which of the two Metal GDN approaches is faster on the same weights? (X10)",
   "innovations": [
    "decode-once-gemm",
    "chunked-gdn",
    "matmul2d"
   ],
   "engines": [
    "sushi",
    "tensorfold",
    "mtplx"
   ],
   "experiments": [
    "X10"
   ],
   "evidenceBasis": "speed",
   "qualityEvidence": [],
   "addedConsequence": {
    "from": "11 Dec 2026 changelog",
    "text": "On Apple silicon the multiply unit matters more than the decode count: decode once per chunk into a dense half-precision matrix and multiply with `matmul2d`, with a simdgroup fallback before M5; or, as MTPLX shows, skip decode-once by dequantising in registers inside the accelerator kernel [S MTPLX 3.0.0]. Results then follow the accelerator's accumulation order: deterministic, not bit-identical to the simdgroup path [D Apple; I]. Decode-once alone, with the simdgroup multiply kept, measured 1.12 to 1.26 times on dense kernels [M 11 Dec, M2 16 GB, synthetic matrices, no model]. Work of ours to read through `matmul2d` in qwen4_fast's Metal build is in progress; nothing is measured. Chips with the unit: M5, M5 Pro and M5 Max per Apple [D]; other chips pending confirmation."
   },
   "takenFromAdded": "MTPLX (accelerator kernels with in-register dequantisation), added from the changelog of 11 Dec"
  }
 ],
 "pending": [
  {
   "id": "thinking-budget",
   "short": "A server-side thinking budget",
   "from": "11 Dec 2026 changelog",
   "innovations": [
    "thinking-budget"
   ],
   "engines": [
    "qwen4fast",
    "mtplx",
    "tqllm",
    "aldrise"
   ],
   "evidenceBasis": "tested",
   "qualityEvidence": [
    "q4f-4090-think12k-check",
    "q4f-4090-s1",
    "v2-q4f031think12k"
   ],
   "decision": "A server-side thinking budget that closes the thinking block and continues to the answer belongs in the design. Built as a patch to qwen4_fast (section 1, \"Patches to qwen4_fast\"), off by default; merged into upstream main on 13 Dec (pull request #14), in no release yet. Not yet a numbered decision. **Added 12 Dec, a rule that goes with it: a cut-short thought should be closed deliberately.** When the server ends thinking it should end it at a sentence and say so (a closing line in the text, and a field the client can read), not write the end-of-thinking token wherever the model happens to be.",
   "evidence": "Under qwen4_fast a planning reply that overran the 32,768-token reply limit was discarded and started again [M 10-11 Dec]; in the dbench series this is how story 2 fails (section 6A) [M]. **Added 11 Dec:** with the thinking-budget patch, 28 of 28 forced closes continued to a tool call, and on dbench stories 1 and 2 the cumulative score was 19, 18 and 20 of 20 against 6, 6 and 0 without it [M 11 Dec, RTX 4090; two stories of eleven, three runs] **Added 12 Dec:** three full dbench runs with the budget, each from its own summary: run 1 new work 66 of 71, cumulative 70 of 75; run 2 new work 66 of 71, cumulative 72 of 75; run 3 new work 63 of 71, cumulative 71 of 75; against cumulative 69 and 64 of 75 (new work 57 and 51 of 71) without it. Series in progress, 3 of 5 complete [M 11 to 12 Dec, RTX 4090, section 6A]. For the closing rule: under an engine whose guard cuts thinking mid-sentence and signals nothing, the model began ending its own thoughts unfinished, in 749 of 896 later replies, and stopped doing so (2 of 97) once the cut thoughts were trimmed before the client stored them; one story lost twice was then completed [M 12 Dec, DGX Spark, one run, Appendix A.13]. Trimming did not cure the loop that followed, so this is a rule for clean history, not a loop fix.",
   "openQuestion": "A full five-run series with a budget of 12,000 is running. What closing the block early costs on problems that need the thinking is not measured. Still planned: reruns with the sampler pinned and with finer weights and KV.",
   "takenFrom": "the changelog of 11 Dec; MTPLX has a client-set budget [S]; tqLLM a server default and a message inserted at the close [D]",
   "conflictsWith": "answer quality on problems that need the thinking: not measured"
  },
  {
   "id": "loop-detection",
   "short": "Detect repeated replies outside the engine",
   "from": "12 Dec 2026",
   "innovations": [],
   "engines": [
    "aldrise",
    "qwen4fast"
   ],
   "evidenceBasis": "context",
   "qualityEvidence": [
    "aldrise-spark-s1"
   ],
   "takenFrom": "the benchmark harness's rule of 8 identical tool calls; Aldrise's in-reply loop guard shows what an engine can see",
   "conflictsWith": "none in the design; it moves work to the client",
   "decision": "Detecting that an agent is repeating itself across replies belongs in the client or the harness, not the engine. The engine sees one request at a time, and it cannot cure such a loop by resampling. Not yet a numbered decision.",
   "evidence": "One request from inside a loop gave the identical reply 20 times of 20, and still 10 of 10 at temperature 1.5 and with a new seed each time; the same request on a second engine with different weights gave one reply 30 of 30 [M 11 to 12 Dec, DGX Spark and RTX 5090 laptop, Appendix A.13]. An engine guard that looks inside one reply [S] did not see it; the harness's rule across replies did and stopped the story.",
   "openQuestion": "What should the client do once it detects one: change the history it sends, raise the effort, or stop? Not tested."
  }
 ],
 "tensions": [
  {
   "a": "D1",
   "b": "D10",
   "why": "FP4 reading needs NVFP4 weights; D1 makes public GGUF the default."
  },
  {
   "a": "D2",
   "b": "D12",
   "why": "Exact resume needs checkpoints aligned to prefill chunks."
  },
  {
   "a": "D3",
   "b": "D8",
   "why": "A big chunk freezes other callers."
  },
  {
   "a": "D5",
   "b": "D8",
   "why": "Verification rows are also caller rows: drafts and callers compete for them. Whether this is a real conflict is open."
  },
  {
   "a": "D3",
   "b": "D9",
   "why": "Splitting or yielding for responsive writers works against large chunks."
  },
  {
   "a": "D4",
   "b": "D16",
   "why": "Chunked GDN must be shown bit-identical to the serial form to sit in tier 0."
  },
  {
   "a": "D6",
   "b": "D16",
   "why": "Timing-driven drafting makes output depend on timing."
  },
  {
   "a": "D10",
   "b": "D16",
   "why": "4-bit activations change results, so the tier can never be the default."
  }
 ],
 "conflicts": [
  {
   "conflict": "Rows for drafts or for callers",
   "sides": "qwen4_fast spends up to 128 rows on one conversation [S]; llama.cpp gives rows to callers. Whether this is a real conflict is open",
   "rule": "one caller: all rows draft. More callers: each caller's share of the window follows its measured acceptance, so a caller who is copying gets depth and the others get little",
   "decisions": [
    "D5",
    "D8"
   ]
  },
  {
   "conflict": "Big chunks or responsive writers",
   "sides": "2,048 to 8,192 for reading speed; sub-chunk yields for latency",
   "rule": "chunk from free memory when alone; capped and split when any caller is writing",
   "decisions": [
    "D3",
    "D8",
    "D9"
   ]
  },
  {
   "conflict": "Window or fidelity",
   "sides": "4-bit KV for 1M on 24 GB; 16-bit for exactness",
   "rule": "precision per conversation, chosen from the window asked for; reported in the response",
   "decisions": [
    "D7"
   ]
  },
  {
   "conflict": "Speed or exactness",
   "sides": "FP4 activations, expert caps, chunked GDN",
   "rule": "tier 0 by default; every departure is named",
   "decisions": [
    "D10",
    "D4",
    "D16"
   ]
  },
  {
   "conflict": "Reuse or memory",
   "sides": "checkpoints and parked KV cost RAM and disk",
   "rule": "a cache valued by reading time saved per byte (Magnitude's prefix cache does this [S]) with hard caps",
   "decisions": [
    "D12",
    "D13"
   ]
  }
 ],
 "experiments": [
  {
   "id": "X1",
   "short": "Quality by weight file and KV precision",
   "experiment": "Quality by weight file and KV precision: run the agent benchmark on one engine (llama.cpp or Strata) with UD-IQ4_XS at 16-bit, 8-bit and 4-bit KV",
   "settles": "whether low-precision KV and low-bit files are usable for agent work. Every speed claim in this report waits on it",
   "dependsOn": "nothing",
   "deps": [],
   "decisions": [
    "D7",
    "D10"
   ],
   "state": "not started"
  },
  {
   "id": "X2",
   "short": "Attribute qwen4_fast's reading lead",
   "experiment": "Attribute qwen4_fast's reading lead: in its source, vary chunk size (512, 1,024, 2,048), swap decode-once for in-kernel decode, and switch the chunked GDN form off, one at a time, same file and card",
   "settles": "which part of D2 to D4 carries the 1.6 to 1.8 times",
   "dependsOn": "nothing (we already build it from source)",
   "deps": [],
   "decisions": [
    "D2"
   ],
   "state": "not started"
  },
  {
   "id": "X3",
   "short": "Output neutrality of chunk and GDN form",
   "experiment": "Output neutrality of chunk size and GDN form: temperature 0, compare token streams across chunk sizes and across serial and chunked GDN, on qwen4_fast and Strata",
   "settles": "whether D3 and D4 can sit in tier 0",
   "dependsOn": "X2's builds",
   "deps": [
    "X2"
   ],
   "decisions": [
    "D3",
    "D4"
   ],
   "state": "not started"
  },
  {
   "id": "X4",
   "short": "Prefix cache under agent traffic",
   "experiment": "Prefix cache under agent traffic: replay a recorded agent session (edits in the middle, compaction, tool results) against llama.cpp, Strata, Aldrise and patched qwen4_fast; record hits, next-turn time and memory",
   "settles": "checkpoint spacing and the index for D12; what a mid-conversation edit costs",
   "dependsOn": "nothing",
   "deps": [],
   "decisions": [
    "D12"
   ],
   "state": "not started"
  },
  {
   "id": "X5",
   "short": "Verify exactness claims",
   "experiment": "Verify exactness claims: for each engine that claims it, drafter on against drafter off at temperature 0, and a distribution test under sampling with fixed seeds",
   "settles": "which engines' speculation belongs in tier 0",
   "dependsOn": "nothing",
   "deps": [],
   "decisions": [
    "D5"
   ],
   "state": "not started"
  },
  {
   "id": "X6",
   "short": "Online policy against fixed settings",
   "experiment": "Online policy against fixed settings: Strata with its cost policy on and with fixed tables, on agent work and on text that repeats its input",
   "settles": "D6, D14; also fills the \"repeats its input\" use case",
   "dependsOn": "X5 for the engines used",
   "deps": [
    "X5"
   ],
   "decisions": [
    "D6",
    "D14"
   ],
   "state": "not started"
  },
  {
   "id": "X7",
   "short": "Multi-caller as the makers intend",
   "experiment": "Multi-caller behaviour as intended by the makers: Strata's 64-row build and pull request 9141; Perence at 1 to 32 callers on the Spark; Aldrise again at long fills; `strata-q4-lite` with its batch settings read first",
   "settles": "D8, D13; whether our falling totals were settings or engines",
   "dependsOn": "reading each engine's batch settings in full first",
   "deps": [],
   "decisions": [
    "D8",
    "D13"
   ],
   "state": "partly done 11 Dec: Perence at 1 to 32 callers on the Spark (A.9), and Strata's 64-row build and pull request 9141 at 1 to 8 callers on an RTX 3090 with the drafter off (A.10). Still to do: the request with the drafter on and beyond 8 callers, Aldrise at long fills, `strata-q4-lite`"
  },
  {
   "id": "X8",
   "short": "Reader and writers together",
   "experiment": "Reader and writers together: 3 streams writing while a 16K prompt is admitted, on 24 GB cards, with and without the GPU split",
   "settles": "D9",
   "dependsOn": "X7",
   "deps": [
    "X7"
   ],
   "decisions": [
    "D9"
   ],
   "state": "not started"
  },
  {
   "id": "X9",
   "short": "Ranked experts on a small card",
   "experiment": "Ranked experts on a small card: cap a 24 GB card's memory with each engine's reserve option (12 and 16 GB), run qwen4_fast, Strata, Magnitude and Maya",
   "settles": "D11. A capped card is not a small card: say so in the result",
   "dependsOn": "nothing; a real 12 GB card would be better",
   "deps": [],
   "decisions": [
    "D11"
   ],
   "state": "not started"
  },
  {
   "id": "X10",
   "short": "Metal GDN and prefill",
   "experiment": "Metal GDN and prefill: sushi against TensorFold on the same MLX 4-bit file where both load it; then a decode-once prefill and chunk-64 GDN in qwen4_fast's Metal build",
   "settles": "D17",
   "dependsOn": "X2's findings",
   "deps": [
    "X2"
   ],
   "decisions": [
    "D17"
   ],
   "state": "not started"
  },
  {
   "id": "X12",
   "short": "Where accepted tokens come from",
   "experiment": "Where accepted tokens come from: on an agent-work run with qwen4_fast, count the share of emitted tokens accepted via lookup, via the DFlash2 drafter, and via neither; repeat with the verify window capped at 8, 16 and 32",
   "settles": "why qwen4_fast is fast, and how much of a shared window a copying caller needs (D5, D8)",
   "dependsOn": "nothing (the engine logs acceptance; the counters may need adding)",
   "deps": [],
   "decisions": [
    "D5",
    "D8"
   ],
   "state": "not started"
  },
  {
   "id": "X11",
   "short": "A first graft, smallest form",
   "experiment": "A first graft, smallest form: qwen4_fast (D2, D4, D5) with the prefix-cache patch of pull request #8 (D12) plus a session notion in its protocol and a second conversation slot",
   "settles": "whether single-stream speed survives the first step toward D8",
   "dependsOn": "X2, X3, X4, X12",
   "deps": [
    "X2",
    "X3",
    "X4",
    "X12"
   ],
   "decisions": [
    "D2",
    "D4",
    "D5",
    "D12",
    "D8"
   ],
   "state": "not started"
  },
  {
   "id": "T",
   "short": "Thinking reruns",
   "experiment": "Thinking reruns: the same stories with the sampler pinned, with finer weights and KV, and with a thinking-capped model",
   "settles": "what makes the model think 2 to 4 times more under one engine than another, and whether a server-side budget fixes story 2",
   "dependsOn": "nothing",
   "deps": [],
   "decisions": [
    "thinking-budget"
   ],
   "state": "partly done 11 Dec: the budget replay and a three-run, two-story dbench check (A.11, section 6A); a full five-run series is running. The sampler and weights reruns are not started **12 Dec:** series in progress, 3 of 5 complete: run 1 new work 66 of 71, cumulative 70 of 75; run 2 new work 66 of 71, cumulative 72 of 75; run 3 new work 63 of 71, cumulative 71 of 75. Run 4 has started; run 5 is queued.",
   "from": "11 Dec 2026 changelog"
  }
 ]
};

  IEC.data.tables["fine-tune-day-one"] = {
 "id": "fine-tune-day-one",
 "title": "A fine-tune appeared on 11 Dec 2026: which engines could run it, by what route, and whether the speed-up carried over",
 "columns": [
  "Engine",
  "Grade (section 7.1, D1)",
  "Route for the fine-tune",
  "Run here?",
  "Did the engine's speed-up carry over?"
 ],
 "engineCol": 0,
 "rows": [
  {
   "cells": [
    "llama.cpp b12973",
    "1: reads standard files",
    "the GGUF its makers published, as it is",
    "yes, RTX 3090: loaded and passed to a 131,072 window with 1 to 8 callers; 262,144 did not start with 16-bit KV [M 12 Dec]",
    "yes: the fine-tune keeps the base model's MTP head, and with it llama.cpp wrote 144 to 155 tok/s against 114 to 117 without, at 8K to 29K fills [M 12 Dec]"
   ],
   "engines": [
    "llamacpp"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "qwen4_fast main `a44fa90` (10 Dec) + prefix-cache and thinking-budget patches",
    "1: reads standard files (repacked without loss as it loads)",
    "the same GGUF. Its tensors are listed in another order than the base file's; the packer took it",
    "yes, RTX 3090: every KV precision loaded; with 4-bit KV it passed to a 1,048,576 window at a 1,024K fill (reading 2,425 tok/s, writing 201, next turn 2.4 s) [M 12 Dec]",
    {
     "t": "yes on speed: 272 to 322 tok/s with its block drafter, which was trained on the base model, against 166 to 176 without it (8K to 127K fills, 16-bit KV); the base model wrote 285 to 297 on this card with the same patch [M 10 and 12 Dec]. **Yes on acceptance too**: the engine's own per-request figure (tokens per verification step, DFlash2 plus prompt-lookup copying) on the fine-tune against the base was code 4.83 against 5.01, prose 2.52 against 2.52, an 8K fill 2.91 against 2.78 and a 29K fill 2.63 against 2.85, with the fills' three-request ranges overlapping (base 2.62 to 2.98, fine-tune 2.53 to 2.96); writing 535 against 553 tok/s on code and 286 to 316 against 286 to 312 on the rest [M 12 Dec, RTX 3090 class, int8 KV, 32K window, one caller, thinking off, greedy, medians of 3 requests, same engine build and prompts for both]"
    }
   ],
   "engines": [
    "qwen4fast"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "tqLLM 3.1.0",
    "1: reads standard files",
    "the same GGUF [I: it read the base model's file of the same layout as it is; the fine-tune's file has the same tensors and encodings]",
    {
     "t": "not run",
     "st": "not-measured"
    },
    {
     "t": "not run",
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
    "Splash 1.8.0",
    "1: reads standard files (GGUF and MLX)",
    "the GGUF, or an MLX conversion [I: from its stated formats; D README]",
    {
     "t": "not run",
     "st": "not-measured"
    },
    {
     "t": "not run",
     "st": "not-measured"
    }
   ],
   "engines": [
    "splash"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "The MLX engines (oMLX, TensorFold)",
    "1: read MLX checkpoints",
    "MLX conversions were published the same day, by the fine-tune's makers (4, 6 and 8-bit) and by the community (with the MTP head kept) [M 12 Dec, model host listing]",
    {
     "t": "not run",
     "st": "not-measured"
    },
    {
     "t": "not run",
     "st": "not-measured"
    }
   ],
   "engines": [
    "omlx",
    "tensorfold"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Basalt",
    {
     "t": "its own pack; here one was published by the fine-tune's makers",
     "marks": [
      {
       "st": "pending",
       "what": "whether a user can build a Basalt pack",
       "basis": "Not read for this question."
      }
     ]
    },
    "a Basalt pack on the fine-tune's own pages, dated 11 Dec [M 12 Dec, model host listing]. Who can build such a pack was not read",
    {
     "t": "not run",
     "st": "not-measured"
    },
    {
     "t": "not run",
     "st": "not-measured"
    }
   ],
   "engines": [
    "basalt"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Magnitude 0.3.22",
    "1 for GGUF input: it reads a standard GGUF in place, as well as its own NVFP4 pack",
    "the fine-tune's IQ4_XS GGUF, as it is: Magnitude accepted the file and its drafter setting `auto` chose its own DFlash2 drafter, trained on the base model, over the file's built-in MTP head [M 12 Dec]. The same route ran the base model's Unsloth UD-IQ4_XS at its pack's speed (A.17)",
    {
     "t": "accepted, not yet measured: its sweep on an RTX 3090 is queued behind the base model's GGUF sweep",
     "st": "not-measured"
    },
    {
     "t": "sweep in progress. Its drafter is the base model's, so this asks whether a base-model drafter carries over, as qwen4_fast's did",
     "st": "not-measured"
    }
   ],
   "engines": [
    "magnitude"
   ]
  },
  {
   "cells": [
    "MTPLX 3.0.1",
    "2: private pack, user-run converter",
    "no pack existed. We built one from the original checkpoint with its converter and its named recipe for this model family (\"Optimized Quality\": 8-bit body, 4-bit n-gram table, 8-bit MTP head). The converter trains nothing. Output 8.578 bits a weight, 49 GiB; resident memory peaked at 20.4 GB where its own estimate was 143 GB (source size times 1.35) [M 12 Dec, M5 Max]",
    "yes, M5 Max: built, verified by the converter, served; a 1,048,576 window passed to a 565K fill [M 12 Dec]",
    "yes. The converter's own check: 164.6 tok/s at MTP depth 2 against 78.2 without drafting, 71.9 % of drafts accepted. On six prompts: 169.6 tok/s with the block drafter at 48.2 % accepted, against 165.8 at 48.9 % for the makers' pack of the base model on the same server; MTP only, 149.6 at 74.4 % against 142.3 at 63.1 %. One sample a cell: small differences mean nothing [M 12 Dec]. On the grid the two packs are level: 105 to 136 against 110 to 136 tok/s at 8K to 127K fills [M 12 Dec]"
   ],
   "engines": [
    "mtplx"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Aldrise 5.9.2",
    "3: private pack, makers only",
    {
     "t": "none: no pack of the fine-tune was found, and no converter was found in what we read of its repository",
     "st": "not-found",
     "note": "Searched: the model host's listing for the fine-tune's name on 12 Dec (first 60 results) and the README, serve script and Dockerfile of the engine at `42ec68e`. A converter may exist elsewhere."
    },
    {
     "t": "no",
     "st": "na",
     "note": "There is no file of the fine-tune this engine can read."
    },
    {
     "t": "",
     "st": "na",
     "note": "Nothing to run."
    }
   ],
   "engines": [
    "aldrise"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  },
  {
   "cells": [
    "Other engines with their own packs (sushi, Strata's pack engine, Perence)",
    {
     "t": "whether a user can build their packs was not read for this question",
     "st": "pending"
    },
    {
     "t": "no pack of the fine-tune looked for beyond the listing above",
     "st": "pending"
    },
    {
     "t": "not run",
     "st": "not-measured"
    },
    {
     "t": "not run",
     "st": "not-measured"
    }
   ],
   "engines": [
    "sushi",
    "strata",
    "perence"
   ],
   "folded": "results of 11 to 12 Dec 2026, folded in on 12 Dec"
  }
 ]
};
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
