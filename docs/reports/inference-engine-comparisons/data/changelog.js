/* data/changelog.js
   Part of the report's single source of truth. Tables and figures render from here.
   Edit by hand; then run: node export/check-data.mjs   (see README.md) */
(function (IEC) {
  IEC.data = IEC.data || {}; IEC.data.tables = IEC.data.tables || {};
  IEC.data.tables["changelog"] = {
 "id": "changelog",
 "title": "Changelog",
 "columns": [
  "Date",
  "What was added",
  "From"
 ],
 "meta": true,
 "rows": [
  {
   "cells": [
    "11 Dec 2026",
    "Version 1. Field table of 20 engines; comparisons of architecture, language, algorithms, goals and concurrency; near-duplicates; innovations; use cases by hardware class; the graft design with 17 decisions and 12 experiments; gaps; Appendix A",
    "Our measurement grid of 8 to 11 Dec (about 4,000 cells across 5 hardware classes); the prefix-cache trials of 10 and 11 Dec; two agent-work runs of 10 and 11 Dec; first runs of Aldrise and Magnitude and a first start of Perence on 11 Dec; a reading of qwen4_fast's decode path on 11 Dec; source reading of 18 repositories on 11 Dec at the commits in section 1; the text of Strata pull request 9141"
   ]
  },
  {
   "cells": [
    "11 Dec 2026",
    "**Thinking control is an engine feature, and it decides agent quality.** In agent work (pi, one caller, 131K window, thinking \"low\", reply limit 32,768 tokens) the same model thought 2 to 4 times more per story under qwen4_fast 0.3.1 (UD-IQ4_XS weights, int8 KV) than under MTPLX 3.0.0 (its Optimized Quality pack): story 2 total 526,600 characters of thinking against 143,200 and 189,900; longest single think 132,700 against 38,100 and 34,800 **[M 10-11 Dec, RTX 4090 and M5 Max, one run and two runs]**. Under qwen4_fast the planning reply of one story took about 20,000 tokens when it finished (2 runs) and was cut off at the 32,768 limit when it did not (3 replies in 2 runs); a cut-off reply's thinking is not carried into the next request (next prompt 30,684 tokens against 29,021), so the model starts the same plan again **[M]**. In qwen4_fast the effort level is a chat-template argument only, there is no thinking-token budget, and the default sampler when the client sends none is temperature 1.0 in thinking, 0.7 otherwise, top_p 0.95, top_k 20 **[S `tools/serve.py` 796-812, 829-866, 2443-2445; fork commit 9f4f8e7, same in the 0.3.1 image]**. MTPLX accepts a client thinking budget under four spellings but applies none when the client sends none **[S `mtplx/server/openai.py` `_client_thinking_budget`, 3.0.0]**. Cause of the difference not isolated: weights, KV precision, sampler and history rendering all differ **[I]**. Graft consequence: a server-side thinking budget that closes the thinking block and continues to the answer belongs in the design; experiments planned: story reruns with the sampler pinned, with finer weights and KV, and with a thinking-capped model",
    "dbench records of two engines; source reading"
   ]
  },
  {
   "cells": [
    "11 Dec 2026",
    "**Apple silicon has a dedicated matrix-multiply unit from the M5 on, and only one route to it from hand-written kernels.** M5, M5 Pro and M5 Max GPUs carry a \"Neural Accelerator\" in each GPU core **[D Apple newsroom, 15 Oct 2025 and Mar 2026]**. A custom Metal shader reaches it only through Metal 4 TensorOps (`matmul2d` in Metal Performance Primitives, with cooperative tensors); `simdgroup_matrix` (8x8; half, float, bfloat; no integer types) and ordinary arithmetic do not use it: Apple's demo shows the simdgroup version at 0 % accelerator use and TensorOps \"over four times faster\", and tells authors of simdgroup kernels to move **[D Apple tech talk 111432; MSL specification 4.1 section 2.4 and table 7.3]**. `matmul2d` takes char, half and float (Metal 4), bfloat (26.1), uchar (26.4), and 4-bit, FP8 and 2-bit with scale planes (macOS 27) **[D MSL 4.1 table 7.3; WWDC 2026 session 330]**. MLX uses it: its Metal matmul dispatches to `steel_gemm_*_nax` kernels calling `matmul2d` when the GPU is M5-generation and macOS is 26.2 or newer, and to a simdgroup path otherwise **[S MLX `backend/metal/matmul.cpp`, `kernels/steel/gemm/nax.h`, `mma.h`; added Nov 2025]**. The Neural Engine is reached through Core ML only, and CPU SME through direct instructions or Accelerate; neither from shader code **[D Core ML `MLComputeUnits`; I for exclusivity]**. qwen4_fast's Metal engine uses simdgroup multiply-accumulate only **[S `csrc/metal/kernels_iq.metal`, a44fa90]**. That the accelerator explains part of the 800 against 3,000 tokens/s reading gap on an M5 Max is inferred, not measured **[I]**; which of the faster Mac engines use TensorOps has not been read. Graft consequence for D17: on Apple silicon, decode once per chunk into a dense half-precision matrix and multiply with `matmul2d`, with a simdgroup fallback before M5; results then follow the accelerator's accumulation order (deterministic, not bit-identical to the simdgroup path)",
    "Apple documentation and MLX source, read 11 Dec 2026"
   ]
  },
  {
   "cells": [
    "11 Dec 2026",
    "**MTPLX reads prompts on the M5's matrix-multiply unit, with its own kernels.** The \"not found\" for MTPLX's prefill weights is replaced: 14 of its kernel files call Apple's `matmul2d` (hyper-connection, attention, MoE, 8-bit matmul, a chunked GDN form), with fallbacks for M1 to M4; quantised weights are dequantised in registers inside the accelerator kernel and never written out as a dense matrix **[S MTPLX 3.0.0 `mtplx/kernels/hc_prefill_nax.py:14-27` and file names; one file read]**. Separately, decoding weights once per chunk in qwen4_fast's Metal build, keeping its simdgroup multiply, is bit-identical in a synthetic self-check and makes its dense kernels only 1.12 to 1.26 times faster at 128-token chunks on an M2 (decode is about 30 % of the kernel, the multiply about 70 %) **[M 11 Dec, M2 16 GB, synthetic matrices, no model]**. Consequence for D17: on Apple silicon the multiply unit matters more than the decode count; decode-once is a prerequisite or, as MTPLX shows, can be skipped by dequantising in registers",
    "MTPLX installed package; an unpublished change to qwen4_fast's Metal engine"
   ]
  },
  {
   "cells": [
    "11 Dec 2026",
    "**The report became this page.** The Markdown file is kept as the snapshot of 11 Dec. Facts moved into data files; lineage, coverage, graft and quality figures and 25 idea cards with our novelty assessments were added; every unknown was reclassified as not present, not found or pending analysis; the three changelog entries above were folded into the tables (thinking control, Apple silicon, Appendix A.7 and A.8, decision D17, gaps)",
    "The snapshot; no new reading or measurement"
   ]
  },
  {
   "cells": [
    "11 Dec 2026",
    "**Quality section added, then corrected the same day.** Section 6A gives the first dbench series (patched qwen4_fast on an RTX 4090; MTPLX on an M5 Max) and the first gap now reads \"quality measured for two engines so far\". The first version of the section used new-work figures (which sum to 71) against the cumulative total of 75. It now shows both measures from each run's own summary, with cumulative as the headline, and repairs and regressions: 69 and 64 of 75 for the two finished qwen4_fast runs; 47 and 48 against 49 of 51 after story 8 [M 10-11 Dec]",
    "dbench run summaries"
   ]
  },
  {
   "cells": [
    "11 Dec 2026",
    "**Perence measured on the grid.** DGX Spark, 64 slots sharing one KV pool, 8K to 127K fills, 1 to 32 callers, answers checked: one caller 60 to 83 tok/s; per-caller writing falls steeply with callers and fill; the answer check failed in 5 cells, all at 16 or 32 callers, and the wrong replies have not been read [M 11 Dec]. The morning's 613 tok/s at 32 callers holds for short prompts only. Added as Appendix A.9 and folded into the field table, sections 3.3 to 3.5, the use cases, the paged-pool and GPU-split cards, decision D8 and experiment X7",
    "Our grid on one DGX Spark; the engine's log"
   ]
  },
  {
   "cells": [
    "11 Dec 2026",
    "**Strata pull request 9141 run on an RTX 3090**, drafter off, 1 to 8 callers, against the release and main with the 64-row option: 3 to 10 % more writing and about 6 % more reading with its exact switches; equal to main with no switches; 8 callers still total less than 4 at 33K fills [M 11 Dec]. Its 2,309 tok/s at 32 callers stays its makers' claim [D]. Why Strata would not start on the RTX 5090 laptop is found for the request's engine: an NVIDIA driver older than 580.65 [M]. Added as Appendix A.10; decisions D8, D9 and D16 and four idea cards say what is now measured and what is still claimed",
    "Four series on one RTX 3090; one start attempt on the RTX 5090 laptop"
   ]
  },
  {
   "cells": [
    "11 Dec 2026",
    "**The thinking budget is built and measured.** A fourth patch of ours to qwen4_fast (section 1): with budgets of 4,000 to 16,000, 28 of 28 forced closes continued to a tool call; on dbench stories 1 and 2 the cumulative score was 19, 18 and 20 of 20 with a budget of 12,000 against 6, 6 and 0 without [M 11 Dec, RTX 4090]. A full five-run series has started. With both patches the engine reads and writes as the release does and its next turn on a full window is 0.26 s against 11.1 s [M 11 Dec, RTX 4090, Appendix A.12]. Further checks of the KV follow-up: byte-identical with int4 and bf16 KV and a 282.9K conversation; one unexplained divergence in 64 in non-speculative mode [M 11 Dec, RTX 3090, Appendix A.6]",
    "Replay of failing requests; three two-story dbench runs; one sweep; the follow-up's trials"
   ]
  },
  {
   "cells": [
    "11 Dec 2026",
    "**Magnitude's first start described; qwen4_fast's Metal reading work noted.** On the DGX Spark Magnitude kept everything resident, so its tiers were not exercised; it tunes kernels against a time box at start, and thinking defaults to high [M 11 Dec, observed]. A sweep on a 24 GB card is being prepared. Reading work on qwen4_fast's Metal build now targets Apple's `matmul2d` on the M5 family: in progress, nothing measured",
    "One request each on a DGX Spark; work in progress"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**qwen4_fast on Apple Silicon: a prefix cache measured.** Our change to its Metal engine (a branch on upstream main, not merged): the next turn of a 47K-token conversation starts in 0.37 to 0.46 s instead of 57 to 58 s, replies byte-identical with the cache off, on, and with an 8 GiB budget for alternating conversations (7 requests); a first read costs nothing measurable (654 to 674 tokens/s off, 657 to 664 on, five alternating reads of 46,990 tokens; the cache's own calls 4.8 ms). A checkpoint must not depend on the length of the prompt that left it: the drafter's sliding window is filled from one window below the checkpoint, and then the drafter's state after a resume equalled a cold read's in 24 of 24 requests, a shorter prompt included. The same rule was needed in the CUDA engine. Not tested: other Macs, int8 and int4 KV on a real model.",
    "Measured by us on an M5 Max, 128 GB, BF16 KV, 65,536 window, temperature 0, 12 Dec 2026"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**This model amplifies last-bit differences, so \"bit-identical\" and \"as good\" are separate questions.** qwen4_fast's Metal reading path through Apple's matmul2d (ours, opt-in, 1,945 against 723 to 729 tokens/s at 47K) against the released exact path: on the makers' own KLD corpus, with the exact path as reference, mean KLD 0.014, top-1 95.8 %, perplexity 5.681 against 5.699 (the makers publish 0.143 and 86.6 % for these weights against BF16); on 52 harder prompts of 251 to 46,999 tokens, top-1 88 %, the same first reply token in 36 of 52 and the same 64 tokens in 3 of 52. Two builds of the fast path that differ only in rounding differ from each other by as much (mean KLD 0.43 against 0.44) and their perplexities fall either side of the exact path's (75.4 and 72.9 against 73.8). A substitute for the makers' gates, which could not be run: no BF16 reference and no HumanEval or GSM8K data on the machine. Not folded into the tables yet.",
    "Measured by us on an M5 Max, 128 GB, 12 Dec 2026; the makers' figures are theirs (benchmarks/quality/kld_vs_bf16.json)"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**An agent's loop of repeated tool calls under Aldrise is not kept alive by its cut-off thinking.** Aldrise's guard ends repetitive thinking by writing the end-of-thinking token wherever the model is, and signals nothing to its server [S `src/q4_engine.cu:8030-8084, 8799-8829`, `server/server_ipc.py:1120-1131, 1387-1415` at 42ec68e], so the thinking a client stores can stop mid-sentence. In two stories of one agent run no reply's thinking ended unfinished before the guard's first cut (0 of 184 replies with thinking); after it the model ended its own thinking that way in 749 of the 896 replies the guard did not cut, and both stories ended in a loop [M 12 Dec, DGX Spark, 3.25 bpw, pi, effort low]. That ordering suggested a cause; the test did not bear it out as what sustains the loop: one request from inside the loop (98 earlier turns, 95 with unfinished thinking, 86,891 prompt tokens), replayed 20 times, gave one reply 20 times; so did the same request with every earlier turn's thinking cut back to its last complete sentence plus a fixed closing note (the model then wrote the note itself, 20 of 20), with no note (the same tool call 20 of 20, 3 distinct replies), and with all earlier thinking removed (the same tool call 20 of 20) [M 12 Dec]. The same request had already given one reply 30 of 30 on a second engine with a 4-bit file [M 12 Dec, RTX 5090 laptop]. So the visible history of text and tool calls is enough to hold the loop on this model. **Not tested:** whether trimming from a run's first reply keeps it out of the loop. A switch for that trim exists in our launcher for this engine, off by default. Aside: the turn after a reply read again 504 tokens of about 87,400 (512 with the trim): Aldrise reused its copy of the request, not of its own reply [M 12 Dec, one request, 3 repeats].",
    "Records of one dbench run; replay of one captured request on a DGX Spark, 12 Dec 2026; source reading at the commit in section 1"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**MTPLX's SSD session cache costs disk in agent work and was turned off for the benchmark.** MTPLX 3 saves every conversation's state to disk by default so it can be resumed after a restart. A benchmark starts each story on a fresh server and never resumes, so the cache was only written: its folder held 97.8 GiB in 551,754 files after two full runs and a partial one, not attributed run by run [M 12 Dec, M5 Max, 3.0.0]. Runs 1 and 2 of the MTPLX series had it on; runs from 3 on have it off. With it off the server reports the cache disabled, a 5,664-token two-turn conversation wrote nothing to the folder, and the second turn still reused all but 22 of its 5,737 prompt tokens from memory, so the in-memory session bank is a separate thing [M 12 Dec]. Whether the cache changes output was not tested; the makers say a restored turn decodes as a fresh one [D]. **How MTPLX resolves a reasoning effort** is no longer pending in the thinking-control table: the server flag sets it for requests that name none, a request's own level overrides it, and `xhigh` resolves to `xhigh` for this model and for a Swift pack built with MTPLX's converter [M 12 Dec]. No graft decision changes: a persistent session cache is a product feature (resuming a chat), not a speed or quality idea, and should be off by default for agent work",
    "One watched start each of MTPLX 3.0.0 and 3.0.1 through their benchmark combinations on 12 Dec; MTPLX's `serve --help`, `/health` and request log; the series' run records"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**Under Aldrise, a loop of repeated tool calls starts without cut-off thinking too.** The test left open on this date: one agent run of the same two stories with our launcher's trim on from the first reply and no closing note (a partial rerun on the earlier run's code as it was before them, so diagnostic). The client never held an unfinished ending (93 replies trimmed; the guard cut 102), and the model stopped ending its own thinking that way: 2 of the 97 replies after a story's first cut that the guard did not cut, against 749 of 896 before, so those endings were imitation of the history. The first story, which had ended in a loop in two earlier runs, was completed (new work 5/7, cumulative 25/27; 0/7 and 0/27 before). The second looped all the same: after a cluster of guard cuts the model reproduced the previous reply's thinking as trimmed, to the letter, with the same text and tool call, 13 times, until the harness stopped the story at 8 identical calls (new work 4/4, cumulative 28/31, scored on uncommitted work). So the model copies its previous thinking whole however it ends; removing the stumps changes what is copied, not that it is copied. **One run:** it does not say whether the trim makes a loop less likely, and whether the guard's cuts themselves bring the loop on is not tested. The trim stays off by default.",
    "Measured by us: one dbench partial rerun on a DGX Spark, 3.25 bpw, pi, effort low, 12 Dec 2026; compared with the records of the run of the same day"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**Two engines added, two candidates read, and the day's results folded into the tables.** **tqLLM 3.1.0**: a full entry, measured on an RTX 3090 and a DGX Spark (field table, sections 3.1 to 3.5, Appendix A.1 and A.4): it reads the standard GGUF as it is; 175 to 210 tok/s in conversation on the RTX 3090 and 76 to 82 on the DGX Spark; its makers' short-prompt figures were not reached on either; with its drafter on, two callers total less than one (unexplained). **Splash 1.8.0**: an entry from its documents only, nothing run; whether its Neural Engine prefill applies to this model is pending analysis. **vLLM** is now two rows, both read and not run: stock with the model makers' 56 GiB FP8 file, and a patched recipe with a re-encoded 4-bit file for one 24 GB card. **Magnitude 0.3.22** swept on an RTX 3090 and a DGX Spark; its 142 tok/s on the DGX Spark, one short code prompt, is struck wherever it stood beside in-conversation figures (it writes 61 to 72 there). **Aldrise**: two dbench runs (63 of 75; the second stopped by us) and the loop study as one table with what each test ruled out (Appendix A.13); cause of its higher loop rate not established; its maker says a fix is in progress [D]. **qwen4_fast and our patches**: the drafter-ring defect and its fix, 992 of 992 resumed requests identical over 192 fresh servers, the Metal prefix cache and the `matmul2d` reading path (Appendix A.6, A.14, section 1); three full dbench runs with the thinking budget (new work 66, 66 and 63 of 71; cumulative 70, 72 and 71 of 75, run by run; series in progress, 3 of 5 complete). **MTPLX**: two complete dbench runs, 71 of 75 each; 3.0.1; a first grid with one caller. **The graft**: decision D1 sharpened to \"the primary input is a standard file; a private pack is a cache the engine builds itself\", with three grades of engine and a new section 7.4 on running a fine-tune the day it appears; two rules added beside the thinking budget (close a cut-short thought deliberately; detect loops across replies outside the engine). **Lineage figure**: edge kind is drawn by line style and how much was taken by line weight, with a legend; tqLLM and Splash placed from their notices. A single-caller table for the DGX Spark states each engine's file and window. The three changelog rows of 12 Dec above that said \"not folded\" are now folded",
    "Our sweeps of 11 to 12 Dec on an RTX 3090, a DGX Spark and an M5 Max (some still in progress, marked where so); dbench run summaries; replay of one captured request; tqLLM at v3.1.0 and Splash at 1.8.0 (documents and notices); the vLLM recipe and one patched recipe; the model host's listing for the fine-tune"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**Splash measured, and the quality figures show every series.** **Splash 1.8.0**: a first start on an M5 Max, 128 GB, High Power mode, mlx-community 4-bit, with the previous release's draft (RadixArk DFlash2) because 1.8.0's own was not available; thinking off, one caller, 32K window, one sample each. Reading, writing and next turn at 8K 5,432 / 200 / 0.05 s, 16K 5,047 / 192 / 0.05 s, 29K 4,470 / 187 / 0.05 s; ready in 21 s; Metal 23.0 GB, peak 24.1; greedy short prompts 369 to 375 tok/s on code, 204 to 218 on prose; draft acceptance 0.336; the tool call correct. Neural Engine prefill not used for this model (its FFNs are not all dense), and greedy output not repeatable under the default `--verify-rows auto` (stated, and two identical requests differed from the first token). Set beside MTPLX 3.0.1 (same Mac, same day), oMLX and sushi with their differences (Appendix A.15, A.16); its pending marks on the Neural Engine, prefix reuse, expert placement, the PLE table, its largest window and what its goal gave up are settled in sections 3, 8 and A.5 [M 12 Dec]. **The thinking-budget series on qwen4_fast** is quoted run by run from each run's own summary: new work 66, 66 and 63 of 71, cumulative 70, 72 and 71 of 75; in progress, 3 of 5 complete (run 4 started). **Section 6A**: the story-by-story figure now has a panel for each of the four full-pack series, and the speed figure names the two series with no agent-work speed instead of leaving them out.",
    "Our first start of Splash 12 Dec on an M5 Max; the grids of MTPLX (12 Dec), oMLX (9 Dec) and sushi (10 Dec) on the same Mac; Splash 1.8.0 `docs/server.md` and `docs/internals.md`; the dbench run summaries of 11 to 12 Dec"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**Strata serves a third-party GGUF on its own `.strata` engine, and its MTP drafter there is a 375 MB `.strata` file, not 1.72 GB from Qwen's checkpoint.** Asked for its MTP drafter with the Unsloth UD-IQ4_XS file on an RTX 3090, Strata 0.2.29 made a 40-layer trunk view of the file (19 GB, nothing downloaded) and ran it on `strata-q4-lite` 0.1.77; with no `Qwen4-35B-A3B-MTP.strata` beside that view it ran with the drafter off and said so only in its run config (`--spec 2`, suffix lookup only) [M 12 Dec]. Its documents and its fetch tool describe another route for GGUF builds, 1.72 GB of the model's `mtp.*` tensors by range from Qwen's BF16 checkpoint [S v0.2.29 `terminal/tools/mtp_fetch.py`, `docs/QWEN4_35B.md` section 9]; that route was not taken. With the 375 MB file of Strata's own pack in place (the 4 Dec sidecar; 0.2.29 pins a later file of the same size and accepts either by size [S `strata_control/qwen4_family.py`]) it converted it to an 882 MiB runtime on the card and started with `--mtp` and `--spec 3`: one caller, 8K window, a 4K fill, reading 4,130, writing **237** against 176 without it, next turn 0.06 s; drafts accepted 310 of 490 in the 600-token reply (63 %) [M 12 Dec]. The same cell: qwen4_fast with its drafter 5,689 / 253 [M 10 Dec]. Its makers say MTP is used only while one slot is active [S `qwen4_family.py`]: 2, 4 and 8 callers are being measured to put that cost on record. Strata's earlier RTX 3090 \"no drafter\" rows had its suffix lookup drafting on; they are relabelled, not changed. Graft consequence, for decision D1: a private pack built from a standard file silently changes which drafter is available; an engine should say at start which drafter it runs and why, not only in a config file",
    "Our grid on an RTX 3090, 12 Dec 2026 (the engine's command line and its log read during the run); Strata v0.2.29 source"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**MTPLX: a pack's MTP depth ceiling is not the depth it is served at.** Two packs of one architecture declare `mtp_depth_max` 2 (built locally with Forge) and 3 (the makers' published pack), yet both were launched at depth 2 **[M 12 Dec, the engines' command lines]**: MTPLX 3.0.1 launches at a pack's `mtp_depth_default`, else a per-family default (2 for Qwen4 MoE), and an explicit `--depth` overrides both **[S MTPLX 3.0.1 `server/openai.py`, `commands/public.py`, `commands/forge.py`]**. Its comment cites a measured 22 % loss when a pack ran at its ceiling **[D source comment]**. Graft consequence: keep the speculative depth a measured, per-pack default with an explicit override, not the deepest head available",
    "source reading, MTPLX 3.0.1; the launch depths measured by us, M5 Max, 12 Dec 2026"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**Strata 0.2.29 with its MTP drafter on: the RTX 3090 grid complete.** Unsloth UD-IQ4_XS, int8 KV, its own 375 MB drafter file beside the model: 23 of 25 configurations passed; 1M with 4 callers and 512K with 8 did not load. One caller at an 8K fill writes 216 to 241 tok/s across windows of 8K to 1M against 171 to 186 with the drafter off (9 to 10 Dec), and the next turn takes 0.06 to 0.08 s against 0.25 to 0.47 s. With 2 or more callers its writing equals the drafter-off rows (32K window: 258 against 257 at 2 callers, 365 against 370 at 4), as its makers' rule that MTP runs only while one slot is active predicts [S `qwen4_family.py`]; its run config reads `drafting: off` in every configuration, one caller included, so it does not show this [M 12 Dec]. The like-for-like cell (32K window, 8K fill, one caller; read / write / next turn): qwen4_fast 5,396 / 291.1 / 0.29 s [M 10 Dec]; Strata drafter on 4,337 / 241.3 / 0.06 s [M 12 Dec]; drafter off 4,389 / 185.6 / 0.30 s [M 9 Dec]; tqLLM 4,454 / 173.3 / 0.21 s [M 11 Dec]. A.1's Strata row is completed and A.17 added. Graft consequence for D1: reading a standard file does not settle which drafter runs; with a third-party GGUF Strata serves through its `.strata` engine and needs its own drafter file, and runs drafter-off silently without it, so an engine should say at start which drafter it runs, and a benchmark should refuse a drafter it cannot see (our grid now does). The relabelling of the earlier drafter-off rows is in the row above of this date and is not repeated",
    "Our grid on an RTX 3090, 12 Dec 2026, and its check of Strata's run config and engine command line in each configuration; the drafter-off grid of 9 to 10 Dec"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**Magnitude 0.3.22 reads a third-party GGUF.** It accepted the Unsloth UD-IQ4_XS and the fine-tune's IQ4_XS and runs them in place; its drafter setting `auto` chose, for both, its own DFlash2 drafter, trained on the base model, over the files' built-in MTP heads. First cell on an RTX 3090 (32K window, 8K fill, one caller): reading 4,770, writing 153.5, next turn 0.07 s, 23,112 MiB on the card, against its own NVFP4 pack's 4,102 / 150.2 / 0.07 s, 23,164 MiB [M 11 Dec]. Placement as it states it: at 32K \"Fits in GPU\", yet 20.6 GB on the card and 11.7 GB in system memory; at 1M 12.3 GB on the card and 20 GB in system memory [M 12 Dec, its log]. Drafter acceptance: **not found**; 0.3.22 reports none in its logs, usage database, CLI or API documents (searched 12 Dec); only its evaluation harness counts it, in source. The rest of the UD-IQ4_XS sweep is in progress, and the fine-tune's sweep is queued behind it. Folded into A.1, A.17, the weights table and Magnitude's gaps",
    "Our grid on an RTX 3090, 12 Dec 2026 (first configuration); the engine's log; its NVFP4 pack's grid of 11 Dec"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**Section 7.4 and D1: Magnitude moves to grade 1 for GGUF input.** It had been listed among \"other engines with their own packs\", not looked at. It now has its own row in the fine-tune table: it reads the fine-tune's standard GGUF as it is (accepted 12 Dec, the day after the fine-tune appeared; its run there not yet measured), and its drafter for the fine-tune is the base model's DFlash2, so the run will test whether a base-model drafter carries over. D1's grade 1 list names it",
    "As the row above"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**Section 7.4: qwen4_fast's drafter acceptance on the fine-tune, measured.** The \"not measured\" mark on acceptance is replaced. Same engine build (the thinking-budget image with the prefix cache, without the drafter-ring fix), drafter on (DFlash2 trained on the base model plus prompt-lookup copying), int8 KV, 32K window, one caller, thinking off, greedy, three requests each of a short code prompt, a short prose prompt and the grid's 8K and 29K fills: median acceptance fine-tune against base 4.83 against 5.01 (code), 2.52 against 2.52 (prose), 2.91 against 2.78 (8K), 2.63 against 2.85 (29K); the fills' ranges overlap. The drafter's benefit carries over to this fine-tune; code is about 4 % lower. Greedy held: the short prompts gave identical acceptance on every repeat **[M 12 Dec, RTX 3090 class]**. One fine-tune, three requests a cell: no difference smaller than the spread is claimed",
    "Our run on an RTX 3090, 12 Dec 2026, the engine's per-request log lines"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**tqLLM 3.1.0 on an RTX 4090: first configuration of its grid (Appendix A.2).** The same 44-configuration grid as the RTX 3090, still running. One caller, 32,768 window, drafter on, thinking off: reading 6,798 tok/s at 8K, writing 230, next turn 0.16 s, against 4,454, 175 and 0.21 s on the RTX 3090; qwen4_fast with both patches on the same card, its own file, read 11,287 and wrote 345 at 8K. At a fill of about 29K reading fell to 1,935 (15.2 s), a third of the RTX 3090's at that fill; its own log says why: on this card it has 2,456 MB free against 2,947 MB for a full context, so a long prompt borrows expert banks (18 banks, 7.5 GB, at 34K) and refills them after (4.3 s). The grid's reading-collapse rule then ended the 131,072 window at 34K. The grid now records what the server sends when a reply carries no text, for the empty replies near a full 131,072 window seen on every earlier tqLLM card",
    "Our grid on an RTX 4090, 12 Dec 2026 (first configuration); qwen4_fast's grid of 11 Dec on the same card"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**tqLLM's empty replies near a full 131,072 window are a refusal, in its own words.** Run past the reading rule on an RTX 4090 (one caller, drafter on), the prompt of about 127K came back with no text and the message \"prompt leaves no room for generation in the configured context\". The 69K fill passed: reading 2,526 tok/s, writing 172, next turn 3.13 s. Why a 1-token reply has no room there is not in its log; a reserved reply length is a guess, not checked",
    "Our grid on an RTX 4090, 12 Dec 2026, the stream's error event and the engine's log"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**vLLM with the patched 24 GB recipe: first start on an RTX 3090, clean.** Our build of the recipe at `b76710d` (its 13 patches on the published vLLM image pinned by digest; vLLM 0.1.dev26393) with its makers' re-encoded GPTQ INT4 file (31.19 GiB), its settings as shipped except no server-wide reasoning effort: the model's own encoder refuses \"thinking off\" beside the shipped \"low\", which is how our grid asks every engine not to think [S the checkpoint's encoder]. Ready 3 min 43 s after the container started; a 504,721-token pool; the 491,520 limit accepted; 23.7 to 24.0 GB on the card, 20.7 GB pinned in system memory. **Answers right** before any speed was believed (three facts; every grid cell's answer check). A.17 cell (32K measuring window, 8K fill, one caller): reading 6,260, writing 215.9, next turn 0.17 s, the fastest reading of the seven setups [M 12 Dec]. Short prompts, greedy: code 392 to 413, prose 217 to 259 tok/s, against its makers' 370 to 378 and 225 to 235 on their card [M; D]. 1, 2, 4, 8 callers at an 8K fill: 216 / 396 / 638 / 789 in total. Its DFlash2 drafter had 47.4 % of drafted tokens accepted over the session, by vLLM's own counters [M]. Tool call worked although its new front end logs that the tool-choice option has no effect. Not measured: pictures, 16 callers, quality on dbench, windows past 32K (its grid is running). Folded into A.17, the field table, use cases, gaps and D8",
    "Our first start and grid cells on an RTX 3090, 12 Dec 2026; the engine's log and counters; the recipe's README at `b76710d`"
   ]
  },
  {
   "cells": [
    "12 Dec 2026",
    "**Section 7.4: qwen4_fast honours a request's reasoning effort, and what that means for a thinking budget.** With the owner's thinking-budget server, a request naming `reasoning_effort` xhigh is rendered at xhigh whatever the server's default: the prompt count the server logs equals the chat template rendered at xhigh, one token more than at high or low, for every request we could match (177 of 180) on the base model and the fine-tune. With no budget and the whole window as the reply limit, neither model's thinking came near any budget on short coding, maths and first agent turns (largest 3,176 tokens), so such prompts cannot size a budget; the replies a budget cuts are later agent turns.",
    "Our measurement on an RTX 5090 laptop, 12 Dec 2026: 180 seeded replies, two models, temperature 1.0; the server's log and its chat template"
   ]
  },
  {
   "cells": [
    "13 Dec 2026",
    "**qwen4_fast's build is reproducible to one file name, and the first dbench series can be rerun by others.** The build folder the five-run Vidi series on an RTX 4090 ran (release 0.3.1 with our prompt-cache and thinking-budget patches, before the later drafter-ring and budget edge-case fixes) is kept unchanged in the repository (`lib/runtime/qwen4_fast/as-tested/0.3.1-cache-think1/`). Built again from it with an empty build cache, its three nvcc-compiled engines differ from the originals by 1 or 2 bytes each, all inside nvcc's temporary file name in the symbol table (it holds the compiler's process id); with that name put back they are identical byte for byte [M]. What a later rebuild can still change: the server's Python packages and the CUDA base images are not pinned by version or digest. The series' records are published beside the combination. **Section 6A: the series is complete.** Runs 4 and 5 added from their own summaries (new work 64 and 63 of 71, cumulative 69 and 67 of 75; run 5 under the next harness release), with each run's score of record (71, 74, 72, 70, 68 of 75) and how often the budget ended thinking (46, 45, 81, 13, 10). No other table changes: the rebuild is about rebuilding, not about how the engine works",
    "Our rebuild on a build machine, 12 to 13 Dec 2026, compared with the series' image byte by byte"
   ]
  },
  {
   "cells": [
    "13 Dec 2026",
    "**qwen4_fast with the later fixes is built, and queued for its first agent series on an RTX 3090 class card.** A third image of release 0.3.1 was built from the repository's build folder as committed: the chunk-aligned prompt cache with the drafter-ring fix (a resumed read no longer leaves the drafter a ring a cold read would not) and the thinking budget with its edge-case fix (no forced close when it would leave the answer no token). The budget patch's own 32 tests passed in the build [M]; the image has **not yet run on a card**, so nothing about its speed or the ring fix's effect on drafter acceptance is measured. Its first use is a five-run agent series of the Swift fine-tune at reasoning effort xhigh (fixed in the launcher; the fine-tune's makers say xhigh is how it is meant to be used), with a thinking budget of 12,000 kept provisionally until a measurement of thinking length at xhigh on late agent turns reports. No table changes until it runs",
    "Our image build, 13 Dec 2026; the build log's test output"
   ]
  },
  {
   "cells": [
    "13 Dec 2026",
    "**qwengine builds for an RTX 3090 class card; it has not yet run on one.** Built from main `7c5b43aa` (it has no releases) with its makers' `ampere-sm86` preset on CUDA 13.0.1 and CMake 3.28 (its makers' own installer uses CUDA 13.4 and CMake 4.4, for sm_120a), in about three minutes of compile; the build fetches nothing but the source, its third-party code being vendored [M, the build log]. Its ten test programs were compiled and not run: they need a GPU. What its README adds to section 2 for older cards: the routed experts run as W4A16 (NVFP4 weights decoded in software on Ampere, which has no FP4 or FP8 conversion instructions; activations in BF16), and on a 24 GB card the model and its DFlash2 drafter take about 21.2 GiB, with the input embedding table moved to host RAM when headroom falls under 4 GiB [D README at `7c5b43aa`]. Its NVFP4 checkpoint with a drafter is a separate download of over 44 GiB, not taken",
    "Our image build, 13 Dec 2026; qwengine's README at `7c5b43aa`"
   ]
  },
  {
   "cells": [
    "13 Dec 2026",
    "**Section 7.4: what a thinking budget cuts at effort xhigh, on later agent turns.** 30 later turns of agent conversations, rebuilt exactly as the client sent them, two models, no budget: thinking ran to 80,856 tokens; a 12,000-token budget would cut 19 to 29 of 90 replies per model, the client's 32,768-token reply limit 8 to 12; the budget cutting fewer than 1 in 20 was about 57,500 (base model) and 36,500 (fine-tune). qwen4_fast rendered xhigh for all 180 prompts.",
    "Our measurement on an RTX 5090 laptop, 13 Dec 2026: 180 seeded replies, 262,144 window; the server's log and its chat template"
   ]
  },
  {
   "cells": [
    "13 Dec 2026",
    "**qwen4-metal4 added: one model's Metal 4 engine, derived from mometal; read, not yet run.** A C++20 / Objective-C++ / Metal engine for this model only (repository created 12 Dec, no releases; read at `76923b3`). MIT, with mometal's MIT notice kept; the repository host shows no licence because of that added line [S; I]. Its runtime, loader, radix KV cache, DFlash2 code and server are adapted from mometal; its own work is Metal 4 `matmul2d` prefill kernels with a Metal 3 fallback, 3-bit routed-expert kernels with a converter, a fused router top-K, a 2-branch tree verify for greedy requests, and a streak-adaptive draft length [D notices]. It answers one request at a time [S]. \"Lossless\" means exact-match acceptance when greedy and rejection sampling when sampled, not bit-identity with the plain path [S; D]. Its headline 257 tok/s is a pre-release stage over idle HTTP; the release itself measured 316.6 in its CLI and 127.2 over HTTP under a loaded GPU; all greedy, short prompts (Appendix A.18) [D]. A.19 sets out the cells it will be measured in beside MTPLX, oMLX, sushi and splash; its rows are pending. Holder added to the `matmul2d` and block-drafter-tree cards; lineage: a node, mometal as an outside node, three edges",
    "Its repository at `76923b3`, read 13 Dec 2026; the repository host API"
   ]
  },
  {
   "cells": [
    "13 Dec 2026",
    "**qwen4-metal4 measured on the M5 Max (A.19, its default line).** Its first build, without Apple's Metal offline toolchain, failed: the run-time compile of its Metal 4 shaders could not find the tensor-ops types, 4 of its 25 tests failed and the server exited at start [M 13 Dec]. With the toolchain its build precompiles them: 25 of 25 tests, ready in 7 s [M 13 Dec]. DFlash2 line, one caller, 131K window, fills 8.3K / 33.7K / 127K: reading 2,838 / 2,493 / 2,404 tok/s, writing 212 / 200 / 174 per caller, next turn 0.05 / 0.07 / 0.10 s [M 13 Dec, High Power, one sample each]. Beside the other Mac engines in the same cells: writing above MTPLX 3.0.1 (114 / 120 / 116) and level with splash at 8.3K (202), reading about half of every other row. Greedy replies repeat with the drafter, and differ from the plain line's, as its makers document [M 13 Dec]. A build-time dependency worth carrying into a grafted design: shaders that need a newer language than the runtime compiler provides must be compiled ahead of time, and the build must say when it could not",
    "Our measurement on an M5 Max, 13 Dec 2026: the grid's records and the build and test logs"
   ]
  },
  {
   "cells": [
    "13 Dec 2026",
    "**The qwen4_fast patches are named neutrally, and their upstream status is recorded.** \"Our patches\" becomes \"Patches to qwen4_fast\" (section 1), which alone says who wrote them; measured rows name the build as a release or commit plus patches (for example \"qwen4_fast v0.3.1 + prefix-cache and thinking-budget patches\", build `0.3.1-cache-think1` for the series `v2-q4f031think12k`). Upstream merged the thinking budget into main as pull request #14 and a revised prefix cache by another contributor, building on pull requests #6 and #8, as #22 (both 13 Dec); no release has either, the latest being v0.4.0 of 10 Dec. So \"no prefix cache upstream\" and \"none upstream\" (field table, section 3 prefix reuse) are struck and restated at release level (v0.4.0 and earlier: none), and the budget cells say it is on main. No result was relabelled as upstream main or a release: none was measured on either. The several-conversations follow-up and the Metal cache are not proposed upstream.",
    "The upstream repository's pull requests #8, #14 and #22 and its releases, read 13 Dec 2026; the as-tested build record"
   ]
  },
  {
   "cells": [
    "13 Dec 2026",
    "**qwen4-metal4's whole grid on the M5 Max: all three lines to a 1M window, nothing failed (A.19, A.20).** 108 cells, one caller, High Power, one sample each [M 13 Dec]. 4-bit with its DFlash2 drafter, 1M window, fills 8.3K / 138K / 1.02M: reading 2,426 / 2,396 / 1,766 tok/s, writing 196 / 194 / 177 per caller, next turn 0.05 / 0.08 / 0.21 s. Its plain line (no drafter) writes 170 / 162 / 134, so the drafter adds about 7 to 32 % depending on the fill; reading is the same. The Mixed-Q3 file (116 routed-expert projections at 3 bits, made on the node with its makers' converter, 12 % smaller) with the drafter: writing within -6 % to +15 % of the 4-bit line, reading 2 to 4 % lower at every fill; no speed gain is shown, and its quality was not measured. Beside the other Mac engines at the 1M window: MTPLX 3.0.1 (12 Dec, its 8-bit-body pack and drafter) reads 4,222 at 8.3K and 2,343 at 565K against qwen4-metal4's 2,426 and 2,053, writes 95 to 128 against 177 to 216, and failed at about 1.04M; oMLX 0.8.5 (9 Dec, the same 4-bit file, no drafter) reads 1,845 at 1.02M against 1,766 but writes 50 and took 552 s for the next turn against 0.21 s. splash has no row at these windows (its first start ran a 32K window). So qwen4-metal4 writes fastest of the engines in our M5 Max grids so far (splash is level at the two fills it reached, A.19), passes every fill to 1M with the next turn under a third of a second at all but one fill (oMLX also passes 1.02M, at 552 s; MTPLX fails there); it reads at about half the others' rate up to 138K, and that gap closes at long fills. Thermal state heavy in most cells of every row. Two anomalies kept as measured: single-sample writing outliers (273 at 16.7K), and three plain-line requests whose whole time was 2 to 4 times their streaming time (cause not looked at). No graft decision changes. It bears on D17 without settling it: an engine whose makers say its prefill is `matmul2d` kernels [D notices; kernels not read] reads the same 4-bit file at about half oMLX's rate up to 138K, so the multiply unit alone does not decide reading speed [I]; X10 stays open",
    "Our grid on an M5 Max, 13 Dec 2026: the grid's records of the three lines and the conversion log"
   ]
  },
  {
   "cells": [
    "13 Dec 2026",
    "**Strata's MTP drafter measured on the RTX 4090 (A.2).** The first valid drafter-on figures for Strata with the Unsloth file on that card: until now A.2 had only Strata without a drafter (9 Dec, 7 cells) and its own Balanced pack. One caller, 131,072 window: reading 1,834 / 2,612 / 2,401 tok/s at 8K / 34K / 127K, writing 291 / 258 / 232, next turn 0.08 / 0.11 s; 1M loads and fills to 1,024K (826 read, 129 write) [M 13 Dec]. Drafts were accepted 62 to 69 % with one caller in every configuration, from Strata's own engine log, and the grid's check saw `--mtp` on the engine before every measurement. A fresh state folder made Strata start drafter off once; the check refused it and nothing was recorded [M 13 Dec]. Against the RTX 3090 with the same image, file and drafter (12 Dec, A.17): writing is faster (312 against 241 at an 8K fill, 32,768 window), reading about half (2,236 against 4,337), as it was without the drafter on 9 Dec; the reading gap is not explained. With several callers the total peaked at 434 (4 callers, 32,768 window); two cells with 4 and 8 callers near a 128K fill stopped the engine, cause not established. The run was bounded in time: 256K with 8 callers and 512K and 1M with 2 to 8 callers were not run. On this card the patched qwen4_fast (int8, drafter on, 11 Dec) reads 11,369 / 11,832 / 11,558 and writes 344 / 321 / 297 in the same cells, next turn 0.11 / 0.27 s; tqLLM 3.1.0 (12 Dec) reads 6,829 / 2,115 and writes 218 / 225 at 8K / 34K, and fails near a 127K fill",
    "Our grid on an RTX 4090, 13 Dec 2026: the grid's records and Strata's engine log"
   ]
  },
  {
   "cells": [
    "14 Dec 2026",
    "**Why qwen4-metal4 reads prompts at about half the rate of MTPLX, splash and oMLX: its prefill read in source beside MTPLX's and splash's.** qwen4-metal4 reads 2,048-token chunks, one command buffer per two layers and one CPU wait per chunk [S `76923b3`]. Its routed experts and hyper-connection mixers run on `matmul2d`, with experts grouped into 64-row work items of one expert and token rows read in place [S]. Its dense projections do not: with its Tile288 weight cache on, the default on a Mac with 22 GiB or more of working set and active in our runs [M 13 Dec, its start log], `encode_linear` takes a simdgroup 8x8 kernel and returns before reaching its own `matmul2d` kernel [S `src/blocks/linear_exec.mm:355-464`]. Attention and the GDN recurrence are simdgroup 8x8 kernels too [S]. By the model's shapes the dense projections are about 53 % of the weight multiply-adds per prompt token [I]. Its reading rate barely changes from 8.3K to 138K (A.20), and attention past about 2,050 tokens reads 512 selected blocks, so the gap is in per-token work, not attention [I]. The likeliest cause, ranked: the dense projections off the accelerator; then the GDN recurrence on simdgroup kernels (MTPLX has a two-kernel chunked form on `matmul2d`); then MoE tiling (MTPLX shares one dequantised weight tile across several row groups and widens each simdgroup's output tile; qwen4-metal4 already has the per-expert items, in-place reads and double buffering) and MTPLX's 4,096-token chunk on 48 GB and more [S MTPLX 3.0.1 module headers; I for the ranking]. Only a profile can rank them: its own `MOMETAL_QWEN4_PROFILE` prints GPU time per stage, and starting it with `MOMETAL_NO_TILE_CACHE=1` sends dense prefill to its `matmul2d` kernel without a code change (decode would lose the cache's kernels too); neither was run, the Mac being busy. Its kernel parity tests compare within tolerances, not bit for bit [S `tests/test_kernels_parity.mm`, `tests/test_m4_moe_parity.mm:154`]; moving dense prefill to the accelerator would still change rounding, and our own `matmul2d` prefill for qwen4_fast changed replies at that scale (A.14) [M 12 Dec]. ~~splash's engine is a binary and a compiled Metal library: only kernel names were read, which suggest an int8 multiply on the accelerator and a dedicated GDN prefill scan [S names; I].~~ (wrong, corrected in the next entry: the engine's source is public; only its release archive lacks it) Not explained by the source read: the three plain-line requests whose whole time was 2 to 4 times their streaming time; the end-of-turn RAM snapshot under the request lock is a small copy of recurrent state [S `server.cpp:2145-2151`, `qwen4_state.mm:458-530`], and the engine's own per-request log for those requests was not found. No graft decision changes: D17 already takes a decode-once wide prefill and a chunked GDN kernel; this reading removes qwen4-metal4 as evidence that the multiply unit alone does not decide reading speed (changelog of 13 Dec), since most of its prefill does not use the unit",
    "Source read 14 Dec 2026: qwen4-metal4 at `76923b3`; MTPLX 3.0.1's installed package and MLX 0.32.2's headers; splash 1.8.0's release archive"
   ]
  },
  {
   "cells": [
    "14 Dec 2026",
    "**Correction: splash's engine source is public, and its prefill is now read in source.** The entry above said only kernel names were readable: that was the release archive, which ships the engine compiled; the repository holds the engine under Apache-2.0 (C++, Objective-C++, Metal). Struck where it appeared (prefill table, sources, the entry above). Read at the 1.8.0 commit `9075511` [S]: 2,048-row chunks, as qwen4-metal4; every prefill product on `matmul2d` (dense, experts, attention); above 64 rows on an M5, dense and expert projections round activations to int8 per 64-input group and feed the 4-bit weight codes undecoded into int8 `matmul2d` with int32 sums, folding each group's scale and zero once in fp32; the experts take that tile from 192 rows at 8 of 256 experts. Its GDN prefill is not chunked: a token-by-token fp32 scan with no `matmul2d`. So splash reads the same 4-bit file at about twice qwen4-metal4's rate (A.19) with the same chunk and a plainer GDN scan, which strengthens the dense projections as the first cause and weakens the GDN recurrence as a cause [I]. Ranking of changes for qwen4-metal4 is now: dense projections onto its own `matmul2d` kernel; then an int8-activation tile as splash's (its makers: 1.13 to 2.4 times the bf16 tile, time to the first token 12 to 13 % lower and next-token KL 2.3e-3 for a 35B-A3B of this one's expert shape [D]; lossy, so an option); then MoE tiling and a 4,096-row chunk; then attention; the GDN kernel last. No graft decision changes",
    "splash's repository at the 1.8.0 commit `9075511`, read 14 Dec 2026"
   ]
  },
  {
   "cells": [
    "14 Dec 2026",
    "**splash 1.8.0 swept with its own draft: every window to 1M passed, and it is the fastest Mac engine here with several callers.** Its own DFlash2 draft (incoai's long-context fine-tune of RadixArk's, 1.8.0's default) at one caller, every window from 8K to 1M; 2, 4 and 8 callers at 32K to 128K with 8 lanes; then the former RadixArk draft at one caller: 108 cells, all passed [M 14 Dec, M5 Max 128 GB, High Power, one sample per cell]. One caller, 131K window: 5,066 / 4,364 / 3,953 tok/s reading and 202 / 183 / 182 writing at 8.3K / 33.7K / 127K, next turn 0.05 to 0.10 s (A.19). 1M window: 2,562 reading and 132 writing at a 1,023,882 fill, next turn 0.29 s, the whole KV in memory (A.20); qwen4-metal4 there reads 1,766 and writes 177, MTPLX 3.0.1 failed near 1.04M. Eight callers: 438 to 500 tok/s writing in total, 57 to 82 each (A.21), against 296 for sushi at eight [M 10 Dec, other conditions]. Draft acceptance read from its own status page after every configuration: 29 to 36 % with one caller, 45 to 46 % with several. Its own draft against the former one is not shown to differ: where the two lines ran at the same thermal state (1M window, heavy) they are level, and where they did not, reading differed as much as writing. 1.8.0 has no setting without a draft (its `serve --help`; a local start requires one), so there is no plain line. Struck: the 12 Dec A.19 row (32K window, borrowed draft, 127K not measured), the 32K window limit in the KV table, and the use-case row \"measured once, not yet swept\"; its first-start figures at 32K are unchanged by its own draft (5,454 / 187 at 8.3K). No graft decision changes",
    "Our grid of 14 Dec 2026 on the M5 Max (splash 1.8.0 release archive, mlx-community 4-bit, incoai's draft at `c5a9152602aa` and RadixArk's at `162f0a55c9d0`)"
   ]
  },
  {
   "cells": [
    "14 Dec 2026",
    "**Aldrise V8.0.1 started on a DGX Spark; the loop request replayed; not swept and not in dbench.** V8 is a different install from 5.9.2: RadixArk's NVFP4 checkpoint plus 34 new sidecar files (standard mode) instead of the 3.25-bit bundle, served in `vllm/vllm-openai:qwen4` with binaries built on the machine; window 1M and 8 requests at once are fixed in its start script [S `scripts/start_aldrise_v8.sh` at `ede4e1b`]. Its Dockerfile cannot build at the release (its `.dockerignore` still names the renamed folder) [M]. First start: the HTTP server's CUDA context ran out of memory while 52 to 70 GiB of just-read weight files sat in the page cache; with those files' pages evicted during the start it was ready in 258 s and took 67,711 MiB [M]. Tool calls, a second turn's reuse (11,866 of 11,885 tokens) and a top-level `reasoning_effort` all work (the last did not on 5.9.2; struck in the thinking-control table). The captured request from inside the 5.9.2 loop gave the loop's tool call 20 of 20 at effort low and at the default, as it did on 5.9.2 and on qwen4_fast with the plain model; so that replay does not test V8's fix for cut thinking, and the sweep and dbench series wait on a decision. Graft table unchanged: nothing here changes a design decision",
    "Our first start, smoke checks and replay of 14 Dec 2026 on a DGX Spark (V8.0.1 source `ede4e1b`, checkpoint `7d83fac3c8f0`, sidecars `c3ec3195aad0`)"
   ]
  },
  {
   "cells": [
    "15 Dec 2026",
    "**MTPLX 3.1.0 against 3.0.1 on one M5 Max 128 GB (High Power).** The 3.0.1 packs load unchanged. One caller: reading and writing within a few percent of 3.0.1, next turn slower (0.28 against 0.15 s at 8K, 1.44 against 0.82 s at 565K); the base pack now passes a 1,024K fill at the 1M window, where 3.0.1 returned no text **[M 15 Dec]**. Several callers: Qwen4 requests are batched in 3.0.1 as well as 3.1.0, whatever the scheduler setting **[S `mtplx/server/openai.py` `_Qwen4ConcurrencyGate`, 3.0.1 and 3.1.0]**; at an 8K fill the totals at 2, 4 and 8 callers rose from 146, 203 and 223 to 159, 219 and 240 tokens/s; at fills of 34K and up with 4 or 8 callers both collapse **[M 15 Dec]**. 3.1.0's headline batching change concerns clients that send neutral sampling fields (`min_p`, `repetition_penalty`, `logit_bias`) **[S `mtplx/server/request_policy.py` `_resolve_client_controls`]**; our client sends none, so it was not tested. The earlier note that its scheduler is serial was wrong and is corrected in A.5",
    "Our grid of 15 Dec; source reading of both releases"
   ]
  },
  {
   "cells": [
    "16 Dec 2026",
    "**Aldrise 8.1.0 swept on a DGX Spark: it reads 1.7 to 1.9 times as fast as 5.9.2 and writes the same.** 8.1 (tag `v8.1.0`, `f48d9e3`) folds V8's two modes into one binary that routes thinking tokens to 12 experts and answers to the model's 8, makes KV precision a start-time choice (fp8 default), and uses the same weight files as 8.0 **[S diff v8.0.1..v8.1.0]**. Two serving defaults changed against 5.9.2: sampling when a request names none is now the model's own (temperature 1.0, not 0.6), and the fixed 12,288-token thinking cap is off; the engine still ends thinking at half a reply's token limit and on a loop it detects **[S `server/server_ipc.py:1041-1052`, `src/q4_engine.cu:1310-1325`, `unified_decode.env`]**. One caller, 1M window, thinking off: reading 13,230 / 14,340 / 14,980 / 11,610 tok/s at 8K / 34K / 138K / 1,024K against 5.9.2's 7,580 / 8,150 / 8,060 / 6,600; writing 140 / 134 / 122 / 75 against 139 / 140 / 122 / 57; next turn 0.04 to 0.11 s against 0.07 to 1.37 s **[M 16 Dec and 11 Dec, DGX Spark]**. With 4 and 8 callers it passed where 5.9.2 failed, up to the point where the callers together fill the 1M window; there the server ended streams with no text and no error instead of refusing them **[M 16 Dec]**. A top-level `reasoning_effort` works, and a request naming none is served at high **[M 16 Dec]**. Served with one stream, 8.1 keeps only the most recent conversation's prompt: a second turn sent after a request at another effort level reused 0 of 5,400 tokens, sent straight after the first it reused 5,364 of 5,415 **[M 16 Dec, DGX Spark, 131K window]**; an agent that sends side requests would pay a full read after each. Its dbench series is the test of whether it loops less than 5.9.2; the replay of 14 Dec could not tell. Graft table unchanged",
    "Our first start, smoke checks and grid of 16 Dec 2026 on a DGX Spark (8.1.0 at `f48d9e3`, checkpoint `7d83fac3c8f0`, sidecars `c3ec3195aad0`); source reading of the release"
   ]
  },
  {
   "cells": [
    "17 Dec 2026",
    "**oMLX 0.8.6rc2 swept with DFlash2 and without: reads much faster than 0.8.5, its drafter helps one caller a little and costs several callers.** 0.8.6rc2 (13 Dec, a release candidate; the only oMLX line with DFlash) on an M5 Max 128 GB, High Power, mlx-community 4-bit, RadixArk's DFlash2 draft (oMLX ships none and loads it 4-bit) [M 17 Dec]. One caller to a 1.02M fill, all cells passed: reads 5,580 / 4,592 / 4,039 / 2,605 tok/s at 8.3K / 33.7K / 138K / 1.02M, 4 to 56 % faster than 0.8.5 at every fill; writes 145 / 158 / 122 / 43 per caller. Draft acceptance 61 % (one caller) and 57 to 58 % (2 to 8), from the engine's own per-request log. The drafter added 2 to 20 % writing to 68.6K and nothing from 138K; the plain line ran hot from its first cell, so part of that gap is heat. With several callers the plain line wrote more in total in all 12 cells with 8 callers (293 to 349 against 136 to 232 at 8K to 34K) and 10 of 12 with 4. The 1.02M next turn is still a full re-read (373 s; 0.8.5: 552 s). 8 callers at a 134K fill each collapse on both lines (31 to 34 tok/s in total, 32 s next turn). The 9 Dec 0.8.5 rows stay: another release, power mode not recorded. Added to A.5, A.20 and A.21",
    "Our grid of 17 Dec 2026 on the M5 Max (oMLX 0.8.6rc2 release wheel, mlx-community 4-bit `8f55c0174eea`, RadixArk's draft at `162f0a55c9d0`)"
   ]
  }
 ]
};
})(typeof globalThis !== 'undefined' ? (globalThis.IEC = globalThis.IEC || {}) : (this.IEC = this.IEC || {}));
