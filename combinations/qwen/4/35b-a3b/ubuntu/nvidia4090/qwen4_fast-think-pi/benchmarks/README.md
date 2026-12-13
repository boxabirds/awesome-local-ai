# Measured results: Qwen4-35B-A3B / RTX 4090 / qwen4_fast with a thinking budget / pi

## Vidi series `v2-q4f031think12k` (11 to 12 Dec 2026)

Five runs of the [Vidi](../../../../../../../../benchmarks/vidi/README.md) benchmark (canvas scope: stories 1 to 5
and 7 to 12, 75 held-out tests) on this combination, one after another on one machine. Each run's records are in
[`vidi/v2-q4f031think12k-r1/`](vidi/v2-q4f031think12k-r1/) to `-r5/`, published the way every run in this repository
is (below).

| Run | Started (UTC) | Harness release | New work | Cumulative (live) | Score of record |
|---|---|---|---|---|---|
| r1 | 2026-12-11 16:05 | `harness-v2026.11.08.1` | 66/71 | **70/75** | 71/75 |
| r2 | 2026-12-11 22:05 | `harness-v2026.11.08.1` | 66/71 | **72/75** | 74/75 |
| r3 | 2026-12-12 04:09 | `harness-v2026.11.08.1` | 63/71 | **71/75** | 72/75 |
| r4 | 2026-12-12 10:00 | `harness-v2026.11.08.1` | 64/71 | **69/75** | 70/75 |
| r5 | 2026-12-12 17:19 | `harness-v2026.12.12.1` | 63/71 | **67/75** | 68/75 |

- **New work** and **Cumulative (live)** are each run's own `summary.md`: the held-out suite run after every story
  against the code as the agent left it. **Score of record** is `finalize.json` `score`: the final build re-scored
  three times with the suite at the pack's tag (`rescore/vidi-v2.0-pre2/`), passing the harness's live-against-record
  guard in every run. Both are the harness's figures; none was added up by hand.
- Every story of every run ended `DONE`. All five ran under pack `vidi-v2.0-pre2`, sandbox enforced.
- **r5 ran under a newer harness release** than r1 to r4: the node takes the newest release when a run starts, and
  `harness-v2026.12.12.1` was cut between r4 and r5. Its changes, read from the diff between the two commits: High
  Power mode is no longer read as Low Power, a story's wait for a fit machine has a limit, qwen4_fast's settings are
  recorded in `run.json`, the agent's sandbox replaces a link at the run's temporary folder with a folder, and the
  lake's paths are matched through links. No change was found to the prompts, the agent's client or the held-out
  scoring, so r5 is listed with the others; the difference is stated rather than hidden.

### Conditions

| | |
|---|---|
| Machine | Intel i9-13900F, 62 GB, one NVIDIA RTX 4090 24 GB; Ubuntu 22.04.5, kernel 6.8, driver 580.159.03 (`run.json` `host`, `identity.drivers`) |
| Engine | qwen4_fast v0.3.1 (commit `719172b8bff4`), image `awesome-local-ai/qwen4_fast:v0.3.1-719172b8bff4-5a5e3adcc782`, built from [`lib/runtime/qwen4_fast/as-tested/0.3.1-cache-think1/`](../../../../../../../../lib/runtime/qwen4_fast/as-tested/0.3.1-cache-think1/README.md), **not** from the current build folder |
| Engine build | `cachealign` (the prompt cache with its checkpoint on a chunk boundary) |
| Server | 131,072-token window, 8-bit context store, drafter on (`hybrid`), reasoning effort `low`, thinking budget 12,000 tokens per reply; reply limit 32,768; sampling left to each request |
| Weights | Unsloth `Qwen4-35B-A3B-GGUF` UD-IQ4_XS, two parts, revision `85a51187d937d87d799be9a10fa30732ee31432c`, repacked by the engine's own tool at each start (sizes and SHA-256 in [`../config.sh`](../config.sh)) |
| Agent | pi 1.9.0 (`run.json` `client_version`), the harness's prompts, one fresh session per story |
| Harness | as in the table; commits `d4da0f650` (r1 to r4) and `a2bf661d8` (r5) |

**Where each of these comes from.** r5's `run.json` records the engine's whole command line (`identity.server_command`,
`engine_settings`). r1 to r4 ran under the older release, which did not read it: their `engine_settings` say
`unknown`, and the image tag in `identity.install_manifest.Q4F_IMAGE` is what ties them to the build. The tag is
derived from the hash of the five build files, and it is the same in all five runs. The engine's own log of each run
(kept with the lab, not published) shows one start with `build=cachealign ctx=131072 kv=int8 mode=hybrid
thinking_budget=12000`, served by the binary whose SHA-256 begins `215dd03dd96fe9f1`: the `cachealign` binary of the
image the as-tested folder describes. That log also counts the replies whose thinking the budget ended
(`think_budget_hit=1`): 46, 45, 81, 13 and 10 in r1 to r5.

### What each run folder holds, and what it leaves out

The same files as every published run ([`benchmarks/reference/vidi/opus-5.5/`](../../../../../../../../benchmarks/reference/vidi/opus-5.5/README.md)
and the other combinations), chosen by the harness's own rules
([`publicise.py`](../../../../../../../../benchmarks/spec-bench/harness/publicise.py)); each folder's `.gitignore`
lists what stays out.

