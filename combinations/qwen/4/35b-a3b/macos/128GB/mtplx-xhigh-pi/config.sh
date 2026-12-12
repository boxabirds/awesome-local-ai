#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/macos/128GB/mtplx-xhigh-pi/config.sh
#
# Qwen4-35B-A3B on a 128 GB Apple silicon Mac, served by MTPLX 3.0.1 from the
# makers' Optimized-Quality pack, driven by pi -- the mtplx-pi combination with
# TWO settings changed: reasoning effort is `xhigh`, and fixed there
# (MTPLX_FIXED_EFFORT below), where mtplx-pi runs at `low`; and MTPLX is 3.0.1,
# where mtplx-pi pins 3.0.0.
#
# Why it exists: it is the like-for-like beside mtplx-swift-pi. That fine-tune's
# makers say it is "trained and made to be used at xhigh", so it is benchmarked
# at xhigh, and the base model has to be run at the same effort to be compared
# with it. It pins the MTPLX that mtplx-swift-pi pins (3.0.1, the version that
# built that pack), so that the two differ in the model and in who made the
# pack (the makers' published pack here, one forged on the machine there) and
# in nothing else. Everything else -- the pack, the profiles' other columns --
# is mtplx-pi's. tests/mtplx-test.sh keeps both of those true.
#
# This file is DATA. All the logic lives in lib/ (lib/mtplx.sh,
# lib/runtime/server-mtplx.sh).
#
# NOT BENCHMARKED BY THIS REPO. Memory is marked UNMEASURED, and what is said
# about MTPLX 3 comes from its makers' documentation, release notes and model
# cards (read 2026-12-10), not from a run. This pack has been served with
# MTPLX 3.0.1 for a handful of prompts on an M5 Max with 128 GB (2026-12-12),
# outside this combination; no benchmark run on 3.0.1 exists. See help.txt.

# ---- identity -------------------------------------------------------------
INSTALL_ID="mtplx-qwen4-35b-a3b-quality-xhigh"
DISPLAY_NAME="Qwen4-35B-A3B (MTPLX Optimized-Quality, effort xhigh)"
MODEL_DISPLAY_NAME="Qwen4-35B-A3B (MTPLX Optimized-Quality)"
ROOT_ENV_VAR="MTPLX_QWEN4_QUALITY_XHIGH_ROOT"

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
# machine of that class", so a smaller Mac is refused before a 36-52 GB download.
MIN_DEVICE_MEM_MIB=92160

# ---- engine ---------------------------------------------------------------
# MTPLX at exactly this version, installed into this combination's install
# root and run from there. The machine's own `mtplx` (which the Qwen3.8
# combinations use, on 2.x) is neither used nor upgraded. 3.0.1, not the 3.0.0
# mtplx-pi pins: it is mtplx-swift-pi's version, so that the comparison with
# that fine-tune is not also a comparison of two MTPLX releases. The pack was
# published for 3.0.0 (its own metadata says so); 3.0.1 serves its files as
# they are, and nothing in the pack's folder changed when it did (2026-12-12).
# The wheel PyPI publishes for this version and Python is
# mtplx-3.0.1-cp312-cp312-macosx_15_0_arm64.whl, sha256
# 7fb995c8a41d1f8956a71808e8cd6fce9e406839ce8dc3e72cf22ad395c4c550 (read
# 2026-12-12). The installer checks the version the installed copy reports,
# not that hash.
MTPLX_VERSION="3.0.1"
MTPLX_PYTHON="3.12"
MIN_MTPLX_VERSION="3.0.1"

# MTPLX 3 downloads an optional block drafter (0.8 to 3.9 GB) by itself the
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
# A prepared pack from the makers, used as it is: nothing is built. The
# installer first looks for it in a models folder the machine already keeps --
# MTPLX_MODELS_DIR, default $HOME/models -- under
#   Youssofal/Qwen4-35B-A3B-MTPLX-Optimized-Quality@2cf058a48866/
# and uses it there, downloading nothing, when every file below is present at
# its size. Otherwise it downloads the repository at this commit into its own
# pack cache (MTPLX_PACK_CACHE) and checks every hash.
MODEL_REPO="Youssofal/Qwen4-35B-A3B-MTPLX-Optimized-Quality"
MODEL_REVISION="2cf058a488667c21005487ac51b8f461adf19452"
MODEL_APPROX_SIZE="52.22 GB (39.41 GB without its 12.80 GB n-gram table)"

