# TensorFold Living Weights (facts written into a running model's weights)

**Status:** open question (4 Dec 2026). Added from the owner's notes ("TensorFold living weights"). Nothing run. The engine itself is in [TensorFold](tensorfold.md), parked on the Mac for another reason.
**Kind:** an engine feature, not a combination: a way to make a model remember, as an alternative to retrieval or a LoRA.
**Where it could run:** by its guide, **the Sparks** (CUDA build "qualified on GB10 only") and Apple silicon (tested on M5 Ultra and M3 Ultra; the M5 Max is not named). **Not** the RTX 4090, RTX 3090 or RTX 5090 Laptop machines as documented.

## What it is

Read from [the guide](https://github.com/ashhart/TensorFold/blob/HEAD/docs/living-weights.md) in the TensorFold repository (v1.3.8, Apache-2.0), once. Experimental.

- You send a fact; the server writes its own questions and answers, checks held-out wordings and unrelated prompts, and if it passes, adds about ten neurons to each MoE layer's shared expert and **rewrites the model files**. It survives restarts.
- Models: Nemotron 3.5 Lightning 30B-A3B MLX 4-bit on both platforms; Qwen3.8 Flash-Next MLX 4-bit on GB10 only. **Not Qwen4-35B-A3B.**
- Needs an API key file or it will not start; snapshots the originals with checksums; `tensorfold slide rollback` undoes every lesson. Reserves about 26 GiB (Nemotron) or 10.6 GiB (Flash-Next) of GPU memory on a GB10.

## Its own limits

Recall drops past a few dozen facts and with thinking on; a 21-fact handbook kept about half its facts and answered 6 of 16 questions; decode was about 16% slower on a Mac with 21 facts; lessons take many minutes; a deleted fact does not give back a byte-identical model. All from the guide.

## Why it matters here

It bears on two interests, fine-tuning and a private personal-data agent: memory that lives in the weights and never leaves the machine. By its own numbers it holds dozens of facts, not a personal archive, so it is an experiment to learn from, not a replacement for retrieval. Compare [Songe](songe.md), which trains a LoRA from conversations instead.

## Checks before a run

1. Teach a copy, never the model store's original.
2. Twenty facts on one Spark with Nemotron: recall with thinking on, decode before and after, and a rollback that verifies.

**Last checked:** 4 Dec 2026. **Recheck when:** it supports a model we serve, or the fact limit rises.
