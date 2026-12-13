#!/usr/bin/env bash
# lib/qwen4_fast.sh -- qwen4_fast backend adapter: a single-model CUDA engine
# for Qwen4-35B-A3B (https://github.com/chenwainuo/qwen4_fast, Apache-2.0),
# served from a container image that holds the engine already compiled.
#
# Backend contract (docs/adding-a-combination.md):
#   ensure_backend          Docker + NVIDIA Container Toolkit + the image (found or pulled; built only on request)
#   backend_fetch_model     the weight files: found in a local models folder, else downloaded
#   backend_profile_table   render profiles.tsv
#   backend_manifest_extra  the image, the weights, the default build and a fixed effort, for the launcher
#   backend_smoke_assert    report the card's memory with the server up
#   qwen4_fast_sha          version string for the summary
#
# Modelled on lib/sglang.sh (the other Docker backend), with five differences:
#
#   1. An install does not compile. The engine's project publishes no image,
#      and this repo publishes none yet, so ensure_backend takes the image in
#      this order and stops with the choices when none applies:
#        a. an image that is already on the machine under the expected name
#           (Q4F_IMAGE if set, else the deterministic tag below);
#        b. a published image, pulled BY DIGEST, when the combination names one
#           (Q4F_IMAGE_REF=repo@sha256:...). None is named today;
#        c. only with Q4F_BUILD_IMAGE=1: `docker build` from
#           lib/runtime/qwen4_fast/ (a Dockerfile, its entrypoint, two
#           patches to the engine and one to its server), which compiles
#           the engine.
#      The deterministic tag is derived from the engine's pinned commit and a
#      hash of every file in that folder, so the same files always give the
#      same tag and a changed file gives another: an image carrying that tag
#      is the one those files describe, wherever it was built.
#   2. One image holds four builds of the engine: the project's release binary,
#      the same source compiled here, and that source with each of two
#      prompt-cache patches. Q4F_BUILD picks one per run (release by default).
#      All four are served by one server, which carries a thinking budget
#      (thinking-budget.patch): off unless a combination sets
#      REASONING_BUDGET_DEFAULT or a run sets THINKING_BUDGET.
#   3. The weights come in one of two kinds, chosen by Q4F_WEIGHTS:
#        gguf  (default) a GGUF. The engine's own tool repacks it (part 1)
#              into the engine's format when the container starts. The
#              per-layer token table (part 2) is a separate GGUF file, used
#              as it is: either the second file of the same repository, or,
#              for a model whose GGUF is one file, a file pinned separately
#              from another repository (Q4F_TABLE_*).
#        pack  the project's own published pack of the same model, already in
#              the engine's format.
#      Either way the files are single files with a known size each, and a
#      models folder that already holds them at those sizes is used as it is:
#      nothing is downloaded and nothing is copied.
#   4. The engine serves ONE request at a time on one GPU, and it keeps its
#      per-layer token table (about 10.7 GiB) pinned in system memory, so the
#      launcher lifts the container's locked-memory limit.
#   5. The Docker and NVIDIA Container Toolkit checks below are this file's own
#      copies of the ones in lib/sglang.sh, so that adapter is not touched.
#
# The pins (engine commit, release binary, drafter, tokenizer, patches) live in
# the Dockerfile and nowhere else; this file reads the two it needs from it.

BACKEND_NEEDS_BUILD_TOOLS=0
# The hf CLI is needed, but only to fill this backend's own cache -- which lives
# outside the install root -- so this adapter ensures it itself.
BACKEND_NEEDS_HF=0

# The gguf weights are every combination's default, so they are required; the
# pack's three are required only when Q4F_WEIGHTS=pack asks for it.
BACKEND_REQUIRED_VARS="Q4F_GGUF_REPO Q4F_GGUF_REVISION Q4F_GGUF_FILES Q4F_TRACK MIN_DRIVER_VERSION MIN_DEVICE_MEM_MIB"

# profiles.tsv columns for this backend: what this engine lets a run vary.
#   ctx       --max-seq, the context window in tokens
#   kv        --kv, the precision of the context store: int8, int4, fp8 or bf16
#   mode      --mode: hybrid (drafter on) or nospec (no drafter)
#   need_mib  free VRAM the profile needs at launch (see each file's header)
#   basis     where need_mib came from: MEASURED-<date>, MEASURED-BASE-<date>
#             (measured on the base model's file, for a fine-tune) or EXTRAPOLATED
PROFILE_SCHEMA="name|ctx|kv|mode|need_mib|basis|summary"

