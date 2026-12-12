# Interim recommendation: which local AI PC to use first (10 Oct 2026)

Decision asked for: which machine to use first for the next day, judged on (1) best score across successful series, (2) speed, (3) ability to work above 128k context (the owner's theory: only practical with flash-next builds).

**Recommendation: the Strix Halo box with gufo and OpenCode (`qwen/3.8/flash-next/ubuntu/strix-halo-128GB/gufo-opencode`).** Quality does not separate the candidates, and nothing has tested the 128k theory.

## What the data shows

Metric: score of record, `finalize.json` `score` (held-out tests passed of 75, suite `vidi-v2.0-pre2`), runs with `rescore: done`. Checked against `rescore/vidi-v2.0-pre2/rescore.json` (iq3xxs r2: 74 in both). The live gate figure in `summary.md` runs 0-2 lower and is not the score of record. Wall-clock is the sum of per-story `metrics.json` `agent.seconds` over the 11 stories of a run, in minutes. Runs flagged or unscored (`flagged`, stopped, failed, still running) are left out.

| Stack (machine) | Scored runs | Median | Range | Median wall-clock |
|---|---|---|---|---|
| gufo + OpenCode (Strix Halo) | 2 | 71 | 70-72 | 876 min |
| llama.cpp IQ3_XXS + pi (M5 Max) | 2 | 71 | 68-74 | 1520 min |
| mlx-serve + pi (M5 Max) | 7 | 70 | 66-72 | 1171 min |
| gufo + pi (Strix Halo) | 10 | 67.5 | 58-74 | 842 min |
| Qwen3.8 27B dense, llama.cpp + pi (RTX 4090) | 2 | 67 | 66-68 | 965 min |
| Swift 1.5 27B, llama.cpp + pi (RTX 4090) | 9 | 62.5 | 56-72 | 551 min |

Left out as broken, not as results: Swift 1.5 r5 (1/75), the Qwen3.6 gufo fork (0-1/75, three runs), mtplx (0/75), Strata (25/75, one full run).

### Score

Tied. The spread inside one stack (gufo + pi: 58 to 74) is larger than the gap between stacks. The highest single scores (74, for gufo + pi r5 and llama.cpp IQ3_XXS r2) are single draws. The flash-next stacks beat the 27B dense stacks by roughly 3 to 8 points of median.

### Speed

- Of the flash-next stacks, gufo + OpenCode is the fastest per run (median 876 min). The gufo + pi figure of 842 min mixes two eras: the five early runs (about 450-660 min) scored lower; the five `gufo05` runs took 1020-1350 min.
- The only measured long-prompt speeds are gufo's on this machine (27 Sep 2026, `benchmarks/gufo-eval/test-a.sh`): at a 120k prompt, prefill 1,228 tok/s against 172 for llama.cpp, decode 38.8 tok/s against 23.0 (greedy, thinking off, the kindest case for MTP drafting).
- mlx-serve has no measured speeds in this repo. Its `profiles.tsv` says nothing in it was measured; the README's decode and prefill figures are the vendor's claims. The M5 Max runs were thermally throttled in 79-94% of conditions samples.

### Above 128k

Untested. Every run has `context_limit` 131072. mlx-serve runs compacted 43-65 times per run, so the 128k wall is hit constantly. By architecture the theory is plausible (12 full-attention layers, 2 KV heads, about 27 KB of KV per token, so 262k is about 7 GB; the model supports 262,144 positions), and a 27B dense model on a 24 GB card cannot match that. No benchmark run has gone past 131072. The nearest measurement is gufo's 120k-prompt test above.

### Weak points of the recommendation

- Only two scored gufo + OpenCode runs.
- gufo issue 304 (a tool call sometimes returned as text) is open; the harness continues the session when it happens.
- The gufo + OpenCode runs show 0 compactions; the records do not explain why.

## Open decisions

1. **Problem:** the Strix box is mid-run (`v2-gufoopencode-r3`, started 08:18 BST on 10 Oct; story 5 done at the last commit). The launcher allows one model server at a time, so it cannot be used and left to finish.
   **Recommended solution:** let r3 finish first; it gives a third scored run for the stack being relied on.
   **Proposed actions:** (a) wait for r3, no approval needed; (b) cancel r3 and use the box now, needs the owner's approval and costs a partial run.
2. **Problem:** the Mac is the fallback, but the records do not show whether it is idle (`iq3xxs-r3` status says "started"; the last commit says story 4 was ended by the operator).
   **Recommended solution:** if a machine is needed immediately, use the Mac with mlx-serve: most runs (7), tightest spread, no tool-call-as-text bug.
   **Proposed actions:** (a) the owner confirms the Mac is free; (b) accept unmeasured long-context behaviour and thermal throttling.
3. **Problem:** the >128k theory has no data and is the factor most likely to change the choice.
   **Recommended solution:** one 200k-prompt probe per machine (`benchmarks/perf/ctxprobe*.sh`, `run-niah.sh`) before trusting either above 128k.
   **Proposed actions:** queue the probes at the next gap between runs; needs the owner's go-ahead because it uses the machines between runs.
