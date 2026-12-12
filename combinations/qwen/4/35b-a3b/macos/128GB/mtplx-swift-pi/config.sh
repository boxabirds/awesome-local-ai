#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/macos/128GB/mtplx-swift-pi/config.sh
#
# Swift-Qwen4-35B-A3B (a fine-tune of Qwen4-35B-A3B that thinks in fewer
# tokens) on a 128 GB Apple silicon Mac, served by MTPLX 3.0.1 from a pack
# BUILT ON THE MACHINE with MTPLX's own converter (Forge), driven by pi, at
# reasoning effort `xhigh`.
#
# Nobody publishes an MTPLX pack of this model: its makers publish the BF16
# checkpoint and GGUF files. So this combination cannot download its weights.
# It uses the pack where Forge left it and stops, with the build command, when
# it is not there (MTPLX_LOCAL_PACK_HOWTO below, and help.txt).
#
# This file is DATA. All the logic lives in lib/ (lib/mtplx.sh,
# lib/runtime/server-mtplx.sh).
#
# WHAT HAS AND HAS NOT BEEN RUN. The pack was built and verified by Forge, and
# served for a handful of prompts, on an M5 Max with 128 GB on 2026-12-12 with
# MTPLX 3.0.1 (see help.txt for the figures). No benchmark run of it exists:
# nothing here says how good its answers are, how close it is to the BF16
# checkpoint, or how much memory an agent session takes (UNMEASURED).

# ---- identity -------------------------------------------------------------
INSTALL_ID="mtplx-swift-qwen4-35b-a3b-quality"
DISPLAY_NAME="Swift-Qwen4-35B-A3B (MTPLX Optimized-Quality, forged)"
MODEL_DISPLAY_NAME="Swift-Qwen4-35B-A3B (MTPLX Optimized-Quality, forged with MTPLX 3.0.1)"
ROOT_ENV_VAR="MTPLX_SWIFT_QWEN4_QUALITY_ROOT"

# Not offered by ./install.sh as the automatic best fit for a 128 GB Mac until
# it has been run. It is still listed as compatible and installable by name.
AUTO_SELECT=0

# ---- platform -------------------------------------------------------------
TARGET_OS="macos"                         # MTPLX 3 needs macOS 14 or newer (its install notes)
ACCEL="metal"                             # -> lib/accel/metal.sh
BACKEND="mtplx"                           # -> lib/mtplx.sh
CLIENT="${CLIENT:-pi}"

# MTPLX installs as a wheel via `uv tool`: nothing is compiled and there are no
# system packages to fetch. uv itself is checked for by lib/mtplx.sh.
SYSTEM_PACKAGES=()

# NOT A MEASUREMENT. 90 GiB is the memory limit MTPLX gives its engine by
# default on a 128 GB Mac (its server documentation); this gate only says "a
# machine of that class".
MIN_DEVICE_MEM_MIB=92160

# ---- engine ---------------------------------------------------------------
# MTPLX at exactly this version, installed into this combination's install
# root and run from there. 3.0.1, not the 3.0.0 mtplx-pi and the speed packs
# pin, because the pack was built AND verified with 3.0.1's Forge: serving it
# with the version that made it is the one pairing that has been run.
# mtplx-xhigh-pi, the base model beside it, pins 3.0.1 too, to match.
# The wheel PyPI publishes for this version and Python is
# mtplx-3.0.1-cp312-cp312-macosx_15_0_arm64.whl, sha256
# 7fb995c8a41d1f8956a71808e8cd6fce9e406839ce8dc3e72cf22ad395c4c550 (read
# 2026-12-12). The installer checks the version the installed copy reports,
# not that hash.
MTPLX_VERSION="3.0.1"
MTPLX_PYTHON="3.12"
MIN_MTPLX_VERSION="3.0.1"

# Forge fetched the block drafter (0.79 GB, RadixArk/Qwen4-35B-A3B-Dflash2 at
# 162f0a55c9d0, trained on the BASE model) into the pack's own block_drafter/
# folder when it built the pack, so there is normally nothing left to fetch.
# For a pack without one: MTPLX 3 downloads an optional block drafter by itself the
# first time a model is served. `install`: it may do so during the installer's
# smoke test, and at no other time -- every later start is --offline. `none`:
# never, and the server is started with --no-drafter. The drafter changes
# speed, not output: in the default mode every drafted token is verified.
MTPLX_DRAFTER="${MTPLX_DRAFTER:-install}"

