#!/usr/bin/env bash
# lib/tqllm.sh -- tqLLM backend adapter: a C++/CUDA engine
# (https://github.com/turbo-tan/tqllm, Apache-2.0) served from its makers' own
# published container image, which holds the engine already compiled for
# RTX 30 / 40 / 50 cards (x86-64) and for the DGX Spark's GB10 (arm64).
#
# Backend contract (docs/adding-a-combination.md):
#   ensure_backend          Docker + NVIDIA Container Toolkit + the image (found, or pulled by digest; never built)
#   backend_fetch_model     the GGUF files: found in a local models folder, else downloaded
#   backend_profile_table   render profiles.tsv
#   backend_manifest_extra  the image, the weights and the engine's fixed options, for the launcher
#   backend_smoke_context   the window the server says it serves (its /health)
#   backend_smoke_assert    the engine the server says it is, whether its memory fit lowered the window,
#                           and the card's memory with the server up
#   tqllm_sha               version string for the summary
#
# Modelled on lib/qwen4_fast.sh and lib/aldrise.sh (the other backends whose
# engine comes in an image). What is the same: an install compiles nothing;
# the weights are looked for in a models folder the machine already keeps
# before anything is downloaded; the manifest holds no absolute path. What
# differs:
#
#   1. The image is PUBLISHED by the engine's makers, so a combination names
#      it by digest (TQLLM_IMAGE_REF=repo@sha256:...) and there is nothing to
#      build: it is used when it is already on the machine under that
#      reference, and pulled by that digest otherwise. TQLLM_IMAGE names a
#      copy of the same image kept elsewhere (a registry of your own); it is
#      accepted only when it ends in the same digest, so it cannot be another
#      image.
#   2. The engine reads the GGUF as it is: nothing is repacked or converted on
#      disk, and the image downloads nothing (its entry script starts the
#      server directly).
#   3. The image's entry script takes the common settings from the container's
#      ENVIRONMENT (MODEL_FILE, CONTEXT, PARALLEL, MAX_TOKENS, REASONING,
#      KV_FORMAT, TOKENIZER_FILE) and appends what follows the image name to
#      the server's command line. The launcher uses both, as the engine's
#      documentation does.
#   4. The Docker and NVIDIA Container Toolkit checks below are a fourth copy
#      of the ones in lib/sglang.sh, lib/qwen4_fast.sh and lib/aldrise.sh, so
#      no other adapter is touched to add this one. They want to be one shared
#      file.

BACKEND_NEEDS_BUILD_TOOLS=0
# The hf CLI is needed only to fill this backend's own cache, which lives
# outside the install root, so this adapter ensures it itself.
BACKEND_NEEDS_HF=0

BACKEND_REQUIRED_VARS="TQLLM_VERSION TQLLM_ENGINE_ID TQLLM_IMAGE_REF TQLLM_MIN_HOST_CUDA TQLLM_GGUF_REPO TQLLM_GGUF_REVISION TQLLM_GGUF_FILES TQLLM_EXACT TQLLM_QSA_FROM MIN_DRIVER_VERSION MIN_DEVICE_MEM_MIB"

# profiles.tsv columns for this backend: what a run varies.
#   ctx       CONTEXT, the server's whole window in tokens (the launcher serves one request at a time,
#             so it is also one conversation's window)
#   kv        the format of the conversation memory: auto (the engine chooses), or one the engine names
#   drafter   mtp = the model's own MTP block drafts (the engine's default for this file); off = no drafts
#   need_mib  memory in use with the server up (see each file's header for where it was read)
#   basis     where need_mib came from (each file's header lists its words)
PROFILE_SCHEMA="name|ctx|kv|drafter|need_mib|basis|summary"

# What the launcher accepts. The same lists are in lib/runtime/server-tqllm.sh,
# which is installed as one file and cannot source this one; tests/tqllm-test.sh
# holds them equal.
TQLLM_KV_FORMATS="auto bf16 q8 q8/q4"
TQLLM_DRAFTERS="mtp off"

SAFE_KV_TYPES="${SAFE_KV_TYPES:-$TQLLM_KV_FORMATS}"

# What the makers' Dockerfile sets as the image's entrypoint.
TQLLM_ENTRYPOINT="tqllm-entrypoint"

