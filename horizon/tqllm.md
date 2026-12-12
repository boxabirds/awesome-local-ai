# tqLLM (C++ engine for TurboQuant weights; CUDA, GB10 and Metal)

**Status:** candidate (4 Dec 2026). Added from the owner's notes ("TqLLM"). Nothing installed or run.
**Kind:** a new engine. Related by format to [TurboQuant](turboquant.md) (it serves TQ weights) but a separate code base from that llama.cpp fork.
**Where it could run:** the RTX 4090 and RTX 3090 desktops (Linux, CUDA, driver 580+), **the Sparks (GB10 is named, and an aarch64 wheel is published)** and the M5 Max (Metal, macOS 26 wheel). On the RTX 5090 Laptop machine the MoE models need WSL 2; no Windows wheel.

## What it is

[tqLLM](https://pypi.org/project/tqllm/) by David Y. Tan ([turbo-tan/tqllm](https://github.com/turbo-tan/tqllm)), Apache-2.0, 1.9.5 on 3 Dec 2026. Read from the PyPI page once; the repository was not read.

- Models: Qwen3.8-27B and fine-tunes, Qwen3.8-Flash-Next, Inkling-2-Mini, GLM-5.3-Flash and MiniMax-M3.1-Flash on one GB10. **Qwen4-35B-A3B is not listed**; Qwen3.5/3.6 MoE GGUFs are "not verified yet".
- Formats: TQ3_4S, TQ4, K-quant and IQ GGUFs, EXL3 folders, DFlash2 and MTP drafters.
- OpenAI-compatible server, a `/monitor` page, `--np` for parallel users, "exact conversation reuse", **a `--peer` option that routes a request to whichever machine will answer first**, and two-GB10 tensor parallel.
- Long context through "TqCache": 256K for one user on a 16 GB card, by its memory table.

## Whose figures

The maintainer's: Flash-Next on two RTX 3090s 159 to 163 tok/s; Flash-Next Q2_0 on one GB10 115 tok/s; GLM-5.3-Flash across two GB10s 37 tok/s; `--np 32` on a 3090 461 tok/s in aggregate. Not independently verified.

## Why it matters here

It is one of the few engines read that names the GB10 and two-GB10 tensor parallel, which is the "large models across the two Sparks" interest, and it has a concurrency story for a 24 GB card. Risk: release 1.9.4 was yanked and several 1.8.x and 1.9.x releases are marked retired, so pin exactly.

## Checks before a run

1. Does it serve the model we run (Qwen4-35B-A3B)? If not, the first arm is Flash-Next on one Spark against the llama.cpp Spark baseline.
2. Tool calls and prompt reuse past 120k tokens.
3. Two-Spark tensor parallel over the direct link: which models, and whether it is faster than one unit.

**Last checked:** 4 Dec 2026. **Recheck when:** Qwen4 support is listed; an independent GB10 figure appears.