# What the launcher accepts. The same three lists are in
# lib/runtime/server-qwen4_fast.sh, which is installed as one file and cannot
# source this one; tests/qwen4_fast-test.sh holds them equal.
Q4F_BUILDS="release src cache cachealign"
Q4F_KV_MODES="int8 int4 fp8 bf16"
Q4F_MODES="hybrid nospec"
Q4F_BUILD_FALLBACK="release"
Q4F_WEIGHTS_KINDS="gguf pack"
Q4F_WEIGHTS_FALLBACK="gguf"

SAFE_KV_TYPES="${SAFE_KV_TYPES:-$Q4F_KV_MODES}"

# The build a run uses when it names none. A combination may set Q4F_BUILD in
# its config.sh; Q4F_BUILD in the environment overrides it per run.
Q4F_BUILD_DEFAULT="${Q4F_BUILD:-$Q4F_BUILD_FALLBACK}"

# The Dockerfile and what it copies in. Every file here is part of the tag.
#
# Q4F_AS_TESTED=<name> uses instead a build folder kept exactly as a benchmark
# series ran it, runtime/qwen4_fast/as-tested/<name>/ (its README says which
# series and how it differs from the current one). Its tag is then the one the
# series' records name (run.json, install_manifest.Q4F_IMAGE). It is set at
# install, with Q4F_BUILD_IMAGE=1 to build it; the install remembers the tag.
# It may not be combined with Q4F_CONTEXT_DIR (_q4f_check_context refuses).
Q4F_LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
Q4F_AS_TESTED_DIR="${Q4F_LIB_DIR}/runtime/qwen4_fast/as-tested"
Q4F_AS_TESTED="${Q4F_AS_TESTED:-}"
Q4F_CONTEXT_DIR_GIVEN="${Q4F_CONTEXT_DIR:-}"
if [[ -n "$Q4F_AS_TESTED" && -z "$Q4F_CONTEXT_DIR_GIVEN" ]]; then
  Q4F_CONTEXT_DIR="${Q4F_AS_TESTED_DIR}/${Q4F_AS_TESTED}"
fi
Q4F_CONTEXT_DIR="${Q4F_CONTEXT_DIR:-${Q4F_LIB_DIR}/runtime/qwen4_fast}"
Q4F_CONTEXT_FILES="Dockerfile entrypoint.sh prefix-cache.patch prefix-cache-aligned.patch thinking-budget.patch"
Q4F_IMAGE_REPO="${Q4F_IMAGE_REPO:-awesome-local-ai/qwen4_fast}"
Q4F_TAG_HASH_LEN=12
# What the Dockerfile installs as the image's entrypoint.
Q4F_ENTRYPOINT="/opt/q4f/qwen4_fast-serve"

# Which weights (see the header). A combination may set Q4F_WEIGHTS in its
# config.sh; Q4F_WEIGHTS in the environment of the installer overrides it.
Q4F_WEIGHTS_KIND="${Q4F_WEIGHTS:-$Q4F_WEIGHTS_FALLBACK}"

# Where the weights are looked for, in this order, and where they are
# downloaded to when neither has them (always the second):
#   Q4F_MODELS_DIR   a models folder the machine already keeps (default
#                    $HOME/models); used as found, never written to
#   Q4F_MODEL_CACHE  this backend's own cache (default below, under $HOME)
# Beneath either, a repository's files sit in <org>/<repo>@<revision, first
# Q4F_SHORT_REV_LEN characters>/, in the repository's own layout.
Q4F_MODELS_DIR_REL="models"
Q4F_MODEL_CACHE_REL="${Q4F_MODEL_CACHE_REL:-.cache/awesome-local-ai/qwen4_fast-models}"
Q4F_SHORT_REV_LEN=12
Q4F_BYTES_PER_KB=1024
Q4F_KB_PER_MIB=1024

# About 32 GB of weights are read from disk on a cold start; the smoke test's
# default of 180 s is too tight for that.
SMOKE_TIMEOUT="${SMOKE_TIMEOUT:-900}"

# The generic smoke request names the model and turns thinking off, so a
# reasoning default cannot spend all 256 tokens thinking and return nothing.
if [[ -z "${SMOKE_REQUEST_EXTRA:-}" ]]; then
  SMOKE_REQUEST_EXTRA='"model":"'"${MODEL_ALIAS_DEFAULT:-}"'","chat_template_kwargs":{"enable_thinking":false}'
