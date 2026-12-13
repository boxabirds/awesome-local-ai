#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/ubuntu/nvidia3090/qwen4_fast-think-swift-pi/config.sh
#
# Swift-Qwen4-35B-A3B (ukisai/Swift-Qwen4-35B-A3B, Apache-2.0: a fine-tune of
# Qwen4-35B-A3B that its makers say thinks in fewer tokens) on one 24GB RTX
# 3090, served by qwen4_fast v0.3.1 (https://github.com/chenwainuo/qwen4_fast,
# Apache-2.0) from a container image, driven by pi.
#
# It is the RTX 4090's qwen4_fast-think-swift-pi with what the card requires
# changed and nothing else: its install id, and the memory figures in
# profiles.tsv (the RTX 3090's, from qwen4_fast-pi beside it). The engine has
# no per-card setting: the same window, context store, drafter, build, image,
# thinking budget (12,000) and effort serve both cards, and
# tests/qwen4_fast-test.sh keeps them the same.
#
# Reasoning effort is `xhigh`, and fixed there (Q4F_FIXED_EFFORT below): the
# fine-tune's makers say it was "benchmarked, trained and made to be used at
# xhigh reasoning effort" (their model card, read 2026-12-12; theirs, not
# measured here). A run of this combination at any other effort is not a run
# of Swift as it is meant to be used.
#
# This file is DATA. All the logic lives in lib/ (lib/qwen4_fast.sh,
# lib/runtime/server-qwen4_fast.sh); the engine's own pins (commit, release
# binary, drafter, tokenizer, patches) live in lib/runtime/qwen4_fast/Dockerfile.
#
# NOT YET RUN THROUGH THIS INSTALLER. What has been seen: this engine (a later
# source commit, with the same prompt cache) repacked and served this file on
# an RTX 3090 on 2026-12-12, thinking off, at windows up to 1,048,576 tokens.
# Never at xhigh, never through this launcher. Every memory figure in
# profiles.tsv is the BASE model's on this card. See help.txt.

# ---- identity -------------------------------------------------------------
INSTALL_ID="swift-qwen4-35b-a3b-q4f-think-3090"
DISPLAY_NAME="Swift Qwen4-35B-A3B (qwen4_fast, thinking budget, effort xhigh)"
MODEL_DISPLAY_NAME="Swift Qwen4-35B-A3B IQ4_XS"
ROOT_ENV_VAR="SWIFT_Q4F_THINK_ROOT"

# Not offered by ./install.sh as the automatic best fit for a 24GB card until
# it has been run through this installer. It is still listed as compatible and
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
# profile figures were measured on (RTX 3090 and RTX 4090); anything else warns.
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
Q4F_BUILD="${Q4F_BUILD:-cachealign}"

# ---- weights --------------------------------------------------------------
# One kind only: gguf. The project's own pack exists for the base model, not
# for this fine-tune, so Q4F_WEIGHTS=pack is refused here.
#
# The fine-tune's makers' own two-part IQ4_XS GGUF (imatrix). The engine's own
# tool repacks part 1 into its format each time the container starts (about
# 21 GB written inside the container); part 2, the per-layer token table, is
# used as it is and is pinned in system memory (not VRAM). Part 2 is, byte for
# byte, part 2 of Unsloth's UD-IQ4_XS GGUF of the base model (the same sha256):
# the fine-tune did not change the table. Part 1 has the base file's 911
# tensors with the same shapes and the same encoding each, listed in another
# order (headers compared 2026-12-12).
Q4F_WEIGHTS="${Q4F_WEIGHTS:-gguf}"
Q4F_TRACK="ud_iq4_xs"                     # serve.py --track: which packed model

# The installer first looks for the files in a models folder the machine
# already keeps -- Q4F_MODELS_DIR, default $HOME/models -- under
# <org>/<repo>@<first 12 characters of the revision>/, and uses them there
# without downloading when their sizes match. Otherwise it downloads them into
# its own cache (Q4F_MODEL_CACHE).
#
# path | bytes | sha256. Sizes and hashes are the Hub's, read from its API at
# this revision on 2026-12-12. Part 1 first, then part 2.
Q4F_GGUF_REPO="ukisai/Swift-Qwen4-35B-A3B-GGUF"
Q4F_GGUF_REVISION="660ec6cb76afef682697c24d03c331ee2d9c0d05"
Q4F_GGUF_FILES="
IQ4_XS/Swift-Qwen4-35B-A3B-IQ4_XS-00001-of-00002.gguf|20516282336|5789d454f5edafd01ad383212d223d30ed7c6859c1525f98f8c251adb45bb2b3
IQ4_XS/Swift-Qwen4-35B-A3B-IQ4_XS-00002-of-00002.gguf|11520258240|419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4
"

