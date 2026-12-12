#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/ubuntu/nvidia4090/tqllm-pi/config.sh
#
# Qwen4-35B-A3B on one 24GB RTX 4090, served by tqLLM 3.1.0
# (https://github.com/turbo-tan/tqllm, Apache-2.0) from its makers' own
# container image, driven by pi.
#
# This file is DATA. All the logic lives in lib/ (lib/tqllm.sh,
# lib/runtime/server-tqllm.sh).
#
# NOT YET RUN THROUGH THIS INSTALLER, AND NEVER RUN ON AN RTX 4090 BY THIS
# REPO. What is behind it: this engine release, this image and this GGUF file
# were started on an RTX 3090 (2026-12-11) and on a DGX Spark, with the same
# server options the launcher passes, but by another tool and with
# THINKING OFF. The profile figures are the RTX 3090's. See profiles.tsv and
# help.txt for what was measured, what failed, and which settings are from
# the engine's documentation only.

# ---- identity -------------------------------------------------------------
INSTALL_ID="qwen4-35b-a3b-tqllm"
DISPLAY_NAME="Qwen4-35B-A3B (tqLLM)"
MODEL_DISPLAY_NAME="Qwen4-35B-A3B UD-IQ4_XS"
ROOT_ENV_VAR="QWEN4_TQLLM_ROOT"

# Not offered by ./install.sh as the automatic best fit for a 24GB card until
# it has been run through this installer on one. It is still listed as
# compatible and installable by name.
AUTO_SELECT=0

# ---- platform -------------------------------------------------------------
TARGET_OS="ubuntu"
ACCEL="cuda"                              # -> lib/accel/cuda.sh
BACKEND="tqllm"                           # -> lib/tqllm.sh
CLIENT="${CLIENT:-pi}"

# Docker and the NVIDIA Container Toolkit are checked (not installed) by
# lib/tqllm.sh; installing them needs decisions this script should not make.
SYSTEM_PACKAGES=(curl python3 python3-pip pciutils)

MIN_DEVICE_MEM_MIB=23000                  # 24GB cards report ~24000-24576 MiB
# The engine's makers: "an NVIDIA driver (580 or newer)". The image's base is
# nvidia/cuda:13.0.1 (their Dockerfile); the hard gate is what nvidia-smi says
# the driver supports, checked by lib/tqllm.sh.
MIN_DRIVER_VERSION=580
TQLLM_MIN_HOST_CUDA="13.0"

# The image's x86-64 build is compiled for sm_86, 89 and 120 (the makers'
# Dockerfile). The profile figures here were measured on sm_86 (an RTX 3090)
# ONLY; an RTX 4090 is sm_89, so the launcher warns there until this has
# been run on one and this line says so.
ACCEL_ARCHS_VERIFIED="86"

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
# for this file has them (docs/BENCHMARKS.md, "1x RTX 3090": `--qsa-from 4096
# --exact on`) and as every figure here was measured:
#   --exact on       the engine's own default, passed anyway so a run's record says it
#   --qsa-from 4096  past this many remembered tokens a step attends the blocks
#                    the model's own indexers pick, not everything. The engine's
#                    default on CUDA is 2048.
TQLLM_EXACT="on"
TQLLM_QSA_FROM="4096"

# Drafts a step. Empty: the engine's own (adaptive, up to five with one
# request). DRAFT_MAX=<1-15> fixes it for a run.
TQLLM_DRAFT_MAX_DEFAULT=""

# A limit on the container's memory, in megabytes (docker --memory). Empty:
# none. The engine keeps about 29 GB in pinned system memory (the packed
# experts, 17.4 GB, and the per-layer token table, 11.5 GB: an RTX 3090,
# 2026-12-11) and plans from what a limit leaves; the measured runs had a
# limit of 56,000 MB on a 62 GB machine. TQLLM_MEMORY_MB=<n> sets one for a run.
TQLLM_MEMORY_MB_DEFAULT=""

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
DEFAULT_PROVIDER="qwen4-tqllm-local"
CONTEXT_LIMIT=131072                      # the default profile's window
# Also given to the server as its reply limit (MAX_TOKENS): the image's own
# default is 1024, which would cut every reply short. Thinking counts in it.
OUTPUT_LIMIT=32768

# ---- hooks ----------------------------------------------------------------
arch_advice() {
  local cc="$1"
  warn " The image's x86-64 build is compiled for sm_86, sm_89 and sm_120."
  warn " This combination's figures come from sm_86 (RTX 3090);"
  warn " sm_${cc} has not been run by this repo."
}

low_memory_advice() {
  warn " The engine fills the card to within 768 MiB and, when a window does not"
  warn " fit, serves a smaller one instead of failing. The smallest profile here"
  warn " ('small', a 32,768-token window) was seen at 22,792 MiB on a 24 GB card."
}

combination_troubleshooting() {
  cat <<'TXT'
Container cannot see GPU  NVIDIA Container Toolkit -- see the installer's hint
CUDA fails at start       the driver is older than 580 (the image is CUDA 13)
Window smaller than asked the engine's memory fit lowered it: 'fit' in /health
Cannot lock memory        the engine pins ~29 GB of system memory; free RAM
Replies never think       REASONING=on / --reasoning-effort are unverified here
No text near a full window  seen at ~127K of 131,072; see help (KNOWN FAULT)
TXT
}
