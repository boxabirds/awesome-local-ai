#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/ubuntu/dgx-spark/llamacpp-pi/config.sh
#
# Qwen4-35B-A3B on a DGX Spark (GB10, 128 GB of memory shared by CPU and GPU),
# served by llama.cpp built here with CUDA, driven by pi.
#
# This is the REFERENCE combination for this model: stock llama.cpp at one
# pinned release build, Unsloth's UD-IQ4_XS GGUF (the file the other engines'
# combinations of this model read or repack), llama.cpp's own defaults for
# everything this file does not name. It exists to be the line the other
# engines are measured against, not to be the fastest setting.
#
# This file is DATA. All the logic lives in lib/ (lib/llamacpp.sh,
# lib/runtime/server-llamacpp.sh).
#
# NOT YET RUN THROUGH THIS INSTALLER. What has been measured: this build
# (b12973), from its makers' container image, with this file and these
# settings, on a DGX Spark on 2026-12-09, thinking not asked for, one request
# at a time: see combination_performance below. A build made here from the
# same source has not been started, and no benchmark run exists.

# ---- identity -------------------------------------------------------------
INSTALL_ID="qwen4-35b-a3b-llamacpp-spark"
DISPLAY_NAME="Qwen4-35B-A3B (llama.cpp, DGX Spark)"
MODEL_DISPLAY_NAME="Qwen4-35B-A3B UD-IQ4_XS"
ROOT_ENV_VAR="QWEN4_LLAMACPP_SPARK_ROOT"

# Not offered by ./install.sh as the automatic best fit until it has been run
# through this installer. It is still listed as compatible and installable by name.
AUTO_SELECT=0

# ---- platform -------------------------------------------------------------
TARGET_OS="ubuntu"
TARGET_OS_VERSION="24.04"                 # DGX OS 7 is Ubuntu 24.04
ACCEL="cuda"                              # -> lib/accel/cuda.sh
ACCEL_ARCHS_VERIFIED="121"
BACKEND="llamacpp"                        # -> lib/llamacpp.sh
CLIENT="${CLIENT:-pi}"

SYSTEM_PACKAGES=(build-essential git curl wget cmake ninja-build libcurl4-openssl-dev pciutils)

# "A machine of this class": a DGX Spark reports about 124,600 MiB. The model
# needs far less (see profiles.tsv); the gate is the sibling Spark
# combination's, so that a smaller unified-memory machine is not offered a
# combination whose figures were all taken on a Spark.
MIN_DEVICE_MEM_MIB=105472
MIN_DRIVER_VERSION=580                    # 580.178 on the Spark measured

# ---- engine ---------------------------------------------------------------
# Stock llama.cpp at ONE release build, named by its tag: b12973 (commit
# 59b716523f1ba73be12a9f0f51eb4c072b7fa523, 2026-12-03). A reference that
# floats on the master branch is a different engine every week; this one moves
# only when this line does, and a series made after it moves needs a new name.
LLAMA_REPO_URL="https://github.com/ggml-org/llama.cpp.git"
LLAMA_BRANCH="b12973"
MIN_LLAMA_COMMIT_DATE="2026-12-03"

# ---- weights --------------------------------------------------------------
# Unsloth's two-part UD-IQ4_XS GGUF, pinned to a commit and checked by
# SHA-256. llama.cpp is given part 1 and opens part 2 (the per-layer token
# table) by its name beside it. Sizes and hashes are the Hub's, read from its
# API at this revision on 2026-12-10.
#
# The installer keeps weights under its own install root (lib/model.sh). A
# machine that already holds these two files elsewhere can link them into
#   <install root>/models/Qwen4-35B-A3B-GGUF/UD-IQ4_XS/
# before installing: files found there at the listed sizes are not downloaded
# again, and the hashes below are checked either way.
MODEL_SUBDIR="models/Qwen4-35B-A3B-GGUF"
MODEL_REPO="unsloth/Qwen4-35B-A3B-GGUF"
MODEL_REVISION="85a51187d937d87d799be9a10fa30732ee31432c"
MODEL_ASSETS="
${MODEL_REPO}|UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf|model|20.52 GB
${MODEL_REPO}|UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf|shard|11.52 GB
"
MODEL_SHA256="
513d029c8c267ee07c9d6742dd9958629bb73d4046604524ce3a6734b813120c  UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf
419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4  UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf
"

