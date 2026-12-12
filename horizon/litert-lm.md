# LiteRT-LM (Google's on-device runtime): Gemma 4 E4B and Qwen4-35B-A3B

**Status:** candidate, under test (4 Dec 2026). Added from the owner's notes ("Gemma liteRT e4b"). The Qwen4-35B-A3B `.litertlm` file is under test here; **nothing measured yet**.
**Kind:** a new engine and file format (`.litertlm`). Two different uses: a 4B-class small model, and the 35B MoE we already run.
**Where it could run:** by the Gemma card, desktop Linux, macOS and Windows on CPU or GPU. That covers the RTX 4090 and RTX 3090 desktops, the RTX 5090 Laptop machine and the M5 Max. The Sparks are **unchecked**: the card's only Arm Linux row is CPU.

## What it is

[LiteRT-LM](https://github.com/google-ai-edge/LiteRT-LM), Apache-2.0, v0.20.0 when read: Google's "orchestration layer to run LLMs with LiteRT" on Android, iOS, web, desktop and Raspberry Pi. Python, Kotlin and C++ APIs are stable; a `litert-lm run` CLI; function calling supported. **The README read does not mention an OpenAI-compatible server**, so how pi or any other client would reach it is an open question.

- **[Gemma 4 E4B](https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm)** (card read): 3.66 GB, Apache-2.0, up to 32k context (128k for the web build), text plus vision and audio loaded on demand, speculative decoding.
- **Qwen4-35B-A3B as `.litertlm`:** published by litert-community on 4 Dec 2026. The card claims a 1M context on a 36 GB Mac and gives no speed figure. I could **not** read the card (HTTP 401 to an anonymous fetch) and a web search did not find it; these facts are from the lab's own reading of it.

## Whose figures

The Gemma card's, at 1,024 prefill and 256 decode tokens in a 2,048 context; it does not say who ran them:

| Device | Backend | Prefill tok/s | Decode tok/s |
|---|---|---|---|
| RTX 4090 (Linux) | GPU | 7,260 | 91.2 |
| MacBook Pro M4 Max | GPU | 2,560 | 101.1 |
| Arm Linux | CPU | 82 | 17.5 |

Nothing published for Qwen4-35B-A3B. A 2K-context figure says nothing about a long session.

## Why it matters here

- Qwen4-35B-A3B at 1M context on a 128 GB Mac would be a second route to the long-context goal, beside [Magnitude](magnitude.md) on the 24 GB cards and mtplx on the Mac.
- Gemma 4 E4B is a candidate for the small jobs in [Subagents and specialist LLMs](subagents-and-specialist-llms.md), and small enough for the CPU-only server (17.5 tok/s on an Arm CPU by the card; our server is not that CPU).

## Checks before a run

1. Does the 35B file load on the M5 Max, and what context and speed does it reach? Compare with mtplx and llama.cpp on the same machine.
2. An API a client can use: an OpenAI-compatible server, or a thin wrapper round the Python API. Tool calls through it.
3. Prompt reuse across turns at long context.
4. Whether the GPU backend runs on a GB10.

**Last checked:** 4 Dec 2026 (Gemma card and README read once; the Qwen4 card not readable). **Recheck when:** the first measurement here; Google publishes speed figures or a server.
