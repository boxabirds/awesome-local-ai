# Locals (Generated Computers): an MLX server for many agents at once

**Status:** candidate (4 Dec 2026). Added from the owner's notes. Nothing installed or run.
**Kind:** a new engine on the Mac, aimed at concurrent agents with small models.
**Where it could run:** the M5 Max only (Apple silicon, macOS 14+, MLX-format models; GGUF is not loaded). **Not** the RTX cards or the Sparks.

## What it is

[Generated-Computers/Locals](https://github.com/Generated-Computers/Locals), Apache-2.0, Python, 829 stars: "a local server made for agents rather than plain chat: tool calls, long conversations and many agents working at the same time", built on the paper arXiv:2610.09139. Read from the repository page once.

- OpenAI, Anthropic and Ollama-style APIs on loopback; grammar-constrained tool calls and JSON-schema output; a `locals code` launcher.
- Default model Qwen3.5-4B; also LFM2.5 and LFM3 small models, Gemma 4 E4B, Flint and Inkling 2 Mini (24 GB or more).

## Whose figures

The project's own: Qwen3.5-4B with 8 concurrent requests on an M2 Pro, 271 tok/s against 87 for mlx-lm; first word with 8 agents 1.6 s against 42 s for Ollama. **Its own page says the gain on an M5 is smaller, about 1.5x**, because MLX already uses the M5's accelerators. No M5 Max figure, and none for a model as large as the one we serve.

## Why it matters here

It answers the question in [Concurrency](concurrency.md) and in [Subagents and specialist LLMs](subagents-and-specialist-llms.md) for the Mac: several small-model agents on one server. It does not replace mtplx for the main model: Qwen4-35B-A3B is not in its list.

## Checks before a run

1. The M5 gain, measured, against mtplx and mlx-lm at 4 and 8 concurrent requests.
2. Tool calls with grammar constraints from pi; prompt reuse per agent.

**Last checked:** 4 Dec 2026. **Recheck when:** a concurrency experiment is scheduled on the Mac.
