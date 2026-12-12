#!/usr/bin/env bash
# lib/mtplx.sh -- MTPLX backend adapter (Mac-only, native MTP on Apple silicon).
#
# Backend contract (docs/adding-a-combination.md):
#   ensure_backend          install/verify the serving binary
#   backend_fetch_model     obtain the weights (this backend owns its cache)
#   backend_profile_table   render profiles.tsv
#   backend_smoke_context   report the served context window
#   backend_smoke_assert    prove speculative decoding is actually live
#   mtplx_sha               version string for the summary
#
# MTPLX differs from llama.cpp in two ways that matter to the installer:
#
#   1. It ships prebuilt and installs from PyPI via `uv tool`, so there is
#      nothing to compile -- no build tools, no cmake flags, no accelerator
#      probe of a binary we produced.
#   2. It owns a model cache (~/.mtplx/models) holding whole model repos, not
#      single files. Weights are sharded safetensors plus an MTP sidecar and,
#      for Flash-Next, a 30 GB n-gram table. Its own CLI already knows how to
#      validate, resume and delta-update that cache, so this adapter asks
#      MTPLX rather than reimplementing the checks.
#
# That is how the MTPLX 2.x combinations install, and it is unchanged. A
# combination written for MTPLX 3 opts into three further things, each by
# setting a variable; a combination that sets none of them installs exactly as
# before:
#
#   MTPLX_VERSION   an exact version. MTPLX is then installed at that version
#                   into the install root (the same `uv tool install`, pointed
#                   there), and that copy is the one the launcher runs. The
#                   machine's own `mtplx`, which other combinations use, is
#                   neither used nor changed.
#   MODEL_FILES     the pack's large files, one "path|bytes|sha256" record per
#                   line, with MODEL_REVISION (a Hub commit). The pack is then
#                   a plain folder, <org>/<repo>@<first 12 of the commit>/,
#                   and it is looked for before anything is fetched: in the
#                   machine's models folder (MTPLX_MODELS_DIR, default
#                   $HOME/models), where it is used in place at the listed
#                   sizes with nothing downloaded or hashed; then in this
#                   backend's own pack cache (MTPLX_PACK_CACHE); and only then
#                   downloaded there, hash-verified. Nothing is built: the
#                   Forge path below is for 2.x models with no published pack.
#   MTPLX_DRAFTER   MTPLX 3 downloads an optional block drafter by itself the
#                   first time a model is served. `install` (the default when
#                   MODEL_FILES is set) lets it do that during the installer's
#                   own smoke test and at no other time; `none` never. The
#                   launcher serves with --offline in both cases, so nothing
#                   is fetched while a benchmark runs.
#
# Three more, each inert when unset:
#
#   MTPLX_SESSION_CACHE   MTPLX 3's persistent session cache on SSD
#                   (`mtplx serve --ssd-session-cache`): off, on or write-only.
#                   Unset, the flag is not passed and MTPLX's own default (on)
#                   applies. SESSION_CACHE=<mode> overrides it for one start.
#   MTPLX_FIXED_EFFORT   the one reasoning effort this combination is served at.
#                   The launcher then passes it whatever REASONING_EFFORT the
#                   caller set, and says so when the two differ: a combination
#                   that exists to be run at one effort is run at it by every
#                   caller, a benchmark harness with its own default included.
#   MTPLX_LOCAL_PACK_REL   the pack is BUILT ON THE MACHINE (MTPLX Forge), not
#                   published: its folder beneath the models folder
#                   (MTPLX_MODELS_DIR). With MODEL_FILES it is used there when
#                   every listed file is present at its size and SHA-256
#                   (hashed at install: a size cannot tell two packs of one
#                   architecture apart). It is never downloaded and never built
#                   by the installer: when it is absent the installer stops and
#                   prints the combination's MTPLX_LOCAL_PACK_HOWTO. No
#                   MODEL_REVISION is needed; MODEL_SOURCE_REPO and
#                   MODEL_SOURCE_REVISION name what it was built from.

BACKEND_NEEDS_BUILD_TOOLS=0
BACKEND_NEEDS_HF=0
# MODEL_SUBDIR is not declared by the combination: it is discovered from the
# MTPLX cache at fetch time and written into the manifest then.
BACKEND_REQUIRED_VARS="MODEL_REPO"

# The column layout of this backend's profiles.tsv. Recorded in the manifest so
# a reader can tell the shapes apart without guessing from the header comment.
PROFILE_SCHEMA="${PROFILE_SCHEMA:-name|ctx|mtp_depth|effort|max_tokens|need_mib|summary}"

# No KV-type switch to guard: MTPLX quantises its own KV cache per profile.
SAFE_KV_TYPES="${SAFE_KV_TYPES:-n/a}"

# Combinations may pin a floor; `mtplx models --json` is what this adapter
# relies on for its idempotency checks and has to exist.
MIN_MTPLX_VERSION="${MIN_MTPLX_VERSION:-2.10.0}"

MTPLX_BIN=""
MTPLX_CACHE_DIR=""