# Where the weights are looked for, in this order, and where they are
# downloaded to when neither has them (always the second):
#   TQLLM_MODELS_DIR   a models folder the machine already keeps (default
#                      $HOME/models); used as found, never written to
#   TQLLM_MODEL_CACHE  this backend's own cache (default below, under $HOME)
# Beneath either, a repository's files sit in <org>/<repo>@<revision, first
# TQLLM_SHORT_REV_LEN characters>/, in the repository's own layout.
TQLLM_MODELS_DIR_REL="models"
TQLLM_MODEL_CACHE_REL="${TQLLM_MODEL_CACHE_REL:-.cache/awesome-local-ai/tqllm-models}"
TQLLM_SHORT_REV_LEN=12
TQLLM_BYTES_PER_KB=1024
TQLLM_KB_PER_MIB=1024
# A two-part GGUF: the model, and the per-layer token table the engine finds beside it.
TQLLM_GGUF_PARTS=2

# About 30 GB of weights are read from disk on a cold start; the smoke test's
# default of 180 s is too tight for that.
SMOKE_TIMEOUT="${SMOKE_TIMEOUT:-900}"

# The generic smoke request names the model and turns thinking off, so the
# 256 tokens it allows are not spent thinking. (The engine reads
# chat_template_kwargs.enable_thinking: seen on an RTX 3090 and a GB10.)
if [[ -z "${SMOKE_REQUEST_EXTRA:-}" ]]; then
  SMOKE_REQUEST_EXTRA='"model":"'"${MODEL_ALIAS_DEFAULT:-}"'","chat_template_kwargs":{"enable_thinking":false}'
fi

# The image the launcher runs. Empty means the combination's TQLLM_IMAGE_REF;
# set it (in the installer's environment) to use a copy of the same image
# kept under another name. See the header, 1.
TQLLM_IMAGE="${TQLLM_IMAGE:-}"
TQLLM_IMAGE_ORIGIN=""

TQLLM_WEIGHTS_REL=""     # <org>/<repo>@<short revision>, set by backend_fetch_model
TQLLM_WEIGHT_FILES=""    # the files beneath it, space-separated: part 1, then part 2

declare -F hf_pinned_state >/dev/null || . "$(dirname "${BASH_SOURCE[0]}")/hf.sh"

# Everything the launcher needs that the generic manifest does not carry.
backend_manifest_extra() {
  local v
  [[ -n "$TQLLM_IMAGE" ]] || TQLLM_IMAGE="$TQLLM_IMAGE_REF"
  echo
  echo "# tqllm backend (lib/tqllm.sh)"
  for v in TQLLM_IMAGE TQLLM_VERSION TQLLM_ENGINE_ID TQLLM_WEIGHTS_REL TQLLM_WEIGHT_FILES \
           TQLLM_MODELS_DIR_REL TQLLM_MODEL_CACHE_REL TQLLM_EXACT TQLLM_QSA_FROM \
           TQLLM_DRAFT_MAX_DEFAULT TQLLM_MEMORY_MB_DEFAULT ACCEL_ARCHS_VERIFIED; do
    printf '%s=%q\n' "$v" "${!v:-}"
  done
}

# ---- the image ------------------------------------------------------------

# The digest a pinned reference ends in, or nothing.
_tqllm_digest_of() {
  [[ "$1" == *@sha256:* ]] || return 0
  printf '%s' "${1##*@}"
}

ensure_backend() {
  info "Ensuring Docker, the NVIDIA Container Toolkit and the tqLLM image..."
  _tqllm_check_pins
  _tqllm_require_docker
  _tqllm_require_nvidia_runtime
  _tqllm_require_host_cuda "$TQLLM_MIN_HOST_CUDA"
  _tqllm_ensure_image
  _tqllm_probe_gpu_in_container
}

