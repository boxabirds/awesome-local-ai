#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/macos/128GB/mtplx-barespeed-pi/config.sh
#
# Qwen4-35B-A3B on a 128 GB Apple silicon Mac, served by MTPLX 3.0.0 from the
# makers' Bare-Speed pack, driven by pi. The makers' smallest and fastest pack (4-bit, three layers at 8-bit).
#
# This file is DATA. All the logic lives in lib/ (lib/mtplx.sh,
# lib/runtime/server-mtplx.sh).
#
# NOT RUN BY THIS REPO. No figure here is a measurement of ours: memory is
# marked UNMEASURED, and what is said about MTPLX 3 comes from its makers'
# documentation, release notes and model cards (read 2026-12-10), not from a
# run. See help.txt.

# ---- identity -------------------------------------------------------------
INSTALL_ID="mtplx-qwen4-35b-a3b-barespeed"
DISPLAY_NAME="Qwen4-35B-A3B (MTPLX Bare-Speed)"
MODEL_DISPLAY_NAME="Qwen4-35B-A3B (MTPLX Bare-Speed)"
ROOT_ENV_VAR="MTPLX_QWEN4_BARESPEED_ROOT"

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
# combinations use, on 2.x) is neither used nor upgraded.
# The wheel PyPI publishes for this version and Python is
# mtplx-3.0.0-cp312-cp312-macosx_15_0_arm64.whl, sha256
# de34082c696bb3054d55ccb6899d7e4c019bd96dfa745eaf4c249bb8e348897e. The
# installer checks the version the installed copy reports, not that hash.
MTPLX_VERSION="3.0.0"
MTPLX_PYTHON="3.12"
MIN_MTPLX_VERSION="3.0.0"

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
#   Youssofal/Qwen4-35B-A3B-MTPLX-Bare-Speed@9d7fca1a8fed/
# and uses it there, downloading nothing, when every file below is present at
# its size. Otherwise it downloads the repository at this commit into its own
# pack cache (MTPLX_PACK_CACHE) and checks every hash.
MODEL_REPO="Youssofal/Qwen4-35B-A3B-MTPLX-Bare-Speed"
MODEL_REVISION="9d7fca1a8fedd188444026d8fd47408ec8743deb"
MODEL_APPROX_SIZE="35.72 GB (22.90 GB without its 12.80 GB n-gram table)"

# path | bytes | sha256: the pack's large files, as the Hub lists them at this
# commit (read from its API on 2026-12-10). The n-gram table and the vision
# tower are the same files in all three packs.
MODEL_FILES="
model-00001-of-00006.safetensors|4362131144|b0500657e62f0ddaedd0a5ee86b3a6a33cd4f182863da31023387019f203d4b0
model-00002-of-00006.safetensors|4362131208|fb9c7d2cde042bf6c74c4b22e07a96b1e8abf177b3c299f9356ca8de61a87ea0
model-00003-of-00006.safetensors|4227912504|c7fd7762c1c8d0e1a2090a4937c4442d4614550b71e55ecc10d681ca3355477c
model-00004-of-00006.safetensors|4362131232|310ee3512a03f9c5f44ba46ef8d5f958a05ae95923edbaceb83d5278dd9eb261
model-00005-of-00006.safetensors|3870653984|8144e750d09922690d74d0cbf179a74a95bed2349ad69be7b1eb9e4401dfcb11
model-00006-of-00006.safetensors|233694416|01a525a49847d353de158b8f36fb5195d950cbab2b8ce2b3906eb12f22b6571c
mtp.safetensors|579729704|8e48684b72d131439a58ab149ce88761dc601fbdb6ee9631f6f1f64351874a13
model-vision.safetensors|893179529|5bda3f06a6429f4f6126ef325d543b2317d6782181eebc6428b47c80322bd8c0
ngram-table.safetensors|12800287096|f00f534b39c198a4eeafae0845dd3b85b917ccd7fbde5b464d531fee59b197a0
tiktoken.model|4827458|0962a705e31bbe4a227efd28017240ad97378a5aeb16ea0fa0b818048dda7315
tokenizer-compat/tokenizer.json|13305274|acfb8b5f1aefe5b6705cb33f4bd82e0525efcd6c26658f26a15397696983262e
"

# ---- serving --------------------------------------------------------------
MODEL_ALIAS_DEFAULT="mtplx-qwen4-35b-a3b-bare-speed"   # stable id at /v1/models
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
# maps a request for it to high), so `medium` is not offered here. `low` is how
# dbench drives every Qwen4 combination. THINKING=0 passes --reasoning off.
REASONING_EFFORT_DEFAULT="low"
REASONING_EFFORTS="default auto low high xhigh"

# The installer's smoke test asks for a two-word reply in 256 tokens: thinking
# is turned off for that request so it cannot spend them all thinking. The
# first start may also fetch the drafter, so it is given longer than the default.
SMOKE_REQUEST_EXTRA='"enable_thinking":false'
SMOKE_TIMEOUT="${SMOKE_TIMEOUT:-900}"

# ---- client ---------------------------------------------------------------
DEFAULT_PROVIDER="mtplx-qwen4-barespeed"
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
Effort seems ignored  it is set server-side; check /health
TXT
}
