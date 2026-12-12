# Magnitude (engine: MoE experts tiered across VRAM, RAM and SSD)

**Status:** candidate, under test (4 Dec 2026). Added from the owner's notes ("Magnitude, SSD streaming"). Installed at v0.3.17 on the RTX 5090 Laptop machine for a test of Qwen4-35B-A3B at a 1M-token context; **nothing measured by us yet**.
**Kind:** a new engine for a model we already run, so an engine arm against llama.cpp.
**Where it could run:** by its own page, every class we have: Linux x64 (the RTX 4090 and RTX 3090 desktops), Windows x64 (the RTX 5090 Laptop machine; whether its direct disk reads work inside WSL is **not checked**), Linux ARM64 (the Sparks), Apple silicon (the M5 Max), and CPU only. Desktop app, headless CLI or Docker.

## What it is

[magnitudedev/magnitude](https://github.com/magnitudedev/magnitude): "Open source inference engine that spreads models across your GPU, RAM, and SSD", Apache-2.0, 9.7k stars, 31 open issues when read. Read from the repository page and [its benchmark page](https://magnitude.dev/benchmarks), once each, through a fetch summariser.

- Shared layers and the most-used experts stay in VRAM, the next tier in RAM, the rest on NVMe; it predicts and prefetches experts and reads the disk directly and read-only (no OS swap). KV memory shrinks when a session is idle.
- Loads "any GGUF model from Hugging Face in a supported family", with its own kernels for the popular sparse MoE families. OpenAI-compatible API; endpoints are not documented on the page read.

## Whose figures

All the project's own (the benchmark page names no measurer), at 64k context, speculative decoding on, page header "v0.3.16, Dec 3, 2026":

| Model (its quant) | Hardware | Decode tok/s | Prefill tok/s |
|---|---|---|---|
| Qwen 4 35B-A3B, NVFP4, 44 GB, DFlash 2 draft | RTX 5090 (desktop, 32 GB) | 241 | 14,338 |
| same | RTX 3090 (64 GB RAM) | 88 | 3,578 |
| same | DGX Spark | 74 | 2,677 |
| Qwen 3.8 Flash-Next, Q2_0 | DGX Spark / RTX 3090 | 92 / 54 | 1,298 / 1,244 |
| DeepSeek V4.1 Flash, IQ2_XXS, 249 GB | DGX Spark / RTX 3090 | 44 / 15 | 493 / 189 |

On our RTX 5090 Laptop machine the engine's own planner estimated about 152 tok/s at 50K context and about 91 at 1M. That is an estimate printed by the tool, not a measurement. No independent benchmark found. No Mac figure above an M5 Pro, and no 4090 row.

## Why it matters here

It targets the open interest directly: long context (up to 1M) at useful speed on a 24 GB card, with the model we already serve. If its figures hold it replaces llama.cpp for the operator chat model, whose context is 131,072 today. It is also the only engine read here that lists DeepSeek V4.1 Flash on a single Spark or a single 24 GB card.

## Checks before a run

1. **Measure decode and prefill at 64K, 131K, 262K and 1M** on the machine under test, and compare with llama.cpp on the same card and quant. The published rows are NVFP4 with a draft model; our llama.cpp arm is a GGUF without that draft, so record both.
2. **Memory.** The NVFP4 pack is 44 GB on disk; a machine that gives 48 GB of RAM to WSL has little left beside it (arithmetic, not measured).
3. **Tool calls over the API** (structured `tool_calls`, arguments parse, a newline in a string kept) and **prompt reuse across turns** past 120k tokens.
4. **How it is scheduled:** one long-lived server per machine as a job, binding a private address only.

## Confounds

Quantisation (NVFP4 against GGUF Q4), a draft model, and tiering that depends on RAM and SSD speed as well as the card.

**Last checked:** 4 Dec 2026. **Recheck when:** our first measurement is in; an independent benchmark appears.
