# Sage-A1.5 (InternScience, 35B MoE for agent work)

**Status:** candidate (4 Dec 2026). Added from the owner's notes. Nothing downloaded or run.
**Kind:** a new model: a fine-tune line on Qwen3.6-35B-A3B's architecture, so a model swap on engines we already run.
**Where it could run:** llama.cpp on every class. On a 24 GB card it is tight: the Q4_K_M file is 21.7 GB (about 20.2 GiB of weights plus 0.84 GiB for vision, by the card), which leaves little for a KV cache, so a long context there needs a smaller quant or an expert-tiering engine. Comfortable on the Sparks and the M5 Max.

## What it is

[InternScience/Sage-A1.5-Q4_K_M-GGUF](https://huggingface.co/InternScience/Sage-A1.5-Q4_K_M-GGUF) (card read once): "a 35B Mixture-of-Experts agentic model based on" Qwen3.6 and the lab's Agents-A1, from InternScience (Shanghai AI Laboratory). Apache-2.0. Context to 262,144. Needs a llama.cpp build with `qwen35moe` support and `--jinja`. Aimed at task decomposition, tool use, parallel sub-agents and an opt-in self-review mode.

## Whose figures

The publisher's, on the full-precision weights, not this quant: GAIA 95.1 (its predecessor 96.0), BrowseComp 81.7, IFBench 81.6, PinchBench 90.0. No independent evaluation found.

## Why it matters here

A candidate for the private personal-data agent and for research-style tasks, on the same engine and nearly the same footprint as the operator model, so it is cheap to try. Built on the generation before the Qwen4-35B-A3B we serve, so the comparison is fine-tune against newer base.

## Checks before a run

1. Tool calls over the API with the card's template.
2. Context that fits beside a 21.7 GB file on 24 GB.
3. A task set that is not coding; our stories would not show what it is for.

**Last checked:** 4 Dec 2026. **Recheck when:** a Qwen4-based release appears; a non-coding agent benchmark exists here.