fi

# The image the launcher runs. Empty means the deterministic tag; set it (in the
# installer's environment) to use an image already on the machine under
# another name. Q4F_IMAGE_REF is a combination's published image, by digest.
Q4F_IMAGE="${Q4F_IMAGE:-}"
Q4F_IMAGE_REF="${Q4F_IMAGE_REF:-}"
Q4F_IMAGE_ORIGIN=""

# The one reasoning effort a combination is served at. Empty for most: the
# launcher then passes whatever REASONING_EFFORT the caller set. A combination
# that exists to be run at one effort sets it in its config.sh, and the
# launcher passes that effort whatever the caller set, and says so when the two
# differ: a benchmark harness passes its own default to every launcher, and
# without this the combination would quietly be the one beside it.
Q4F_FIXED_EFFORT="${Q4F_FIXED_EFFORT:-}"

Q4F_WEIGHTS_REL=""      # <org>/<repo>@<short revision>, set by backend_fetch_model
Q4F_WEIGHT_FILES=""     # the files beneath it, space-separated, in the order the combination lists them
Q4F_TABLE_REL=""        # the same for a separately pinned token table; empty when the weights bring their own
Q4F_TABLE_FILE_REL=""   # the table's file beneath it

declare -F hf_pinned_state >/dev/null || . "$(dirname "${BASH_SOURCE[0]}")/hf.sh"

# Everything the launcher needs that the generic manifest does not carry.
backend_manifest_extra() {
  local v
  [[ -n "$Q4F_IMAGE" ]] || { _q4f_check_context; Q4F_IMAGE="$(q4f_image_tag)"; }
  echo
  echo "# qwen4_fast backend (lib/qwen4_fast.sh)"
  for v in Q4F_IMAGE Q4F_TRACK Q4F_BUILD_DEFAULT Q4F_WEIGHTS_KIND Q4F_WEIGHTS_REL Q4F_WEIGHT_FILES \
           Q4F_TABLE_REL Q4F_TABLE_FILE_REL \
           Q4F_MODELS_DIR_REL Q4F_MODEL_CACHE_REL ACCEL_ARCHS_VERIFIED; do
    printf '%s=%q\n' "$v" "${!v:-}"
  done
  # Written only by a combination that fixes its effort, so every other manifest is as it was.
  [[ -z "$Q4F_FIXED_EFFORT" ]] || printf '%s=%q\n' Q4F_FIXED_EFFORT "$Q4F_FIXED_EFFORT"
}

# ---- the image ------------------------------------------------------------