# ---- MTPLX 3 opt-ins (see the header) -------------------------------------
MTPLX_VERSION="${MTPLX_VERSION:-}"
# The Python the pinned install uses; a combination names the one its pinned
# wheel was published for.
MTPLX_PYTHON="${MTPLX_PYTHON:-}"
# Where the pinned copy goes, beneath the install root.
MTPLX_TOOL_DIR_REL="mtplx-tool"
MTPLX_TOOL_BIN_REL="bin"
MTPLX_BIN_REL=""        # set when a pinned copy is installed; the launcher runs $ROOT/<this>

MTPLX_MODELS_DIR_REL="models"
MTPLX_PACK_CACHE_REL="${MTPLX_PACK_CACHE_REL:-.cache/awesome-local-ai/mtplx-packs}"
MTPLX_SHORT_REV_LEN=12
MTPLX_BYTES_PER_KB=1024
MTPLX_KB_PER_MIB=1024
# Small files a pack cannot be served without; the large ones are MODEL_FILES.
MTPLX_PACK_REQUIRED_FILES="config.json mtplx_runtime.json model.safetensors.index.json"
MTPLX_PACK_REL=""       # <org>/<repo>@<short revision>, set by backend_fetch_model for a pinned pack
MTPLX_PACK_FILES=""     # its large files, space-separated

MTPLX_DRAFTER_POLICIES="install none"
MTPLX_DRAFTER="${MTPLX_DRAFTER:-}"

# `mtplx serve --ssd-session-cache {off,on,write-only}` (MTPLX 3.0.0 and 3.0.1, their own --help).
MTPLX_SESSION_CACHE_MODES="off on write-only"
MTPLX_SESSION_CACHE="${MTPLX_SESSION_CACHE:-}"
MTPLX_FIXED_EFFORT="${MTPLX_FIXED_EFFORT:-}"
MTPLX_LOCAL_PACK_REL="${MTPLX_LOCAL_PACK_REL:-}"
# 1 (the default) hashes a locally built pack at install; 0 accepts it on its sizes alone, and the install says so.
MTPLX_LOCAL_PACK_HASH="${MTPLX_LOCAL_PACK_HASH:-1}"

declare -F hf_pinned_state >/dev/null || . "$(dirname "${BASH_SOURCE[0]}")/hf.sh"

# What the launcher needs that the generic manifest does not carry. Only the
# keys a combination opted into are written, so a 2.x manifest is unchanged.
backend_manifest_extra() {
  local v wrote=0
  for v in MTPLX_BIN_REL MTPLX_VERSION MTPLX_PACK_REL MTPLX_PACK_FILES MTPLX_MODELS_DIR_REL MTPLX_PACK_CACHE_REL \
           MTPLX_DRAFTER MTPLX_SESSION_CACHE MTPLX_FIXED_EFFORT MTPLX_LOCAL_PACK_REL; do
    case "$v" in
      MTPLX_MODELS_DIR_REL|MTPLX_PACK_CACHE_REL) [[ -n "$MTPLX_PACK_REL" ]] || continue ;;
      *) [[ -n "${!v:-}" ]] || continue ;;
    esac
    if (( ! wrote )); then echo; echo "# mtplx backend (lib/mtplx.sh)"; wrote=1; fi
    printf '%s=%q\n' "$v" "${!v}"
  done
}

# ---- install --------------------------------------------------------------

ensure_backend() {
  _mtplx_check_settings
  if [[ -n "$MTPLX_VERSION" ]]; then ensure_mtplx_pinned; else ensure_mtplx; fi
}

# A setting the server would refuse is refused here, before anything is installed or loaded.
_mtplx_check_settings() {
  if [[ -n "$MTPLX_SESSION_CACHE" ]] && [[ " ${MTPLX_SESSION_CACHE_MODES} " != *" ${MTPLX_SESSION_CACHE} "* ]]; then
    err "MTPLX_SESSION_CACHE='${MTPLX_SESSION_CACHE}' is not one of: ${MTPLX_SESSION_CACHE_MODES}."
  fi
  if [[ -n "$MTPLX_FIXED_EFFORT" && -n "${REASONING_EFFORTS:-}" ]] \
     && [[ " ${REASONING_EFFORTS} " != *" ${MTPLX_FIXED_EFFORT} "* ]]; then
    err "MTPLX_FIXED_EFFORT='${MTPLX_FIXED_EFFORT}' is not one of this combination's REASONING_EFFORTS: ${REASONING_EFFORTS}."
  fi
  return 0
}

# The first word after "mtplx" that looks like a version: "mtplx 3.0.0", or
# "mtplx <display name> (3.0.0)" as a pre-release prints.
_mtplx_version_of() {
  "$1" --version 2>/dev/null | tr -d '\r()' | awk '{print $NF}'
}

