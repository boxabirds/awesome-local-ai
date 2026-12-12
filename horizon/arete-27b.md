# Arete-27B (Nous Research)

**Status:** parked (4 Dec 2026): nothing in it targets what we measure. Added from the owner's notes ("Arete 27b Western baked"). Nothing downloaded or run.
**Kind:** a full fine-tune of the dense Qwen3.8-27B; same architecture.
**Where it could run:** wherever Qwen3.8-27B runs: llama.cpp on the 24 GB cards (community GGUFs from about 15 GB), the Sparks and the M5 Max.

## What it is

`NousResearch/Arete-27B`, Apache 2.0, released 6 Nov 2026: Qwen3.8-27B "post-trained ... to reinforce Western values on a Chinese-trained model", by supervised fine-tuning on about 28,900 examples written by a teacher model. Read from a [third-party write-up](https://www.eesel.ai/blog/arete-27b) (a vendor blog), not the model card.

## Whose figures

Nous's own, graded by an LLM judge: answers repeating a party line on its 803-prompt set fell from 22% to 0.9%. Capability by Nous's own harnesses is flat (Hermes Bench 65.77% to 65.60%; Terminal-Bench 2.1 67% to 70%). Not reproduced by anyone; the judge and the framing were criticised in public threads.

## Why it matters here

Only if the private assistant needs different answers on political topics from the base model. For coding it claims no gain. It is a clean example of a value-tuned variant, which is why it is recorded.

**Last checked:** 4 Dec 2026. **Recheck when:** an independent evaluation appears, or a Qwen4-based version.