- **Published:** `run.json`, `summary.md`, `metrics.json` (held-out results as counts), `finalize.json`,
  `run-status.json`, `server-health.json`, `workspace-git-log.txt`, `workspace.bundle` (the agent's code: its
  repository with a `story-NN` tag per story), and per story `prompt.md`, `base-commit`, `gate.json` (the agent's
  own checks) and `accept-summary.json` (held-out counts); the final re-score's `rescore.json`, `per-story.md`,
  `metrics.json` and per-story `accept-summary.json`.
- **Withheld, as for every run:** held-out detail (`accept.json`, `accept-report.json`, `heldout-detail.json`,
  `summary-detail.md`, screenshots and test artefacts), which would give away the private suite; the agent's
  conversation logs and working folder, which the lab's store keeps; machine bookkeeping (`progress.json`,
  `current_story`, `work_dir.txt`, `conditions.jsonl`).
- **Withheld here in addition:** the engine's log, `server.log` (its figures are quoted above).
- **Generalised:** the agent's test output quotes absolute paths in the benchmark machine's home folder. Every
  `/home/<user>` (and `home/<user>`, as the test runner prints it) was replaced by `~`, mechanically, in each
  `metrics.json`, the re-score's `metrics.json` and every `gate.json`. Nothing else was edited. No file had to be
  left out because it could not be generalised.
- **Checked before publishing:** no held-out test title in any file (`publicise.leaks_in_file` against every tagged
  version of the private suite), no file over its size limit, no machine name, address, user path or e-mail in the
  records or in any object of the code bundles (whose commits are by `agent <agent@localhost.invalid>` and
  `vidi-agent <agent@vidi.invalid>`).

### Rerun it

What you need: Linux, one 24 GB NVIDIA card (measured on an RTX 4090), the NVIDIA Container Toolkit, about 32 GB of
disk for the weights and 21 GB more in Docker's storage at each start, and **access to the private repository that
holds the held-out suite** (see below).

1. **Engine image, as tested.** In a checkout of this repository:

   ```bash
   Q4F_AS_TESTED=0.3.1-cache-think1 Q4F_BUILD_IMAGE=1 \
     ./install-qwen-4-35b-a3b-ubuntu-nvidia4090-qwen4_fast-think-pi.sh
   ```

   This builds the image from the kept folder (nvcc inside NVIDIA's CUDA 12.8 image; every download checked against
   a pinned hash), tags it `awesome-local-ai/qwen4_fast:v0.3.1-719172b8bff4-5a5e3adcc782`, and installs the
   combination with that image. The weights (above) are downloaded at the pinned revision and checked against the
   sizes and SHA-256s in `config.sh`, unless `~/models/unsloth/Qwen4-35B-A3B-GGUF@85a51187d937/UD-IQ4_XS/` already
   holds them. The compiled binaries will not be byte-identical to ours: see that folder's README, **Rebuild**.
   Without `Q4F_AS_TESTED` you get the current build folder, which has two later fixes: that is a different engine,
   and a series on it is a new series.
2. **Agent.** pi 1.9.0 (`@earendil-works/pi-coding-agent`), as recorded.
3. **Benchmark.** Clone the private repository next to this one, then run
   `benchmarks/spec-bench/harness/setup-node.sh` (it checks your tools, pins the pack to `vidi-v2.0-pre2` and proves
   that the agent's sandbox hides the suite), then:

   ```bash
   benchmarks/spec-bench/harness/run.sh qwen4-35b-a3b-q4f-think --scope canvas --run-id <your run id>
   ```

   The harness starts the server itself (`qwen4-35b-a3b-q4f-think-server`, effort `low`, the combination's default
   profile) and writes the run to `vidi/<your run id>/` here. Each of our runs took about six hours (r1: 16:05 to
   22:04 UTC). `run.sh` from a checkout runs that checkout's harness, and dbench runs the **newest** harness
   release, so neither gives you `harness-v2026.11.08.1` by itself. dbench makes a release folder with `git archive`
   of the tag and a `RELEASE.json`, and runs it with `SPEC_BENCH_RESULTS_ROOT` naming the checkout
   ([harness manual, section 4](../../../../../../../../benchmarking/docs/components/harness.md)); doing the same by
   hand should give you that release, but **we have not run a series that way**.
4. **Score.** The harness scores as it goes, and at the end re-scores the final build with the suite at the pack's
   tag (`finalize.py`). Compare your `finalize.json` `score` and `summary.md` with the table above.

**Re-score our runs, not rerun them.** With the private repository: `uv run
benchmarks/spec-bench/harness/rescore.py <run folder> --code <run folder>/workspace.bundle --final` scores our code
against the same suite. Without it, the bundles still give you every story's code (`git clone workspace.bundle`,
`git checkout story-NN`), and the agent's own checks are in `gate.json`.

### What an outsider cannot do

- **Score anything against the held-out suite without access.** The v2 suite is private, on purpose (the protection
  against contamination: [`benchmarks/vidi/README.md`](../../../../../../../../benchmarks/vidi/README.md)). Access is
  given on request to the repository's owner. Without it the harness falls back to the old public v1 suite, whose
  scores are **not comparable** with these.
- **Pull our image.** It is not published; build it (step 1).
- **Get our binaries byte for byte.** Our own rebuild differs from the original in one name only, nvcc's temporary
  file name in each binary's symbol table (1 or 2 bytes); with that name put back, all three are identical. The
  Python packages and base images are not pinned, so a later build may differ more (see the as-tested README).
- **Read our engine logs or the agents' conversations.** They are kept with the lab, not here; the counts quoted
  above are from them.
- **Expect the same score.** Five runs of one setup on one machine scored 67 to 72 live: a single rerun is one draw.