# MTPLX at exactly MTPLX_VERSION, in the install root. Idempotent: a copy
# already there at that version is used and uv is not run. A wheel install:
# nothing is compiled.
ensure_mtplx_pinned() {
  info "Ensuring MTPLX ${MTPLX_VERSION} in the install root..."
  local bin="${INSTALL_ROOT}/${MTPLX_TOOL_BIN_REL}/mtplx" ver=""
  [[ -x "$bin" ]] && ver="$(_mtplx_version_of "$bin")"
  if [[ "$ver" != "$MTPLX_VERSION" ]]; then
    need_cmd uv || err \
      "MTPLX installs via uv, which is not on PATH.
       Install it with:  curl -LsSf https://astral.sh/uv/install.sh | sh
       then re-run this installer."
    info "Installing mtplx==${MTPLX_VERSION} (uv tool install, into ${INSTALL_ROOT})..."
    local py=(); [[ -n "$MTPLX_PYTHON" ]] && py=(--python "$MTPLX_PYTHON")
    UV_TOOL_DIR="${INSTALL_ROOT}/${MTPLX_TOOL_DIR_REL}" UV_TOOL_BIN_DIR="${INSTALL_ROOT}/${MTPLX_TOOL_BIN_REL}" \
      uv tool install --force ${py[@]+"${py[@]}"} "mtplx==${MTPLX_VERSION}" \
      || err "uv tool install mtplx==${MTPLX_VERSION} failed."
    [[ -x "$bin" ]] || err "uv reported success but there is no mtplx at ${bin}."
    ver="$(_mtplx_version_of "$bin")"
    [[ "$ver" == "$MTPLX_VERSION" ]] || err \
      "The installed MTPLX reports version '${ver:-nothing}', expected ${MTPLX_VERSION}.
       Run it directly to see why:  ${bin} --version"
  fi
  _version_ge "$ver" "$MIN_MTPLX_VERSION" || err \
    "MTPLX_VERSION=${MTPLX_VERSION} is older than this combination's MIN_MTPLX_VERSION=${MIN_MTPLX_VERSION}."
  MTPLX_BIN="$bin"; MTPLX_BIN_REL="${MTPLX_TOOL_BIN_REL}/mtplx"
  ok "MTPLX ${ver} at \$ROOT/${MTPLX_BIN_REL} (pinned; the machine's own mtplx is not used)"

  if ! "$MTPLX_BIN" hardware >/dev/null 2>&1; then
    err "'mtplx hardware' reports this machine is not eligible for MLX acceleration.
       Run it directly to see why:  ${MTPLX_BIN} hardware"
  fi
  ok "MLX acceleration eligible."
}

ensure_mtplx() {
  info "Ensuring MTPLX..."

  # Respect an existing install wherever it is; only fall back to installing.
  MTPLX_BIN="$(command -v mtplx || true)"
  [[ -z "$MTPLX_BIN" && -x "${HOME}/.local/bin/mtplx" ]] && MTPLX_BIN="${HOME}/.local/bin/mtplx"

  if [[ -z "$MTPLX_BIN" ]]; then
    need_cmd uv || err \
      "MTPLX installs via uv, which is not on PATH.
       Install it with:  curl -LsSf https://astral.sh/uv/install.sh | sh
       then re-run this installer."
    info "Installing MTPLX (uv tool install mtplx)..."
    uv tool install mtplx || err "uv tool install mtplx failed."
    hash -r
    MTPLX_BIN="$(command -v mtplx || echo "${HOME}/.local/bin/mtplx")"
  fi

  [[ -x "$MTPLX_BIN" ]] || err "mtplx is not executable at ${MTPLX_BIN}."

  local ver
  ver="$("$MTPLX_BIN" --version 2>/dev/null | tr -d '\r' | awk '{print $NF}')"
  [[ -n "$ver" ]] || err "Could not read a version from '${MTPLX_BIN} --version'."

  if ! _version_ge "$ver" "$MIN_MTPLX_VERSION"; then
    # Upgrading is safe and idempotent, so try before giving up. Install with the floor as the requirement, not
    # `uv tool upgrade`: an MTPLX installed with an exact pin (mtplx==2.12.2) keeps the pin on upgrade and stays put.
    warn "MTPLX ${ver} is older than the required ${MIN_MTPLX_VERSION}; upgrading..."
    if need_cmd uv; then uv tool install "mtplx>=${MIN_MTPLX_VERSION}" || true; hash -r; fi
    ver="$("$MTPLX_BIN" --version 2>/dev/null | awk '{print $NF}')"
    _version_ge "$ver" "$MIN_MTPLX_VERSION" || err \
      "MTPLX ${ver} is too old; this combination needs >=${MIN_MTPLX_VERSION}.
       Upgrade with:  uv tool install \"mtplx>=${MIN_MTPLX_VERSION}\""
  fi
  ok "MTPLX ${ver} at ${MTPLX_BIN}"

  # MTPLX refuses to run on hardware it cannot accelerate; ask it before we
  # spend an hour downloading weights.
  if ! "$MTPLX_BIN" hardware >/dev/null 2>&1; then
    err "'mtplx hardware' reports this machine is not eligible for MLX acceleration.
       Run it directly to see why."
  fi
  ok "MLX acceleration eligible."

  MTPLX_CACHE_DIR="$(_mtplx_cache_dir)"
  ok "Model cache: ${MTPLX_CACHE_DIR}"
}