_q4f_sha256() {
  if need_cmd sha256sum; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

# An ARG's default in the Dockerfile: the one place each pin is written.
q4f_dockerfile_arg() {
  sed -nE "s/^ARG $1=(.+)$/\1/p" "${Q4F_CONTEXT_DIR}/Dockerfile" | head -1
}

# The CUDA version of the image's runtime base, e.g. 12.8: the host driver
# must support at least this.
q4f_min_host_cuda() {
  sed -nE 's#^FROM nvidia/cuda:([0-9]+\.[0-9]+)[^ ]*-runtime-.*#\1#p' "${Q4F_CONTEXT_DIR}/Dockerfile" | head -1
}

# The build folder is whole and its Dockerfile pins what the tag is made from.
# Called before q4f_image_tag, outside any $( ), so a refusal is seen.
_q4f_check_context() {
  local f
  if [[ -n "$Q4F_AS_TESTED" ]]; then
    [[ -z "$Q4F_CONTEXT_DIR_GIVEN" ]] \
      || err "Set Q4F_AS_TESTED or Q4F_CONTEXT_DIR, not both: they each name the build folder."
    [[ "$Q4F_AS_TESTED" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ && -f "${Q4F_CONTEXT_DIR}/Dockerfile" ]] \
      || err "Q4F_AS_TESTED='${Q4F_AS_TESTED}' is not a kept build. Kept builds: $(_q4f_as_tested_names)"
  fi
  for f in $Q4F_CONTEXT_FILES; do
    [[ -f "${Q4F_CONTEXT_DIR}/${f}" ]] || err "The qwen4_fast build folder is missing ${f} (${Q4F_CONTEXT_DIR})."
  done
  [[ "$(q4f_dockerfile_arg REPO_COMMIT)" =~ ^[0-9a-f]{40}$ ]] \
    || err "The qwen4_fast Dockerfile does not pin REPO_COMMIT to a full commit."
  [[ -n "$(q4f_dockerfile_arg RELEASE)" ]] || err "The qwen4_fast Dockerfile names no RELEASE."
}

# The names Q4F_AS_TESTED takes: the folders under as-tested/ with a Dockerfile.
_q4f_as_tested_names() {
  local d names=""
  for d in "$Q4F_AS_TESTED_DIR"/*/; do
    [[ -f "${d}Dockerfile" ]] && names="${names:+$names }$(basename "$d")"
  done
  echo "${names:-none}"
}

# <repo>:<release>-<commit, shortened>-<hash of the build folder, shortened>.
# The folder's hash covers each file's name and content, so it changes with a
# patch, with the entrypoint and with any pin in the Dockerfile.
q4f_image_tag() {
  local f commit ctx_hash tmp
  tmp="$(mktemp)"
  for f in $Q4F_CONTEXT_FILES; do
    printf '%s  %s\n' "$(_q4f_sha256 "${Q4F_CONTEXT_DIR}/${f}")" "$f" >> "$tmp"
  done
  ctx_hash="$(_q4f_sha256 "$tmp")"; rm -f "$tmp"
  commit="$(q4f_dockerfile_arg REPO_COMMIT)"
  printf '%s:%s-%s-%s' "$Q4F_IMAGE_REPO" "$(q4f_dockerfile_arg RELEASE)" \
    "${commit:0:$Q4F_TAG_HASH_LEN}" "${ctx_hash:0:$Q4F_TAG_HASH_LEN}"
}

ensure_backend() {
  info "Ensuring Docker, the NVIDIA Container Toolkit and the qwen4_fast image..."
  _q4f_check_build_default
  _q4f_require_docker
  _q4f_require_nvidia_runtime
  _q4f_require_host_cuda "$(q4f_min_host_cuda)"
  _q4f_ensure_image
  _q4f_probe_gpu_in_container
}

# The four checks below are copies of lib/sglang.sh's (see the header). Each
# refuses with the exact fix; none installs anything.
_q4f_require_docker() {
  need_cmd docker || err "Docker is not installed.
       This combination runs qwen4_fast from a container image. Install Docker Engine:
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

# Two ways a GPU reaches a container: the legacy 'nvidia' runtime registered in
# the daemon, or CDI specs generated by nvidia-ctk. Either is fine for
# `docker run --gpus`; neither is a refusal with the exact fix.
_q4f_require_nvidia_runtime() {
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
       Install and register it (Ubuntu):
         curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey \\
           | sudo gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
         curl -sL https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list \\
           | sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' \\
           | sudo tee /etc/apt/sources.list.d/nvidia-container-toolkit.list
         sudo apt-get update && sudo apt-get install -y nvidia-container-toolkit
         sudo nvidia-ctk runtime configure --runtime=docker
         sudo systemctl restart docker
       Guide: https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html
       Then re-run this installer."
}

# The image's CUDA userspace needs a host driver new enough to support it.
# nvidia-smi prints the highest CUDA version the driver supports in its header.
_q4f_require_host_cuda() {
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
       Upgrade the driver (e.g.  sudo ubuntu-drivers install), reboot, re-run."
  fi
  ok "Driver supports CUDA ${have} (image needs >= ${min})."
}

# Toolkit registered is not the same as toolkit working. Ask the container to
# list the GPU before spending an hour on weights.
_q4f_probe_gpu_in_container() {
  local out
  if ! out="$(docker run --rm --gpus "device=${GPU_DEVICE:-0}" --entrypoint nvidia-smi \
               "$Q4F_IMAGE" -L 2>&1)"; then
    err "The image could not see the GPU (docker run --gpus device=${GPU_DEVICE:-0} ... nvidia-smi -L):
         $(printf '%s' "$out" | tail -3)
       Check the NVIDIA Container Toolkit setup above, and GPU_DEVICE if you have several GPUs."
  fi
  ok "GPU visible inside the container: $(printf '%s' "$out" | head -1)"
}

_q4f_check_build_default() {
  [[ " ${Q4F_BUILDS} " == *" ${Q4F_BUILD_DEFAULT} "* ]] || err \
    "Q4F_BUILD='${Q4F_BUILD_DEFAULT}' is not one of this image's engine builds (${Q4F_BUILDS})."
  _q4f_check_fixed_effort
}

# A fixed effort has to be one the server takes (a level, not 'default': the
# point is that the record says which), or every start would be refused.
_q4f_check_fixed_effort() {
  [[ -n "$Q4F_FIXED_EFFORT" ]] || return 0
  [[ "$Q4F_FIXED_EFFORT" != "default" && " ${REASONING_EFFORTS:-} " == *" ${Q4F_FIXED_EFFORT} "* ]] || err \
    "Q4F_FIXED_EFFORT='${Q4F_FIXED_EFFORT}' is not a level among this combination's REASONING_EFFORTS (${REASONING_EFFORTS:-none})."
}

# The image, without compiling unless asked (see the header). Q4F_IMAGE_ORIGIN
# says which of the three ways it came, for the summary.
_q4f_ensure_image() {
  _q4f_check_context
  local tag; tag="$(q4f_image_tag)"
  local want="${Q4F_IMAGE:-$tag}"

  if docker image inspect "$want" >/dev/null 2>&1; then
    Q4F_IMAGE="$want"; Q4F_IMAGE_ORIGIN="already on this machine"
    ok "Image already present: ${Q4F_IMAGE}"
  elif [[ -n "${Q4F_IMAGE_REF:-}" ]]; then
    [[ "$Q4F_IMAGE_REF" == *@sha256:* ]] || err \
      "Q4F_IMAGE_REF must be pinned by digest (repo@sha256:...), got: ${Q4F_IMAGE_REF}"
    info "Pulling ${Q4F_IMAGE_REF}..."
    info "  Interrupted pulls resume layer by layer -- re-run the installer to continue."
    docker pull "$Q4F_IMAGE_REF" || err "docker pull failed for ${Q4F_IMAGE_REF}. Re-run to resume."
    Q4F_IMAGE="$Q4F_IMAGE_REF"; Q4F_IMAGE_ORIGIN="pulled by digest"
    ok "Pulled ${Q4F_IMAGE}"
  elif [[ "${Q4F_BUILD_IMAGE:-0}" == "1" ]]; then
    # Compiles the engine three times with nvcc inside the CUDA devel image and
    # downloads the release binary, the drafter and the tokenizer; each is
    # checked against its pinned hash by the Dockerfile.
    info "Q4F_BUILD_IMAGE=1: building ${tag} from ${Q4F_CONTEXT_DIR##*/lib/}..."
    info "  Pulls NVIDIA's CUDA base images and compiles the engine; finished layers are kept if it is interrupted."
    docker build -t "$tag" "$Q4F_CONTEXT_DIR" \
      || err "docker build failed for ${tag}. Re-run to continue from the last finished layer."
    Q4F_IMAGE="$tag"; Q4F_IMAGE_ORIGIN="built here (Q4F_BUILD_IMAGE=1)"
    ok "Built ${Q4F_IMAGE}"
  else
    err "The qwen4_fast image is not on this machine, and installing does not compile it.
         expected   ${want}
       Ways to get it:
         * load or tag one that was built elsewhere from these files, under that name:
             docker load -i <file>        (or: docker tag <existing image> ${want})
         * pull a published one: none is published yet. When one is, the combination's
           config.sh will name it (Q4F_IMAGE_REF=repo@sha256:...) and this step will pull it.
         * build it here, which compiles the engine with nvcc inside NVIDIA's CUDA image:
             Q4F_BUILD_IMAGE=1 $0
       Then re-run this installer."
  fi
  _q4f_check_entrypoint
}

