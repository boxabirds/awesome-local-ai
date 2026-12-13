# qwen4_fast build folder as the series `v2-q4f031think12k` ran it

**What this is.** The five files that built the engine image every run of the Vidi series `v2-q4f031think12k`
was served by (Qwen4-35B-A3B on one RTX 4090, combination
[`qwen4_fast-think-pi`](../../../../../combinations/qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi/), records in
its [`benchmarks/vidi/`](../../../../../combinations/qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi/benchmarks/vidi/)).
They are kept unchanged, beside the current build folder (`lib/runtime/qwen4_fast/`), because that folder has moved
on since (below). Its own label for this build was `0.3.1-cache-think1`.

**Upstream.** [chenwainuo/qwen4_fast](https://github.com/chenwainuo/qwen4_fast) (Apache-2.0), release v0.3.1, commit
`719172b8bff436db943da9c11b0ec4f8fdcfb8af`. The Dockerfile pins everything else it fetches (release binary, drafter,
tokenizer) by SHA-256, and each patch by SHA-256.

## The files

| File | SHA-256 |
|---|---|
| `Dockerfile` | `f1020eb18660dc0ade50ab532bbff62cbbb2944d553cb0fe66d82a413f2196a5` |
| `entrypoint.sh` | `7af6d75eaa6c97b909915899ceb3aee12b306e7e7bb97c774f25075047cf3e58` |
| `prefix-cache.patch` | `39686b5fa3facda5321266f8119fa842ad98d4c504ae0c1590acadf4761790e1` |
| `prefix-cache-aligned.patch` | `bda625f6310801cad89478311a5370248f2fe5122b134fbacb05950ae2ee2253` |
| `thinking-budget.patch` | `ab6e636aa1bdb1a74ef26bdd9ffcea28bbd232847b701151bb2aee4dbdd45760` |

`tests/qwen4_fast-test.sh` checks the files against this table, and that the launcher's tag for this folder is the
one below.

**The tag.** `lib/qwen4_fast.sh` tags an image from the commit and a hash of these five files. For this folder it
is `awesome-local-ai/qwen4_fast:v0.3.1-719172b8bff4-5a5e3adcc782`, which is the `install_manifest.Q4F_IMAGE` in
every run's `run.json`. The image itself had the digest
`sha256:9958bf874b5ed7a1f0107cef64ea607f82dcc8b52076c8956fa5cfb0487bd1eb` (built 11 Dec 2026 12:33 UTC). **It is not
published**: build it from this folder (below).

## How it was recovered and checked (12 Dec 2026)

These files were never committed in this form: the image was built from a working copy of the build folder before
the backend was committed (commit 844d74937, with the newer patches). They were copied from the working copy the
benchmark machine installed from, and checked three ways:

1. The five files hash to the tag the runs' records name (`5a5e3adcc782…`, the launcher's own computation).
2. Inside the image as run: `/tmp/thinking-budget.patch` and the entrypoint (`/opt/q4f/qwen4_fast-serve`) have the
   SHA-256s above, and every `ARG` pin in the image's history equals this Dockerfile's.
3. The image was built again from this folder alone, with a fresh BuildKit state (no cache), and its engine
   binaries compared with the original's: see **Rebuild** below.

Each run's own server log (kept with the lab, not published) names the binary that served it:
`engine build 'cachealign' (215dd03dd96fe9f1)`, the first 16 characters of the original image's
`qwen4_fast_iq.cachealign`, with `ctx=131072 kv=int8 mode=hybrid thinking_budget=12000`, one start per run.

### Rebuild

Built again on 12 to 13 Dec 2026 from this folder alone (a Nomad batch job, BuildKit with an empty state, so no
layer was reused), digest `sha256:929536568ec5a53ec582696f43c1bfb848913efc7d5bb4f058f889aac5ab33ec`. The engine
binaries, compared with the original image's:

