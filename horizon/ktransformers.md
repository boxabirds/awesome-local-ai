# KTransformers (hybrid CPU and GPU inference and fine-tuning for large MoE models)

**Status:** parked for inference, candidate for fine-tuning (4 Dec 2026). Added from the owner's notes. Nothing installed or run.
**Kind:** an engine and a fine-tuning back end.
**Where it could run:** it keeps attention and the KV cache on a 24 GB GPU and computes the experts on the CPU from system RAM, with kernels for Intel AMX and AVX-512. Its reference set-up is one 24 GB card with about 382 to 512 GB of RAM. Our 24 GB machines have a small fraction of that RAM, so the large models it is known for do not fit. **Arm and DGX Spark are not mentioned**; macOS is not listed.

## What it is

[kvcache-ai/ktransformers](https://github.com/kvcache-ai/ktransformers), Apache-2.0, Tsinghua's MADSys Lab and partners, 19.7k stars, v0.7.0 (17 Aug 2026), SOSP 2025 paper. Read from the repository page and [an explainer of 18 Jul 2026](https://www.noze.it/en/insights/ktransformers-hybrid-cpu-gpu-inference/). Models: DeepSeek-V3/R1 and V4-Flash, Kimi K2 line, GLM-5 line, MiniMax, Qwen3 MoE. **Not listed: Qwen4, DeepSeek V4.1, Qwen3.8 Flash-Next.**

## Whose figures

The project's and community reports, which the explainer says it did not test: up to 27.8x llama.cpp's MoE kernel on a 2x32-core machine; about 286 tok/s prefill on a 671B model.

## Why it matters here

- For inference, [Strata](strata.md) and [Magnitude](magnitude.md) do the same job (experts off the card) for the models we run and with far less RAM, so this adds nothing today.
- For **fine-tuning** it is worth a look: through LlamaFactory it reports LoRA and full fine-tuning of MoE models, with an example of **Qwen3-30B-A3B on one RTX 4090** (about 24 GB). That is the size class of our operator model, though not the same model.

## Checks before a run

1. Whether its fine-tuning path supports a Qwen4-35B-A3B architecture, and the RAM it needs.
2. Whether the CPUs in the RTX 4090 and RTX 3090 desktops have AVX-512.

**Last checked:** 4 Dec 2026. **Recheck when:** Qwen4 or Arm support is listed.