# The MTP head ships inside the model pack rather than as a separate asset, so
# the generic "MTP head: not installed" line would be actively wrong here.
BACKEND_MTP_INTERNAL=1

backend_install_summary() {
  local size="-"
  [[ -d "${MODEL_ARTIFACT:-}" ]] && size="$(du -sh "$MODEL_ARTIFACT" 2>/dev/null | cut -f1)"
  if [[ -n "$MTPLX_PACK_REL" ]]; then
    printf '  %-11s %s  (%s)\n' "Model pack" "$MTPLX_PACK_REL" "$size"
    printf '  %-11s %s\n' "Found in" "${MTPLX_PACK_WHERE:-?}"
    printf '  %-11s %s\n' "Verified" "${MTPLX_PACK_VERIFIED:-?}"
    printf '  %-11s %s\n' "MTP head" "inside the pack, verified by 'mtplx inspect --require-mtp'"
    case "$MTPLX_DRAFTER" in
      install) printf '  %-11s %s\n' "Drafter" "optional; MTPLX may fetch it during the installer's smoke test, never at run time" ;;
      none)    printf '  %-11s %s\n' "Drafter" "none: served with --no-drafter" ;;
    esac
    return 0
  fi
  printf '  %-11s %s  (%s)\n' "Model pack" "$(basename "${MODEL_ARTIFACT:-?}")" "$size"
  printf '  %-11s %s\n' "MTP head" "inside the pack, verified by 'mtplx inspect --require-mtp'"
  printf '  %-11s %s\n' "Vision" "not available in this pack -- text only"
  printf '  %-11s %s\n' "Cache" "\$HOME/${MODEL_SUBDIR:-.mtplx/models}"
}

mtplx_sha() { "${MTPLX_BIN:-mtplx}" --version 2>/dev/null | awk '{print $NF}' || echo "?"; }

# ---- weights --------------------------------------------------------------
#
# Idempotent by construction, in this order:
#   1. already cached and valid   -> nothing happens, no network
#   2. cached but incomplete      -> `mtplx models --update`, a delta download
#                                    that resumes rather than restarting
#   3. absent                     -> `mtplx pull`, itself resumable; or, for a
#                                    model with no published MTPLX pack, a local
#                                    `mtplx forge build` (below)
# Re-running the installer is the supported way to regenerate the runtime after
# a config change; it must never re-fetch 107 GB to do that.

# ---- a prepared pack, pinned (MODEL_FILES) ---------------------------------

_mtplx_records() {
  local line
  while IFS= read -r line; do
    line="${line//[[:space:]]/}"
    [[ -n "$line" ]] && printf '%s\n' "$line"
  done <<< "${MODEL_FILES:-}"
  return 0
}

# Every listed file is in <dir> at its listed size, and the pack's small
# required files are there. Prints what is not and returns 1.
_mtplx_pack_complete() {
  local dir="$1" path bytes sha f bad=""
  while IFS='|' read -r path bytes sha; do
    if [[ ! -f "${dir}/${path}" ]]; then bad+="${bad:+, }${path} (absent)"
    elif [[ "$(wc -c < "${dir}/${path}" | tr -d ' ')" != "$bytes" ]]; then bad+="${bad:+, }${path} (not ${bytes} bytes)"
    fi
  done < <(_mtplx_records)
  for f in $MTPLX_PACK_REQUIRED_FILES; do
    [[ -s "${dir}/${f}" ]] || bad+="${bad:+, }${f} (absent)"
  done
  [[ -z "$bad" ]] || { printf '%s' "$bad"; return 1; }
}

_mtplx_require_disk() {
  local dir="$1" path bytes sha need_kb=0 have_kb free_kb
  while IFS='|' read -r path bytes sha; do
    need_kb=$(( need_kb + bytes / MTPLX_BYTES_PER_KB + 1 ))
  done < <(_mtplx_records)
  have_kb="$(du -sk "$dir" 2>/dev/null | cut -f1)"; have_kb="${have_kb:-0}"
  free_kb="$(df -k "$dir" 2>/dev/null | awk 'NR==2 {print $4}')"; free_kb="${free_kb:-0}"
  (( free_kb + have_kb >= need_kb )) || err \
    "Not enough disk space for ${MODEL_REPO} in ${dir}:
         needed      $(( need_kb / MTPLX_KB_PER_MIB )) MiB
         already in  $(( have_kb / MTPLX_KB_PER_MIB )) MiB
         free        $(( free_kb / MTPLX_KB_PER_MIB )) MiB
       Free some space, or set MTPLX_PACK_CACHE to a bigger volume, then re-run.
       If the pack is already on this machine, set MTPLX_MODELS_DIR to the folder
       that holds ${MTPLX_PACK_REL}/."
}

