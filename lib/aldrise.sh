#!/usr/bin/env bash
# lib/aldrise.sh -- ALDRISE Engine backend adapter: a single-model C++/CUDA
# engine for Qwen4-35B-A3B on a DGX Spark (GB10) or a Blackwell card
# (https://github.com/Aldrise/aldrise-qwen4-spark, Apache-2.0), served from a
# container image that holds the engine already compiled.
#
# Backend contract (docs/adding-a-combination.md):
#   ensure_backend          Docker + NVIDIA Container Toolkit + the image (found or pulled; built only on request)
#   backend_fetch_model     the engine's own weight bundle: found in a local models folder, else downloaded
#   backend_profile_table   render profiles.tsv
#   backend_manifest_extra  the image, the weights and the engine's command line, for the launcher
#   backend_smoke_context   the window the server says it serves
#   backend_smoke_assert    report the machine's memory with the server up
#   aldrise_sha             version string for the summary
#
# Modelled on lib/qwen4_fast.sh (the other backend whose image is not built at
# install). What is the same: an install does not compile; the image is one
# already on the machine, else one a combination names by digest, else built
# only when asked; the weights are looked for in a models folder the machine
# already keeps before anything is downloaded. What differs:
#
#   1. The engine's makers ship the Dockerfile; this repo ships none. The
#      image is theirs, built from their repository at the commit a combination
#      pins (ALDRISE_COMMIT). It has no entrypoint of its own: their serve
#      script starts it twice, once as the engine and once as the HTTP server,
#      and the launcher (lib/runtime/server-aldrise.sh) does the same. An image
#      is accepted only when the server file inside it is the pinned commit's
#      (ALDRISE_SERVER_SHA256); the engine binary is compiled and cannot be
#      checked that way.
#   2. The engine's command line is DATA in the combination (ALDRISE_ENGINE_ARGS,
#      transcribed from the makers' serve script with its line numbers), as
#      SGLang's recipe is. The launcher adds only what a profile or a run owns.
#   3. The server has no default reasoning effort of its own. The launcher runs
#      it behind lib/runtime/aldrise/serve_with_default_effort.py, which this
#      adapter copies into the install root. The same file, when a combination
#      or a run asks (ALDRISE_TRIM_CUT_THINKING), trims thinking the engine cut
#      in the middle of a sentence before a client sees it.
#   4. The Docker and NVIDIA Container Toolkit checks below are a third copy of
#      the ones in lib/sglang.sh and lib/qwen4_fast.sh, so neither adapter is
#      touched to add this one. They want to be one shared file.

BACKEND_NEEDS_BUILD_TOOLS=0
# The hf CLI is needed only to fill this backend's own cache, which lives
# outside the install root, so this adapter ensures it itself.
BACKEND_NEEDS_HF=0

BACKEND_REQUIRED_VARS="ALDRISE_VERSION ALDRISE_REPO_URL ALDRISE_COMMIT ALDRISE_SERVER_SHA256 ALDRISE_MODEL_REPO ALDRISE_MODEL_REVISION ALDRISE_MODEL_FILES ALDRISE_ENGINE_ARGS ALDRISE_HTTP_ARGS ALDRISE_MIN_HOST_CUDA MIN_DRIVER_VERSION MIN_DEVICE_MEM_MIB"

# profiles.tsv columns for this backend: what the makers' serve script lets a
# run vary (its MAX_CTX, MAX_BATCH and PREFILL_CHUNK).
#   ctx            --max-ctx, the context window in tokens
#   max_batch      --max-batch, how many requests are served at once
#   prefill_chunk  --prefill-chunk, tokens read per step
#   need_mib       memory the profile needs free at launch (unified memory on a GB10)
#   basis          where need_mib came from: MEASURED-<date>, or MAKERS (their published figure)
PROFILE_SCHEMA="name|ctx|max_batch|prefill_chunk|need_mib|basis|summary"