# The launcher passes every setting on the entrypoint's command line, so an
# image with another entrypoint (one that takes its settings from the
# environment, say) would start and silently ignore them all.
_q4f_check_entrypoint() {
  local have
  have="$(docker image inspect --format '{{json .Config.Entrypoint}}' "$Q4F_IMAGE" 2>/dev/null || true)"
  [[ "$have" == "[\"${Q4F_ENTRYPOINT}\"]" ]] || err \
    "The image ${Q4F_IMAGE} does not have this backend's entrypoint:
         expected   [\"${Q4F_ENTRYPOINT}\"]
         found      ${have:-nothing}
       It was not built from lib/runtime/qwen4_fast/, and the launcher's settings would not reach its engine."
}

backend_install_summary() {
  local size="-"
  [[ -d "${MODEL_ARTIFACT:-}" ]] && size="$(du -sh "$MODEL_ARTIFACT" 2>/dev/null | cut -f1)"
  printf '  %-11s %s @ %s  (%s, %s)\n' "Weights" "${MODEL_REPO:-?}" "${MODEL_REVISION:0:8}" "$Q4F_WEIGHTS_KIND" "$size"
  printf '  %-11s %s\n' "Verified" "${Q4F_WEIGHTS_VERIFIED:-?}"
  printf '  %-11s %s\n' "Found in" "${Q4F_WEIGHTS_WHERE:-?}"
  if [[ "$Q4F_WEIGHTS_KIND" == "gguf" ]]; then
    printf '  %-11s %s\n' "Repacked" "at each start, by the engine's own tool, inside the container (about 21 GB of disk)"
  fi
  printf '  %-11s %s\n' "Drafter" "in the image (DFlash2); on in mode hybrid, off in nospec"
  if [[ -n "$Q4F_TABLE_REL" ]]; then
    printf '  %-11s %s  (%s)\n' "Token table" "${Q4F_TABLE_REL}/${Q4F_TABLE_FILE_REL}" "${Q4F_TABLE_VERIFIED:-?}"
  fi
  printf '  %-11s %s (%s)\n' "Image" "${Q4F_IMAGE:-?}" "${Q4F_IMAGE_ORIGIN:-?}"
  printf '  %-11s %s  (Q4F_BUILD=<%s> per run)\n' "Build" "$Q4F_BUILD_DEFAULT" "${Q4F_BUILDS// /|}"
}

qwen4_fast_sha() {
  printf '%s, commit %s, build %s' "$(q4f_dockerfile_arg RELEASE)" \
    "$(q4f_dockerfile_arg REPO_COMMIT | cut -c1-"$Q4F_TAG_HASH_LEN")" "$Q4F_BUILD_DEFAULT"
}

# ---- weights --------------------------------------------------------------
#
# A combination lists each kind's files as one "path|bytes|sha256" record per
# line (Q4F_GGUF_FILES, Q4F_PACK_FILES), path relative to the Hub repository.
# For gguf the order matters: part 1 (repacked at start), then part 2 (the
# per-layer token table).
#
# Idempotent, in this order:
#   1. the files are in the machine's models folder (Q4F_MODELS_DIR) at the
#      listed sizes -> they are used where they are. Nothing is downloaded,
#      copied or hashed: 32 GB that another tool already keeps is not this
#      installer's to verify, and the summary says "sizes match" and no more.
#   2. the files are in this backend's cache with a verified marker for THIS
#      revision, at the listed sizes -> nothing happens
#   3. otherwise `hf download --revision <commit>` of each listed file into
#      the cache (it skips complete files and resumes partial ones), then each
#      must have its listed size and sha256; only then is the marker written

# Sets MODEL_REPO, MODEL_REVISION, Q4F_FILE_RECORDS for the kind asked for.
_q4f_select_weights() {
  [[ " ${Q4F_WEIGHTS_KINDS} " == *" ${Q4F_WEIGHTS_KIND} "* ]] || err \
    "Q4F_WEIGHTS='${Q4F_WEIGHTS_KIND}' is not a kind of weights this backend knows (${Q4F_WEIGHTS_KINDS})."
  case "$Q4F_WEIGHTS_KIND" in
    gguf) MODEL_REPO="$Q4F_GGUF_REPO"; MODEL_REVISION="$Q4F_GGUF_REVISION"; Q4F_FILE_RECORDS="$Q4F_GGUF_FILES" ;;
    pack) require_vars Q4F_PACK_REPO Q4F_PACK_REVISION Q4F_PACK_FILES
          MODEL_REPO="$Q4F_PACK_REPO"; MODEL_REVISION="$Q4F_PACK_REVISION"; Q4F_FILE_RECORDS="$Q4F_PACK_FILES" ;;
  esac
}