# A pack built on the machine: used in the models folder or not at all (see the header).
_mtplx_use_local_pack() {
  MTPLX_DRAFTER="${MTPLX_DRAFTER:-install}"
  [[ " ${MTPLX_DRAFTER_POLICIES} " == *" ${MTPLX_DRAFTER} "* ]] || err \
    "MTPLX_DRAFTER='${MTPLX_DRAFTER}' is not one of: ${MTPLX_DRAFTER_POLICIES}."
  info "Ensuring ${MODEL_DISPLAY_NAME} (a pack built on this machine, ${MTPLX_LOCAL_PACK_REL})..."

  MTPLX_PACK_REL="$MTPLX_LOCAL_PACK_REL"
  MTPLX_PACK_FILES="$(_mtplx_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
  MODEL_SHA256="$(_mtplx_records | awk -F'|' '{print $3 "  " $1}')"

  local models_dir="${MTPLX_MODELS_DIR:-${HOME}/${MTPLX_MODELS_DIR_REL}}" gap
  local dir="${models_dir}/${MTPLX_PACK_REL}"
  if ! gap="$(_mtplx_pack_complete "$dir")"; then
    err "This combination's pack is built on the machine and is not published, so it cannot be downloaded.
       Looked in ${dir}: ${gap}.
${MTPLX_LOCAL_PACK_HOWTO:-       Build it with MTPLX Forge (mtplx forge build --help) into that folder, then re-run.}"
  fi
  if [[ "$MTPLX_LOCAL_PACK_HASH" == "1" ]]; then
    hf_verify_sha256 "$dir"
    MTPLX_PACK_VERIFIED="every listed file matches the combination's SHA-256 (hashed by this installer)"
  else
    MTPLX_PACK_VERIFIED="sizes match the combination's list; NOT hashed (MTPLX_LOCAL_PACK_HASH=0), so this may be another build"
    warn "MTPLX_LOCAL_PACK_HASH=0: the pack was accepted on its sizes alone. Sizes follow from the architecture,"
    warn "  so another model's pack of the same recipe passes this check."
  fi
  MTPLX_PACK_WHERE="the machine's models folder (MTPLX_MODELS_DIR); built locally, never downloaded"
  ok "Found in ${dir} -- using it there."

  MODEL_ARTIFACT="$dir"
  local parent="${dir%/*}"
  if [[ "$parent" == "${HOME}/"* ]]; then
    MODEL_SUBDIR="${parent#"${HOME}/"}"
  else
    MODEL_SUBDIR="${MTPLX_MODELS_DIR_REL}/${MTPLX_PACK_REL%/*}"
    warn "The pack is outside \$HOME (${dir}). The manifest holds no absolute path, so the"
    warn "  server command must be run with the same MTPLX_MODELS_DIR set."
  fi
  MODEL_CACHE_ENV_VAR=""

  if ! "$MTPLX_BIN" inspect "$MODEL_ARTIFACT" --require-mtp >/dev/null 2>&1; then
    err "${MTPLX_PACK_REL} did not pass 'mtplx inspect --require-mtp'.
       Inspect it with:  ${MTPLX_BIN} inspect ${MODEL_ARTIFACT} --require-mtp"
  fi
  ok "MTP contract verified: ${MTPLX_PACK_REL}"

  if [[ "$MTPLX_DRAFTER" == "install" ]]; then
    export MTPLX_ALLOW_FETCH=1
    if [[ "${SKIP_SMOKE_TEST:-0}" == "1" ]]; then
      warn "SKIP_SMOKE_TEST=1: MTPLX's optional drafter is fetched during the smoke test, so it was not"
      warn "  fetched now. Re-run the installer without it to get the drafter; runs never fetch it."
    fi
  fi
  MMPROJ=""; MTP_HEAD=""
}