# MTPLX 3 saves every conversation's state to SSD (its "SessionBank", under
# ~/.mtplx/session-bank) so that a conversation can be resumed after the server
# restarts, and it is on unless told otherwise. Off here: a benchmark starts
# every story as a new conversation on a freshly started server and never
# resumes one, so the cache is only written -- the folder held about 98 GiB
# after this pack's first benchmark runs (M5 Max, 2026-12-12; measured with
# du, not attributed run by run). The in-memory session bank,
# which is what makes the next turn of a live conversation fast, is a separate
# thing and is not changed by this. Values: off, on, write-only
# (`mtplx serve --ssd-session-cache`, 3.0.0's own --help). SESSION_CACHE=<mode>
# overrides it for one start.
MTPLX_SESSION_CACHE="${MTPLX_SESSION_CACHE:-off}"

# ---- weights --------------------------------------------------------------
# A pack built on the machine by MTPLX Forge from the makers' public BF16
# checkpoint. Not published anywhere, so never downloaded: the installer looks
# for it in the machine's models folder -- MTPLX_MODELS_DIR, default
# $HOME/models -- under MTPLX_LOCAL_PACK_REL, hashes every file listed below,
# and uses it there. A size alone cannot identify it: this pack's files are
# byte for byte the same SIZES as the base model's Optimized-Quality pack
# (the recipe and the architecture fix them), and only their contents differ.
MODEL_REPO="Swift-Qwen4-35B-A3B-MTPLX-Optimized-Quality"   # the name Forge was given; not a Hub repository
MODEL_SOURCE_REPO="ukisai/Swift-Qwen4-35B-A3B"             # what it was built from (Apache-2.0)
MODEL_SOURCE_REVISION="b4be5d497ee6c2ac6312aa32f88fdfead364422e"
MTPLX_LOCAL_PACK_RECIPE="qwen4-optimized-quality"          # Forge's named recipe: 8.578 bits per weight
MTPLX_LOCAL_PACK_FORGE_VERSION="3.0.1"
MTPLX_LOCAL_PACK_REL="forged/${MODEL_REPO}@${MODEL_SOURCE_REVISION:0:12}-forge${MTPLX_LOCAL_PACK_FORGE_VERSION}"
MODEL_APPROX_SIZE="52.17 GB (39.37 GB without its 12.80 GB n-gram table), plus a 0.79 GB drafter"

# Printed by the installer when the pack is not there. Generic on purpose: the
# folders are the reader's own.
MTPLX_LOCAL_PACK_HOWTO="       Build it once (about 114 GB of source, about 52 GB of pack; the build itself took
       under three minutes on an M5 Max with 128 GB):
         1. Fetch ${MODEL_SOURCE_REPO} at ${MODEL_SOURCE_REVISION:0:12} (the BF16 checkpoint):
              hf download ${MODEL_SOURCE_REPO} --revision ${MODEL_SOURCE_REVISION} --local-dir <source>
         2. Build with MTPLX ${MTPLX_LOCAL_PACK_FORGE_VERSION}'s Forge:
              mtplx forge build --repo <source> --recipe ${MTPLX_LOCAL_PACK_RECIPE} \\
                --out <work folder> --run-id swift-quality \\
                --branded-name ${MODEL_REPO} --model-root <models folder>/forged
         3. Rename the result to the folder this combination looks for:
              mv <models folder>/forged/${MODEL_REPO} \\
                 '<models folder>/${MTPLX_LOCAL_PACK_REL}'
       then re-run this installer (MTPLX_MODELS_DIR=<models folder> if it is not ~/models).
       A build of yours whose files hash differently is another pack than the one described
       here: MTPLX_LOCAL_PACK_HASH=0 installs it on its sizes alone, and the install says so."

