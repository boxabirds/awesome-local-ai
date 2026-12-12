# Nanbeige4.3-33B

**Status:** on the horizon (4 Dec 2026). Added from the owner's notes, which say "NanBeige4.3 seems to fail completely" beside a link to a post on X. That is the owner's remark, **not verified**: I could not read the post, so what failed, on which engine and hardware, is unknown here. Nothing downloaded or run.
**Kind:** a new model family.
**Where it could run:** not established. The card gives no memory figure and its serving examples assume four GPUs in tensor parallel. A 33B model in BF16 is about 66 GB by arithmetic, which fits a Spark or the M5 Max and not a 24 GB card; a 4-bit quant would be near a 24 GB card's limit. 111 community quants are linked; whether an official GGUF exists is not stated.

## What it is

[Nanbeige/Nanbeige4.3-33B](https://huggingface.co/Nanbeige/Nanbeige4.3-33B) (card read once): 33B, Apache-2.0, context to 524,288, English and Chinese, the "flagship teacher model" of a series meant to be distilled into small models. Transformers (with `trust_remote_code`), SGLang, vLLM. Tool calls in XML or JSON with the `qwen3_coder` parser. Coverage says dense and released 24 or 25 Oct 2026; the card states neither.

## Whose figures

The lab's own, all models at their highest thinking effort: Terminal-Bench 2.1 80.9 against 73.0 for Qwen3.8-27B; DeepSWE 65.5 against 42.5; behind Qwen on SWE-Bench Pro and GDPval. No independent evaluation found.

## Why it matters here

A 512K native window on a model near the 27B class is on target for the long-context interest, and the planned 3B student for the small-model question. The owner's remark is the reason not to schedule it yet.

## Checks before a run

1. Find out what failed in the post the owner saw, and whether it is the model, a quant or an engine.
2. A GGUF that loads on stock llama.cpp, with tool calls intact.

**Last checked:** 4 Dec 2026. **Recheck when:** the failure is identified; the 3B student is released.