# The records, cleaned: "path|bytes|sha256" per line, blank lines dropped.
_q4f_records() {
  local line
  while IFS= read -r line; do
    line="${line//[[:space:]]/}"
    [[ -n "$line" ]] && printf '%s\n' "$line"
  done <<< "$Q4F_FILE_RECORDS"
  return 0
}

_q4f_file_bytes() { wc -c < "$1" 2>/dev/null | tr -d ' '; }

# Every listed file is in <dir> at its listed size. Prints what is not and
# returns 1, or returns 0 with nothing printed.
_q4f_sizes_match() {
  local dir="$1" path bytes sha bad=""
  while IFS='|' read -r path bytes sha; do
    if [[ ! -f "${dir}/${path}" ]]; then bad+="${bad:+, }${path} (absent)"
    elif [[ "$(_q4f_file_bytes "${dir}/${path}")" != "$bytes" ]]; then bad+="${bad:+, }${path} (not ${bytes} bytes)"
    fi
  done < <(_q4f_records)
  [[ -z "$bad" ]] || { printf '%s' "$bad"; return 1; }
}

# Refuse before a download that cannot fit, counting what is already there.
_q4f_require_disk() {
  local dir="$1" path bytes sha need_kb=0 have_kb free_kb
  while IFS='|' read -r path bytes sha; do
    need_kb=$(( need_kb + bytes / Q4F_BYTES_PER_KB + 1 ))
  done < <(_q4f_records)
  have_kb="$(du -sk "$dir" 2>/dev/null | cut -f1)"; have_kb="${have_kb:-0}"
  free_kb="$(df -k "$dir" 2>/dev/null | awk 'NR==2 {print $4}')"; free_kb="${free_kb:-0}"
  (( free_kb + have_kb >= need_kb )) || err \
    "Not enough disk space for the weights in ${dir}:
         needed      $(( need_kb / Q4F_KB_PER_MIB )) MiB
         already in  $(( have_kb / Q4F_KB_PER_MIB )) MiB
         free        $(( free_kb / Q4F_KB_PER_MIB )) MiB
       Free some space, or set Q4F_MODEL_CACHE to a bigger volume, then re-run.
       If the files are already on this machine, set Q4F_MODELS_DIR to the folder
       that holds ${Q4F_SRC_REL}/."
}

