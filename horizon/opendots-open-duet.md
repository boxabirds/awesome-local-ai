# Self-hosted agent workspaces: OpenDots and Open Duet

**Status:** open question (4 Dec 2026). Added from the owner's notes ("OpenDots", "Openduet"). Nothing installed or run. Both read from third-party write-ups, **not** from the projects' own repositories.
**Kind:** applications above the model server (named agents with roles, memory and routines), not engines or models. They would be clients of a combination, like pi.
**Where they could run:** OpenDots on any host with Node.js, plus Docker for the agents' own computers. Open Duet on a Mac (from source, or an unsigned arm64 DMG). Both would point at a model server on one of the GPU machines.

## What they are

- **OpenDots** (CopilotKit, [github.com/CopilotKit/OpenDots](https://github.com/CopilotKit/OpenDots), MIT by [the write-up read](https://www.scriptbyai.com/opendots-openai-dots-alternative/)): a self-hosted alternative to OpenAI Dots. Specialist agents with their own conversations, shared pages, optional isolated computers, Slack and scheduled work. "Model calls go to an OpenAI-compatible endpoint you configure", so a local server should do; the write-up does not confirm one was tried. **Persistent chat depends on a CopilotKit Intelligence project**, which is a hosted dependency to check before any private data goes in. Single owner; "not presented as a security-audited autonomous agent".
- **Open Duet** ([github.com/Anil-matcha/open-duet](https://github.com/Anil-matcha/open-duet), Apache-2.0 by [the write-up read](https://iphonewired.com/jailbreak/1200287/), 3 Nov 2026): a self-hosted alternative to Claude Duet. **Local models are chat only: no tools, approvals, images or agent computers, and the lead seat must be Claude or Codex.** A different project also called OpenDuet, from CopilotKit, exists; which one the owner meant is not known, and I did not read that one.

## Why it matters here

For a local agent over private personal data, Open Duet as described cannot be led by a local model, which rules it out for that purpose. OpenDots could be, if the hosted thread store can be avoided. Neither replaces pi for coding.

## Checks before a run

1. Read both repositories: licence files, what leaves the machine, whether threads can be stored locally.
2. OpenDots against our model server: tool calls from its agent runtime at our context size.

**Last checked:** 4 Dec 2026. **Recheck when:** the owner says which OpenDuet was meant; OpenDots documents a fully local set-up.