# The combination's pins are whole before anything is asked of Docker.
_tqllm_check_pins() {
  [[ "$(_tqllm_digest_of "$TQLLM_IMAGE_REF")" =~ ^sha256:[0-9a-f]{64}$ ]] || err \
    "TQLLM_IMAGE_REF must be pinned by a full digest (repo@sha256:<64 hex>), got: ${TQLLM_IMAGE_REF}"
  [[ "$TQLLM_GGUF_REVISION" =~ ^[0-9a-f]{40}$ ]] || err \
    "TQLLM_GGUF_REVISION must be a full commit, got: ${TQLLM_GGUF_REVISION}"
  [[ "$(_tqllm_records | grep -c .)" == "$TQLLM_GGUF_PARTS" ]] || err \
    "TQLLM_GGUF_FILES must be exactly ${TQLLM_GGUF_PARTS} path|bytes|sha256 records: part 1, then part 2."
}

# The four checks below are copies of lib/qwen4_fast.sh's (see the header).
# Each refuses with the exact fix; none installs anything.
_tqllm_require_docker() {
  need_cmd docker || err "Docker is not installed.
       This combination runs tqLLM from a container image. Install Docker Engine:
         https://docs.docker.com/engine/install/ubuntu/
       then re-run this installer."

  local out
  if ! out="$(docker info --format '{{.ServerVersion}}' 2>&1)"; then
    if printf '%s' "$out" | grep -qi 'permission denied'; then
      err "Docker is installed but this user cannot talk to the daemon.
       Add yourself to the docker group, then log out and back in:
         sudo usermod -aG docker \$USER
       (or run the installer from a shell that already has the group)."
    fi
    err "Docker is installed but the daemon is not answering:
         ${out}
       Start it with:  sudo systemctl enable --now docker"
  fi
  ok "Docker ${out}"
}

_tqllm_require_nvidia_runtime() {
  local runtimes
  runtimes="$(docker info --format '{{json .Runtimes}}' 2>/dev/null || true)"
  if printf '%s' "$runtimes" | grep -q '"nvidia"'; then
    ok "NVIDIA container runtime registered with Docker."
    return 0
  fi
  if need_cmd nvidia-ctk && nvidia-ctk cdi list 2>/dev/null | grep -q 'nvidia.com/gpu'; then
    ok "NVIDIA CDI devices available (nvidia-ctk)."
    return 0
  fi
  err "Docker cannot see the GPU: the NVIDIA Container Toolkit is not set up.
       Guide: https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html
       (DGX OS ships it; elsewhere install nvidia-container-toolkit, then
        sudo nvidia-ctk runtime configure --runtime=docker && sudo systemctl restart docker)
       Then re-run this installer."
}