# One source (a repository at a revision, and its records): found in the
# models folder, or in the cache, or downloaded into the cache. Reads
# MODEL_REPO, MODEL_REVISION and Q4F_FILE_RECORDS; sets Q4F_SRC_DIR,
# Q4F_SRC_REL, Q4F_SRC_FILES, Q4F_SRC_VERIFIED and Q4F_SRC_WHERE.
_q4f_ensure_source() {
  Q4F_SRC_REL="${MODEL_REPO}@${MODEL_REVISION:0:$Q4F_SHORT_REV_LEN}"
  Q4F_SRC_FILES="$(_q4f_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
  MODEL_SHA256="$(_q4f_records | awk -F'|' '{print $3 "  " $1}')"

  local models_dir="${Q4F_MODELS_DIR:-${HOME}/${Q4F_MODELS_DIR_REL}}"
  local cache="${Q4F_MODEL_CACHE:-${HOME}/${Q4F_MODEL_CACHE_REL}}"
  local found="${models_dir}/${Q4F_SRC_REL}" dir="${cache}/${Q4F_SRC_REL}" gap

  if _q4f_sizes_match "$found" >/dev/null; then
    Q4F_SRC_DIR="$found"
    Q4F_SRC_VERIFIED="sizes match the combination's list; not downloaded and not hashed by this installer"
    Q4F_SRC_WHERE="the machine's models folder (Q4F_MODELS_DIR)"
    ok "Found in ${found} at the listed sizes -- using them there, nothing downloaded."
    return 0
  fi
  mkdir -p "$dir"
  if hf_pinned_state "$dir" | grep -qx valid && _q4f_sizes_match "$dir" >/dev/null; then
    ok "Already downloaded and verified at this revision -- not re-downloading: ${Q4F_SRC_REL}"
  else
    info "Not in ${found}; downloading into this backend's cache."
    _q4f_require_disk "$dir"
    ensure_hf
    info "  This resumes if interrupted -- re-run the installer to continue."
    # One file per call, as lib/model.sh does: every hf CLI takes a single --include the same way.
    local f
    for f in $Q4F_SRC_FILES; do
      hf download "$MODEL_REPO" --revision "$MODEL_REVISION" --include "$f" --local-dir "$dir" \
        || err "Download failed for ${f} from ${MODEL_REPO}@${MODEL_REVISION}. Re-run to resume."
    done
    if ! gap="$(_q4f_sizes_match "$dir")"; then
      err "${MODEL_REPO} downloaded but is not as listed: ${gap}. Re-run to resume."
    fi
    hf_verify_sha256 "$dir"
    hf_write_marker "$dir"
    ok "Downloaded and verified: ${Q4F_SRC_REL}"
  fi
  Q4F_SRC_DIR="$dir"
  Q4F_SRC_VERIFIED="$(hf_marker_summary "$dir")"
  Q4F_SRC_WHERE="this backend's cache (Q4F_MODEL_CACHE)"
}

