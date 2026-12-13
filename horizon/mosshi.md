# mosshi (an ssh replacement for agents)

**Status:** open question (13 Dec 2026). Read from its README only; not built, not run. None of the figures below is ours.
**Kind:** not an engine or a model: how a person reaches long-running agent sessions on other machines.
**Sources:** [BasisResearch/mosshi](https://github.com/BasisResearch/mosshi), README read 13 Dec 2026. Created 12 Dec 2026,
Apache-2.0, no releases, 39 stars when read. Lean 4 (the protocol and its proofs), Go (the client), a small C shim.

## What it is, by its README

- Each agent session is held on the server by a daemon (`mosshid`) and reached over UDP across a Tailscale tailnet, as mosh
  does; every byte carries an offset, so after a cut (laptop sleep, network change) both ends resume where they stopped.
- Its makers' figures: 40 busy sessions back in about 0.1 s, against 3 to 5 s for ssh; sessions survive a server reboot.
- A message typed to an agent is delivered exactly once even when the client retries: it checks the agent's own history
  (Claude Code, Codex, opencode) before resending.
- Exactly-once in-order delivery, no stall, bounded memory and resume after reboot are modelled and proved in Lean 4; the C
  shim and the Go client are trusted without proof; encryption and identity come from WireGuard through Tailscale.
- Falls back to plain ssh when it cannot reach a server, and then none of its guarantees apply.

## Where it could help here, and where it would not

- **Would not:** scripted one-shot commands (most of our ssh use), bulk copies (throughput is not what it improves), or a
  connection that fails to open (it falls back to ssh exactly then).
- **Could:** a person watching long interactive agent sessions on remote machines from a laptop that sleeps or changes
  network.
- **Costs:** a new listening daemon on each machine, from a project two days old, holding sessions that can reach personal
  data; the allowlist admits tailnet users and devices.

## Checks before a trial

One machine only, the daemon's allowlist limited to the owner's devices; reconnect after laptop sleep against ssh; the
exactly-once claim tested by cutting the network mid-message.

**Last checked:** 13 Dec 2026. **Recheck when:** a first release, or the owner wants a trial.
