#!/usr/bin/env bash
# combinations/qwen/4-thinkingcap/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi/config.sh
#
# ThinkingCap (bottlecapai/ThinkingCap-Qwen4-35B-A3B, Apache-2.0), a fine-tune
# of Qwen4-35B-A3B that thinks in fewer tokens, on one 24GB RTX 4090, served by
# qwen4_fast v0.3.1 (https://github.com/chenwainuo/qwen4_fast, Apache-2.0) from
# a container image, driven by pi.
#
# This file is DATA. All the logic lives in lib/ (lib/qwen4_fast.sh,
# lib/runtime/server-qwen4_fast.sh); the engine's own pins (commit, release
# binary, drafter, tokenizer, patches) live in lib/runtime/qwen4_fast/Dockerfile.
#
# NEVER RUN, HERE OR ANYWHERE THIS REPO KNOWS OF. Three things are unproven on
# a GPU (help.txt says each in full): that the engine's packer accepts this
# single-file GGUF; how often the drafter, trained on the base model, is right
# about this one; and the memory figures, which are the base model's.

# ---- identity -------------------------------------------------------------
INSTALL_ID="thinkingcap-qwen4-35b-a3b-q4f"
DISPLAY_NAME="ThinkingCap Qwen4-35B-A3B (qwen4_fast)"
MODEL_DISPLAY_NAME="ThinkingCap Qwen4-35B-A3B IQ4_XS"
ROOT_ENV_VAR="THINKINGCAP_Q4F_ROOT"

# Not offered by ./install.sh as the automatic best fit for a 24GB card until
# it has been run at all. It is still listed as compatible and
# installable by name.
AUTO_SELECT=0

# ---- platform -------------------------------------------------------------
TARGET_OS="ubuntu"
ACCEL="cuda"                              # -> lib/accel/cuda.sh
BACKEND="qwen4_fast"                      # -> lib/qwen4_fast.sh
CLIENT="${CLIENT:-pi}"

# Docker and the NVIDIA Container Toolkit are checked (not installed) by
# lib/qwen4_fast.sh; installing them needs decisions this script should not make.
SYSTEM_PACKAGES=(curl python3 python3-pip pciutils)

MIN_DEVICE_MEM_MIB=23000                  # 24GB cards report ~24000-24576 MiB
# The image's base is CUDA 12.8 (lib/runtime/qwen4_fast/Dockerfile). The hard
# gate is what nvidia-smi says the driver supports, checked by lib/qwen4_fast.sh;
# this is the driver series CUDA 12.8 shipped with, and it only warns.
MIN_DRIVER_VERSION=570

# The engine is compiled for sm_80, 86, 89, 90 and 120. These are the ones the
# base model's profile figures were measured on (RTX 3090 and RTX 4090);
# anything else warns.
ACCEL_ARCHS_VERIFIED="86 89"

# ---- image ----------------------------------------------------------------
# An install does not compile (lib/qwen4_fast.sh). It uses the image already
# on the machine under its deterministic tag (or under Q4F_IMAGE, if that is
# set in the installer's environment); else it pulls the published image named
# here, by digest; else it stops and says how to get one. Building from the
# shipped Dockerfile happens only with Q4F_BUILD_IMAGE=1.
# No image is published yet, so this is empty and there is nothing to pull.
Q4F_IMAGE_REF=""

# ---- engine build ---------------------------------------------------------
# Which of the image's four engine binaries serves when a run names none:
#   release     the project's own release binary
#   src         the same source compiled in the image build (the control)
#   cache       src + prefix-cache.patch (a prompt cache for one conversation)
#   cachealign  src + prefix-cache-aligned.patch (the same, chunk-aligned)
# Q4F_BUILD=<name> in the environment overrides it for one run, and the run's
# record shows which one served it.
Q4F_BUILD="${Q4F_BUILD:-release}"

