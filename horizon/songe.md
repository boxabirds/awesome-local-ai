# Songe (a LoRA trained from your agent's conversations, on idle compute)

**Status:** candidate (4 Dec 2026). Added from the owner's notes ("Conversation based fine-tuning"). Nothing installed or run.
**Kind:** a training tool that sits between an agent and a model server; not a combination, but it would produce one (base model plus adapter).
**Where it could run:** training needs an NVIDIA or AMD GPU (PyTorch) or Apple silicon (MLX), so the RTX 4090 and RTX 3090 desktops, the RTX 5090 Laptop machine under WSL, and the M5 Max. Tested end to end by the project on LM Studio (macOS) and vLLM (Linux) only. The Sparks are not mentioned. The CPU-only server could proxy and record, not train.

## What it is

[sous-labs/songe](https://github.com/sous-labs/songe), Apache-2.0, Python, 1.3k stars, 293 commits. Read from the repository page once; its hardware document was not read.

- An OpenAI-compatible proxy records sessions. When idle it finds corrections, stated rules, retries and tool errors, has the model write practice scenes ("your real conversations are never trained on"), trains a LoRA by self-distillation (the base model teaches itself), and serves the new adapter only if it wins more comparisons than it loses on your own conversations.
- A "Quick Dream" only adds preferences to the instructions; a "Deep Dream" trains.
- Works with llama.cpp, vLLM, mlx-lm (adapter beside the base), LM Studio and Ollama (merged copy). **pi and OpenCode are set up automatically.**
- One hardware example: Qwen3.8-Flash-Next trains on a single 32 GB GPU with experts at 4 bits in RAM. No general VRAM minimum on the page; nothing for a 24 GB card or for the model we serve.

## Why it matters here

It joins three interests: fine-tuning, the pi coding agent, and keeping personal data on our own machines. Optional distillation from a frontier API exists; for private data that must stay off.

## Checks before a run

1. Whether a Deep Dream of Qwen4-35B-A3B fits a 24 GB card, from its hardware document.
2. Where recordings are stored, and that nothing leaves the machine with the frontier option off.
3. The adapter loads in llama.cpp beside our GGUF; score the stories with and without it.
4. A proxy in the request path changes prompt caching and timing; measure both.

**Last checked:** 4 Dec 2026. **Recheck when:** a fine-tuning experiment is scheduled.