| Binary | Original SHA-256 | Rebuilt SHA-256 | Bytes that differ |
|---|---|---|---|
| `qwen4_fast_iq.src` | `8cd7b221501ec4406543d01d53b87690bf5898821dc57d068a5cbd7acb474366` | `a179766eeebaf9c5eb28ebd3d3ac993ed7907700b974dfe83fc2c4bc8330c821` | 1 of 19,598,752 |
| `qwen4_fast_iq.cache` | `53692ecbc29f5af0e2e8f555b0cdbda9efef7f5b1cbd7680c400905707606ed8` | `5cef71f1d8e7c81dd40f60f925d30c41e4e57d6ef15c80eddae56ee6cb91f4be` | 2 of 19,607,312 |
| `qwen4_fast_iq.cachealign` | `215dd03dd96fe9f1c3c1a82defe350f28f540b584cf521852f1cc5dbf9b263f8` | `f10ba79646ed88efd41580fa6068b3b6079131f2c4e1cbed508ab1833d6309ba` | 1 of 19,607,312 |

**The difference is a file name, not code.** In each binary the differing bytes are inside one string, the name
of nvcc's temporary file in the symbol table (`tmpxft_<process id, hex>_00000000-6_engine_iq...`): for example
`tmpxft_00002471` in the original `cachealign` and `tmpxft_00002476` in the rebuild. The name holds the compiler's
process id, so it changes with every build. Replacing that one name in the rebuilt file with the original's gives
the original file byte for byte, for all three binaries. The sizes are equal.

The project's own release binary (`qwen4_fast_iq.release`), the drafter and the tokenizer are downloaded and checked
against pinned SHA-256s, so they are the same by construction. The Python packages the server needs are
**not pinned** (`pip3 install tokenizers jinja2 numpy`): both images hold tokenizers 0.23.3, jinja2 3.1.6 and numpy
2.2.6 with the same dependencies, but a later build may get newer ones. The CUDA base images are named by tag
(`nvidia/cuda:12.8.1-...-ubuntu22.04`), not by digest, and the system packages are not pinned either.

The patch's own tests ran in the rebuild: 31 tests, 30 passed, 1 skipped (`test_same_as_baseline`: "commit 9f4f8e7
is not available from git here"; the build's checkout has only the release commit). This is the defect the current
folder fixes (below).

## How it differs from the current build folder

| File | Here | Current (`lib/runtime/qwen4_fast/`) |
|---|---|---|
| `entrypoint.sh`, `prefix-cache.patch` | the same | the same |
| `prefix-cache-aligned.patch` | the cache with its checkpoint on a chunk boundary | adds the **drafter-ring fix** (12 Dec 2026): a checkpoint kept a drafter ring that depended on the length of the prompt that took it, so a resumed read left a ring a cold read would not. Replies were not affected; the drafter's acceptance was. So this build's `cachealign` drafts a little worse after a resume than the current one |
| `thinking-budget.patch` | the budget as first written; also touches the project's `README.md` and `ci.yml` (no effect on the image) | two changes to `tools/serve.py`'s behaviour or tests: **the edge case**: a forced close is no longer made when it would take the reply's last token (it left the answer nothing); and the patch's tests find the unchanged server from git's merge base instead of a fixed commit, which this build's shallow checkout does not have |
| `Dockerfile` | pins the two patches above | pins the current patches, and names the checkout's commit `main` so the patch's baseline tests run |

By the current Dockerfile's own account the ring fix changes the drafter's acceptance (speed) and not the replies,
and the edge case matters only when a forced close would take a reply's last token. Whether either changes a
series' score was **not measured**: a series on the current folder is a new series.

## Build it

```bash
Q4F_AS_TESTED=0.3.1-cache-think1 Q4F_BUILD_IMAGE=1 \
  ./install-qwen-4-35b-a3b-ubuntu-nvidia4090-qwen4_fast-think-pi.sh
```

`Q4F_AS_TESTED` makes the installer build and use this folder instead of the current one; the install remembers the
tag, so the server it installs runs this build. Without the installer: `docker build -t
awesome-local-ai/qwen4_fast:v0.3.1-719172b8bff4-5a5e3adcc782 lib/runtime/qwen4_fast/as-tested/0.3.1-cache-think1`.
The build compiles the engine three times with nvcc for five GPU generations; it needs no GPU.
