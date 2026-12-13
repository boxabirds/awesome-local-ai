# Hypothesis: more active experts can be faster

**Status:** open question (13 Dec 2026), from the owner: adding MORE experts per token can speed a MoE model up, for example
k=16 at low effort, without rescaling, in NVFP4-class weights ("nvfp56" as reported; the format name is unchecked) on SGLang.
Not yet looked at: the source of the claim and the mechanism are unchecked.
**Why it is worth testing:** it runs against intuition (more active experts means more compute per token), so if it holds
the reason matters: plausibly shorter or more decisive output, or better speculation acceptance, rather than faster tokens.
**Where it could run:** SGLang on an NVIDIA card or the Sparks; Qwen4-35B-A3B is the natural model, against its default k.
**What to measure:** tokens per second and tokens per task (dbench), since a faster model that writes more is not faster.

**Last checked:** never. **Recheck when:** the claim's source is found.
