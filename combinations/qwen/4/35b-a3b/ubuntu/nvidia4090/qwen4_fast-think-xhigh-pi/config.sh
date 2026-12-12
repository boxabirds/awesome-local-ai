#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-xhigh-pi/config.sh
#
# Qwen4-35B-A3B on one 24GB RTX 4090, served by qwen4_fast v0.3.1
# (https://github.com/chenwainuo/qwen4_fast, Apache-2.0) from a container image,
# driven by pi -- the qwen4_fast-think-pi combination with ONE setting changed,
# so that runs made with it are told apart from runs made without: reasoning
# effort is `xhigh`, and fixed there (Q4F_FIXED_EFFORT below), where
# qwen4_fast-think-pi runs at `low`.
#
# Why it exists: it is the like-for-like beside qwen4_fast-think-swift-pi. That
# fine-tune's makers say it is "trained and made to be used at xhigh", so it is
# benchmarked at xhigh, and the base model has to be run at the same effort to
# be compared with it. Everything else -- the image, the weights, the engine
# build, the thinking budget, the profiles -- is qwen4_fast-think-pi's, and is
# kept the same by tests/qwen4_fast-test.sh.
#
# This file is DATA. All the logic lives in lib/ (lib/qwen4_fast.sh,
# lib/runtime/server-qwen4_fast.sh); the engine's own pins (commit, release
# binary, drafter, tokenizer, patches) live in lib/runtime/qwen4_fast/Dockerfile.
#
# NOT YET RUN THROUGH THIS INSTALLER, AND NEVER RUN AT xhigh BY THIS REPO. The
# profile figures were measured on an RTX 4090 with this engine release, in a
# container, on the same GGUF file, thinking off. See profiles.tsv and help.txt.

# ---- identity -------------------------------------------------------------
INSTALL_ID="qwen4-35b-a3b-q4f-think-xhigh"
DISPLAY_NAME="Qwen4-35B-A3B (qwen4_fast, thinking budget, effort xhigh)"
MODEL_DISPLAY_NAME="Qwen4-35B-A3B UD-IQ4_XS"
ROOT_ENV_VAR="QWEN4_Q4F_THINK_XHIGH_ROOT"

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
# Two kinds (lib/qwen4_fast.sh). Q4F_WEIGHTS=pack at install selects the second.
#   gguf  DEFAULT. Unsloth's two-part UD-IQ4_XS GGUF: the file every figure in
#         profiles.tsv was measured on. The engine's own tool repacks part 1
#         into its format each time the container starts (about 21 GB written
#         inside the container); part 2, the per-layer token table, is used as
#         it is and is pinned in system memory (not VRAM).
#   pack  the project's own published pack of the same model. NOT RUN by this
#         repo: no figure here was measured on it.
Q4F_WEIGHTS="${Q4F_WEIGHTS:-gguf}"
Q4F_TRACK="ud_iq4_xs"                     # serve.py --track: which packed model

# The installer first looks for the files in a models folder the machine
# already keeps -- Q4F_MODELS_DIR, default $HOME/models -- under
# <org>/<repo>@<first 12 characters of the revision>/, and uses them there
# without downloading when their sizes match. Otherwise it downloads them into
# its own cache (Q4F_MODEL_CACHE).
#
# path | bytes | sha256. Sizes and hashes are the Hub's, read from its API at
# each revision on 2026-12-10. gguf: part 1 first, then part 2.
Q4F_GGUF_REPO="unsloth/Qwen4-35B-A3B-GGUF"
Q4F_GGUF_REVISION="85a51187d937d87d799be9a10fa30732ee31432c"
Q4F_GGUF_FILES="
UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf|20516282464|513d029c8c267ee07c9d6742dd9958629bb73d4046604524ce3a6734b813120c
UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf|11520258240|419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4
"

# The second file is, byte for byte, the GGUF's part 2 (the same sha256).
Q4F_PACK_REPO="chenwainuo/Qwen4-35B-A3B-qwen4_fast"
Q4F_PACK_REVISION="19470ce0e2f23c891123b288879d9396980a437e"
Q4F_PACK_FILES="
ud_iq4_xs/qwen4_ud_iq4xs.q4iq|20583333184|a2d33a36cbafb7a7fc976e791622df6212c0ec713a7e38b07f48347726998633
iq3_xxs/Qwen4-35B-A3B-ngram-IQ4_NL.gguf|11520258240|419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4
"

# ---- serving --------------------------------------------------------------
# The id sent in requests by the runs the profile figures come from. What the
# server lists at /v1/models has not been checked against it.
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
# quietly be qwen4_fast-think-pi. THINKING=0 still passes 'off'. The server's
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
DEFAULT_PROVIDER="qwen4-q4f-think-xhigh-local"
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