# path | bytes | sha256: the pack's large files, as the Hub lists them at this
# commit (read from its API on 2026-12-10). The n-gram table and the vision
# tower are the same files in all three packs.
MODEL_FILES="
model-00001-of-00009.safetensors|4262702343|3138c112f55941430800944b31b1b709828f227b966d6ba1d9ac7e17351767c2
model-00002-of-00009.safetensors|4214308141|c30b2b25f4b2d2dc27e50315b18e8b13595f41bdfc24a65bc1419d1e254de094
model-00003-of-00009.safetensors|4271013455|173ec3aab92dccb011a776500a15509bae5203a6b41100057b71ff71d8a39484
model-00004-of-00009.safetensors|4271013303|0f9433c8b051fe9f36f69be9406eac6ccca02ce550cedb85ec22ff9d53933eb6
model-00005-of-00009.safetensors|4214308289|d74e441603e9da03f105f9742d27232a33534b585e4c03a3dc6fcbed332b5259
model-00006-of-00009.safetensors|4265517638|afe89a8da1e219828d591d0cf931bb1c0a1a809f3d2d449f04625ae6e954605a
model-00007-of-00009.safetensors|4271013367|46b8477fbdaf2b14a2b7e39c019b96890a23d0a7a846e2e6626c895097b8081e
model-00008-of-00009.safetensors|4214308353|5e2d8de4de8262b33dd808a6f15dd1653833e2c7b4c7290d784a789dd830ec5f
model-00009-of-00009.safetensors|3585789220|addc174c0cd84a1fd8292083abde96297903672e29428e7eeb8840ecdbbe1bbf
mtp.safetensors|932051237|69c7fed118fb212a60df5fbac1a84a009fa3482c150123cb0bfbe98361fb7d20
model-vision.safetensors|893179529|5bda3f06a6429f4f6126ef325d543b2317d6782181eebc6428b47c80322bd8c0
ngram-table.safetensors|12800287096|f00f534b39c198a4eeafae0845dd3b85b917ccd7fbde5b464d531fee59b197a0
tiktoken.model|4827458|0962a705e31bbe4a227efd28017240ad97378a5aeb16ea0fa0b818048dda7315
tokenizer-compat/tokenizer.json|13305274|acfb8b5f1aefe5b6705cb33f4bd82e0525efcd6c26658f26a15397696983262e
"

# ---- serving --------------------------------------------------------------
MODEL_ALIAS_DEFAULT="mtplx-qwen4-35b-a3b-optimized-quality-xhigh"   # stable id at /v1/models
DEFAULT_PROFILE="coding"
DEFAULT_PORT=8010
# An eighth column: flags a profile adds to `mtplx serve` (S-Mode is one).
PROFILE_SCHEMA="name|ctx|mtp_depth|effort|max_tokens|need_mib|summary|serve_args"

# The model's own sampler, as the pack's card states it ("Qwen 4's official
# sampler"). The card gives none for thinking off, so none is passed then and
# the server's default applies.
SAMPLING_THINKING="--default-temperature 1.0 --default-top-p 0.95 --default-top-k 20"
SAMPLING_INSTRUCT=""

# Reasoning effort is applied SERVER-side (--reasoning-effort). Qwen4's ladder
# in MTPLX 3 is off, low, high, xhigh, default high; it has no `medium` (MTPLX
# maps a request for it to high), so `medium` is not offered here.
#
# This combination is served at xhigh and nothing else. MTPLX_FIXED_EFFORT makes
# the launcher pass --reasoning-effort xhigh whatever REASONING_EFFORT the
# caller set, and say so when the two differ: the benchmark harness passes its
# own default (low) to every launcher, and without this the combination would
# quietly be mtplx-pi. THINKING=0 still passes --reasoning off.
REASONING_EFFORT_DEFAULT="xhigh"
REASONING_EFFORTS="default auto low high xhigh"
MTPLX_FIXED_EFFORT="xhigh"

# The installer's smoke test asks for a two-word reply in 256 tokens: thinking
# is turned off for that request so it cannot spend them all thinking. The
# first start may also fetch the drafter, so it is given longer than the default.
SMOKE_REQUEST_EXTRA='"enable_thinking":false'
SMOKE_TIMEOUT="${SMOKE_TIMEOUT:-900}"

# ---- client ---------------------------------------------------------------
DEFAULT_PROVIDER="mtplx-qwen4-quality-xhigh"
# Must match the ctx of the profiles: the server enforces its ceiling, but only
# this client-side limit makes the client compact before it gets there.
CONTEXT_LIMIT=131072
OUTPUT_LIMIT=32768

# ---- hooks ----------------------------------------------------------------
low_memory_advice() {
  warn " This combination is written for a 128 GB Mac and has not been sized for"
  warn " less by this repo. MTPLX's makers say these packs run on smaller Macs"
  warn " with a smaller context; nothing here has tried it."
}

combination_troubleshooting() {
  cat <<'TXT'
Empty replies         raise max_tokens -- thinking consumes it
Refuses to start      the pack is not where the launcher looks; see --help
Slower than expected  the optional drafter was never fetched (install with
                      the smoke test on), or the profile is not s-mode
Effort seems ignored  this combination is fixed at xhigh; use mtplx-pi for
                      another effort
TXT
}
