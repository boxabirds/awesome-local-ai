# AX Engine SGLang (accepted-prefix state replay)

**Status:** gated (21 Dec 2026). A stock-versus-replay comparison needs access to a supported CUDA device and an endpoint smoke test.
**Machine:** Jetson Thor, the measured reference. RTX 5090 with the compatible NVFP4 target is a separate reproduction option. The current RTX 3090 and 4090 combinations are outside the add-on's documented device scope.

## What it is

AX Engine SGLang is an Apache-2.0 add-on that runs with stock SGLang as the serving framework. AX replays the accepted DFlash2 draft prefix to reconstruct Gated DeltaNet recurrent state after target verification. The published benchmark used SGLang 1.0.0, Qwen3.8-27B NVFP4, a matching DFlash2 drafter and stock and replay block size 8.

On AutomatosX’s Jetson Thor analysis (120 W mode, 128 greedy output tokens per request), the behavior changed with load:

| Concurrent requests | Stock output tok/s | AX replay output tok/s | Exact greedy output pairs |
| --- | ---: | ---: | ---: |
| 4 | 81.24 | 91.48 (+12.6%) | 20/20 |
| 8 | 114.76 | 139.96 (+22.0%) | 18/20 |

Throughput is aggregate HTTP output tokens per second. At four requests each path made 758 request-level verifications. At eight, the 2,266-token input accounted for all 43 fewer verifications and both divergent outputs. This is project-run endpoint evidence. No score is available under this repository's coding-agent benchmark.

![Original Jetson Thor chart, with stock SGLang and AX routes at four client counts](https://raw.githubusercontent.com/defai-digital/ax-engine-sglang/16bc3411c3932c6b273f9ec220913659056cd0cd/docs/figures/jetson-thor-sglang-v1-throughput.svg)

## Checks before a run

1. Use a supported CUDA host and smoke-test both endpoints with the same target, drafter and declared pinned SGLang runtime.
2. Match the model revision, tokenizer, output budget, draft block and KV allocation. Run the four-client workload first and record exact generated token IDs and verification rounds.
3. Repeat the 2,266-token request alone and in the mixed batch. Record the first differing token position and verification work for each request.
4. Exercise real client tool calls and multi-turn behavior before proposing a scored agent combination. A coding-agent comparison would need the repository’s agreed test procedure and independent runs.

## Confounds

The published Jetson test used 23–2,266 input tokens, with a 4,096-token context window. It does not establish behavior for the long-context workloads in other local combinations. Do not transfer the Thor figures to a different GPU, quantization or checkpoint, or use tree verification as the matched replay lane.

**Last checked:** 21 Dec 2026 (public source and project benchmark). **Recheck when:** a supported GPU is available and the two endpoints can pass the same smoke test.

Sources: [supported hardware and launcher](https://github.com/defai-digital/ax-engine-sglang#supported-platforms) · [pinned benchmark configuration and report](https://github.com/defai-digital/ax-engine-sglang/blob/16bc3411c3932c6b273f9ec220913659056cd0cd/results/sglang_v1_stock_vs_ax_thor_2026-12-10/REPORT.md).
