# DaisyRose-27B (RadixArk)

**Status:** candidate (4 Dec 2026). Added from the owner's notes ("Daisy Rose", with a link to a RadixArk post on X that I could **not** read). Identified from the SGLang cookbook. Nothing downloaded or run.
**Kind:** a fine-tune of the dense Qwen3.8-27B, described as a drop-in replacement, so a model swap.
**Where it could run:** the Sparks (the cookbook lists DGX Spark). On 24 GB cards the published checkpoints do not fit as shipped: BF16 about 52 GB, FP8 about 29 GB, NVFP4 about 23 GB, and the cookbook says a 32 GB RTX 5090 serves NVFP4 only, one stream. NVFP4 also needs FP4 tensor cores, which rules out the RTX 4090 and RTX 3090. A GGUF or MLX build would open the 24 GB cards and the M5 Max; none is mentioned in what was read.

## What it is

RadixArk's first model (RadixArk is the company behind SGLang): Qwen3.8-27B "post-trained with reinforcement learning only ... on about 1,200 long-horizon terminal tasks". Apache 2.0. Same architecture, tokenizer and template; 262,144 context; parsers `qwen3` and `qwen3_coder`. A separate DSpark draft model. Read from the [SGLang cookbook page](https://lmsysorg.mintlify.app/cookbook/autoregressive/RadixArk/DaisyRose-27B), not the model card.

## Whose figures

RadixArk's, from search results only: Terminal-Bench 4.1 pass@1 from 5.6% to 12.0%. The cookbook marks every hardware cell except its GB300 one as not re-measured with these weights.

## Why it matters here

A coding-agent fine-tune of a model we have many runs of, so the comparison is clean on the same engine. It belongs beside [ThinkingCap](thinkingcap.md) and [Underdog Saluki](underdog-saluki.md) as a 27B variant.

## Checks before a run

1. Find or make a GGUF at the quant our 27B arm uses; confirm it loads on stock llama.cpp.
2. On a Spark, the SGLang recipe: tool calls, and the cookbook's memory-ratio warning.

**Last checked:** 4 Dec 2026. **Recheck when:** a GGUF exists; the model card has been read.
