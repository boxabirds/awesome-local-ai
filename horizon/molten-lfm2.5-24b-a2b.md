# Molten and Liquid AI's LFM2.5-24B-A2B

**Status:** candidate (4 Dec 2026). Added from the owner's notes ("Agentic, not coding: Molten + Liquid AI"). Nothing downloaded or run.
**Kind:** a new model family (Liquid AI) and, on the Mac, a single-model engine for it (Molten).
**Where it could run:** the model, as GGUF under llama.cpp, on every class: the 24 GB cards, the Sparks and the M5 Max (its Q4_K_M size was not read). **Molten itself runs on M5-series Macs only** (24 GB or more, macOS 26; "M1-M4 are not supported"), so the M5 Max.

## What it is

- **[LFM2.5-24B-A2B](https://huggingface.co/LiquidAI/LFM2.5-24B-a2b)** (card read): 24.0B MoE, 2.45B active, 131,072 context, text only, always reasons before answering, post-trained for agent work. Licence `lfm1.0` (Liquid's own; terms not read; a fact, not a gate). Formats: safetensors, FP8, GGUF, ONNX, MLX 4-bit. Tool calls are Pythonic by default, JSON on request. The card has setup notes for the pi harness.
- **[Molten](https://github.com/zhangshuibai/molten)** (repository page read): a Rust and Metal engine for that one model, Apache-2.0, v0.1.0, 7 commits, 29 stars. CLI, chat and an OpenAI-compatible server with tool calls; one sequence at a time; 131,072 context. Its README says the code was written by coding agents in an automated loop.

## Whose figures

- Liquid AI's: 184 tok/s on an M5 Max and 114 on a Ryzen AI Max+ 395 (llama.cpp, Q4_K_M, 4K context). Against Qwen3.6-35B-A3B it leads on agent and instruction benchmarks (LiveClaw 48.09 against 38.19, IFBench 74.69 against 64.21) and **trails on coding** (SWE-bench Verified 51.0 against 66.2) and GPQA.
- Molten's author's, on an M5 Max 128 GB: 305 tok/s at 256 tokens of context against 190 for mlx-lm; 1.45 to 1.6x mlx-lm from 256 to 128K tokens.

No independent figure for either.

## Why it matters here

The owner's label is right by the vendor's own table: this is a candidate for the **private personal-data agent**, not for the coding agent. A 2.45B-active model at 131k context on the Mac would be fast; whether it handles our tool calls is the question.

## Checks before a run

1. Tool calls from pi in JSON mode; a newline in a string argument kept.
2. A fixed 131,072 window is below the 1M interest, and equal to what we serve today.
3. Molten against mtplx or llama.cpp on the same model on the M5 Max; one sequence at a time rules out concurrent agents.

**Last checked:** 4 Dec 2026. **Recheck when:** an agent (non-coding) benchmark exists here to run it on.
