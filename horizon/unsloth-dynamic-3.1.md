# Unsloth Dynamic 3.1 GGUFs (preview)

**Status:** on the horizon (4 Dec 2026): no Dynamic 3.1 build of the model we serve exists yet. Added from the owner's notes (with a link to a post on X that I could **not** read). Nothing downloaded.
**Kind:** a quantiser version; a quant swap on the same engine. [TurboQuant](turboquant.md)'s plan names Dynamic 3.0.
**Where it could run:** stock llama.cpp on every class (required build not stated).

## What it is

Read from [Unsloth's page](https://unsloth.ai/docs/basics/dynamic-3.0-ggufs/dynamic-3.1-ggufs) once: "a preview of our new methods to make quants smaller and maximize agentic performance". New GGUFs with the 3.1 algorithm for **Qwen3.8-27B** and **DeepSeek-V4.1-Flash-1017**; new quants of Qwen3.8-Flash-Next (not explicitly 3.1). **Qwen4-35B-A3B is not listed**; the page says only that Unsloth is "excited for Qwen-4". The page does not say what changed from 3.0.

## Whose figures

Unsloth's own charts (images; no numbers in the text), on DeepSWE (113 tasks) and Terminal-Bench 2.1 (82 tasks), with "best in class" against other providers. Much of the page is about fixes to the benchmarks themselves.

## Why it matters here

Our 27B arms use Unsloth's UD quants, so a 3.1 file is a like-for-like swap there; for the operator model there is nothing to swap yet. Compare [MACaQ](macaq.md) and [LookAtMyQuant](lookatmyquant.md) on the same axis.

**Last checked:** 4 Dec 2026. **Recheck when:** a Dynamic 3.1 GGUF of Qwen4-35B-A3B is published.
