#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/ubuntu/dgx-spark/tqllm-pi/config.sh
#
# Qwen4-35B-A3B on an NVIDIA DGX Spark (GB10: Arm CPU, Blackwell GPU sm_121,
# 128 GB unified memory) under DGX OS (Ubuntu 24.04), served by tqLLM 3.1.0
# (https://github.com/turbo-tan/tqllm, Apache-2.0) from its makers' own
# container image, driven by pi. The same file, image and launcher as the
# nvidia4090/tqllm-pi combination; what differs is the machine.
#
# This file is DATA. All the logic lives in lib/ (lib/tqllm.sh,
# lib/runtime/server-tqllm.sh).
#
# NOT YET RUN THROUGH THIS INSTALLER. What is behind it: this engine release,
# this image (its arm64 build) and this GGUF file were started on a DGX Spark
# (2026-12-11 and 12) with the same server options the launcher passes, but by
# another tool and WITH THINKING OFF. See profiles.tsv and help.txt for what
# was measured, what failed, and which settings are from the engine's
# documentation only.

# ---- identity -------------------------------------------------------------
INSTALL_ID="qwen4-35b-a3b-tqllm"
DISPLAY_NAME="Qwen4-35B-A3B (tqLLM)"
MODEL_DISPLAY_NAME="Qwen4-35B-A3B UD-IQ4_XS"
ROOT_ENV_VAR="QWEN4_TQLLM_ROOT"

# Not offered by ./install.sh as the automatic best fit for a DGX Spark until
# it has been run through this installer on one. It is still listed as
# compatible and installable by name.
AUTO_SELECT=0

# ---- platform -------------------------------------------------------------
TARGET_OS="ubuntu"
TARGET_OS_VERSION="24.04"                 # DGX OS 7 is Ubuntu 24.04
ACCEL="cuda"                              # -> lib/accel/cuda.sh
BACKEND="tqllm"                           # -> lib/tqllm.sh
CLIENT="${CLIENT:-pi}"

# Docker and the NVIDIA Container Toolkit are checked (not installed) by
# lib/tqllm.sh; DGX OS ships both.
SYSTEM_PACKAGES=(curl python3)

# Unified memory: nvidia-smi reports no device memory on a GB10, so
# lib/accel/cuda.sh takes MemTotal. NOT A MEASUREMENT of what the default
# profile needs (that was not read): the server's process held 27,122 MiB at
# a 32,768 window, and this floor only says "a machine of that class".
MIN_DEVICE_MEM_MIB=48000
# The engine's makers: "an NVIDIA driver (580 or newer)". The image's base is
# nvidia/cuda:13.0.1 (their Dockerfile); the hard gate is what nvidia-smi says
# the driver supports, checked by lib/tqllm.sh.
MIN_DRIVER_VERSION=580
TQLLM_MIN_HOST_CUDA="13.0"

# The image's arm64 build is compiled for sm_121, the GB10 (the makers'
# Dockerfile), which is what this was started on.
ACCEL_ARCHS_VERIFIED="121"

# ---- engine and image -----------------------------------------------------
# The release, and what its server calls itself in /health (read from the
# running server on 2026-12-11); the installer's smoke test compares.
TQLLM_VERSION="3.1.0"
TQLLM_ENGINE_ID="9510d82"

# The makers' published image, by digest: the multi-architecture index of
# 3.1.0 (x86-64 and arm64), read from the registry on 2026-12-11. Nothing is
# built. The installer uses it if it is already on the machine and pulls it
# by this digest otherwise. A copy kept in a registry of your own is named at
# install with TQLLM_IMAGE=<your-registry>/<name>@<the same digest>.
TQLLM_IMAGE_REF="ghcr.io/turbo-tan/tqllm@sha256:9c27ca0733064700039438c03fa7b6af83950fb4aee360ef975bc42e3f7fff4c"

# The server options this combination fixes, as its makers' one published line
# for this file on a 24 GB card has them (docs/BENCHMARKS.md, "1x RTX 3090":
# `--qsa-from 4096 --exact on`; their documentation recommends nothing else
# for a GB10) and as every figure here was measured:
#   --exact on       the engine's own default, passed anyway so a run's record says it
#   --qsa-from 4096  past this many remembered tokens a step attends the blocks
#                    the model's own indexers pick, not everything. The engine's
#                    default on CUDA is 2048.
TQLLM_EXACT="on"
TQLLM_QSA_FROM="4096"

# Drafts a step. Empty: the engine's own (adaptive, up to five with one
# request). DRAFT_MAX=<1-15> fixes it for a run.
TQLLM_DRAFT_MAX_DEFAULT=""

