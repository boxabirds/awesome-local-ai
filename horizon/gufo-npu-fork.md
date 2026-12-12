# gufo fork with XDNA2 NPU support (mikealanni)

**Status:** parked (4 Dec 2026): it runs only on AMD Strix Halo. Added from the owner's notes ("Gufo + npu"). Nothing built or run.
**Kind:** an engine fork, alongside [gufo 0.5](gufo-0.5.md) and the [Q6dense fork](gufo-qwen3.6-35b-a3b.md).
**Where it could run:** an AMD Strix Halo machine (Ryzen AI MAX+ 395, Radeon 8060S, ROCm/HIP plus the XRT stack) and nothing else. **Not** the RTX cards, the Sparks or the M5 Max.

## What it is

[mikealanni/gufo](https://github.com/mikealanni/gufo), branch `fork-enhancements`, a fork of gufo-org/gufo, MIT, 113 stars. Read from the repository page once.

- The NPU computes block-float 8-bit products for the leading output columns of a projection while the GPU does the rest; opt-in. A GPU-free "pure NPU engine" for small models. An agent cache and an OpenCode plugin.
- Models listed include Qwen4-35B-A3B, Qwen3.8-27B, Flash-Next, Inkling 2 Mini, Flint and GLM-5.3 Flash.
- Its own warning: GPU and NPU together can hang the machine unless the GPU fabric clock is held; a hang needs a power cycle.

## Whose figures

The author's: Qwen3.8-27B prefill at 8K 806 tok/s with the NPU against 629 without; Flash-Next prefill 2,128 against 1,814; Qwen4-35B-A3B decode 78 to 101 tok/s with MTP.

## Why it matters here

The NPU gain is in prefill (about 17 to 28% by the author), which is what a long-context agent waits on. Related: [the halogen harness note](halogen-strix-halo-harness.md), which uses the NPU for sidecar models instead.

**Last checked:** 4 Dec 2026. **Recheck when:** a Strix Halo machine is in use for benchmarks.