# ---- weights --------------------------------------------------------------
# One kind only: gguf. The project's own pack exists for the base model, not
# for this fine-tune, so Q4F_WEIGHTS=pack is refused here.
#
# Bartowski's IQ4_XS GGUF of ThinkingCap is ONE file that holds the weights
# and the per-layer token table together. The engine's own tool repacks it
# into the engine's format each time the container starts (about 21 GB written
# inside the container). The engine needs the token table as a file of its
# own, and this GGUF has none apart, so the table is pinned separately below.
Q4F_WEIGHTS="${Q4F_WEIGHTS:-gguf}"
Q4F_TRACK="ud_iq4_xs"                     # serve.py --track: where the entrypoint puts the repacked model

# The installer first looks for each file in a models folder the machine
# already keeps -- Q4F_MODELS_DIR, default $HOME/models -- under
# <org>/<repo>@<first 12 characters of the revision>/, and uses it there
# without downloading when its size matches. Otherwise it downloads it into
# its own cache (Q4F_MODEL_CACHE).
#
# path | bytes | sha256, as the Hub lists them at each revision (2026-12-10).
Q4F_GGUF_REPO="bartowski/bottlecapai_ThinkingCap-Qwen4-35B-A3B-GGUF"
Q4F_GGUF_REVISION="672ee7c46d284b5fa53021e0d272b83f03a4e378"
Q4F_GGUF_FILES="
bottlecapai_ThinkingCap-Qwen4-35B-A3B-IQ4_XS.gguf|32227349152|466090e395672afa0ec853b0d554a58758ea178248438101d85de30f7b9960d7
"

# The per-layer token table: the BASE model's, part 2 of Unsloth's UD-IQ4_XS
# GGUF of Qwen4-35B-A3B (the file the base combination uses, so a machine that
# has that combination already has it). It is the right table for this model:
# the fine-tune did not change it -- all 128 table shards have the same sha256
# in the ThinkingCap and the base safetensors repositories (compared
# 2026-12-10).
Q4F_TABLE_REPO="unsloth/Qwen4-35B-A3B-GGUF"
Q4F_TABLE_REVISION="85a51187d937d87d799be9a10fa30732ee31432c"
Q4F_TABLE_FILE="
UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf|11520258240|419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4
"

# ---- serving --------------------------------------------------------------
# The id the base model's runs sent in requests. The engine serves one model
# and what it lists at /v1/models has not been checked, for either model.
MODEL_ALIAS_DEFAULT="qwen4-35b-a3b"
DEFAULT_PROFILE="coding"

# The server takes temperature, top_p, top_k and seed from each request; the
# launcher passes no sampling flags. This value is informational only.
SAMPLING_THINKING="per request"

# Thinking is the server's --reasoning-effort: low, high, xhigh, or off. The
# launcher passes REASONING_EFFORT as that flag, 'off' for THINKING=0, and no
# flag at all for 'default'. A request's own
# chat_template_kwargs.enable_thinking still applies to that request.
REASONING_EFFORT_DEFAULT="low"
REASONING_EFFORTS="default low high xhigh"

# ---- client ---------------------------------------------------------------
DEFAULT_PROVIDER="thinkingcap-q4f-local"
CONTEXT_LIMIT=131072                      # the default profile's window
OUTPUT_LIMIT=32768

# ---- hooks ----------------------------------------------------------------
arch_advice() {
  local cc="$1"
  warn " The engine binaries are compiled for sm_80, sm_86, sm_89, sm_90 and sm_120."
  warn " The base model's figures come from sm_86 (RTX 3090) and sm_89 (RTX 4090);"
  warn " sm_${cc} has not been run by this repo."
}

low_memory_advice() {
  warn " The base model's smallest measured profile ('small', a 32,768-token window)"
  warn " had over 21,000 MiB in use on the card: the model takes most of a 24 GB card,"
  warn " and this engine has one packed size for it. There is no profile for a"
  warn " smaller card."
}

combination_troubleshooting() {
  cat <<'TXT'
Container cannot see GPU  NVIDIA Container Toolkit -- see the installer's hint
Fails while loading       something else is on the card; PROFILE=small
Cannot lock memory        the engine pins ~10.7 GiB of system memory; free RAM
Stops while packing       ~21 GB is written in Docker's storage at each start;
                          or the packer does not take this GGUF (unproven)
A second request waits    by design: the engine serves one request at a time
TXT
}
