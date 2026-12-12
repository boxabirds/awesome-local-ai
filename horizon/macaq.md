# MACaQ (Huawei CSL): calibrated quantisation to GGUF, and MACaQ-R

**Status:** candidate (4 Dec 2026). Added from the owner's notes, filed there under "for fine tuning". By its own page it is **post-training quantisation, not fine-tuning**; the nearest thing is MACaQ-R, which refines the codes in an existing GGUF to suit a workload. Nothing installed or run.
**Kind:** a tool that makes quants; a quantiser arm for a model we already run, like [TurboQuant](turboquant.md) and [Unsloth Dynamic 3.1](unsloth-dynamic-3.1.md).
**Where it could run:** making a quant: the page claims a 122B model in 64 minutes in 32.5 GB of device memory, which is more than a 24 GB card and within a Spark or the M5 Max; the GPU requirement itself is not stated. Its 2 to 4-bit GGUFs then run on stock llama.cpp on every class. Its W4A4 results target vLLM and Ascend.

## What it is

[huawei-csl/MACaQ](https://github.com/huawei-csl/MACaQ), Apache-2.0, 419 stars, 30 commits; paper arXiv 2611.10649 (AAAI'27 by the README). Read from the repository page once. Text, image, video and audio models; llama.cpp, vLLM, Diffusers and PyTorch back ends. Its model list includes Qwen4-35B-A3B and Qwen3.8-27B.

## Whose figures

The authors': lower perplexity than MR-GPTQ and DuQuant++, or equal at 11x less quantisation time (Llama-3-8B); a chart of file size against KL for Qwen3-4B GGUFs; W4A4 on Qwen3.8-27B 2.33x prefill and 2.58x decode against BF16 (on what hardware was not read).

## Why it matters here

A smaller GGUF of the same quality is more context on a 24 GB card, with no engine change. MACaQ-R, adapting an existing GGUF to our own workload, is the part closest to the owner's heading.

## Checks before a run

1. KL against BF16 for its 3 and 4-bit Qwen4-35B-A3B GGUF against the quant we serve.
2. Whether the GGUF loads on our pinned llama.cpp with MTP intact.

**Last checked:** 4 Dec 2026. **Recheck when:** ready-made Qwen4 GGUFs are published by the authors.
