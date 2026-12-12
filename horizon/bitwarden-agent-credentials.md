# Self-hosted Bitwarden for agent credentials

**Status:** open question (4 Dec 2026). Added from the owner's notes ("Agent security: self-hosted bit warden"). Nothing installed. Read from search results that summarise Bitwarden's own posts; **no primary page was read**, and self-hosting requirements were not checked.
**Kind:** security tooling round an agent, like [MXC](mxc.md); not a combination.
**Where it could run:** a vault server on the CPU-only server class (its memory needs against 16 GB were not checked); the agent side wherever pi runs.

## What it is, as far as read

- **Bitwarden MCP server** (announced Jul 2025): connects an assistant to the Bitwarden CLI on the user's own machine. Bitwarden's own text recommends using it with a local model.
- **Agent Access SDK** (blog of 5 May 2026): just-in-time credential access with a human approval, where the credential is injected into the agent's action and the agent does not see the vault in plain text.
- **Secrets Manager** for scripts and services that need recurring access.

All of this is the vendor's description.

## Why it matters here

A private personal-data agent needs logins, and today a secret given to an agent sits in its context or its environment. Injection with approval fits the least-privilege rule this repository already works to. The MCP server as described is the weaker form: the model can ask for any item the CLI session can read.

## Checks before a run

1. Read Bitwarden's own documentation: does Agent Access work against a self-hosted server, and under which licence?
2. What the agent process can read after an approval, tested with a canary secret.

**Last checked:** 4 Dec 2026, search results only. **Recheck when:** the personal-data agent is being designed.