_mtplx_fetch_pinned() {
  if [[ -n "$MTPLX_LOCAL_PACK_REL" ]]; then _mtplx_use_local_pack; return; fi
  : "${MODEL_REVISION:?a combination with MODEL_FILES must set MODEL_REVISION (a Hub commit)}"
  [[ "$MODEL_REVISION" =~ ^[0-9a-f]{40}$ ]] || err "MODEL_REVISION must be a full Hub commit, got: ${MODEL_REVISION}"
  MTPLX_DRAFTER="${MTPLX_DRAFTER:-install}"
  [[ " ${MTPLX_DRAFTER_POLICIES} " == *" ${MTPLX_DRAFTER} "* ]] || err \
    "MTPLX_DRAFTER='${MTPLX_DRAFTER}' is not one of: ${MTPLX_DRAFTER_POLICIES}."
  info "Ensuring ${MODEL_DISPLAY_NAME} (${MODEL_REPO} @ ${MODEL_REVISION:0:8})..."

  MTPLX_PACK_REL="${MODEL_REPO}@${MODEL_REVISION:0:$MTPLX_SHORT_REV_LEN}"
  MTPLX_PACK_FILES="$(_mtplx_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
  MODEL_SHA256="$(_mtplx_records | awk -F'|' '{print $3 "  " $1}')"

  local models_dir="${MTPLX_MODELS_DIR:-${HOME}/${MTPLX_MODELS_DIR_REL}}"
  local cache="${MTPLX_PACK_CACHE:-${HOME}/${MTPLX_PACK_CACHE_REL}}"
  local found="${models_dir}/${MTPLX_PACK_REL}" dir="${cache}/${MTPLX_PACK_REL}" gap

  if _mtplx_pack_complete "$found" >/dev/null; then
    dir="$found"
    MTPLX_PACK_VERIFIED="sizes match the combination's list; not downloaded and not hashed by this installer"
    MTPLX_PACK_WHERE="the machine's models folder (MTPLX_MODELS_DIR)"
    ok "Found in ${found} at the listed sizes -- using it there, nothing downloaded."
  else
    mkdir -p "$dir"
    if hf_pinned_state "$dir" | grep -qx valid && _mtplx_pack_complete "$dir" >/dev/null; then
      ok "Already downloaded and verified at this revision -- not re-downloading."
    else
      info "Not in ${found}; downloading into this backend's pack cache (${MODEL_APPROX_SIZE:-large})."
      _mtplx_require_disk "$dir"
      ensure_hf
      info "  This resumes if interrupted -- re-run the installer to continue."
      hf download "$MODEL_REPO" --revision "$MODEL_REVISION" --local-dir "$dir" \
        || err "Download failed for ${MODEL_REPO}@${MODEL_REVISION}. Re-run to resume."
      if ! gap="$(_mtplx_pack_complete "$dir")"; then
        err "${MODEL_REPO} downloaded but is not as listed: ${gap}. Re-run to resume."
      fi
      if ! gap="$(_mtplx_shards_present "$dir")"; then
        err "${MODEL_REPO} downloaded but is incomplete: ${gap}. Re-run to resume."
      fi
      hf_verify_sha256 "$dir"
      hf_write_marker "$dir"
      ok "Downloaded and verified: ${MTPLX_PACK_REL}"
    fi
    MTPLX_PACK_VERIFIED="$(hf_marker_summary "$dir")"
    MTPLX_PACK_WHERE="this backend's pack cache (MTPLX_PACK_CACHE)"
  fi

  MODEL_ARTIFACT="$dir"
  # For the run records only (identity.py finds the folder under
  # $HOME/<MODEL_SUBDIR>/<MODEL_FILE>). The launcher looks in the two places
  # again at run time, so nothing absolute is baked. A folder outside $HOME
  # cannot be named here without an absolute path.
  local parent="${dir%/*}"
  if [[ "$parent" == "${HOME}/"* ]]; then
    MODEL_SUBDIR="${parent#"${HOME}/"}"
  else
    MODEL_SUBDIR="${MTPLX_PACK_CACHE_REL}/${MODEL_REPO%%/*}"
    warn "The pack is outside \$HOME (${dir}). The manifest holds no absolute path, so the"
    warn "  server command must be run with the same MTPLX_MODELS_DIR or MTPLX_PACK_CACHE set."
  fi
  MODEL_CACHE_ENV_VAR=""

  if ! "$MTPLX_BIN" inspect "$MODEL_ARTIFACT" --require-mtp >/dev/null 2>&1; then
    err "${MODEL_REPO} did not pass 'mtplx inspect --require-mtp'.
       Inspect it with:  ${MTPLX_BIN} inspect ${MODEL_ARTIFACT} --require-mtp"
  fi
  ok "MTP contract verified: ${MTPLX_PACK_REL}"

  # The one time MTPLX may fetch its optional drafter is the installer's own
  # smoke test: the launcher serves offline unless it is told otherwise, and
  # this tells it, for this installer's processes only.
  if [[ "$MTPLX_DRAFTER" == "install" ]]; then
    export MTPLX_ALLOW_FETCH=1
    if [[ "${SKIP_SMOKE_TEST:-0}" == "1" ]]; then
      warn "SKIP_SMOKE_TEST=1: MTPLX's optional drafter is fetched during the smoke test, so it was not"
      warn "  fetched now. Re-run the installer without it to get the drafter; runs never fetch it."
    fi
  fi
  MMPROJ=""; MTP_HEAD=""
}