# path | bytes | sha256: the pack's large files, hashed where Forge wrote them
# (an M5 Max, 2026-12-12, MTPLX 3.0.1). Whether a second build gives the same
# bytes has NOT been tried. The n-gram table, the vision tower and the
# tokenizer are the same files as in the base model's packs; the nine weight
# shards and the MTP head are this model's. There is no tiktoken.model: Forge
# did not write one.
MODEL_FILES="
model-00001-of-00009.safetensors|4262702343|5c7e1f6153916d8558172a2d666fd8dec774f170e557e4ba11c88324326f5355
model-00002-of-00009.safetensors|4214308141|a6fe3b9e3b3760ea93848d6b812595a6e836f038cbbb7d27684504f1724e5676
model-00003-of-00009.safetensors|4271013455|5de8aa6aed802fe8efb995f285d9bb40fcd1c6adebbd5da6ccc8ad596281c76b
model-00004-of-00009.safetensors|4271013303|116390a975bfab1d6dc0d35f1bdd177b61e0c7b1c300bbb2e60ba963d29da5a2
model-00005-of-00009.safetensors|4214308289|64506adfebdedc58546dceadc636d185d9de543453a6ac6c70d688bc7fd4c403
model-00006-of-00009.safetensors|4265517638|1db6129dae5131a196ad233ed35c93b497d70ada8fe413f3c9da023ab0eacadc
model-00007-of-00009.safetensors|4271013367|7ac3b6b8f4f40dfc4ffb0ac2c1f36387c31391e2a86f11ad92b8a5e1f56afdea
model-00008-of-00009.safetensors|4214308353|619d4f82247808767c372db65ed47cf741973e1a64d024262062540d913e450e
model-00009-of-00009.safetensors|3585789220|739e2c3abaf98b10451abe637b65b1ed4780fc2c82bf5982de94a9ea54d734fb
mtp.safetensors|932051237|7e0de33a8e58af3c000de5bd081ca538242e4b24e4423ceed1e6d95bd653c057
model-vision.safetensors|893179529|5bda3f06a6429f4f6126ef325d543b2317d6782181eebc6428b47c80322bd8c0
ngram-table.safetensors|12800287096|f00f534b39c198a4eeafae0845dd3b85b917ccd7fbde5b464d531fee59b197a0
tokenizer-compat/tokenizer.json|13305274|acfb8b5f1aefe5b6705cb33f4bd82e0525efcd6c26658f26a15397696983262e
"

# ---- serving --------------------------------------------------------------
MODEL_ALIAS_DEFAULT="mtplx-swift-qwen4-35b-a3b-optimized-quality"   # stable id at /v1/models
DEFAULT_PROFILE="coding"
DEFAULT_PORT=8010
# An eighth column: flags a profile adds to `mtplx serve` (S-Mode is one).
PROFILE_SCHEMA="name|ctx|mtp_depth|effort|max_tokens|need_mib|summary|serve_args"

# The sampler Swift's makers state for it (temperature 1.0, top_p 0.95,
# top_k 20; their card, read 2026-12-12), which is also the base model's. The
# card gives none for thinking off, so none is passed then and the server's
# default applies.
SAMPLING_THINKING="--default-temperature 1.0 --default-top-p 0.95 --default-top-k 20"
SAMPLING_INSTRUCT=""

# Reasoning effort is applied SERVER-side (--reasoning-effort). Qwen4's ladder
# in MTPLX 3 is off, low, high, xhigh, default high; it has no `medium` (MTPLX
# maps a request for it to high), so `medium` is not offered here.
#
# Swift's makers: it "was benchmarked, trained and made to be used at `xhigh`
# reasoning effort" (their model card, read 2026-12-12). So this combination is
# served at xhigh and nothing else. MTPLX_FIXED_EFFORT makes
# the launcher pass --reasoning-effort xhigh whatever REASONING_EFFORT the
# caller set, and say so when the two differ: the benchmark harness passes its
# own default (low) to every launcher, and without this the combination would
# quietly run at low. THINKING=0 still passes --reasoning off.
REASONING_EFFORT_DEFAULT="xhigh"
REASONING_EFFORTS="default auto low high xhigh"
MTPLX_FIXED_EFFORT="xhigh"

# The installer's smoke test asks for a two-word reply in 256 tokens: thinking
# is turned off for that request so it cannot spend them all thinking. The
# first start may also fetch the drafter, so it is given longer than the default.
SMOKE_REQUEST_EXTRA='"enable_thinking":false'
SMOKE_TIMEOUT="${SMOKE_TIMEOUT:-900}"

# ---- client ---------------------------------------------------------------
DEFAULT_PROVIDER="mtplx-swift-qwen4-quality"
# Must match the ctx of the profiles: the server enforces its ceiling, but only
# this client-side limit makes the client compact before it gets there.
CONTEXT_LIMIT=131072
OUTPUT_LIMIT=32768

# ---- hooks ----------------------------------------------------------------
low_memory_advice() {
  warn " This combination is written for a 128 GB Mac and has not been sized for"
  warn " less by this repo; nothing here has tried a smaller one."
}

combination_troubleshooting() {
  cat <<'TXT'
Empty replies         raise max_tokens -- thinking consumes it
Refuses to start      the pack is not where the launcher looks: it is built,
                      not downloaded; see --help
Slower than expected  the optional drafter was never fetched (install with
                      the smoke test on), or the profile is not s-mode
Effort seems ignored  this combination is fixed at xhigh
TXT
}