backend_fetch_model() {
  # The token table from its own source, first: a model whose GGUF is a single
  # file brings no separate table, and the engine needs one. Only for gguf
  # weights (the pack carries its own), and only when the combination pins one.
  Q4F_TABLE_REL=""; Q4F_TABLE_FILE_REL=""
  if [[ "$Q4F_WEIGHTS_KIND" == "gguf" && -n "${Q4F_TABLE_REPO:-}" ]]; then
    require_vars Q4F_TABLE_REVISION Q4F_TABLE_FILE
    MODEL_REPO="$Q4F_TABLE_REPO"; MODEL_REVISION="$Q4F_TABLE_REVISION"; Q4F_FILE_RECORDS="$Q4F_TABLE_FILE"
    [[ "$(_q4f_records | grep -c .)" == "1" ]] || err "Q4F_TABLE_FILE must be exactly one path|bytes|sha256 record."
    info "Ensuring the per-layer token table (${MODEL_REPO} @ ${MODEL_REVISION:0:8})..."
    _q4f_ensure_source
    Q4F_TABLE_REL="$Q4F_SRC_REL"; Q4F_TABLE_FILE_REL="$Q4F_SRC_FILES"; Q4F_TABLE_VERIFIED="$Q4F_SRC_VERIFIED"
  fi

  # Then the weights, last, so MODEL_REPO and MODEL_REVISION are left naming them.
  _q4f_select_weights
  info "Ensuring ${MODEL_DISPLAY_NAME} (${MODEL_REPO} @ ${MODEL_REVISION:0:8}, ${Q4F_WEIGHTS_KIND})..."
  _q4f_ensure_source
  Q4F_WEIGHTS_REL="$Q4F_SRC_REL"; Q4F_WEIGHT_FILES="$Q4F_SRC_FILES"
  Q4F_WEIGHTS_VERIFIED="$Q4F_SRC_VERIFIED"; Q4F_WEIGHTS_WHERE="$Q4F_SRC_WHERE"
  local dir="$Q4F_SRC_DIR"

  MODEL_ARTIFACT="$dir"
  # For the run records only (identity.py finds the folder under
  # $HOME/<MODEL_SUBDIR>/<MODEL_FILE>). The launcher does not use it: it looks
  # in the two places again at run time, so nothing absolute is baked. A
  # folder outside $HOME cannot be named here without an absolute path, so it
  # is left out and the launcher has to be told where it is.
  local parent="${dir%/*}"
  if [[ "$parent" == "${HOME}/"* ]]; then
    MODEL_SUBDIR="${parent#"${HOME}/"}"
  else
    MODEL_SUBDIR="$Q4F_MODEL_CACHE_REL/${MODEL_REPO%%/*}"
    warn "The weights are outside \$HOME (${dir}). The manifest holds no absolute path, so the"
    warn "  server command must be run with the same Q4F_MODELS_DIR or Q4F_MODEL_CACHE set."
  fi
  MODEL_CACHE_ENV_VAR=""
  MMPROJ=""; MTP_HEAD=""
}

# ---- serving --------------------------------------------------------------

backend_profile_table() {
  awk -F'|' '!/^[[:space:]]*(#|$)/ {
    printf "  %-9s %8s ctx  kv %-5s %-7s %6s MiB  %-20s %s\n", $1, $2, $3, $4, $5, $6, $7
  }' "$1"
}

# What the smoke test can and cannot show for this engine. Where the server
# advertises the window it is serving, and what counters it keeps for drafted
# tokens, have not been read from its source by this repo, so neither is
# asserted: the summary prints the context as unknown and says the drafter was
# configured, not exercised. What it can report is the one number profiles.tsv
# needs: the card's memory with the server up.
backend_smoke_assert() {
  local mode
  mode="$(awk -F'|' -v p="${PROFILE:-$DEFAULT_PROFILE}" '$1 == p {print $4}' "${COMBO_DIR}/profiles.tsv" 2>/dev/null)"
  if [[ -n "$mode" && "$mode" != "nospec" ]]; then
    SMOKE_SPEC_NOTE="drafter mode '${mode}'"
  fi
  # The launcher's own RSS is a docker CLI's; the real footprint is on the GPU.
  if need_cmd nvidia-smi; then
    local used
    used="$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits -i "${GPU_DEVICE:-0}" 2>/dev/null | head -1)"
    [[ -n "$used" ]] && info "GPU ${GPU_DEVICE:-0} memory in use with the server up: ${used} MiB (whole device)."
  fi
  return 0
}
