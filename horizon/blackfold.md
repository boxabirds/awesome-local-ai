# BLACKFOLD: refusal-reduced DeepSeek V4.1-Flash-1017 on two DGX Sparks

**Status:** parked (4 Dec 2026). The owner's notes say "Blackfold - uncensored AI on 2xDGX sparks no": the "no" is the owner's remark, recorded as given. Nothing downloaded, built or run. Two posts on X linked in the notes could **not** be read.
**Kind:** the same model, quantisation level and engine family as [Mia's two-Spark recipe](deepseek-v4.1-flash-1017-two-sparks-mia.md), with the refusal behaviour edited out. It takes both Sparks as one tensor-parallel node.
**Where it could run:** the two Sparks over their direct link only. The card: "Not for single-GPU or single-Spark use."

## What it is

Read from the [model card](https://huggingface.co/BlackwellBoy/DeepSeek-V4.1-Flash-1017-BLACKFOLD-EXL3-2.9bpw-TP2) and the [recipe repository](https://github.com/Blackwellboy/DeepSeek-V4.1-Flash-1017-BLACKFOLD-TP2), once each.

- A 997 MB patch over LibertAIDAI's EXL3 2.9 bpw pack of DeepSeek-V4.1-Flash-1017, with refusal directions removed by the Heretic method. About 415 GB of downloads to build; about 520 GB of free disk per unit.
- Engine: TensorFold's native engine at commit `6366d2c` with three patches. OpenAI-compatible API on port 18191, 1M context advertised, four streams, vision, tool calls, thinking on by default.
- Licences: recipe Apache-2.0; weights MIT, **gated** behind a hand-reviewed request and a responsible-use agreement. The card says no safety filtering is added and a deployer must add their own.
- Card warnings: set `max_tokens`; `top_k` of 0 or -1 can fail every request in flight; set an API key if the port is reachable.

## Whose figures

The author's, automated judging: JailbreakBench refusals 94 to 6; 2,008 tok/s cold prefill at 128K; 113 tok/s code decode, 57 to 65 prose ("best cases: greedy, thinking off, short prompts, one request"); tool calls checked to about 250K context. Quality (MMLU-200, GSM8K-100 against DeepSeek's API, "no difference is statistically significant") is a second person's small run. Tested on one pair of units.

## Why it matters here

Against Mia's recipe it differs in two ways that matter: tool calls are reported checked at 250K, and refusals are removed. The second is a property to want only for a specific task; for a coding agent or a personal-data agent it adds nothing and removes a guard.

## Confounds

Everything in Mia's note, plus an edited model: a result here is not a result for DeepSeek V4.1-Flash.

**Last checked:** 4 Dec 2026. **Recheck when:** the owner reverses the "no"; or Mia's recipe is unparked, since the engine checks are shared.
