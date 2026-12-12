# Ripple-65B Preview (Ricursive Intelligence)

**Status:** on the horizon (4 Dec 2026). Added from the owner's notes. One day old when read. Nothing downloaded or run.
**Kind:** a new model family, dense rather than MoE.
**Where it could run:** the Sparks and the M5 Max (the vendor says it runs "efficiently on local devices such as NVIDIA DGX Spark", with no memory figure). **Not** a 24 GB card: a dense 65B at 4 bits is over 32 GB by arithmetic, and a dense model gives an expert-tiering engine nothing to tier.

## What it is

Open-weight "modernized dense Transformer" from Ricursive Intelligence, 80 layers, up to 1M context, at `ricursiveAI/Ripple-65B-Preview`, announced 3 Dec 2026. Read from [the vendor's page](https://www.ricursive.com/ripple) once. **Licence, formats, engines and the exact parameter count are not stated there**; the model card was not read. Not to be confused with Recursive, the publisher of [Flint](flint.md).

## Whose figures

The vendor's: Terminal-Bench 2.1 80.52, which it calls the best US open-weight score, against much larger models. No independent evaluation; one day old.

## Why it matters here

A 1M native window on a model that fits one Spark is on target. Dense means every parameter is read per token, so decode on 273 GB/s memory will be slow against the 3B-active MoE we serve: at 4 bits roughly 33 GB per token read gives single-digit tok/s by arithmetic, before any speculation. That number should be measured, not trusted.

## Checks before a run

1. Read the card: licence, formats, engine support on aarch64.
2. Decode speed on one Spark and on the M5 Max at 64K and beyond.
3. Tool calls and prompt reuse.

**Last checked:** 4 Dec 2026. **Recheck when:** the card has been read; GGUF or MLX builds and a first independent speed figure exist.