# The image. Its makers' setup script tags it aldrise-qwen4:latest; "latest"
# says nothing about what is in it, so this backend's name for it carries the
# release and the commit: aldrise-qwen4:<version>-<commit, shortened>.
ALDRISE_IMAGE_REPO="${ALDRISE_IMAGE_REPO:-aldrise-qwen4}"
ALDRISE_TAG_COMMIT_LEN=7
# Where the image keeps the two programs the launcher starts, and the script
# its makers serve with (their Dockerfile's COPY lines).
ALDRISE_ENGINE_BIN="/app/bin/q4_engine"
ALDRISE_SERVER_PY="/app/server/server_ipc.py"

# The file the launcher puts in front of the server (see the header, 3).
ALDRISE_SHIM_NAME="serve_with_default_effort.py"
ALDRISE_SHIM_SRC="${ALDRISE_SHIM_SRC:-$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/runtime/aldrise/${ALDRISE_SHIM_NAME}}"
ALDRISE_SHIM_REL="aldrise/${ALDRISE_SHIM_NAME}"

# Where the weights are looked for, in this order, and where they are
# downloaded to when neither has them (always the second):
#   ALDRISE_MODELS_DIR   a models folder the machine already keeps (default
#                        $HOME/models); used as found, never written to
#   ALDRISE_MODEL_CACHE  this backend's own cache (default below, under $HOME)
# Beneath either, the bundle sits in <org>/<repo>@<revision, first
# ALDRISE_SHORT_REV_LEN characters>/, in the repository's own layout.
ALDRISE_MODELS_DIR_REL="models"
ALDRISE_MODEL_CACHE_REL="${ALDRISE_MODEL_CACHE_REL:-.cache/awesome-local-ai/aldrise-models}"
ALDRISE_SHORT_REV_LEN=12
ALDRISE_BYTES_PER_KB=1024
ALDRISE_KB_PER_MIB=1024

# The makers' serve script gives the engine 180 s to open its socket; the
# installer's smoke test has to outlast that and the HTTP server's own start.
SMOKE_TIMEOUT="${SMOKE_TIMEOUT:-900}"

# The generic smoke request names the model and turns thinking off, so the
# 256 tokens it allows are not spent thinking.
if [[ -z "${SMOKE_REQUEST_EXTRA:-}" ]]; then
  SMOKE_REQUEST_EXTRA='"model":"'"${MODEL_ALIAS_DEFAULT:-}"'","chat_template_kwargs":{"enable_thinking":false}'
fi

# The image the launcher runs. Empty means the name above; set it (in the
# installer's environment) to use an image already on the machine under
# another name, a registry of your own for one. ALDRISE_IMAGE_REF is a
# combination's published image, by digest.
ALDRISE_IMAGE="${ALDRISE_IMAGE:-}"
ALDRISE_IMAGE_REF="${ALDRISE_IMAGE_REF:-}"
ALDRISE_IMAGE_ORIGIN=""

ALDRISE_WEIGHTS_REL=""     # <org>/<repo>@<short revision>, set by backend_fetch_model
ALDRISE_WEIGHT_FILES=""    # the pinned files beneath it, space-separated

declare -F hf_pinned_state >/dev/null || . "$(dirname "${BASH_SOURCE[0]}")/hf.sh"

