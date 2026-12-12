# Langfuse (self-hosted tracing and evaluation for agents)

**Status:** open question (4 Dec 2026). Added from the owner's notes. Nothing installed.
**Kind:** observability tooling; not a combination. It overlaps what the harness already records (steps, tokens, the conversation database).
**Where it could run:** the CPU-only server, by Docker Compose ("your own machine or a single virtual machine"). The README read does not give memory needs; its stack is commonly several services (a database, an analytics store, a queue), so **whether it fits in 16 GB beside the other services is not checked**.

## What it is

[langfuse/langfuse](https://github.com/langfuse/langfuse) (README read once): an "open source AI engineering platform" for agent evaluation and observability, built on OpenTelemetry: tracing, prompt management, evaluations, dashboards, and a beta gateway that any OpenAI or Anthropic client can be pointed at. MIT except the `ee` folders. 38.2k stars. "Since January 2026 we're part of ClickHouse." **Self-hosted instances send usage statistics to a third party by default**; `TELEMETRY_ENABLED=false` turns that off.

## Why it matters here

- For the benchmark: little. The harness has its own parsers and records, and a second store of the same traces is two things to keep equal.
- For the operator chat model and a personal-data agent, which have no harness: a place to see every call, its tokens and latency. Traces of a personal-data agent are personal data, so it would have to be self-hosted with telemetry off.

## Checks before a run

1. Its documented minimum resources against the CPU-only server.
2. Telemetry off, and no other outbound connection.
3. Whether pi can emit OpenTelemetry, or the gateway sits in the request path (which changes timing).

**Last checked:** 4 Dec 2026. **Recheck when:** an agent outside the harness is in regular use.