backend_fetch_model() {
  : "${MODEL_REPO:?combination must set MODEL_REPO (the Hugging Face repo id)}"
  if [[ -n "${MODEL_FILES:-}" ]]; then _mtplx_fetch_pinned; return; fi
  info "Ensuring ${MODEL_DISPLAY_NAME} in the MTPLX cache..."

  MTPLX_CACHE_DIR="${MTPLX_CACHE_DIR:-$(_mtplx_cache_dir)}"

  local state
  state="$(_mtplx_model_state "$MODEL_REPO")"

  case "$state" in
    valid)
      local path size
      path="$(_mtplx_model_field "$MODEL_REPO" path)"
      size="$(_mtplx_model_field "$MODEL_REPO" size_gb)"
      ok "Already cached and valid: ${path} (${size} GB) -- not re-downloading."
      ;;
    incomplete)
      warn "Cached but incomplete: $(_mtplx_model_field "$MODEL_REPO" missing)"
      local shard_gap
      shard_gap="$(_mtplx_shards_present "$(_mtplx_model_field "$MODEL_REPO" path)" || true)"
      if [[ -n "$shard_gap" ]]; then warn "  ${shard_gap}"; fi
      info "Resuming with a delta update (no full re-download)..."
      "$MTPLX_BIN" models --update "$MODEL_REPO" --cache-dir "$MTPLX_CACHE_DIR" \
        || err "Delta update failed for ${MODEL_REPO}. Re-run to resume."
      [[ "$(_mtplx_model_state "$MODEL_REPO")" == "valid" ]] || err \
        "${MODEL_REPO} is still incomplete after an update.
       Inspect with:  mtplx models --json
       Or remove and re-fetch:  mtplx remove ${MODEL_REPO}"
      ok "Completed: ${MODEL_REPO}"
      ;;
    absent)
      if [[ -n "${FORGE_SOURCE_REPO:-}" ]]; then _mtplx_forge_model; else
      info "Not cached. Downloading ${MODEL_REPO} (${MODEL_APPROX_SIZE:-large})..."
      info "  This resumes if interrupted -- re-run the installer to continue."
      "$MTPLX_BIN" pull "$MODEL_REPO" --cache-dir "$MTPLX_CACHE_DIR" \
        || err "Download failed for ${MODEL_REPO}. Re-run this installer to resume."
      [[ "$(_mtplx_model_state "$MODEL_REPO")" == "valid" ]] || err \
        "${MODEL_REPO} downloaded but did not validate. Re-run to resume."
      ok "Downloaded: ${MODEL_REPO}"
      fi
      ;;
  esac

  MODEL_ARTIFACT="$(_mtplx_model_field "$MODEL_REPO" path)"
  [[ -d "$MODEL_ARTIFACT" ]] || err "MTPLX reports no directory for ${MODEL_REPO}."

  # The runtime resolves the cache from $HOME plus this relative subdir, so no
  # absolute path is baked into the install.
  MODEL_SUBDIR="$(_relative_to_home "$(dirname "$MODEL_ARTIFACT")")"
  MODEL_CACHE_ENV_VAR="MTPLX_CACHE_DIR"

  # MTP is the entire point of this backend; a model without a usable head
  # would serve at a third of the speed the profiles promise.
  if ! "$MTPLX_BIN" inspect "$MODEL_ARTIFACT" --require-mtp >/dev/null 2>&1; then
    err "${MODEL_REPO} did not pass 'mtplx inspect --require-mtp'.
       This combination's numbers all assume native MTP speculative decoding.
       Inspect it with:  mtplx inspect ${MODEL_ARTIFACT} --require-mtp"
  fi
  ok "MTP contract verified: $(basename "$MODEL_ARTIFACT")"

  # Sidecars are inside the model directory for this backend, not separate
  # assets, so the manifest carries no mmproj/mtp filenames.
  MMPROJ=""; MTP_HEAD=""
}

# A model with no published MTPLX pack is built locally by MTPLX Forge: the combination names the source repository
# (FORGE_SOURCE_REPO, Hugging Face safetensors with an MTP head) and the recipe (FORGE_RECIPE, Forge's JSON), and
# MODEL_REPO is the name Forge gives the result. Forge writes it to <model root>/<MODEL_REPO>, which
# `mtplx models --json` lists with that name as its repo_id. Its progress goes to ~/.mtplx/forge-runs/<MODEL_REPO>;
# the source download is kept in the model root, so a re-run after a dropped connection resumes it.
_mtplx_forge_model() {
  : "${FORGE_RECIPE:?a combination with FORGE_SOURCE_REPO must set FORGE_RECIPE}"
  info "No MTPLX pack is published for this model; building ${MODEL_REPO} with MTPLX Forge"
  info "  from ${FORGE_SOURCE_REPO} (${MODEL_APPROX_SIZE:-large}). Re-run the installer to resume if interrupted."
  "$MTPLX_BIN" forge build --repo "$FORGE_SOURCE_REPO" \
      --out "${HOME}/.mtplx/forge-runs" --run-id "$MODEL_REPO" \
      --recipe "$FORGE_RECIPE" --branded-name "$MODEL_REPO" --model-root "$MTPLX_CACHE_DIR" \
    || err "Forge build failed for ${MODEL_REPO}. Re-run this installer to resume."
  [[ "$(_mtplx_model_state "$MODEL_REPO")" == "valid" ]] || err \
    "${MODEL_REPO} was built but did not validate. Inspect with:  mtplx models --json"
  ok "Built: ${MODEL_REPO}"
}

_mtplx_cache_dir() {
  "${MTPLX_BIN:-mtplx}" models --json 2>/dev/null \
    | python3 -c 'import sys,json;print(json.load(sys.stdin).get("cache_dir",""))' 2>/dev/null \
    || printf '%s' "${HOME}/.mtplx/models"
}

