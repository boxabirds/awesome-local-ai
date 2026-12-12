# Qwen Concept 27B (Concept Country)

**Status:** candidate (4 Dec 2026). Added from the owner's notes (with a link to a post on X that I could **not** read). Nothing downloaded or run.
**Kind:** an edit of the dense Qwen3.8-27B that thinks less; the same question as [ThinkingCap](thinkingcap.md), by a different method.
**Where it could run:** wherever Qwen3.8-27B runs. Weights are listed in BF16, FP8, NVFP4 and GGUF (llama.cpp on the 24 GB cards and Sparks); a third party publishes MLX 4-bit and 8-bit builds for the M5 Max.

## What it is

`ConceptCountry/qwen-concept-27b`, Apache 2.0: rank-one edits to nine down-projection matrices, built from activations with no training ("weight-space programming"). Read from [a news write-up](https://alphasignal.ai/news/concept-country-s-qwen-concept-27b-reasons-54-faster-with-nine-weight-edits) of 8 Nov 2026 and search results, not the model card or the paper.

## Whose figures

Concept Country's own suite: GPQA Diamond +4.3 points with 30.0% fewer thinking tokens; LiveCodeBench v6 +13.0 with 29.2% fewer; IFBench +3.3 with 54.1% fewer. "54% faster" in headlines is that last token count, not a speed. One small third-party MLX test points the same way. One model, one behaviour.

## Why it matters here

Fewer thinking tokens is wall time in an agent session, with no engine change. If the edit carries over to our stories it is the cheapest speed-up on the list; if the method is public it might be applied to the model we serve.

## Checks before a run

1. Read the card and the paper; pick the GGUF matching our 27B arm's quant.
2. Run it against the base 27B and ThinkingCap on the same engine; compare thinking tokens per story as well as score.

**Last checked:** 4 Dec 2026. **Recheck when:** the method is applied to Qwen4, or reproduced independently.