# A limit on the container's memory, in megabytes (docker --memory). On a
# GB10 the memory is shared by processor and GPU, and the engine plans from
# what the limit leaves. 100,000 MB is the limit every figure here was
# measured under (of about 124,600 MB on the machine); with another limit, or
# none, the engine may decide differently and nothing here was measured.
# TQLLM_MEMORY_MB=<n> sets another for a run.
TQLLM_MEMORY_MB_DEFAULT="100000"

# ---- weights --------------------------------------------------------------
# Unsloth's two-part UD-IQ4_XS GGUF, read by the engine AS IT IS: nothing is
# repacked or converted on disk. It is the file the qwen4_fast combinations
# beside this one use (the same repository, revision, sizes and hashes), so a
# machine that has it for one has it for the other.
#
# The installer first looks for the files in a models folder the machine
# already keeps -- TQLLM_MODELS_DIR, default $HOME/models -- under
# <org>/<repo>@<first 12 characters of the revision>/, and uses them there
# without downloading when their sizes match. Otherwise it downloads them into
# its own cache (TQLLM_MODEL_CACHE).
#
# path | bytes | sha256. Sizes and hashes are the Hub's, read from its API at
# this revision on 2026-12-10. Part 1 (the model, its tokenizer and its MTP
# block) first, then part 2 (the per-layer token table).
TQLLM_GGUF_REPO="unsloth/Qwen4-35B-A3B-GGUF"
TQLLM_GGUF_REVISION="85a51187d937d87d799be9a10fa30732ee31432c"
TQLLM_GGUF_FILES="
UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf|20516282464|513d029c8c267ee07c9d6742dd9958629bb73d4046604524ce3a6734b813120c
UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf|11520258240|419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4
"

# ---- serving --------------------------------------------------------------
# The name the server is started with (--name) and lists at /v1/models.
MODEL_ALIAS_DEFAULT="qwen4-35b-a3b"
DEFAULT_PROFILE="coding"

# Greedy unless a request sets a temperature; the launcher passes no sampling
# flags. This value is informational only.
SAMPLING_THINKING="per request"

# Thinking is off in the engine and in its image unless asked. This
# combination starts the server with thinking ON at effort `low`, as the other
# benchmark combinations for this model run:
#     REASONING=on  and  --reasoning-effort low
# BOTH ARE FROM THE ENGINE'S DOCUMENTATION AND HAVE NOT BEEN STARTED BY THIS
# REPO (docs/reference/options.md at v3.1.0: `--reasoning on|off`,
# `--reasoning-effort low|medium|xhigh`, "effort hint for the template").
# What was seen running: thinking off by default, and a request turning it on
# and off for itself (chat_template_kwargs.enable_thinking). The first start
# must check that a request naming nothing thinks, and at this level.
# `medium` is in that list but not offered: the server reads a REQUEST's
# reasoning_effort of medium as no thinking (its tools/serve/session.hpp), and
# what the flag does with it was not read. `high` is not in the list at all.
# THINKING=0 starts the server with thinking off.
REASONING_EFFORT_DEFAULT="low"
REASONING_EFFORTS="default low xhigh"

# A thinking budget is the server's --reasoning-budget N (documentation only,
# as above; a REQUEST's own `thinking_budget` was seen to end thinking and go
# on to the answer). None is set here, so no flag is passed and the server
# ends nothing. THINKING_BUDGET=<tokens> sets one for a run.
REASONING_BUDGET_DEFAULT=""

# ---- client ---------------------------------------------------------------
DEFAULT_PROVIDER="qwen4-tqllm-spark"
CONTEXT_LIMIT=131072                      # the default profile's window
# Also given to the server as its reply limit (MAX_TOKENS): the image's own
# default is 1024, which would cut every reply short. Thinking counts in it.
OUTPUT_LIMIT=32768

# ---- hooks ----------------------------------------------------------------
arch_advice() {
  local cc="$1"
  warn " The image's arm64 build is compiled for sm_121 (the GB10), which is"
  warn " what this combination was started on; sm_${cc} has not been run here."
}

low_memory_advice() {
  warn " This combination is written for a DGX Spark (128 GB unified memory) and"
  warn " runs under a 100,000 MB container limit. When a window does not fit, the"
  warn " engine serves a smaller one instead of failing: read 'fit' in /health."
}

combination_troubleshooting() {
  cat <<'TXT'
Container cannot see GPU  NVIDIA Container Toolkit -- see the installer's hint
CUDA fails at start       the driver is older than 580 (the image is CUDA 13)
Window smaller than asked the engine's memory fit lowered it: 'fit' in /health
Replies never think       REASONING=on / --reasoning-effort are unverified here
No text near a full window  seen at ~127K of 131,072; see help (KNOWN FAULT)
Faulty sampled replies    seen by hand at temperature 1; see help
TXT
}
