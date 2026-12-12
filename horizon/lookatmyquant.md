# LookAtMyQuant (a quantisation compiler with its own runtimes)

**Status:** candidate (4 Dec 2026). Added from the owner's notes, which say "haiku 5.5 on a phone". The repository page does not mention that; the phone-sized builds it lists are of open models (below), so that remark is **not matched to anything I read**. Nothing downloaded or run.
**Kind:** a quantiser with its own pack format and runtimes; it can also write GGUF.
**Where it could run:** its MLX runtime on the M5 Max (its benchmark machine); its CUDA runtimes were benchmarked on an H100, with nothing stated for 24 GB cards or the GB10; GGUF output would run on stock llama.cpp anywhere. A Swift package targets phones.

## What it is

[ShinMegamiBoson/lookatmyquant](https://github.com/ShinMegamiBoson/lookatmyquant), MIT, 776 stars, 167 commits. Read from the repository page once. It "measures how much compressing each stored piece of a model hurts its output" and picks a code per piece to meet a size budget. Builds: Inkling-2-Mini from 3.9 to 12.8 GB; **Qwen3.8-27B at 7.2 GB (2.1 bits per weight)**; Qwen3.5-4B at 1.2 GB. Qwen4-35B-A3B is not listed.

## Whose figures

The author's: "12x lower KL than Q4_K_M at the same file size" (not explained on the page read); Qwen3.8-27B at 7.2 GB solving 401 of 540 maths problems against 348 for Unsloth's UD-IQ2_XXS; 369 tok/s for a 4B model on an M5 Max.

## Why it matters here

A 27B model in 7.2 GB leaves about 16 GB of a 24 GB card for context, the same trade as [Underdog Saluki](underdog-saluki.md) and [Mirai S](mirai-s-ada.md). Whether the 2.1-bit build keeps tool-calling quality is unmeasured.

## Checks before a run

1. Does the GGUF output load on stock llama.cpp, or only its own runtime?
2. Our stories on the 7.2 GB 27B against the 4-bit arm.

**Last checked:** 4 Dec 2026. **Recheck when:** a Qwen4 build or 24 GB CUDA figures appear.
