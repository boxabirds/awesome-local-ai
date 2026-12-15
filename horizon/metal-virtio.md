# metal-virtio: Metal GPU compute inside Linux arm64 VMs and containers on Apple silicon

**Status:** open question (15 Dec 2026), added at the owner's request. Read from its README only; not built, not run.
Every figure below is its author's.
**Kind:** not an engine or a model: a way to run Linux engines (llama.cpp's Metal backend, MLX, TensorFold's Linux arm64
Metal build) on a Mac's GPU from inside a Linux container, VM or Kubernetes pod.
**Source:** [defilantech/metal-virtio](https://github.com/defilantech/metal-virtio), Apache-2.0, C++ and Swift, created
5 Dec 2026, releases v0.1.0 (5 Dec) and v0.2.0 (13 Dec), 20 stars and 13 open issues when read. The author calls it a
prototype: wire format, tools and patches will change, and it is not part of apple/container.

## What it is, by its README

- A custom virtio-gpu device written in Swift on macOS 27's `VZCustomVirtioDevice`. The guest drives it with the stock
  Linux `virtio_gpu` driver (no guest kernel patches, but a guest kernel with that driver enabled; the project ships one,
  in 4 KiB and 16 KiB page builds), and the host runs the work on Metal.
- Works in a plain VM, in apple/container 1.7.1 with five patches (`container run --gpus all`), and as a `container
  machine` joining a Kubernetes cluster as a GPU worker.
- Needs macOS 27 and Xcode 26.4 or later. Tested by the author on an M5 Max 128 GB and an M6 32 GB, both macOS 27.2.1.

## Its claims (the author's measurements)

| | |
|---|---|
| llama.cpp correctness | `test-backend-ops` 19,266 of 19,266 pass in the guest; greedy output byte-identical to native |
| Speed, llama.cpp | Qwen3.8-27B Q4_K_M on an M5 Max: 25.15 t/s in a VM, 25.36 in a container, against 25.45 native |
| Speed, our model | Qwen4-35B-A3B 8-bit through TensorFold in a 16 GB Linux container on an M5 Max: 98.44 t/s against 101.23 native (97.2 %), token-for-token identical; Python MLX far slower in the guest (25 to 39 t/s against 67 native) |
| Long context, our model | Qwen4-35B-A3B UD-Q4_K_XL with MTP at a 524,288-token context from a Kubernetes pod: generation 95 to 97 % of native, prefill 88 % at depth 0 and 97 % at 32K |
| Isolation | a forged GPU address read nothing from another guest context's buffer |

## Why it matters here

- **Nomad and the Mac.** Our rule is that every workload is a Nomad job, but quintus runs its engines natively (MTPLX,
  splash, qwen4-metal4) outside any container, and Nomad on macOS has no GPU isolation. If Linux engine images could use
  the Mac's GPU from a container, quintus could take GPU jobs the same way the NVIDIA nodes do: images from our registry,
  one driver, holds by Nomad. That is the gap this could close.
- **Mac-native engines are not covered.** MTPLX, splash and qwen4-metal4 are macOS programs; this helps only engines with
  a Linux arm64 Metal path (llama.cpp, MLX, TensorFold as listed). Our fastest Mac engines would stay native.
- **Fits:** quintus (M5 Max 128 GB) runs macOS 27.2.1 (read 15 Dec 2026), the same as the author's tested machine.

## Checks before a trial

1. Build the patched apple/container 1.7.1 and the guest kernel on a Mac other than quintus first, or on quintus only in a
   pause between dbench runs: it replaces the user's container services while it runs.
2. llama.cpp on Qwen4-35B-A3B UD-IQ4_XS in a container against native on the same Mac: our grid at 8K / 34K / 128K,
   prefill and decode, one caller.
3. Whether a Nomad job can launch it (`--gpus all` needs the patched tool; Nomad's driver for apple/container is
   unchecked).

**Confounds:** the author's figures use files and engines we do not run in dbench (TensorFold, Q4_K_XL, Q4_K_M); a
prototype whose patches will change.

**Last checked:** 15 Dec 2026. **Recheck when:** a release that lands in apple/containerization, or the owner wants the
trial.
