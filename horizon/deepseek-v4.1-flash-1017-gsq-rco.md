# DeepSeek V4.1-Flash-1017, ISTA-DASLab GSQ-RCO GGUFs and the Coder, on Strata or llama.cpp

**Status:** candidate (4 Dec 2026). Added from the owner's notes ("Ista lab deepseek", with a link to a post on X that I could **not** read, and "Deepseek coder in strata"). Nothing downloaded or run.
**Kind:** a third route to DeepSeek V4.1-Flash-1017, beside [the VQ GGUF on one Spark](deepseek-v4.1-flash-1017-vq.md) and the two-Spark EXL3 recipes ([Mia](deepseek-v4.1-flash-1017-two-sparks-mia.md), [BLACKFOLD](blackfold.md)). Standard GGUF files, so stock llama.cpp loads them.
**Where it could run:** by the card, [Strata](strata.md) runs every build on one NVIDIA card with 12 GB or more, the rest in system RAM and the Engram table memory-mapped from an SSD. The backbone is 121 to 155 GB (72 GB for the Coder), so: **the RTX 4090, RTX 3090 and RTX 5090 Laptop machines do not hold the full builds in RAM** (they would page from disk; a coverage article quotes 46 to 64 GB of RAM as the requirement, unverified); the Coder's 72 GB is still more than 48 or 64 GB of RAM. **A 128 GB Spark holds the Coder and IQ1_M in memory by size**, but Strata on aarch64 is unchecked (see the hardware note); llama.cpp is the route there. The M5 Max by size through llama.cpp; Strata's Mac guide is reported to say this model does not run on a Mac yet.

## What it is

Read from both model cards, once each.

- **[GSQ-RCO GGUF](https://huggingface.co/ISTA-DASLab/DeepSeek-V4.1-Flash-1017-GSQ-RCO-GGUF):** IQ1_M (1.75 bpw, 120.7 GB backbone), IQ2_XXS (2.00, 138.2 GB, recommended), IQ2_XS (2.25, 155.2 GB), plus a shared 110.6 GB Engram file. MIT. 1M context. llama.cpp b11870 or newer.
- **[Coder](https://huggingface.co/ISTA-DASLab/DeepSeek-V4.1-Flash-1017-GSQ-RCO-Coder-GGUF):** 192 of 384 routed experts per layer removed, the rest at IQ2_XXS: 72.1 GB of transformer plus the same Engram file, 182.7 GB in all. The card calls it experimental and says abilities outside code, tool use, long context and vision are an accepted loss. The same idea as [Flash-Next Coder](flash-next-coder.md).

## Whose figures

ISTA-DASLab's, at reasoning effort 50 (the default is 75): IQ2_XXS matches the base on AIME25, GPQA-Diamond and LiveCodeBench v6 (100% recovery); the Coder keeps 94.8% on SWE-bench Verified (77.0 against 81.2) and 98.7% on LiveCodeBench. **No speed figure on either card.** [Magnitude](magnitude.md)'s page lists an IQ2_XXS DeepSeek V4.1 Flash at 44 tok/s on a Spark and 15 on an RTX 3090 (its own figures; whether that is this file is not stated).

## Why it matters here

It is the only form of this model that could run on one machine with a stock engine, and the Coder is the only form small enough to sit in one Spark's memory with room for a long context.

## Checks before a run

1. Disk: 183 to 266 GB on fast local storage, not a network share.
2. Decode and prefill on one Spark with llama.cpp, Coder first.
3. Tool calls, thinking output and prompt reuse past 120k tokens.
4. Strata on aarch64, before counting on it for a Spark.

**Last checked:** 4 Dec 2026. **Recheck when:** a speed figure for a Spark or a 24 GB card is published; Strata lists aarch64.