_aldrise_sha256() {
  if need_cmd sha256sum; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

aldrise_image_tag() {
  printf '%s:%s-%s' "$ALDRISE_IMAGE_REPO" "$ALDRISE_VERSION" "${ALDRISE_COMMIT:0:$ALDRISE_TAG_COMMIT_LEN}"
}

# Everything the launcher needs that the generic manifest does not carry.
backend_manifest_extra() {
  local v
  [[ -n "$ALDRISE_IMAGE" ]] || ALDRISE_IMAGE="$(aldrise_image_tag)"
  ALDRISE_SHIM_SHA256="$(_aldrise_sha256 "$ALDRISE_SHIM_SRC")"
  echo
  echo "# aldrise backend (lib/aldrise.sh)"
  for v in ALDRISE_IMAGE ALDRISE_VERSION ALDRISE_COMMIT ALDRISE_WEIGHTS_REL ALDRISE_WEIGHT_FILES \
           ALDRISE_MODELS_DIR_REL ALDRISE_MODEL_CACHE_REL ALDRISE_ENGINE_BIN ALDRISE_SERVER_PY \
           ALDRISE_ENGINE_ARGS ALDRISE_BATCH_STATE_ARGS ALDRISE_BATCH_STATE_MIN ALDRISE_HTTP_ARGS \
           ALDRISE_CPU_MATCH ALDRISE_CPUSET ALDRISE_SNAPSHOTS_DEFAULT ALDRISE_TRIM_CUT_THINKING_DEFAULT ALDRISE_CUT_THINKING_NOTE_DEFAULT \
           ALDRISE_ENGINE_START_TIMEOUT_S \
           ALDRISE_BASE_WEIGHTS_REL ALDRISE_BASE_WEIGHT_FILES ALDRISE_BASE_MOUNT ALDRISE_TOKENIZER_DIR \
           ALDRISE_HTTP_GPU ALDRISE_HTTP_ENV ALDRISE_DOCKER_EXTRA ALDRISE_CACHE_SEED_FILES ALDRISE_EVICT_WEIGHTS_AT_START \
           ALDRISE_SHIM_REL ALDRISE_SHIM_SHA256 ACCEL_ARCHS_VERIFIED; do
    printf '%s=%q\n' "$v" "${!v:-}"
  done
}

# ---- the image ------------------------------------------------------------

ensure_backend() {
  info "Ensuring Docker, the NVIDIA Container Toolkit and the ALDRISE Engine image..."
  [[ "$ALDRISE_COMMIT" =~ ^[0-9a-f]{40}$ ]] || err "ALDRISE_COMMIT must be a full commit, got: ${ALDRISE_COMMIT}"
  [[ -f "$ALDRISE_SHIM_SRC" ]] || err "The ALDRISE launcher's ${ALDRISE_SHIM_NAME} is missing (${ALDRISE_SHIM_SRC})."
  _aldrise_require_docker
  _aldrise_require_nvidia_runtime
  _aldrise_require_host_cuda "$ALDRISE_MIN_HOST_CUDA"
  _aldrise_ensure_image
  _aldrise_probe_gpu_in_container
  # The file that gives the server a default reasoning effort (see the header).
  mkdir -p "${INSTALL_ROOT}/$(dirname "$ALDRISE_SHIM_REL")"
  install -m 644 "$ALDRISE_SHIM_SRC" "${INSTALL_ROOT}/${ALDRISE_SHIM_REL}"
}

# The four checks below are copies of lib/qwen4_fast.sh's (see the header).
# Each refuses with the exact fix; none installs anything.
_aldrise_require_docker() {
  need_cmd docker || err "Docker is not installed.
       This combination runs ALDRISE Engine from a container image. Install Docker Engine:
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

_aldrise_require_nvidia_runtime() {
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
_aldrise_require_host_cuda() {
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
       Upgrade the driver, reboot, re-run."
  fi
  ok "Driver supports CUDA ${have} (image needs >= ${min})."
}

_aldrise_probe_gpu_in_container() {
  local out
  if ! out="$(docker run --rm --gpus all --entrypoint nvidia-smi "$ALDRISE_IMAGE" -L 2>&1)"; then
    err "The image could not see the GPU (docker run --gpus all ... nvidia-smi -L):
         $(printf '%s' "$out" | tail -3)
       Check the NVIDIA Container Toolkit setup above."
  fi
  ok "GPU visible inside the container: $(printf '%s' "$out" | head -1)"
}

# The image, without compiling unless asked (see the header).
# ALDRISE_IMAGE_ORIGIN says which of the three ways it came, for the summary.
_aldrise_ensure_image() {
  local tag; tag="$(aldrise_image_tag)"
  local want="${ALDRISE_IMAGE:-$tag}"

  if docker image inspect "$want" >/dev/null 2>&1; then
    ALDRISE_IMAGE="$want"; ALDRISE_IMAGE_ORIGIN="already on this machine"
    ok "Image already present: ${ALDRISE_IMAGE}"
  elif [[ -n "${ALDRISE_IMAGE_REF:-}" ]]; then
    [[ "$ALDRISE_IMAGE_REF" == *@sha256:* ]] || err \
      "ALDRISE_IMAGE_REF must be pinned by digest (repo@sha256:...), got: ${ALDRISE_IMAGE_REF}"
    info "Pulling ${ALDRISE_IMAGE_REF}..."
    docker pull "$ALDRISE_IMAGE_REF" || err "docker pull failed for ${ALDRISE_IMAGE_REF}. Re-run to resume."
    ALDRISE_IMAGE="$ALDRISE_IMAGE_REF"; ALDRISE_IMAGE_ORIGIN="pulled by digest"
    ok "Pulled ${ALDRISE_IMAGE}"
  elif [[ "${ALDRISE_BUILD_IMAGE:-0}" == "1" ]]; then
    # The makers' own build (their scripts/setup_and_download.sh, line 16), at the pinned commit:
    # compiles the engine with nvcc inside NVIDIA's CUDA devel image.
    local src="${HOME}/${ALDRISE_MODEL_CACHE_REL%/*}/aldrise-src-${ALDRISE_COMMIT:0:$ALDRISE_TAG_COMMIT_LEN}"
    info "ALDRISE_BUILD_IMAGE=1: building ${tag} from ${ALDRISE_REPO_URL} at ${ALDRISE_COMMIT:0:$ALDRISE_TAG_COMMIT_LEN}..."
    if [[ ! -d "$src/.git" ]]; then
      mkdir -p "$(dirname "$src")"
      git clone "$ALDRISE_REPO_URL" "$src" || err "git clone failed for ${ALDRISE_REPO_URL}."
    fi
    git -C "$src" checkout --detach "$ALDRISE_COMMIT" || err "The checkout has no commit ${ALDRISE_COMMIT}."
    docker build --build-arg "SM_ARCH=${ALDRISE_SM_ARCH:-sm_121a}" -t "$tag" "$src" \
      || err "docker build failed for ${tag}. Re-run to continue from the last finished layer."
    ALDRISE_IMAGE="$tag"; ALDRISE_IMAGE_ORIGIN="built here (ALDRISE_BUILD_IMAGE=1)"
    ok "Built ${ALDRISE_IMAGE}"
  else
    err "The ALDRISE Engine image is not on this machine, and installing does not compile it.
         expected   ${want}
       Ways to get it:
         * use one that was built elsewhere from the pinned commit: pull it, then name it
             docker pull <your-registry>/aldrise@sha256:<digest>
             ALDRISE_IMAGE=<your-registry>/aldrise@sha256:<digest> $0
           (or: docker tag <existing image> ${want})
         * pull a published one: its makers publish none. If a combination's config.sh
           names one (ALDRISE_IMAGE_REF=repo@sha256:...), this step pulls it.
         * build it here from the makers' Dockerfile, which compiles the engine with nvcc:
             ALDRISE_BUILD_IMAGE=1 $0
       Then re-run this installer."
  fi
  _aldrise_check_image
}

# The image carries no label saying which commit it was built from. The server
# is a file copied in as it is, so its hash says; the launcher's settings and
# the help text describe that file, and an image holding another is refused.
_aldrise_check_image() {
  local have
  have="$(docker run --rm --entrypoint sha256sum "$ALDRISE_IMAGE" "$ALDRISE_SERVER_PY" 2>/dev/null | cut -d' ' -f1)"
  [[ "$have" == "$ALDRISE_SERVER_SHA256" ]] || err \
    "The image ${ALDRISE_IMAGE} does not hold the pinned commit's server (${ALDRISE_SERVER_PY}):
         expected sha256   ${ALDRISE_SERVER_SHA256}   (commit ${ALDRISE_COMMIT:0:$ALDRISE_TAG_COMMIT_LEN})
         found             ${have:-nothing}
       It was built from another commit, or is not an ALDRISE Engine image."
  ok "The image's server is commit ${ALDRISE_COMMIT:0:$ALDRISE_TAG_COMMIT_LEN}'s (sha256 matches)."
}

backend_install_summary() {
  local size="-"
  [[ -d "${MODEL_ARTIFACT:-}" ]] && size="$(du -sh "$MODEL_ARTIFACT" 2>/dev/null | cut -f1)"
  printf '  %-11s %s @ %s  (%s)\n' "Weights" "${MODEL_REPO:-?}" "${MODEL_REVISION:0:8}" "$size"
  printf '  %-11s %s\n' "Verified" "${ALDRISE_WEIGHTS_VERIFIED:-?}"
  printf '  %-11s %s\n' "Found in" "${ALDRISE_WEIGHTS_WHERE:-?}"
  printf '  %-11s %s (%s)\n' "Image" "${ALDRISE_IMAGE:-?}" "${ALDRISE_IMAGE_ORIGIN:-?}"
  printf '  %-11s %s\n' "Engine" "the makers' serve script's settings, one stream (see help: NOT THE UNMODIFIED MODEL)"
}

aldrise_sha() {
  printf '%s, commit %s' "$ALDRISE_VERSION" "${ALDRISE_COMMIT:0:$ALDRISE_TAG_COMMIT_LEN}"
}

# ---- weights --------------------------------------------------------------
#
# A combination lists the bundle's files that matter as one "path|bytes|sha256"
# record per line (ALDRISE_MODEL_FILES), path relative to the Hub repository:
# the weight files, and the tokenizer files that decide how a request is read.
#
# Idempotent, in this order:
#   1. the files are in the machine's models folder (ALDRISE_MODELS_DIR) at the
#      listed sizes -> they are used where they are. Nothing is downloaded,
#      copied or hashed, and the summary says "sizes match" and no more.
#   2. the files are in this backend's cache with a verified marker for THIS
#      revision, at the listed sizes -> nothing happens
#   3. otherwise `hf download --revision <commit>` of the whole repository into
#      the cache, as the makers' setup script does (it skips complete files and
#      resumes partial ones), then each listed file must have its listed size
#      and sha256; only then is the marker written

_aldrise_records() { # [list, default ALDRISE_MODEL_FILES]
  local line
  while IFS= read -r line; do
    line="${line//[[:space:]]/}"
    [[ -n "$line" ]] && printf '%s\n' "$line"
  done <<< "${1-$ALDRISE_MODEL_FILES}"
  return 0
}

_aldrise_file_bytes() { wc -c < "$1" 2>/dev/null | tr -d ' '; }

# Every listed file is in <dir> at its listed size. Prints what is not and
# returns 1, or returns 0 with nothing printed.
_aldrise_sizes_match() { # dir [list]
  local dir="$1" list="${2-$ALDRISE_MODEL_FILES}" path bytes sha bad=""
  while IFS='|' read -r path bytes sha; do
    if [[ ! -f "${dir}/${path}" ]]; then bad+="${bad:+, }${path} (absent)"
    elif [[ "$(_aldrise_file_bytes "${dir}/${path}")" != "$bytes" ]]; then bad+="${bad:+, }${path} (not ${bytes} bytes)"
    fi
  done < <(_aldrise_records "$list")
  [[ -z "$bad" ]] || { printf '%s' "$bad"; return 1; }
}

# Refuse before a download that cannot fit, counting what is already there.
_aldrise_require_disk() { # dir [list]
  local dir="$1" list="${2-$ALDRISE_MODEL_FILES}" path bytes sha need_kb=0 have_kb free_kb
  while IFS='|' read -r path bytes sha; do
    need_kb=$(( need_kb + bytes / ALDRISE_BYTES_PER_KB + 1 ))
  done < <(_aldrise_records "$list")
  have_kb="$(du -sk "$dir" 2>/dev/null | cut -f1)"; have_kb="${have_kb:-0}"
  free_kb="$(df -k "$dir" 2>/dev/null | awk 'NR==2 {print $4}')"; free_kb="${free_kb:-0}"
  (( free_kb + have_kb >= need_kb )) || err \
    "Not enough disk space for the weights in ${dir}:
         needed      $(( need_kb / ALDRISE_KB_PER_MIB )) MiB
         already in  $(( have_kb / ALDRISE_KB_PER_MIB )) MiB
         free        $(( free_kb / ALDRISE_KB_PER_MIB )) MiB
       Free some space, or set ALDRISE_MODEL_CACHE to a bigger volume, then re-run.
       If the files are already on this machine, set ALDRISE_MODELS_DIR to the folder
       that holds ${ALDRISE_WEIGHTS_REL}/."
}

backend_fetch_model() {
  MODEL_REPO="$ALDRISE_MODEL_REPO"; MODEL_REVISION="$ALDRISE_MODEL_REVISION"
  [[ "$MODEL_REVISION" =~ ^[0-9a-f]{40}$ ]] || err "ALDRISE_MODEL_REVISION must be a full commit, got: ${MODEL_REVISION}"
  ALDRISE_WEIGHTS_REL="${MODEL_REPO}@${MODEL_REVISION:0:$ALDRISE_SHORT_REV_LEN}"
  ALDRISE_WEIGHT_FILES="$(_aldrise_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
  MODEL_SHA256="$(_aldrise_records | awk -F'|' '{print $3 "  " $1}')"
  info "Ensuring ${MODEL_DISPLAY_NAME} (${MODEL_REPO} @ ${MODEL_REVISION:0:8})..."

  local models_dir="${ALDRISE_MODELS_DIR:-${HOME}/${ALDRISE_MODELS_DIR_REL}}"
  local cache="${ALDRISE_MODEL_CACHE:-${HOME}/${ALDRISE_MODEL_CACHE_REL}}"
  local found="${models_dir}/${ALDRISE_WEIGHTS_REL}" dir="${cache}/${ALDRISE_WEIGHTS_REL}" gap

  if _aldrise_sizes_match "$found" >/dev/null; then
    dir="$found"
    ALDRISE_WEIGHTS_VERIFIED="sizes match the combination's list; not downloaded and not hashed by this installer"
    ALDRISE_WEIGHTS_WHERE="the machine's models folder (ALDRISE_MODELS_DIR)"
    ok "Found in ${found} at the listed sizes -- using them there, nothing downloaded."
  else
    mkdir -p "$dir"
    if hf_pinned_state "$dir" | grep -qx valid && _aldrise_sizes_match "$dir" >/dev/null; then
      ok "Already downloaded and verified at this revision -- not re-downloading: ${ALDRISE_WEIGHTS_REL}"
    else
      info "Not in ${found}; downloading into this backend's cache."
      _aldrise_require_disk "$dir"
      ensure_hf
      info "  This resumes if interrupted -- re-run the installer to continue."
      hf download "$MODEL_REPO" --revision "$MODEL_REVISION" --local-dir "$dir" \
        || err "Download failed for ${MODEL_REPO}@${MODEL_REVISION}. Re-run to resume."
      if ! gap="$(_aldrise_sizes_match "$dir")"; then
        err "${MODEL_REPO} downloaded but is not as listed: ${gap}. Re-run to resume."
      fi
      hf_verify_sha256 "$dir"
      hf_write_marker "$dir"
      ok "Downloaded and verified: ${ALDRISE_WEIGHTS_REL}"
    fi
    ALDRISE_WEIGHTS_VERIFIED="$(hf_marker_summary "$dir")"
    ALDRISE_WEIGHTS_WHERE="this backend's cache (ALDRISE_MODEL_CACHE)"
  fi

  _aldrise_fetch_base

  MODEL_ARTIFACT="$dir"
  # For the run records only (identity.py finds the folder under
  # $HOME/<MODEL_SUBDIR>/<MODEL_FILE>). The launcher looks in the two places
  # again at run time, so nothing absolute is baked.
  local parent="${dir%/*}"
  if [[ "$parent" == "${HOME}/"* ]]; then
    MODEL_SUBDIR="${parent#"${HOME}/"}"
  else
    MODEL_SUBDIR="$ALDRISE_MODEL_CACHE_REL/${MODEL_REPO%%/*}"
    warn "The weights are outside \$HOME (${dir}). The manifest holds no absolute path, so the"
    warn "  server command must be run with the same ALDRISE_MODELS_DIR or ALDRISE_MODEL_CACHE set."
  fi
  MODEL_CACHE_ENV_VAR=""
  MMPROJ=""; MTP_HEAD=""
}

# A second, separate set of weights (V8 and later): the base checkpoint the
# engine's own files sit beside (ALDRISE_BASE_MODEL_REPO, _REVISION, _FILES,
# in the same path|bytes|sha256 form). Looked for and fetched as the first set
# is, in the same two places; the launcher mounts it read-only at
# ALDRISE_BASE_MOUNT. A combination without it changes nothing.
ALDRISE_BASE_WEIGHTS_REL=""
ALDRISE_BASE_WEIGHT_FILES=""
_aldrise_fetch_base() {
  [[ -n "${ALDRISE_BASE_MODEL_REPO:-}" ]] || return 0
  local repo="$ALDRISE_BASE_MODEL_REPO" rev="${ALDRISE_BASE_MODEL_REVISION:-}" list="${ALDRISE_BASE_MODEL_FILES:-}"
  [[ "$rev" =~ ^[0-9a-f]{40}$ ]] || err "ALDRISE_BASE_MODEL_REVISION must be a full commit, got: ${rev}"
  [[ -n "$list" ]] || err "ALDRISE_BASE_MODEL_FILES is empty: the base checkpoint's files must be listed."
  ALDRISE_BASE_WEIGHTS_REL="${repo}@${rev:0:$ALDRISE_SHORT_REV_LEN}"
  ALDRISE_BASE_WEIGHT_FILES="$(_aldrise_records "$list" | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
  info "Ensuring the base checkpoint (${repo} @ ${rev:0:8})..."
  local models_dir="${ALDRISE_MODELS_DIR:-${HOME}/${ALDRISE_MODELS_DIR_REL}}"
  local cache="${ALDRISE_MODEL_CACHE:-${HOME}/${ALDRISE_MODEL_CACHE_REL}}"
  local found="${models_dir}/${ALDRISE_BASE_WEIGHTS_REL}" dir="${cache}/${ALDRISE_BASE_WEIGHTS_REL}" gap
  if _aldrise_sizes_match "$found" "$list" >/dev/null; then
    ok "Found in ${found} at the listed sizes -- using them there, nothing downloaded."
    return 0
  fi
  mkdir -p "$dir"
  if _aldrise_sizes_match "$dir" "$list" >/dev/null && [[ -f "$dir/.aldrise-verified" ]]; then
    ok "Already downloaded and verified at this revision: ${ALDRISE_BASE_WEIGHTS_REL}"
    return 0
  fi
  _aldrise_require_disk "$dir" "$list"
  ensure_hf
  hf download "$repo" --revision "$rev" --local-dir "$dir" || err "Download failed for ${repo}@${rev}. Re-run to resume."
  gap="$(_aldrise_sizes_match "$dir" "$list")" || err "${repo} downloaded but is not as listed: ${gap}. Re-run to resume."
  local path bytes sha
  while IFS='|' read -r path bytes sha; do
    [[ "$(_aldrise_sha256 "$dir/$path")" == "$sha" ]] || err "${dir}/${path} does not have its listed sha256."
  done < <(_aldrise_records "$list")
  : > "$dir/.aldrise-verified"
  ok "Downloaded and verified: ${ALDRISE_BASE_WEIGHTS_REL}"
}

# ---- serving --------------------------------------------------------------

backend_profile_table() {
  awk -F'|' '!/^[[:space:]]*(#|$)/ {
    printf "  %-9s %8s ctx  batch %-3s chunk %-5s %6s MiB  %-20s %s\n", $1, $2, $3, $4, $5, $6, $7
  }' "$1"
}

# The server's /tokenize answers with max_model_len, the --max-ctx it was
# started with (server/server_ipc.py), so the window is asked, not assumed.
backend_smoke_context() {
  curl -sf "http://127.0.0.1:$1/tokenize" -H 'Content-Type: application/json' -d '{"prompt":"x"}' \
    | python3 -c 'import sys,json;print(json.load(sys.stdin)["max_model_len"])'
}

# The engine's drafter is always on in the makers' settings and the server
# reports drafted tokens with each reply's usage; the smoke request is too
# short to make that a test. What is reported is the one number profiles.tsv
# needs: the machine's memory with the server up (a GB10's memory is unified,
# so this is the whole machine's, not the engine's alone).
backend_smoke_assert() {
  SMOKE_SPEC_NOTE="the engine's own drafter (always on in the makers' settings)"
  if declare -F accel_report_mem >/dev/null; then
    local used free
    read -r used free < <(accel_report_mem || echo " ")
    [[ -n "${used:-}" ]] && info "Memory in use on this machine with the server up: ${used} MiB (whole machine; ${free} MiB available)."
  fi
  return 0
}