# valid | incomplete | absent.
#
# Two checks, because neither alone is sufficient. MTPLX's own validation knows
# about the runtime contract and the MTP sidecar, but it does NOT verify that
# the weight shards named in model.safetensors.index.json are actually present
# -- a pack holding only the index and the tokenizer is reported as missing
# nothing but the sidecar. An interrupted download is precisely the case that
# leaves an index without its shards, so walk the weight map as well.
_mtplx_model_state() {
  local repo="$1" verdict path
  verdict="$("${MTPLX_BIN}" models --json --cache-dir "$MTPLX_CACHE_DIR" 2>/dev/null | python3 -c '
import sys, json
want = sys.argv[1]
try:
    models = json.load(sys.stdin).get("models", [])
except Exception:
    print("absent"); raise SystemExit(0)
for m in models:
    if m.get("repo_id") == want:
        v = m.get("validation") or {}
        print("valid" if v.get("ok") else "incomplete")
        break
else:
    print("absent")
' "$repo" 2>/dev/null)" || verdict=absent

  [[ "$verdict" == "valid" ]] || { printf '%s' "${verdict:-absent}"; return; }

  path="$(_mtplx_model_field "$repo" path)"
  if [[ -n "$path" ]] && ! _mtplx_shards_present "$path" >/dev/null; then
    printf 'incomplete'; return
  fi
  printf 'valid'
}

# Every shard named in the index must exist and be non-empty. Prints a summary
# of what is missing and returns non-zero when any are.
_mtplx_shards_present() {
  python3 - "$1" <<'SHARDCHECK'
import json, pathlib, sys
d = pathlib.Path(sys.argv[1])
idx = d / "model.safetensors.index.json"
if not idx.exists():
    sys.exit(0)          # single-file packs are legitimate; nothing to cross-check
try:
    want = set(json.loads(idx.read_text())["weight_map"].values())
except Exception as e:
    print(f"unreadable index ({e})")
    sys.exit(1)
missing = [f for f in sorted(want) if not (d / f).exists() or (d / f).stat().st_size == 0]
if missing:
    shown = ", ".join(missing[:4])
    more = f" (+{len(missing) - 4} more)" if len(missing) > 4 else ""
    print(f"{len(missing)}/{len(want)} shards missing: {shown}{more}")
    sys.exit(1)
sys.exit(0)
SHARDCHECK
}

_mtplx_model_field() {
  "${MTPLX_BIN}" models --json --cache-dir "$MTPLX_CACHE_DIR" 2>/dev/null | python3 -c '
import sys, json
want, field = sys.argv[1], sys.argv[2]
for m in json.load(sys.stdin).get("models", []):
    if m.get("repo_id") == want:
        if field == "missing":
            print(", ".join((m.get("validation") or {}).get("missing_files") or ["unknown"]))
        else:
            print(m.get(field, ""))
        break
' "$1" "$2" 2>/dev/null
}

_relative_to_home() { printf '%s' "${1#"${HOME}/"}"; }

# "2.10.1" >= "2.10.0", without assuming sort -V exists.
_version_ge() {
  [[ "$1" == "$2" ]] && return 0
  printf '%s\n%s\n' "$2" "$1" | awk -F. '
    NR==1 { for (i=1;i<=NF;i++) a[i]=$i+0; n=NF }
    NR==2 { for (i=1;i<=NF;i++) b[i]=$i+0; m=NF }
    END {
      k = (n>m?n:m)
      for (i=1;i<=k;i++) { if (b[i]>a[i]) exit 0; if (b[i]<a[i]) exit 1 }
      exit 0
    }'
}

# ---- serving --------------------------------------------------------------

# profiles.tsv for this backend is
#   name|ctx|mtp_depth|effort|max_tokens|need_mib|summary
# There is no KV type and no vision flag to show: MTPLX quantises its own KV
# cache per profile, and it serves the vision tower inside the pack itself --
# there is no projector for this repo to switch on or off.
backend_profile_table() {
  awk -F'|' '!/^[[:space:]]*(#|$)/ {
    printf "  %-11s %7s ctx  depth %-2s  effort %-7s  max %-6s  %s\n", $1, $2, $3, $4, $5, $7
  }' "$1"
}

backend_smoke_context() {
  curl -s "http://127.0.0.1:${1}/health" \
    | python3 -c 'import sys,json;print(json.load(sys.stdin).get("context_window","?"))' 2>/dev/null
}

# MTPLX serves happily with MTP disabled -- it falls back to autoregressive
# decoding and simply runs at a third of the speed, with nothing in the log to
# say so. /health reports what it actually resolved, so ask it.
backend_smoke_assert() {
  local port="$2" health
  health="$(curl -sf --max-time 10 "http://127.0.0.1:${port}/health" 2>/dev/null)" || {
    warn "Could not read /health; unable to confirm speculative decoding."; return 0; }

  local enabled depth
  enabled="$(printf '%s' "$health" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("mtp_enabled"))' 2>/dev/null)"
  depth="$(printf '%s' "$health" | python3 -c 'import sys,json;print(json.load(sys.stdin).get("depth"))' 2>/dev/null)"

  if [[ "$enabled" == "True" || "$enabled" == "true" ]]; then
    SMOKE_ACC="native MTP, depth ${depth}"
    ok "Native MTP speculative decoding active (depth ${depth})."
  else
    warn "MTP is NOT active (mtp_enabled=${enabled:-unknown})."
    warn "  Every throughput figure for this combination assumes it is; expect ~1/3 the speed."
  fi
}
