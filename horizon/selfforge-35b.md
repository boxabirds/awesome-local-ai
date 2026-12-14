# SelfForge-35B: a self-improving fine-tune of Qwen4-35B-A3B

**Status:** candidate (14 Dec 2026), added at the owner's request ("Qwen 4's first recursive self-improvement"). Read from
the model card only; not downloaded, not run. Every figure below is its author's.
**Kind:** a fine-tune of the model our stacks already serve (a rank-64 LoRA on `Qwen/Qwen4-35B-A3B`, also shipped merged),
so it can run on any engine that loads the base model's GGUF or BF16 weights. Apache-2.0 by its card.
**Source:** [joshuaswarren/SelfForge-35B](https://huggingface.co/joshuaswarren/SelfForge-35B), commit `7bad7ad6`, created
14 Dec 2026; the author's two blog posts linked from the card (not read).

## What it is, by its card

- Trained by an automated loop: the model writes GPU-kernel and systems patches, compiles and verifies them on real
  hardware, turns its verified wins and failure traces into new training data, and a new generation is promoted only if
  it beats the previous one on held-out benchmarks with no regressions. "Recursive self-improvement" is the owner's
  description; the card says "self-improvement loop".
- Current generation `gen-3.2` (SFT plus "parity-anchored" DPO), trained on two L40S. Each generation is pinned by a git
  tag (`gen-3.2`, ...), with `main` pointing at the latest.
- Files: a merged `Q4_K_M` GGUF (36.08 GB), the LoRA adapter (888.6 MB), the base model's tokenizer and chat template.

## Its claims

| | |
|---|---|
| Held-out CUDA-kernel benchmark (OptBench-v4: 60 tasks x 4 samples, needs exact numerical parity and at least 1.5x speedup) | 189/240 against the base model's 174/240 (+15) |
| General-coding regression check (240 runs) | 0 regressions |
| In the field | "authored 5 consecutive merged GPU speedup PRs in production" |

The benchmark is the author's own and narrow (CUDA kernel optimisation). Nothing on the card measures agentic,
multi-story coding of the kind dbench's Vidi pack does.

## Where it could run here, and what to compare it with

- Any machine that serves Qwen4-35B-A3B from GGUF: the RTX 4090 and 3090 (llama.cpp; qwen4_fast if its repacker accepts a
  merged Q4_K_M, unchecked), the DGX Sparks, the M5 Max. 36 GB of weights does not fit a 24 GB card whole.
- Compare with the base model on the same engine and file type, and with Swift-Qwen4 (another fine-tune of the same base
  for agents, run at xhigh): same engine, same effort, five dbench runs each.

## Checks before a run

1. Tool calls over the OpenAI API, and a second turn reusing the first (the card ships the base chat template).
2. Whether the adapter changes thinking length (the Swift comparison showed thinking volume is where fine-tunes differ most).
3. One dbench run before a series: a CUDA-kernel specialist may not help, or may hurt, a TypeScript web-app build.

**Confounds:** Q4_K_M merged by the author versus the Unsloth UD-IQ4_XS file our base runs use; a generation tag must be
pinned, since `main` moves.

**Last checked:** 14 Dec 2026. **Recheck when:** a new generation tag appears, or the author publishes a general-coding or
agentic result.
