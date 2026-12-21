# Horizon: combinations we could explore

Engines, models and settings that might become benchmark combinations, and the ones ruled out, with why. One
note per candidate. The point is that nothing we looked at is forgotten, and nothing is tried twice for a reason
we already know.

## Statuses

| Status | Meaning |
|---|---|
| **candidate** | worth trying; no known blocker, not yet scheduled |
| **gated** | worth trying once named checks pass (listed in the note) |
| **blocked** | a known defect stops it; the note says what would unblock it |
| **quarantined** | taken out of the benchmark suite by the owner until a named upstream issue is addressed, by a fix or a workaround; nothing is queued or run, and the note says what lifts it |
| **queued** | agreed and waiting for a machine or setup step |
| **adopted** | now a combination under `combinations/` (the note links it) |
| **parked** | not now, by decision; the note says what would bring it back |
| **eliminated** | ruled out; the note says why and what would change that |

## Each note has

- **What it is**, in two or three lines, with links to its sources.
- **Where it could run** (the Strix Halo box, the RTX 4090 machine on Ubuntu or Windows, the M5 Max) and what it would be compared with.
- **Status**, the date it was set, and the reason.
- **Checks before a run**: the concrete tests that gate it (e.g. tool calls over the API; a multi-turn
  conversation past 120k tokens that keeps its cache between turns).
- **Confounds**: what else would differ from the stacks it is compared with (quantisation, engine build,
  context limit), so a result is read correctly.
- **Last checked** and **recheck when**: the date the facts were read, and what would change the status
  (a release, an issue closing, a machine freeing up).

Facts come from the project's own pages or our own measurements, with links; anything not yet checked says so.

## A licence is a fact, not a gate

Record what a candidate's weights are licensed under, then assess the candidate on its merits. **Do not gate a
candidate on its licence and do not ask the owner to clear one.** Benchmarking a model and publishing its scores
is treated as fair use whatever the licence says about commercial use; if a rights holder objects, the material
comes down. The owner, 7 Oct 2026, on ThinkingCap's PolyForm Small Business terms: "I'm treating a benchmark as
fair use. If they chase me, I take it down, simple as that."

This covers benchmarking and publishing results. It is not permission to redistribute weights.

## Review

At each review, re-read every note that is not adopted or eliminated: follow its "recheck when", update
"last checked", and change the status if the facts changed. Eliminated notes are re-read only when their
"recheck when" happens.

## Index