# The image's CUDA userspace needs a host driver new enough to support it.
# nvidia-smi prints the highest CUDA version the driver supports in its header.
_tqllm_require_host_cuda() {
  local min="${1:-}" have
  [[ -n "$min" ]] || return 0
  have="$(nvidia-smi 2>/dev/null | sed -nE 's/.*CUDA Version: *([0-9]+\.[0-9]+).*/\1/p' | head -1)"
  if [[ -z "$have" ]]; then
    warn "Could not read the driver's CUDA version from nvidia-smi; the image needs CUDA >= ${min}."
    return 0
  fi
  if ! version_ge "$have" "$min"; then
    err "The NVIDIA driver supports CUDA ${have}; this image needs CUDA >= ${min}.
       The container would start and then fail to initialise CUDA.
       Upgrade the driver (the engine's makers say 580 or newer), reboot, re-run."
  fi
  ok "Driver supports CUDA ${have} (image needs >= ${min})."
}

_tqllm_probe_gpu_in_container() {
  local out gpus="${GPU_DEVICE:+device=}${GPU_DEVICE:-all}"
  if ! out="$(docker run --rm --gpus "$gpus" --entrypoint nvidia-smi "$TQLLM_IMAGE" -L 2>&1)"; then
    err "The image could not see the GPU (docker run --gpus ${gpus} ... nvidia-smi -L):
         $(printf '%s' "$out" | tail -3)
       Check the NVIDIA Container Toolkit setup above, and GPU_DEVICE if you have several GPUs."
  fi
  ok "GPU visible inside the container: $(printf '%s' "$out" | head -1)"
}

# The image: the pinned one if it is on the machine, else pulled by its
# digest. Nothing is ever built. TQLLM_IMAGE_ORIGIN says which, for the summary.
_tqllm_ensure_image() {
  local want="${TQLLM_IMAGE:-$TQLLM_IMAGE_REF}"
  local pinned; pinned="$(_tqllm_digest_of "$TQLLM_IMAGE_REF")"
  [[ "$(_tqllm_digest_of "$want")" == "$pinned" ]] || err \
    "TQLLM_IMAGE must be a copy of the pinned image, named by the same digest:
         pinned   ${TQLLM_IMAGE_REF}
         given    ${want}
       Name it as <your-registry>/<name>@${pinned}, or leave TQLLM_IMAGE unset."

  if docker image inspect "$want" >/dev/null 2>&1; then
    TQLLM_IMAGE="$want"; TQLLM_IMAGE_ORIGIN="already on this machine"
    ok "Image already present: ${TQLLM_IMAGE}"
  else
    info "Pulling ${want}..."
    info "  Interrupted pulls resume layer by layer -- re-run the installer to continue."
    docker pull "$want" || err "docker pull failed for ${want}. Re-run to resume."
    TQLLM_IMAGE="$want"; TQLLM_IMAGE_ORIGIN="pulled by digest"
    ok "Pulled ${TQLLM_IMAGE}"
  fi
  _tqllm_check_entrypoint
}

# The launcher gives the common settings through the environment the makers'
# entry script reads, so an image with another entrypoint would start and
# ignore them all.
_tqllm_check_entrypoint() {
  local have
  have="$(docker image inspect --format '{{json .Config.Entrypoint}}' "$TQLLM_IMAGE" 2>/dev/null || true)"
  [[ "$have" == "[\"${TQLLM_ENTRYPOINT}\"]" ]] || err \
    "The image ${TQLLM_IMAGE} does not have the tqLLM image's entrypoint:
         expected   [\"${TQLLM_ENTRYPOINT}\"]
         found      ${have:-nothing}
       The launcher's settings would not reach its server."
}

backend_install_summary() {
  local size="-"
  [[ -d "${MODEL_ARTIFACT:-}" ]] && size="$(du -sh "$MODEL_ARTIFACT" 2>/dev/null | cut -f1)"
  printf '  %-11s %s @ %s  (GGUF, read as it is, %s)\n' "Weights" "${MODEL_REPO:-?}" "${MODEL_REVISION:0:8}" "$size"
  printf '  %-11s %s\n' "Verified" "${TQLLM_WEIGHTS_VERIFIED:-?}"
  printf '  %-11s %s\n' "Found in" "${TQLLM_WEIGHTS_WHERE:-?}"
  printf '  %-11s %s\n' "Drafter" "the model's own MTP block, carried in the GGUF; on in every profile whose drafter column says mtp"
  printf '  %-11s %s (%s)\n' "Image" "${TQLLM_IMAGE:-?}" "${TQLLM_IMAGE_ORIGIN:-?}"
  printf '  %-11s --exact %s --qsa-from %s\n' "Engine" "$TQLLM_EXACT" "$TQLLM_QSA_FROM"
}

tqllm_sha() {
  printf '%s, engine %s' "$TQLLM_VERSION" "$TQLLM_ENGINE_ID"
}

# ---- weights --------------------------------------------------------------
#
# A combination lists the GGUF's files as one "path|bytes|sha256" record per
# line (TQLLM_GGUF_FILES), path relative to the Hub repository: part 1 (the
# model, which also carries its tokenizer and its MTP block), then part 2 (the
# per-layer token table).
#
# Idempotent, in this order:
#   1. the files are in the machine's models folder (TQLLM_MODELS_DIR) at the
#      listed sizes -> they are used where they are. Nothing is downloaded,
#      copied or hashed, and the summary says "sizes match" and no more.
#   2. the files are in this backend's cache with a verified marker for THIS
#      revision, at the listed sizes -> nothing happens
#   3. otherwise `hf download --revision <commit>` of each listed file into the
#      cache (it skips complete files and resumes partial ones), then each must
#      have its listed size and sha256; only then is the marker written

# The records, cleaned: "path|bytes|sha256" per line, blank lines dropped.
_tqllm_records() {
  local line
  while IFS= read -r line; do
    line="${line//[[:space:]]/}"
    [[ -n "$line" ]] && printf '%s\n' "$line"
  done <<< "$TQLLM_GGUF_FILES"
  return 0
}

_tqllm_file_bytes() { wc -c < "$1" 2>/dev/null | tr -d ' '; }

# Every listed file is in <dir> at its listed size. Prints what is not and
# returns 1, or returns 0 with nothing printed.
_tqllm_sizes_match() {
  local dir="$1" path bytes sha bad=""
  while IFS='|' read -r path bytes sha; do
    if [[ ! -f "${dir}/${path}" ]]; then bad+="${bad:+, }${path} (absent)"
    elif [[ "$(_tqllm_file_bytes "${dir}/${path}")" != "$bytes" ]]; then bad+="${bad:+, }${path} (not ${bytes} bytes)"
    fi
  done < <(_tqllm_records)
  [[ -z "$bad" ]] || { printf '%s' "$bad"; return 1; }
}

# Refuse before a download that cannot fit, counting what is already there.
_tqllm_require_disk() {
  local dir="$1" path bytes sha need_kb=0 have_kb free_kb
  while IFS='|' read -r path bytes sha; do
    need_kb=$(( need_kb + bytes / TQLLM_BYTES_PER_KB + 1 ))
  done < <(_tqllm_records)
  have_kb="$(du -sk "$dir" 2>/dev/null | cut -f1)"; have_kb="${have_kb:-0}"
  free_kb="$(df -k "$dir" 2>/dev/null | awk 'NR==2 {print $4}')"; free_kb="${free_kb:-0}"
  (( free_kb + have_kb >= need_kb )) || err \
    "Not enough disk space for the weights in ${dir}:
         needed      $(( need_kb / TQLLM_KB_PER_MIB )) MiB
         already in  $(( have_kb / TQLLM_KB_PER_MIB )) MiB
         free        $(( free_kb / TQLLM_KB_PER_MIB )) MiB
       Free some space, or set TQLLM_MODEL_CACHE to a bigger volume, then re-run.
       If the files are already on this machine, set TQLLM_MODELS_DIR to the folder
       that holds ${TQLLM_WEIGHTS_REL}/."
}

backend_fetch_model() {
  MODEL_REPO="$TQLLM_GGUF_REPO"; MODEL_REVISION="$TQLLM_GGUF_REVISION"
  [[ "$MODEL_REVISION" =~ ^[0-9a-f]{40}$ ]] || err "TQLLM_GGUF_REVISION must be a full commit, got: ${MODEL_REVISION}"
  TQLLM_WEIGHTS_REL="${MODEL_REPO}@${MODEL_REVISION:0:$TQLLM_SHORT_REV_LEN}"
  TQLLM_WEIGHT_FILES="$(_tqllm_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
  MODEL_SHA256="$(_tqllm_records | awk -F'|' '{print $3 "  " $1}')"
  info "Ensuring ${MODEL_DISPLAY_NAME} (${MODEL_REPO} @ ${MODEL_REVISION:0:8}, GGUF)..."

  local models_dir="${TQLLM_MODELS_DIR:-${HOME}/${TQLLM_MODELS_DIR_REL}}"
  local cache="${TQLLM_MODEL_CACHE:-${HOME}/${TQLLM_MODEL_CACHE_REL}}"
  local found="${models_dir}/${TQLLM_WEIGHTS_REL}" dir="${cache}/${TQLLM_WEIGHTS_REL}" gap f

  if _tqllm_sizes_match "$found" >/dev/null; then
    dir="$found"
    TQLLM_WEIGHTS_VERIFIED="sizes match the combination's list; not downloaded and not hashed by this installer"
    TQLLM_WEIGHTS_WHERE="the machine's models folder (TQLLM_MODELS_DIR)"
    ok "Found in ${found} at the listed sizes -- using them there, nothing downloaded."
  else
    mkdir -p "$dir"
    if hf_pinned_state "$dir" | grep -qx valid && _tqllm_sizes_match "$dir" >/dev/null; then
      ok "Already downloaded and verified at this revision -- not re-downloading: ${TQLLM_WEIGHTS_REL}"
    else
      info "Not in ${found}; downloading into this backend's cache."
      _tqllm_require_disk "$dir"
      ensure_hf
      info "  This resumes if interrupted -- re-run the installer to continue."
      # One file per call, as lib/model.sh does: every hf CLI takes a single --include the same way.
      for f in $TQLLM_WEIGHT_FILES; do
        hf download "$MODEL_REPO" --revision "$MODEL_REVISION" --include "$f" --local-dir "$dir" \
          || err "Download failed for ${f} from ${MODEL_REPO}@${MODEL_REVISION}. Re-run to resume."
      done
      if ! gap="$(_tqllm_sizes_match "$dir")"; then
        err "${MODEL_REPO} downloaded but is not as listed: ${gap}. Re-run to resume."
      fi
      hf_verify_sha256 "$dir"
      hf_write_marker "$dir"
      ok "Downloaded and verified: ${TQLLM_WEIGHTS_REL}"
    fi
    TQLLM_WEIGHTS_VERIFIED="$(hf_marker_summary "$dir")"
    TQLLM_WEIGHTS_WHERE="this backend's cache (TQLLM_MODEL_CACHE)"
  fi

  MODEL_ARTIFACT="$dir"
  # For the run records only (identity.py finds the folder under
  # $HOME/<MODEL_SUBDIR>/<MODEL_FILE>). The launcher looks in the two places
  # again at run time, so nothing absolute is baked.
  local parent="${dir%/*}"
  if [[ "$parent" == "${HOME}/"* ]]; then
    MODEL_SUBDIR="${parent#"${HOME}/"}"
  else
    MODEL_SUBDIR="$TQLLM_MODEL_CACHE_REL/${MODEL_REPO%%/*}"
    warn "The weights are outside \$HOME (${dir}). The manifest holds no absolute path, so the"
    warn "  server command must be run with the same TQLLM_MODELS_DIR or TQLLM_MODEL_CACHE set."
  fi
  MODEL_CACHE_ENV_VAR=""
  MMPROJ=""; MTP_HEAD=""
}

# ---- serving --------------------------------------------------------------

backend_profile_table() {
  awk -F'|' '!/^[[:space:]]*(#|$)/ {
    printf "  %-9s %8s ctx  kv %-5s drafter %-3s %6s MiB  %-26s %s\n", $1, $2, $3, $4, $5, $6, $7
  }' "$1"
}

# One field of the server's /health (a JSON object: status, engine, context,
# fit). No key is sent: the installer's smoke test runs on loopback, where
# the launcher sets none.
_tqllm_health_field() { # port field
  curl -sf "http://127.0.0.1:$1/health" \
    | python3 -c 'import sys,json;print(json.load(sys.stdin).get(sys.argv[1],""))' "$2"
}

# /health carries the window the server serves, per request slot, after its
# memory fit: asked, not assumed.
backend_smoke_context() {
  _tqllm_health_field "$1" context
}

# What the smoke test can show: that the engine answering is the pinned
# release's, that its memory fit did not quietly serve a smaller window or a
# smaller memory format than was asked, and the one number profiles.tsv needs.
# The smoke request is too short to show the drafter working, so that is said
# and not asserted.
backend_smoke_assert() {
  local port="${2:-}" engine fit drafter
  drafter="$(awk -F'|' -v p="${PROFILE:-$DEFAULT_PROFILE}" '$1 == p {print $4}' "${COMBO_DIR}/profiles.tsv" 2>/dev/null)"
  [[ "$drafter" == "mtp" ]] && SMOKE_SPEC_NOTE="the model's own MTP block (configured, not exercised by this request)"
  if [[ -n "$port" ]]; then
    engine="$(_tqllm_health_field "$port" engine 2>/dev/null || true)"
    fit="$(_tqllm_health_field "$port" fit 2>/dev/null || true)"
    if [[ -n "$engine" && "$engine" != "$TQLLM_ENGINE_ID" ]]; then
      warn "The server says it is engine '${engine}'; this combination pins ${TQLLM_VERSION} (engine ${TQLLM_ENGINE_ID})."
    fi
    [[ -n "$fit" ]] && warn "The engine's memory fit changed what was asked for: ${fit}"
  fi
  if declare -F accel_report_mem >/dev/null; then
    local used free
    read -r used free < <(accel_report_mem || echo " ")
    [[ -n "${used:-}" ]] && info "Memory in use with the server up: ${used} MiB (whole device, or the whole machine on unified memory; ${free} MiB free)."
  fi
  return 0
}