# ---- serving --------------------------------------------------------------
# The id the base model's runs sent in requests. The engine serves one model
# and names it itself at /v1/models, whatever file it was given, so a run's
# record carries the base model's id: the combination and the install id are
# what say the run was Swift's.
MODEL_ALIAS_DEFAULT="qwen4-35b-a3b"
DEFAULT_PROFILE="coding"

# The server takes temperature, top_p, top_k and seed from each request; the
# launcher passes no sampling flags. This value is informational only.
SAMPLING_THINKING="per request"

# Thinking is the server's --reasoning-effort: low, high, xhigh, or off. The
# launcher passes REASONING_EFFORT as that flag, 'off' for THINKING=0, and no
# flag at all for 'default'. A request's own
# chat_template_kwargs.enable_thinking still applies to that request.
#
# This combination is served at xhigh and nothing else. Q4F_FIXED_EFFORT makes
# the launcher pass --reasoning-effort xhigh whatever REASONING_EFFORT the
# caller set, and say so when the two differ: the benchmark harness passes its
# own default (low) to every launcher, and without this the combination would
# quietly be run at another effort. THINKING=0 still passes 'off'. The server's
# effort applies to a request that names none (its tools/serve.py: a request's
# own reasoning_effort, or chat_template_kwargs.reasoning_effort, wins); pi is
# configured to send none (lib/clients/pi.sh, supportsReasoningEffort false).
REASONING_EFFORT_DEFAULT="xhigh"
REASONING_EFFORTS="default low high xhigh"
Q4F_FIXED_EFFORT="xhigh"

# A thinking budget is the server's --thinking-budget N (its server has it from
# thinking-budget.patch in lib/runtime/qwen4_fast/): a reply that has thought
# for N tokens without finishing has its thinking ended by the server and goes
# on to its answer or tool call. This combination sets one for every run;
# THINKING_BUDGET=<tokens> overrides it for a run (0 = none).
#
# Why 12000: replays of two real planning requests from this benchmark (an
# RTX 3090, 2026-12-11, effort low, no temperature sent). Without a budget the
# model either thought for under 400 tokens or did not stop: one request ran
# to the 32,768-token limit twice out of two with nothing after its thinking,
# the other to 22,087 and 29,753 tokens. With a budget of 4,000, 12,000 or
# 16,000 every reply that reached it went on to a tool call (21 of 21), and
# the second read that follows the forced close cost 1.0, 2.5 and 3.3 s. 12,000
# keeps most of a plan that has been seen to succeed at about 20,000 tokens
# and leaves 20,000 of the reply's 32,768 for what the model then writes.
# NOT MEASURED: whether a run's stories end better with it; that is what the
# benchmark runs of this combination are for.
#
# AT xhigh THE SAME 12,000 IS KEPT, UNEXAMINED. Every figure above was taken at
# effort low. How long this model thinks at xhigh in an agent's turns has not
# been measured by this repo, so how often the budget will end thinking here,
# and what that costs, is not known: at low it ended thinking in 45 and 46
# replies of two whole benchmark runs (RTX 4090, 2026-12-11 and 12). It is kept
# so that this combination differs from qwen4_fast-think-pi in the effort
# alone. THINKING_BUDGET=<tokens> changes it for a run; a series made with
# another budget needs its own name.
REASONING_BUDGET_DEFAULT="12000"

# ---- client ---------------------------------------------------------------
DEFAULT_PROVIDER="swift-q4f-think-local"
CONTEXT_LIMIT=131072                      # the default profile's window
OUTPUT_LIMIT=32768

# ---- hooks ----------------------------------------------------------------
arch_advice() {
  local cc="$1"
  warn " The engine binaries are compiled for sm_80, sm_86, sm_89, sm_90 and sm_120."
  warn " This combination's figures come from sm_86 (RTX 3090) and sm_89 (RTX 4090);"
  warn " sm_${cc} has not been run by this repo."
}

low_memory_advice() {
  warn " The smallest measured profile ('small', a 32,768-token window) had"
  warn " over 21,000 MiB in use on the card: the model itself takes most of a 24 GB card,"
  warn " and this engine has one packed size for it. There is no profile for a"
  warn " smaller card."
}

combination_troubleshooting() {
  cat <<'TXT'
Container cannot see GPU  NVIDIA Container Toolkit -- see the installer's hint
Fails while loading       something else is on the card; PROFILE=small
Cannot lock memory        the engine pins ~10.7 GiB of system memory; free RAM
Stops while packing       ~21 GB is written in Docker's storage at each start
A second request waits    by design: the engine serves one request at a time
TXT
}
