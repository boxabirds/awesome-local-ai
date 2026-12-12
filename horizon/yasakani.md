# YASAKANI (single-RTX engine for Qwen3.8-27B and Qwen4-35B-A3B)

**Status:** candidate (4 Dec 2026). Added from the owner's notes ("Yasakani engine"). Nothing downloaded or run.
**Kind:** a new engine with its own weight format, for a model we run (Qwen4-35B-A3B) and one we have run (Qwen3.8-27B).
**Where it could run:** the RTX 4090 and RTX 3090 desktops (Linux, from source: "built for these cards; not tested or tuned by the developer") and the RTX 5090 Laptop machine (Windows 11 is the primary target; laptop GPUs are not mentioned). **Not** the M5 Max ("macOS are not supported"), and nothing on the page covers Arm or the Sparks.

## What it is

[yasakani-dev/yasakani](https://github.com/yasakani-dev/yasakani), Apache-2.0, v0.6.2, one independent developer, 166 stars. Read from the repository page once.

- Its own 2 to 5-bit trellis quantisation (not GGUF), a 4-bit KV cache, speculative decoding (a look-ahead tree for Qwen3.8, a DFlash2 draft for Qwen4). OpenAI-compatible API on loopback, `response_format`, `tool_choice: "required"`, a `/metrics` endpoint. Parallel requests are experimental.
- **Qwen4-35B-A3B: tiers from 12 GB to 32 GB of VRAM; 1M context in the two highest-quality tiers, 256K in "Quality", 128K in "Speed-Light".** Which tier fits 24 GB is not stated in what was read.
- Qwen3.8-27B: 8.4 to 15.7 GB files, context to 262,144.

## Whose figures

The developer's, on one RTX 5090 (32 GB), one request, thinking off: Qwen3.8-27B 399 to 521 tok/s at 32K context; Qwen4 "up to 952 tok/s". User reports on a 4090 and a 3090 are speed-ups for edits, not developer-verified. Its eight-engine comparison is its own. No independent benchmark found.

## Why it matters here

A second engine, beside [Magnitude](magnitude.md), claiming long context for Qwen4-35B-A3B on a single consumer card. The catch is that only a 32 GB card has been tested by its author, and the weights are its own format, so quality against our GGUF is a separate question.

## Checks before a run

1. Which Qwen4 tier a 24 GB card gets, and the context that tier allows.
2. Build from source on Linux; pin the commit and the weights.
3. Tool calls over the API and prompt reuse past 120k tokens.
4. Quality of the trellis quant against the GGUF we serve (KL or our own stories), since the speed figures are greedy.

**Last checked:** 4 Dec 2026. **Recheck when:** the developer or a user publishes 24 GB figures for Qwen4.