# ---- serving --------------------------------------------------------------
MODEL_ALIAS_DEFAULT="qwen4-35b-a3b"       # stable id advertised at /v1/models
DEFAULT_PROFILE="coding"

# The conversation memory stays at llama.cpp's default precision. 8- and 4-bit
# memory (q8_0, q4_0) load and were measured for speed on this machine class;
# what they do to answers has not been measured, so the reference does not use
# them and the launcher warns if a run asks for one.
SAFE_KV_TYPES="f16"

# The sampler every measured row of this model was taken with, and the one the
# other combinations of this model name as its makers' for thinking. None is
# named for thinking off, so THINKING=0 passes none and llama.cpp's own applies.
SAMPLING_THINKING="--temp 1.0 --top-p 0.95 --top-k 20 --min-p 0.0"
SAMPLING_INSTRUCT=""

# Applied SERVER-side (--reasoning-effort): pi sends none. `low` is what every
# benchmark series of this model on the other engines ran at.
REASONING_EFFORT_DEFAULT="low"
REASONING_EFFORTS="default low high xhigh"

# The drafter is the model's own multi-token-prediction block, inside the
# GGUF: no second file (SPEC_BUILTIN). Depth 2 is the depth every measured row
# was taken at; llama.cpp's own default is 3, not measured here. SPEC_MTP=0
# runs without it.
SPEC_BUILTIN=1
SPEC_DRAFT_N_MAX=2

# llama.cpp's own default (-b 2048); the launcher would otherwise pass 1024.
LLAMA_BATCH=2048
# The per-layer token table (10.7 GiB) is assigned to the CPU side, as every
# measured row was taken.
LLAMA_EXTRA_ARGS="-ot per_layer_token_embd=CPU"

# About 30 GB are read from disk on a cold start.
SMOKE_TIMEOUT=900
SERVER_START_TIMEOUT_DEFAULT=900
IDLE_TIMEOUT_DEFAULT=1800

# ---- client ---------------------------------------------------------------
DEFAULT_PROVIDER="qwen4-llamacpp-spark"
CONTEXT_LIMIT=131072                      # must match the default profile's ctx
OUTPUT_LIMIT=32768

# ---- hooks ----------------------------------------------------------------
low_memory_advice() {
  warn ""
  warn " A DGX Spark has 128 GB; MemTotal should be about 124,600 MiB. This"
  warn " combination's figures were all taken on one: on a smaller machine use"
  warn " a combination written for it."
}

combination_performance() {
  cat <<'TXT'
MEASURED on a DGX Spark, 2026-12-09, llama.cpp b12973 from its makers' CUDA 13
container image (NOT a build made by this installer), this GGUF, 131,072
window, one slot, drafter depth 2, 16-bit conversation memory, thinking not
asked for, one request at a time, prose:
  Reading a fresh prompt     2,097 tokens/s at 8K, 1,984 at 34K, 1,810 at 127K
  Writing behind it          79.0 tokens/s at 8K, 75.7 at 34K, 62.7 at 127K
  Next turn, same talk       0.31 s at 8K, 0.60 s at 127K
Not measured: this installer's own build, memory in use (a GB10 reports none
per device), any thinking effort, and how well the answers do: the benchmark
runs are the record of that.
TXT
}

combination_troubleshooting() {
  cat <<'TXT'
Refused at qualification  MemTotal below the need: stop what else holds memory
nvcc not found            DGX OS has CUDA 13 at /usr/local/cuda; check the alternatives link
Build fails for sm_121    CUDA older than 12.9; use the DGX OS toolkit
Unknown architecture      the llama.cpp checkout is not at the pinned build; re-run
Tool calls go wrong       KV must be f16; do not quantise it for a benchmark run
No draft acceptance line  the drafter did not engage; check the server log for draft-mtp
Machine freezes           a Spark can hang when memory runs out; use a smaller profile
TXT
}