| Note | Status | Machine | One line |
|---|---|---|---|
| [Qwen4 27B](qwen4-27b.md) | on the horizon | RTX 4090, M5 Max, Sparks | announced, not released; successor to our most-run model; launch-day checks and the space it needs are in the note |
| [Subagents and specialist LLMs](subagents-and-specialist-llms.md) | open question | Macs, RTX 4090 | can a very small model (Bonsai 2 at 2B, 4B, 9B; 1-bit Bonsai at 1.7B, 4B, 8B) do the simple agentic jobs a main agent hands off? No tool-calling figure found for any small size; the one Bonsai run we have is the 27B on a 16 GB Air |
| [Lithos Metal](lithos-metal.md) | candidate | M5 Max | Metal megakernels and DSpark speculative decoding for Apple silicon, Apache 2.0, v0.1.2 (5 Oct); Qwen3.8-27B and Qwen3.6-35B only, no Flash-Next; its speed figure is a projection, not end to end |
| [NInfer (Swift 1.5)](ninfer.md) | queued | RTX 4090 (Windows) | Windows-only 4090 engine for Swift 1.5; waiting for the Windows setup |
| [TensorFold](tensorfold.md) | parked | M5 Max | MLX/CUDA exact speculative decoding; a 47k-token window on 128 GB against the 128k minimum |
| [MTPLX](mtplx.md) | back in the suite | M5 Max | quarantined 16 Oct to 9 Nov 2026 for MTPLX issue 605 (HTTP 500 on valid requests, 2.12.2); fixed in 2.12.3 |
| [Rapid-MLX](rapid-mlx.md) | gated | M5 Max | a third MLX server, built for reliable tool calling; supports Flash-Next, but its own docs say 192 GB is the practical tier, 128 GB "tight and not tested", and its speed claims are measured greedy |
| [BeeLlama.cpp](beellama.md) | candidate | RTX 4090 (Ubuntu) | llama.cpp fork: KV cache in fewer bits for the same context; MTP/DFlash speculation |
| [AX Engine SGLang](ax-engine-sglang.md) | gated | Jetson Thor or RTX 5090 | CUDA replay add-on for SGLang; project Thor result 81.24 to 91.48 aggregate output tok/s at four concurrent requests with 20/20 exact outputs |
| [TurboQuant](turboquant.md) | candidate | RTX 4090 (Ubuntu) | llama.cpp fork: turbo KV cache (no re-quant) and Config I TQ4_1S weights (re-quant; merge with Unsloth Dynamic 3.0 to test) |
| [Strata](strata.md) | gated | RTX 4090 | Flash-Next (125B MoE) on one 4090 by offloading experts to RAM; engine checks passed at 131k context, harness backend next |
| [Surface Laptop Ultra (RTX Spark)](surface-laptop-ultra.md) | open question | none we own | which combination per memory tier on a 300 GB/s Blackwell Arm laptop; 128 GB is Flash-Next 4-bit, and the 64 GB tier asks the question our Strata arm is already answering |
| [gufo with OpenCode](gufo-opencode.md) | built | Strix Halo | same gufo 0.5.0 image, model and sampling as `gufo-pi`; only the client changes (pi to OpenCode); adapter exists |
| [DSH (DeepSeek Harness)](dsh.md) | open question | Strix Halo | another client on a pinned engine; no adapter yet, and unknown whether it drives a non-DeepSeek model; read from our captured traces only |
| [MXC (Microsoft eXecution Container)](mxc.md) | open question | all | a shared sandbox for the agent instead of our two platform enforcers; on Linux and macOS it wraps the same bubblewrap and Seatbelt, so the gain is Windows; unknown whether it can carry our policy and proof |
| [SLOs for dbench](slo-planning.md) | open question | all | define what good looks like (yield, wasted compute, completeness, utilisation) with a 28-day budget and a written policy; the monitor stays as the diagnosis; no baseline computed yet |
| [aic0d3r's Strix Halo harness (halogen engine, NPU sidecars)](halogen-strix-halo-harness.md) | open question | Strix Halo | a second engine for Flash-Next on our Strix Halo hardware: halogen is closed-source freeware (EULA permits benchmarking and publishing), loads the same GGUF as gufo-pi, speaks the OpenAI API; the page never says Strata |
| [Underdog Saluki 27B (2-bit, MTP)](underdog-saluki.md) | candidate | RTX 4090 (Ubuntu) | Qwen3.8-27B at 2 bits (8.35 GB) with the base model's MTP head grafted on; tuned for tool calling; every figure is the author's, speed measured greedy on a 3080; two uploads a day old |
| [HyperQwen](hyperqwen.md) | candidate | RTX 4090 (Ubuntu) | vLLM 0.30.0 with its own patches serving Qwen3.8-27B at about 4 bits on one 24 GB card: 127 tok/s single stream, 150k to 240k context with a 4/2-bit KV cache; all figures on a 3090; unknown whether it reuses a prompt across turns, which decides whether it suits an agent |
| [Mirai S 27B on 12 GB (mirai-s-ada)](mirai-s-ada.md) | candidate | RTX 4090 (Ubuntu), held to 12 GB | Mirai Labs' 2.4-bit trellis Qwen3.8-27B (11 GB GGUF) on a PrismML llama.cpp fork: 262k window with a tiered KV cache, MTP at every depth; author's figures on a 4070 12 GB; a 4090 held to 12 GB tests fit and correctness, not speed |
| [Project Maya](project-maya.md) | candidate | RTX 4090 (Ubuntu) | GLM-5.3-Flash (321B MoE) on one or two NVIDIA cards, built on Strata; a new model family, two days old; measured only on two V100s, no single-card figure, no prefix cache mentioned |
| [Strata on a small card](strata-small-card.md) | open question | none we own | does the floor for a useful coding agent drop to a 12 GB card with 64 GB RAM? The quality half is answered by the 4090 Strata runs, which use the same IQ3_XXS pack |
| [Flash-Next Coder](flash-next-coder.md) | candidate | RTX 4090 | ISTA-DASLab's Flash-Next with half the experts removed, for code; about 30 GB in memory; runs on Strata |
| [gufo fork: Qwen3.6-35B-A3B Q6dense](gufo-qwen3.6-35b-a3b.md) | candidate | Strix Halo | a new combination: 3B-active MoE, mixed Q6/Q4, gufo 0.5.0 base plus one author's kernels; no image exists, so built from source -- which works, with two host-side fixes |
| [gufo 0.5](gufo-0.5.md) | running | Strix Halo | pinned to 0.5.0; smoke passed; five recorded runs under way |
| [mlx-serve 26.10.1](mlx-serve-26.10.1.md) | running | M5 Max | one release ahead of the old pin; long sessions stay cached, a looping fix; five recorded runs under way |
| [Prompt lookup (n-gram speculation)](ngram-speculation.md) | parked | RTX 4090 (Ubuntu) | engine setting; test on the dense 27B; eliminated for sparse MoE |
| [llama.cpp Vulkan on Strix Halo](llamacpp-vulkan-strix-halo.md) | parked | Strix Halo | dropped from v2: prompt reading 4-7x slower than gufo |
| [llama.cpp Metal on the M5 Max](llamacpp-metal-m5-max.md) | parked | M5 Max | paused after canvas-metal-01 story 1 |
| [Fable 5.1 reference](fable-5.1-reference.md) | parked | this Mac | a second frontier reference next to Opus 5.5; after the Opus v2 runs |
| [DwarfStar (ds4)](dwarfstar.md) | gated | M5 Max | native engine incl. Qwen3.8 Flash Next on Metal (Q4 69.7 GiB resident); not for the 4090 by its docs, and its Qwen page says ROCm is unsupported; publishes no Mac figure |
| [sf-q3-8flash](sf-q3-8flash.md) | gated | M5 Max | ds4 cut to Qwen Flash-Next on Metal alone, developed on an M5 Max; +6 to 11% over ds4 by its own A/B harness with token-identity checks; nothing published past 65k context |
| [Concurrency (agents per model server)](concurrency.md) | open question | all | how many concurrent agents one model server carries, fresh or forked from a parent's context; design and background in `benchmarks/inference-server-concurrency/`, nothing run yet |
| [OpenCode 2](opencode-2.md) | gated | Strix Halo | the next major version of the OpenCode client: new server API and event contract, so it needs its own parser before any series; the `gufo-opencode` series ran 1.18.30 |
| [K2 Horizon (MBZUAI IFM)](k2-horizon.md) | gated | any machine (new model family) | six open models, 0.9B to 375B; vLLM and SGLang support real, Ollama not, llama.cpp pull request approved but unmerged; gate: the merge |
| [LightRSI / TokenPilot](lightrsi.md) | parked | pi and OpenCode (a client extension) | context manager for long sessions; fixes dollar and cache-miss costs we do not have; assessed on paper, never run |
| [ThinkingCap-Qwen3.8-27B](thinkingcap.md) | gated | RTX 4090 (Ubuntu) | dense-27B fine-tune that thinks less: 37% fewer reasoning tokens for 85.8% vs 86.6% accuracy, by its own card; gated on licence, an MTP-capable llama.cpp build, and the base 27B having no v2 series to compare with |
| [Caveman](caveman.md) | on the horizon | pi (a prompt) | terse-output prompt skill; reported for replies, not thinking; first find out whether it reaches Qwen's thinking; read only from write-ups |
| [Kolibri-1](kolibri-1.md) | on the horizon | none yet (card names vLLM with a vendor plugin) | Aleph Alpha 78B MoE, 3.46B active, 262k context, built-in reasoning-effort modes; needs an engine we run to load it; read from a card summary only |
| [Local System One models](local-system-one-models.md) | on the horizon | none yet (a different kind of benchmark) | typed-decision models popularised by TypeSafe's Jev; many local competitors; JevBench (Benchmark Heaven) measures them; the work is installers, under a hierarchy to decide; from search results only |
| [pi 1.0](pi-1.0.md) | candidate | every machine | client update, 0.87.1 to 1.0.0; no landmine release; fixes a llama.cpp tool-call bug |
| [pi 0.99](pi-0.99.md) | parked | every machine | superseded by pi 1.0; kept as why v2 pinned 0.87.1 |
| [DeepSeek V4.1](deepseek-v4.1.md) | eliminated | none | about 750B parameters in total; V4.1-Flash size not checked |
| [DeepSeek V4.1-Flash-1017, VQ GGUF](deepseek-v4.1-flash-1017-vq.md) | **gated** | DGX Spark (two, owner's) | 1.6-bit vector-quantised experts, 318 GB of files, sized by its card for one 128 GB Spark; needs the uploader's own engine (ds4-dfm-rs v0.1.3, CUDA); no 1017 quality or Spark speed figure exists; first gate is the Spark as a node |
| [DGX Sparks thing1 and thing2](dgx-spark-thing1-thing2.md) | new hardware | the two Sparks | GB10 (Arm, sm_121), 128 GB each, joined by ConnectX-7; not yet nodes; two independent units or one TP=2 node are different experiments; the Arm check filters every candidate |
| [Inco Splash](inco-splash.md) | candidate | M5 Max | Apple-silicon engine, two Splash-package models only (Qwen3.8-27B, Qwen3.6-35B-A3B); 144 tok/s is the vendor's demo; the one comparison read is by a competitor's author; one unsigned commit |
| [Ornith 1.5 122B](ornith-1.5-122b.md) | candidate | Sparks, Strix Halo, M5 Max | new MIT MoE of Flash-Next's size class, two days old; every benchmark figure is the vendor's; active parameters not stated |
| [Flint (Recursive)](flint.md) | candidate | Sparks, M5 Max, Strix Halo, maybe 4090 | 39.8B MoE, 2.5B active, Apache 2.0, built for local agentic coding; own tool-call and reasoning parsers; Recursive's figures only; Spark and aarch64 support unchecked |
| [DeepSeek V4.1-Flash-1017 on two Sparks (Mia's AI Lab recipe)](deepseek-v4.1-flash-1017-two-sparks-mia.md) | parked | thing1 + thing2 as one TP=2 node; 22 Oct: wait a few weeks, three open questions logged | 2.9-bit EXL3 on TensorFold across both Sparks; 98 GiB weights per unit, 112 GiB free required on each; all figures the author's; eight open issues 1-2 days old include a segfault at 100-130K tokens with four agent streams and a hang on a sub-agent tool call |
| [Magnitude](magnitude.md) | candidate, under test | RTX 5090 Laptop first; all classes by its page | Apache-2.0 engine that tiers MoE experts across VRAM, RAM and SSD and loads GGUF; its own page: Qwen4-35B-A3B 88 tok/s on a 3090, 74 on a Spark at 64k; aimed at 1M context on 24 GB; nothing measured by us yet |
| [LiteRT-LM: Gemma 4 E4B and Qwen4-35B-A3B](litert-lm.md) | candidate, under test | M5 Max, RTX cards; Sparks unchecked | Google's on-device runtime and `.litertlm` files; Gemma 4 E4B is 3.66 GB at 91 tok/s on a 4090 by its card; a Qwen4-35B-A3B file claims 1M context on a 36 GB Mac with no speed figure; no OpenAI-compatible server in the README read |
| [YASAKANI](yasakani.md) | candidate | RTX 4090, RTX 3090, RTX 5090 Laptop | single-RTX engine, own trellis quants; Qwen4-35B-A3B tiers from 12 to 32 GB with 1M context in the top tiers; tested by its developer on a 32 GB 5090 only; no macOS, no Arm |
| [tqLLM](tqllm.md) | candidate | Sparks, RTX 4090, RTX 3090, M5 Max | C++ engine for TurboQuant weights; names GB10 and two-GB10 tensor parallel; Flash-Next 115 tok/s on one GB10 by its maintainer; Qwen4-35B-A3B not listed; several releases yanked |
| [gufo fork with NPU (mikealanni)](gufo-npu-fork.md) | parked | AMD Strix Halo only | XDNA2 NPU shares projection work with the GPU; author's prefill gain 17 to 28%; can hang the machine without a clock hold; no NVIDIA, Spark or Apple path |
| [Locals](locals.md) | candidate | M5 Max | MLX server for many small-model agents at once; 3.1x mlx-lm on an M2 Pro by its own page, about 1.5x on M5; not for the main model |
| [Molten and LFM2.5-24B-A2B](molten-lfm2.5-24b-a2b.md) | candidate | M5 Max (Molten); every class (the model, GGUF) | Liquid AI's 24B MoE, 2.45B active, 131k context, for agent work rather than coding by its own table; Molten is a one-model Rust and Metal engine for M5 Macs, 7 commits old |
| [Sage-A1.5](sage-a1.5.md) | candidate | Sparks, M5 Max; tight on 24 GB | 35B MoE agent model on Qwen3.6-35B-A3B's architecture, Apache-2.0, 262k context; Q4_K_M is 21.7 GB; publisher's figures on full-precision weights |
| [DaisyRose-27B](daisyrose-27b.md) | candidate | Sparks; 24 GB cards need a GGUF | RadixArk's RL post-train of Qwen3.8-27B for terminal tasks, Apache 2.0; BF16, FP8 and NVFP4 only in what was read; identified from the SGLang cookbook |
| [Arete-27B](arete-27b.md) | parked | wherever Qwen3.8-27B runs | Nous Research's value-tuned Qwen3.8-27B; changes political answers, claims no coding gain; own evaluation, LLM-judged |
| [Qwen Concept 27B](qwen-concept-27b.md) | candidate | wherever Qwen3.8-27B runs | nine weight edits, no training; 29 to 54% fewer thinking tokens with higher scores on its publisher's suite; compare with ThinkingCap |
| [Nanbeige4.3-33B](nanbeige-4.3-33b.md) | on the horizon | not established | 33B, Apache-2.0, 512k context, lab's own figures; the owner reports it "seems to fail completely" (not verified; the post was not readable) |
| [Ripple-65B Preview](ripple-65b.md) | on the horizon | Sparks, M5 Max; not 24 GB cards | dense 65B with 1M context, one day old; licence and formats not on the vendor page; dense means slow decode on unified memory by arithmetic |
| [DeepSeek V4.1-Flash-1017, ISTA GSQ-RCO GGUFs and Coder](deepseek-v4.1-flash-1017-gsq-rco.md) | candidate | one Spark (llama.cpp); 24 GB cards short of RAM | 1.75 to 2.25-bit GGUFs (121 to 155 GB plus a 111 GB Engram file) and a half-expert Coder at 72 GB; stock llama.cpp or Strata; no speed figure on the cards |
| [BLACKFOLD](blackfold.md) | parked | two Sparks as one TP=2 node | refusal-reduced DeepSeek V4.1-Flash-1017, EXL3 2.9 bpw on patched TensorFold; gated weights; author's figures; the owner's note says "no" |
| [TensorFold Living Weights](tensorfold-living-weights.md) | open question | Sparks, Apple silicon | experimental: facts written into the model's files; dozens of facts at most by its own guide; not for the model we serve |
| [Songe](songe.md) | candidate | RTX cards, M5 Max | records agent sessions through a proxy and trains a LoRA on practice scenes when idle; sets up pi; no 24 GB figure for our model |
| [MACaQ](macaq.md) | candidate | quants run anywhere; making one needs over 24 GB by its example | Huawei CSL's calibrated quantiser to 2 to 4-bit GGUF, Apache-2.0; quantisation, not fine-tuning; lists Qwen4-35B-A3B |
| [Unsloth Dynamic 3.1](unsloth-dynamic-3.1.md) | on the horizon | every class (llama.cpp) | preview quantiser; GGUFs for Qwen3.8-27B and DeepSeek-V4.1-Flash-1017, none for Qwen4-35B-A3B yet; figures are charts only |
| [LookAtMyQuant](lookatmyquant.md) | candidate | M5 Max; GGUF output anywhere | quantisation compiler, MIT; Qwen3.8-27B in 7.2 GB by its author; CUDA figures on an H100 only; the "haiku 5.5 on a phone" remark not matched |
| [KTransformers](ktransformers.md) | parked (inference), candidate (fine-tuning) | RTX 4090, RTX 3090 | experts on the CPU from hundreds of GB of RAM we do not have; its LoRA path reports a 30B-A3B MoE on one 4090; no Qwen4, no Arm |
| [OpenDots and Open Duet](opendots-open-duet.md) | open question | any host plus a model server | self-hosted agent workspaces; Open Duet's local models are chat only; OpenDots takes an OpenAI-compatible endpoint but leans on a hosted thread store; from write-ups only |
| [Underdog assistant](underdog-assistant.md) | on the horizon | M5 Max, maybe Windows | Conway's closed, invite-only on-device assistant; the open part is the Saluki model already noted |
| [Self-hosted Bitwarden for agent credentials](bitwarden-agent-credentials.md) | open question | CPU-only server | credentials injected into an agent's action with approval; vendor's description from search results only |
| [Langfuse](langfuse.md) | open question | CPU-only server | self-hosted tracing for agents outside the harness; MIT core; telemetry on by default; resource needs unchecked |
| [Déjà View (DVLT)](dvlt.md) | open question | RTX 4090, RTX 3090 | NVIDIA's 117M-parameter 3D reconstruction from images; research-only weights; no task for it here yet |
| [metal-virtio](metal-virtio.md) | open question | M5 Max (macOS 27) | Metal GPU compute in Linux arm64 VMs, containers and k8s pods on Apple silicon via a virtio-gpu device; author's figures 95 to 97 % of native for llama.cpp and Qwen4-35B-A3B; prototype, README only |
| [SelfForge-35B](selfforge-35b.md) | candidate | RTX cards (llama.cpp), Sparks, M5 Max | self-improving LoRA fine-tune of Qwen4-35B-A3B (gen-3.2), Apache-2.0; author's CUDA-kernel benchmark 189/240 vs base 174/240; no agentic result; card only |
| [mosshi](mosshi.md) | open question | every machine on the tailnet | ssh replacement for agent sessions: UDP over Tailscale, resumes after laptop sleep or reboot, exactly-once delivery proved in Lean 4; two days old; README only |
| [Qwen oQ6E](qwen-oq6e.md) | on the horizon | not established | owner-reported 13 Dec; nothing checked beyond the name |
| [PHOTON (Fujitsu)](photon-fujitsu.md) | on the horizon | not established | owner-reported 13 Dec: a large cut in prefill compute; source unchecked |
| [More experts, faster?](more-experts-faster.md) | open question | SGLang on NVIDIA | owner's hypothesis 13 Dec: k=16 at low effort, no rescale, NVFP4-class weights on SGLang; measure tok/s and tokens per task |
| [BigMoE](bigmoe.md) | on the horizon | not established | owner-reported 13 Dec: an inference-tuning tool for big MoE models; source unchecked |
| Swift 1.5 Qwen3.8-27B (llama.cpp) | adopted | RTX 4090 | [combination](../combinations/qwen/3.8-swift-1.5/27b/ubuntu/nvidia4090/llamacpp-pi/README.md) |
