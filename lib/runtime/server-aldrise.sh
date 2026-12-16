#!/usr/bin/env bash
# local-ai-aldrise-server -- ALDRISE-Engine-in-containers launcher for
# awesome-local-ai.
#
# One launcher serves every aldrise combination. Everything that varies -- the
# image, the weights, the engine's command line, the profiles -- is read at run
# time from the install manifest written by the installer:
#
#   $ROOT/install.env    key=value manifest (ALDRISE_* fields from lib/aldrise.sh)
#   $ROOT/profiles.tsv   name|ctx|max_batch|prefill_chunk|need_mib|basis|summary
#   $ROOT/help.txt       combination-specific prose for --help
#
# No machine-specific paths: the install root and the weights resolve from
# $HOME at run time.
#
# TWO CONTAINERS, as the engine's makers serve it (their scripts/serve_tp1.sh):
# the engine (/app/bin/q4_engine), which loads the model and listens on a Unix
# socket under /dev/shm, and the HTTP server (server/server_ipc.py), which
# speaks the OpenAI API and talks to that socket. Both come from one image and
# share the host's network and /dev/shm. This script starts the engine, waits
# for its socket, starts the HTTP server, and then waits on both: when either
# ends, or on SIGTERM from the session manager or the harness, both are
# removed outright -- not left holding 45 GB of a machine's memory after their
# launcher died.
#
# What this launcher changes from the makers' script, and why:
#   * the HTTP server binds 127.0.0.1, not 0.0.0.0: it has no key of any kind;
#   * the containers, the socket and the engine's cache carry this install's
#     name and port, so two installs or two ports do not share them;
#   * the prefix snapshots the engine can write to disk are off unless a
#     combination or a run turns them on (the engine never prunes them), and
#     then go to a folder of this install and port that is EMPTIED AT EVERY
#     START and removed at stop, so nothing a reply reads from disk was written
#     by an earlier start;
#   * a chat request that names no thinking setting is given the install's
#     reasoning effort (serve_with_default_effort.py); the makers' server has
#     no such default, and the model's own is "high";
#   * a reply whose thinking ends in an unfinished sentence (the engine's
#     guard ended it, or the model copied an earlier such ending) is returned
#     with the thinking cut back to its last complete sentence, when the
#     combination or the run asks for it (ALDRISE_TRIM_CUT_THINKING, the same
#     file); the makers' server returns it as generated. The fixed note that
#     then closes the thinking can be left out (ALDRISE_CUT_THINKING_NOTE=0);
#   * the HTTP server is told not to reach the Hub (it reads its tokenizer
#     from the mounted weights).

set -euo pipefail

# The engine's settings a profile or a run owns: every other engine argument is
# the combination's ALDRISE_ENGINE_ARGS, in the manifest.
ALDRISE_CONTAINER_WEIGHTS="/weights"
ALDRISE_CONTAINER_SNAP_DIR="/asnap"
ALDRISE_CONTAINER_SHIM="/opt/awesome-local-ai/serve_with_default_effort.py"
ALDRISE_SHIM_FLAG="--default-reasoning-effort"
ALDRISE_SHIM_TRIM_FLAG="--trim-cut-thinking"
ALDRISE_SHIM_TRIM_ON="on"
ALDRISE_SHIM_NOTE_FLAG="--cut-thinking-note"
ALDRISE_SHIM_NOTE_OFF="off"
# The tokenizer's word for "no thinking".
ALDRISE_EFFORT_OFF="off"
# Under /dev/shm, as the makers' script has it: the engine's socket, and the
# cache it derives from the weights when it loads (memory, not disk). The
# override is for this launcher's own tests, on a machine with no /dev/shm.
ALDRISE_SHM_BASE="${ALDRISE_SHM_BASE:-/dev/shm}"
ALDRISE_HTTP_SUFFIX="-http"
ALDRISE_ENGINE_START_TIMEOUT_FALLBACK_S=180   # the makers' own wait for the socket
PROBE_TIMEOUT_S=2
LOW_MEM_PAUSE_S=5
WATCH_POLL_S=1
KB_PER_MIB=1024
# profiles.tsv column of need_mib, for sorting the profiles by what they need.
NEED_MIB_COLUMN=5

: "${HOME:=$(getent passwd "$(id -u)" 2>/dev/null | cut -d: -f6)}"
if [[ -z "${HOME:-}" ]]; then
  echo "local-ai-aldrise-server: cannot determine HOME; set HOME or LOCAL_AI_ROOT." >&2
  exit 1
fi

if [[ -z "${LOCAL_AI_INSTALL_REL:-}" ]]; then
  echo "local-ai-aldrise-server: LOCAL_AI_INSTALL_REL is not set." >&2
  echo "Run the per-combination command (e.g. qwen4-35b-a3b-aldrise-server) instead of this file." >&2
  exit 1
fi

ROOT="${LOCAL_AI_ROOT:-$HOME/$LOCAL_AI_INSTALL_REL}"
[[ -f "$ROOT/install.env" ]] || {
  echo "local-ai-aldrise-server: no install manifest at $ROOT/install.env" >&2
  echo "Re-run the install-*.sh script for this combination." >&2
  exit 1; }

# shellcheck disable=SC1091
. "$ROOT/install.env"

if [[ -n "${ROOT_ENV_VAR:-}" && -n "${!ROOT_ENV_VAR:-}" ]]; then
  ROOT="${!ROOT_ENV_VAR}"
fi

# The weights are looked for where the installer looked, in the same order: the
# machine's models folder, then this backend's cache. MODEL=<dir> names the
# folder outright. A combination with a separate base checkpoint (V8 and
# later: ALDRISE_BASE_WEIGHTS_REL) has it found the same way, or named by
# BASE_MODEL=<dir>.
weights_in() { # dir [files] -> 0 when every pinned file is in it
  local f
  for f in ${2-$ALDRISE_WEIGHT_FILES}; do [[ -s "$1/$f" ]] || return 1; done
}
MODELS_DIR="${ALDRISE_MODELS_DIR:-$HOME/$ALDRISE_MODELS_DIR_REL}"
MODEL_CACHE="${ALDRISE_MODEL_CACHE:-$HOME/$ALDRISE_MODEL_CACHE_REL}"
if [[ -z "${MODEL:-}" ]]; then
  for base in "$MODELS_DIR" "$MODEL_CACHE"; do
    if weights_in "$base/$ALDRISE_WEIGHTS_REL"; then MODEL="$base/$ALDRISE_WEIGHTS_REL"; break; fi
  done
fi
if [[ -n "${ALDRISE_BASE_WEIGHTS_REL:-}" && -z "${BASE_MODEL:-}" ]]; then
  for base in "$MODELS_DIR" "$MODEL_CACHE"; do
    if weights_in "$base/$ALDRISE_BASE_WEIGHTS_REL" "$ALDRISE_BASE_WEIGHT_FILES"; then
      BASE_MODEL="$base/$ALDRISE_BASE_WEIGHTS_REL"; break; fi
  done
fi

# ---- profile table --------------------------------------------------------
profile_row() {
  local want="$1" name rest
  while IFS='|' read -r name rest; do
    [[ -z "${name// }" || "$name" == \#* ]] && continue
    [[ "$name" == "$want" ]] && { printf '%s|%s' "$name" "$rest"; return 0; }
  done < "$ROOT/profiles.tsv"
  return 1
}

profile_names() {
  awk -F'|' '!/^[[:space:]]*(#|$)/ {printf "%s%s", sep, $1; sep="|"}' "$ROOT/profiles.tsv"
}

show_help() {
  cat <<HDR
${DISPLAY_NAME} server launcher (${BACKEND} in Docker + ${ACCEL})

USAGE
  ${SERVER_CMD} [--help] [extra q4_engine args...]
  PROFILE=<name> ${SERVER_CMD}

  Unrecognised arguments are appended to the ENGINE's argv inside its
  container, after everything the combination and the profile set (the
  engine reads its arguments in order: the last occurrence wins).

PROFILES                                          (default: ${DEFAULT_PROFILE})
HDR
  awk -F'|' '!/^[[:space:]]*(#|$)/ {
    printf "  %-9s %8s ctx  batch %-3s chunk %-5s %6s MiB  %-20s %s\n", $1, $2, $3, $4, $5, $6, $7
  }' "$ROOT/profiles.tsv"
  echo
  [[ -f "$ROOT/help.txt" ]] && cat "$ROOT/help.txt"
}

case "${1:-}" in
  -h|--help|help) show_help; exit 0 ;;
esac

one_of() { [[ " $2 " == *" $1 "* ]]; }
is_count() { [[ "$1" =~ ^[1-9][0-9]*$ ]]; }

command -v docker >/dev/null 2>&1 || {
  echo "${SERVER_CMD}: docker is not on PATH. Re-run the combination's installer." >&2
  exit 1; }

if [[ -z "${MODEL:-}" ]] || ! weights_in "$MODEL"; then
  echo "${SERVER_CMD}: weights not found (${ALDRISE_WEIGHT_FILES// /, }). Looked in" >&2
  if [[ -n "${MODEL:-}" ]]; then echo "  $MODEL" >&2
  else echo "  $MODELS_DIR/$ALDRISE_WEIGHTS_REL" >&2; echo "  $MODEL_CACHE/$ALDRISE_WEIGHTS_REL" >&2; fi
  echo "Set ALDRISE_MODELS_DIR or ALDRISE_MODEL_CACHE if they live elsewhere, or MODEL for a specific" >&2
  echo "directory, or re-run the install script to (re)download." >&2
  exit 1
fi

if [[ -n "${ALDRISE_BASE_WEIGHTS_REL:-}" ]] && { [[ -z "${BASE_MODEL:-}" ]] || ! weights_in "$BASE_MODEL" "$ALDRISE_BASE_WEIGHT_FILES"; }; then
  echo "${SERVER_CMD}: the base checkpoint ${ALDRISE_BASE_WEIGHTS_REL} was not found in" >&2
  echo "  ${BASE_MODEL:-$MODELS_DIR/$ALDRISE_BASE_WEIGHTS_REL and $MODEL_CACHE/$ALDRISE_BASE_WEIGHTS_REL}" >&2
  echo "Set BASE_MODEL to its folder, or re-run the install script." >&2
  exit 1
fi

PROFILE="${PROFILE:-$DEFAULT_PROFILE}"
row="$(profile_row "$PROFILE")" || {
  echo "unknown PROFILE '$PROFILE' ($(profile_names))" >&2
  echo "run '${SERVER_CMD} --help' for the profile table" >&2
  exit 1; }
IFS='|' read -r _ D_CTX D_BATCH D_CHUNK D_NEED D_BASIS _ <<< "$row"

# ---- settings, validated before anything slow ------------------------------
USER_TUNED="${CTX:-}${MAX_BATCH:-}"
CTX="${CTX:-$D_CTX}"
MAX_BATCH="${MAX_BATCH:-$D_BATCH}"
PREFILL_CHUNK="${PREFILL_CHUNK:-$D_CHUNK}"
is_count "$CTX" || { echo "${SERVER_CMD}: CTX='$CTX' is not a number of tokens." >&2; exit 1; }
is_count "$MAX_BATCH" || { echo "${SERVER_CMD}: MAX_BATCH='$MAX_BATCH' is not a number of streams." >&2; exit 1; }
is_count "$PREFILL_CHUNK" || { echo "${SERVER_CMD}: PREFILL_CHUNK='$PREFILL_CHUNK' is not a number of tokens." >&2; exit 1; }

# Thinking. The server takes it from each request; a request that names none
# gets this install's level (see the header). THINKING=0 makes that level
# 'off'; REASONING_EFFORT names it; 'default' adds nothing, and the model's own
# tokenizer then decides (high). A request that names a thinking setting of its
# own still decides for itself.
THINKING="${THINKING:-1}"
REASONING_EFFORT="${REASONING_EFFORT:-${REASONING_EFFORT_DEFAULT:-default}}"
if [[ "$THINKING" != "0" && "$REASONING_EFFORT" != "default" ]] \
   && ! one_of "$REASONING_EFFORT" "${REASONING_EFFORTS:-default}"; then
  echo "${SERVER_CMD}: REASONING_EFFORT='$REASONING_EFFORT' is not a level this model's tokenizer takes." >&2
  echo "         Supported: ${REASONING_EFFORTS:-default} ('default' = the model's own; THINKING=0 for none)." >&2
  exit 1
fi
DEFAULT_EFFORT=""
if [[ "$THINKING" == "0" ]]; then DEFAULT_EFFORT="$ALDRISE_EFFORT_OFF"
elif [[ "$REASONING_EFFORT" != "default" ]]; then DEFAULT_EFFORT="$REASONING_EFFORT"; fi

# Thinking that was cut. ALDRISE_TRIM_CUT_THINKING=1 returns a reply whose
# thinking ends in an unfinished sentence with the thinking cut back to its
# last complete one and a fixed closing note (serve_with_default_effort.py says
# how a cut is seen and what that gets wrong); 0 returns it as the engine
# generated it. Unset, the combination's ALDRISE_TRIM_CUT_THINKING_DEFAULT
# applies, and failing that it is off, which is the makers' behaviour.
TRIM_CUT_THINKING="${ALDRISE_TRIM_CUT_THINKING:-${ALDRISE_TRIM_CUT_THINKING_DEFAULT:-0}}"
one_of "$TRIM_CUT_THINKING" "0 1" || { echo "${SERVER_CMD}: ALDRISE_TRIM_CUT_THINKING='$TRIM_CUT_THINKING' is not 0 or 1." >&2; exit 1; }
# What the file in front of the server is run with; empty = the server runs alone.
SHIM_ARGS=()
[[ -n "$DEFAULT_EFFORT" ]] && SHIM_ARGS+=("$ALDRISE_SHIM_FLAG" "$DEFAULT_EFFORT")
[[ "$TRIM_CUT_THINKING" == "1" ]] && SHIM_ARGS+=("$ALDRISE_SHIM_TRIM_FLAG" "$ALDRISE_SHIM_TRIM_ON")
# The note that closes trimmed thinking. ALDRISE_CUT_THINKING_NOTE=0 leaves it
# out: the thinking then ends at its last complete sentence and nothing more
# (a model shown the same note at the end of many earlier turns begins to
# write it itself). Unset, the combination's ALDRISE_CUT_THINKING_NOTE_DEFAULT
# applies, and failing that the note is added. It means nothing with the trim
# off, and is then not passed on.
CUT_THINKING_NOTE="${ALDRISE_CUT_THINKING_NOTE:-${ALDRISE_CUT_THINKING_NOTE_DEFAULT:-1}}"
one_of "$CUT_THINKING_NOTE" "0 1" || { echo "${SERVER_CMD}: ALDRISE_CUT_THINKING_NOTE='$CUT_THINKING_NOTE' is not 0 or 1." >&2; exit 1; }
[[ "$TRIM_CUT_THINKING" == "1" && "$CUT_THINKING_NOTE" == "0" ]] && SHIM_ARGS+=("$ALDRISE_SHIM_NOTE_FLAG" "$ALDRISE_SHIM_NOTE_OFF")

# Prefix snapshots on disk. ALDRISE_SNAPSHOTS=1 starts the engine with
# --snap-dir, as the makers' script does by default, in a folder emptied at
# every start; 0 starts it without, which is what the makers'
# ALDRISE_SNAP_DIR="" does. Unset, the combination's ALDRISE_SNAPSHOTS_DEFAULT
# applies, and failing that they are off: the engine never deletes one. Its
# in-memory reuse of a conversation is not affected by either.
SNAPSHOTS="${ALDRISE_SNAPSHOTS:-${ALDRISE_SNAPSHOTS_DEFAULT:-0}}"
one_of "$SNAPSHOTS" "0 1" || { echo "${SERVER_CMD}: ALDRISE_SNAPSHOTS='$SNAPSHOTS' is not 0 or 1." >&2; exit 1; }

PORT="${PORT:-${DEFAULT_PORT:-8080}}"
HOST="${HOST:-127.0.0.1}"
MODEL_ALIAS="${MODEL_ALIAS:-$MODEL_ALIAS_DEFAULT}"
ENGINE_NAME="${INSTALL_ID}-${PORT}"
HTTP_NAME="${ENGINE_NAME}${ALDRISE_HTTP_SUFFIX}"
SHM_DIR="${ALDRISE_SHM_BASE}/${ENGINE_NAME}"
SOCK="${SHM_DIR}/engine.sock"
SNAP_DIR="${ROOT}/state/asnap-${PORT}"
SHIM="${ROOT}/${ALDRISE_SHIM_REL}"

# The server has no key of any kind: anyone who can reach the port can use the
# model. Off loopback only when asked for outright.
case "$HOST" in
  127.*|localhost|::1) ;;
  *) if [[ "${ALDRISE_ALLOW_REMOTE:-0}" != "1" ]]; then
       echo "${SERVER_CMD}: HOST=${HOST} is not loopback, and this server has no key or login at all." >&2
       echo "         Leave HOST at 127.0.0.1, or set ALDRISE_ALLOW_REMOTE=1 on a network you trust." >&2
       exit 1
     fi ;;
esac

# The file put in front of the server must be the one this install was made
# with: nothing else checks it (the harness compares only this launcher and
# profiles.tsv with the checkout).
if (( ${#SHIM_ARGS[@]} )); then
  have=""
  if [[ -f "$SHIM" ]]; then
    if command -v sha256sum >/dev/null 2>&1; then have="$(sha256sum "$SHIM" | cut -d' ' -f1)"
    else have="$(shasum -a 256 "$SHIM" | cut -d' ' -f1)"; fi
  fi
  if [[ -z "$have" || "$have" != "${ALDRISE_SHIM_SHA256:-}" ]]; then
    echo "${SERVER_CMD}: ${SHIM} is missing or is not the file this install was made with." >&2
    echo "         Re-run the combination's installer (or REASONING_EFFORT=default ALDRISE_TRIM_CUT_THINKING=0 to serve without it)." >&2
    exit 1
  fi
fi

# ---- pre-flight: already running ------------------------------------------
if command -v curl >/dev/null 2>&1 \
   && curl -sf --max-time "$PROBE_TIMEOUT_S" "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then
  serving="$(curl -sf --max-time "$PROBE_TIMEOUT_S" "http://127.0.0.1:${PORT}/v1/models" 2>/dev/null \
    | python3 -c 'import sys,json;print((json.load(sys.stdin).get("data") or [{}])[0].get("id",""))' 2>/dev/null || true)"
  echo "${SERVER_CMD}: something is already serving on :${PORT}${serving:+ (${serving})}." >&2
  if [[ "$serving" == "$MODEL_ALIAS" ]]; then
    echo "         That is this combination's model -- you can use it as it is." >&2
  else
    echo "         Stop it first, or serve elsewhere:  PORT=<other> ${SERVER_CMD}" >&2
  fi
  exit 1
fi

# A container of either name left behind by a launcher that was SIGKILLed: if
# it is still running it holds the model, so say so; if it exited, clear it.
for c in "$ENGINE_NAME" "$HTTP_NAME"; do
  if state="$(docker inspect --format '{{.State.Status}}' "$c" 2>/dev/null)"; then
    if [[ "$state" == "running" ]]; then
      echo "${SERVER_CMD}: container '${c}' is already running (still loading, or orphaned)." >&2
      echo "         Stop both with:  docker rm -f ${HTTP_NAME} ${ENGINE_NAME}" >&2
      exit 1
    fi
    docker rm "$c" >/dev/null 2>&1 || true
  fi
done

# ---- pre-flight: memory and architecture -----------------------------------
if command -v nvidia-smi >/dev/null 2>&1; then
  cc="$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader 2>/dev/null | head -1 | tr -d '. ')"
  if [[ -n "$cc" && -n "${ACCEL_ARCHS_VERIFIED:-}" && " ${ACCEL_ARCHS_VERIFIED} " != *" $cc "* ]]; then
    echo "WARNING: this GPU is sm_${cc}; this combination has only been run on sm_${ACCEL_ARCHS_VERIFIED// /, sm_}." >&2
    echo "         Untested architecture -- see the combination's help before trusting results." >&2
  fi
fi
# The engine takes its memory from the machine's own (a GB10's is unified), and
# takes all of it when it loads. Check what Linux can hand out first.
if [[ -z "$USER_TUNED" && -r /proc/meminfo && "$D_NEED" =~ ^[1-9][0-9]*$ ]]; then
  free_mib=$(( $(awk '$1 == "MemAvailable:" {print $2}' /proc/meminfo) / KB_PER_MIB ))
  if (( free_mib < D_NEED )); then
    echo "WARNING: profile '$PROFILE' needs ~${D_NEED} MiB of memory; ${free_mib} MiB is available." >&2
    suggestion=""
    while IFS='|' read -r n _ _ _ need _; do
      [[ -z "${n// }" || "$n" == \#* ]] && continue
      [[ "$need" =~ ^[1-9][0-9]*$ ]] && (( free_mib >= need )) && { suggestion="$n"; break; }
    done < <(sort -t'|' -k"${NEED_MIB_COLUMN},${NEED_MIB_COLUMN}nr" "$ROOT/profiles.tsv")
    if [[ -n "$suggestion" ]]; then echo "         Try: PROFILE=$suggestion" >&2
    else echo "         Not enough memory for any profile; free some first." >&2; fi
    echo "         Continuing anyway in ${LOW_MEM_PAUSE_S}s (Ctrl-C to abort)..." >&2
    sleep "$LOW_MEM_PAUSE_S"
  fi
fi

# One model server at a time: each holds tens of gigabytes, and two on one machine means swap, which stops the
# story that is running (6 Oct 2026: an installer's smoke test beside a live run took swap 0.13 -> 35.47 GB).
# The pattern is the one every launcher has, and knows every engine we run plus the common desktop ones. This
# one also knows qwen4_fast's engine binary and ALDRISE Engine's own (q4_engine, which shows in the host's
# process list from inside its container); the older launchers do not know q4_engine yet, because a changed
# launcher has to be installed again on every machine before a run will start.
# The process list is captured before it is filtered, so the filter's own text is not in it, and this shell is
# skipped by pid so it never matches itself.
if [[ "${ALLOW_COEXIST:-0}" != "1" ]]; then
  snapshot="$(ps -axo pid=,command= 2>/dev/null || true)"
  others="$(printf '%s\n' "$snapshot" | awk -v self="$$" '$1 == self { next }
    /llama-server|mtplx\.server|mtplx +serve|mlx-serve .*--serve|mlx-serve +serve|mlx_lm\.server|gufo +serve|gufo-runtime|tensorfold +serve|serve\/server\.py --engine strata|engine\/strata|MLX-Serve\.app|qwen4_fast_iq|bin\/q4_engine|ollama +serve|LM Studio/ {
      sub(/^ +/, ""); print }')"
  if [[ -n "$others" ]]; then
    echo "${SERVER_CMD}: another model server is running:" >&2
    printf '%s\n' "$others" | cut -c1-160 | sed 's/^/           /' >&2
    echo "         Stop it first, or set ALLOW_COEXIST=1 if you are sure it is small." >&2
    exit 1
  fi
fi

# ---- argv -----------------------------------------------------------------
# Every engine setting goes on the engine container's command line, because
# that command line is what a run's record reads (`docker inspect`). The
# container named <install id>-<port> is the engine, for the same reason.
# shellcheck disable=SC2206
ENGINE_ARGS=(
  $ALDRISE_ENGINE_ARGS
  --cache-dir "${SHM_DIR}/cache"
  --max-ctx "$CTX" --max-batch "$MAX_BATCH" --prefill-chunk "$PREFILL_CHUNK"
)
# The makers' script adds these from 16 streams up.
if [[ -n "${ALDRISE_BATCH_STATE_ARGS:-}" && -n "${ALDRISE_BATCH_STATE_MIN:-}" ]] \
   && (( MAX_BATCH >= ALDRISE_BATCH_STATE_MIN )); then
  # shellcheck disable=SC2206
  ENGINE_ARGS+=($ALDRISE_BATCH_STATE_ARGS)
fi
[[ "$SNAPSHOTS" == "1" ]] && ENGINE_ARGS+=(--snap-dir "$ALDRISE_CONTAINER_SNAP_DIR")
ENGINE_ARGS+=(--ipc-sock "$SOCK")

# shellcheck disable=SC2206
HTTP_ARGS=(
  --ipc-sock "$SOCK"
  --tokenizer "${ALDRISE_TOKENIZER_DIR:-${ALDRISE_CONTAINER_WEIGHTS}/base_dense_bf16}"
  --served-model-name "$MODEL_ALIAS"
  $ALDRISE_HTTP_ARGS
  --max-batch "$MAX_BATCH" --max-ctx "$CTX"
  --host "$HOST" --port "$PORT"
)

# The makers pin both containers to the GB10's performance cores and leave an
# x86 workstation unpinned. CPUSET_PCORES=<list> names other cores; 'none' pins nothing.
CPUSET=()
if [[ -n "${ALDRISE_CPU_MATCH:-}" ]] && lscpu 2>/dev/null | grep -qi "$ALDRISE_CPU_MATCH"; then
  cores="${CPUSET_PCORES:-${ALDRISE_CPUSET:-}}"
  [[ -n "$cores" && "$cores" != "none" ]] && CPUSET=(--cpuset-cpus="$cores")
fi

# shellcheck disable=SC2206
COMMON=(
  --rm
  -u "$(id -u):$(id -g)" -e HOME=/tmp
  ${CPUSET[@]+"${CPUSET[@]}"}
  --ipc=host --network=host
  -v "${MODEL}:${ALDRISE_CONTAINER_WEIGHTS}:ro"
  -v "${ALDRISE_SHM_BASE}:${ALDRISE_SHM_BASE}"
  ${ALDRISE_DOCKER_EXTRA:-}
)
# The base checkpoint, when the combination has one (V8 and later).
[[ -n "${ALDRISE_BASE_WEIGHTS_REL:-}" ]] && COMMON+=(-v "${BASE_MODEL}:${ALDRISE_BASE_MOUNT}:ro")
ENGINE_DOCKER=(
  run --name "$ENGINE_NAME" "${COMMON[@]}"
  --gpus "${GPU_DEVICE:+device=}${GPU_DEVICE:-all}" --ulimit memlock=-1
)
[[ "$SNAPSHOTS" == "1" ]] && ENGINE_DOCKER+=(-v "${SNAP_DIR}:${ALDRISE_CONTAINER_SNAP_DIR}")
ENGINE_DOCKER+=(--entrypoint "$ALDRISE_ENGINE_BIN" "$ALDRISE_IMAGE")

HTTP_DOCKER=(
  run --name "$HTTP_NAME" "${COMMON[@]}"
  # The tokenizer is read from the mounted weights; nothing is fetched.
  -e HF_HUB_OFFLINE=1 -e TRANSFORMERS_OFFLINE=1
)
# V8's server preloads a vision model on the GPU (ALDRISE_HTTP_GPU=1), with
# the environment its makers' script gives it (ALDRISE_HTTP_ENV).
[[ "${ALDRISE_HTTP_GPU:-0}" == "1" ]] && HTTP_DOCKER+=(--gpus "${GPU_DEVICE:+device=}${GPU_DEVICE:-all}")
for kv in ${ALDRISE_HTTP_ENV:-}; do HTTP_DOCKER+=(-e "$kv"); done
if (( ${#SHIM_ARGS[@]} )); then
  HTTP_DOCKER+=(-v "${SHIM}:${ALDRISE_CONTAINER_SHIM}:ro" --entrypoint python3 "$ALDRISE_IMAGE"
    "$ALDRISE_CONTAINER_SHIM" "${SHIM_ARGS[@]}" "$ALDRISE_SERVER_PY")
else
  HTTP_DOCKER+=(--entrypoint python3 "$ALDRISE_IMAGE" "$ALDRISE_SERVER_PY")
fi

EFFORT_SHOWN="${DEFAULT_EFFORT:-none}"
[[ -n "$DEFAULT_EFFORT" ]] || EFFORT_SHOWN="none, so the tokenizer's own applies"
echo "${SERVER_CMD}: weights from ${MODEL}" >&2
echo "${SERVER_CMD}: PROFILE=${PROFILE} (${D_BASIS}) ctx=${CTX} max_batch=${MAX_BATCH} prefill_chunk=${PREFILL_CHUNK} default_effort=${EFFORT_SHOWN} trim_cut_thinking=${TRIM_CUT_THINKING} cut_thinking_note=${CUT_THINKING_NOTE} snapshots=${SNAPSHOTS} cpus=${CPUSET[*]:-unpinned} -> http://${HOST}:${PORT}/v1" >&2

# ---- state: nothing from an earlier start ----------------------------------
# The socket and the engine's weight-derived cache (memory), and the prefix
# snapshots (disk). Both folders are this install's and this port's alone.
snapshot_report() {
  [[ -d "$SNAP_DIR" ]] || return 0
  local n kb
  n="$(find "$SNAP_DIR" -type f 2>/dev/null | wc -l | tr -d ' ')"
  kb="$(du -sk "$SNAP_DIR" 2>/dev/null | cut -f1)"
  echo "${SERVER_CMD}: prefix snapshots on disk $1: ${n} files, $(( ${kb:-0} / KB_PER_MIB )) MiB in ${SNAP_DIR}" >&2
}
clear_state() {
  rm -rf "$SHM_DIR"
  [[ -d "$SNAP_DIR" ]] && rm -rf "$SNAP_DIR"
  return 0
}
snapshot_report "left by an earlier start (removed now)"
clear_state
mkdir -p "${SHM_DIR}/cache"
# Files the engine expects in its cache folder at start (V8: its makers' script
# copies q4_lt_algos_sm121.bin there from the sidecars).
for f in ${ALDRISE_CACHE_SEED_FILES:-}; do cp "${MODEL}/${f}" "${SHM_DIR}/cache/"; done

# Page cache. A GB10's page cache and the GPU's memory are one pool, and the
# kernel does not hand cached file pages back to a new CUDA context in time:
# V8's first start failed with the HTTP server out of memory while 52 to 70 GiB
# were cached weight files (one DGX Spark, 2026-12-14). With
# ALDRISE_EVICT_WEIGHTS_AT_START=1 the weight files' own cached pages are
# dropped (posix_fadvise DONTNEED; no root) every EVICT_EVERY_S during the start
# and once when the server answers. The engine has its own copy by then.
EVICT_EVERY_S=2
evict_weights() {
  python3 - "$MODEL" ${BASE_MODEL:+"$BASE_MODEL"} <<'EOP' 2>/dev/null || true
import os, sys
for top in sys.argv[1:]:
    for d, _, files in os.walk(top):
        for f in files:
            try:
                fd = os.open(os.path.join(d, f), os.O_RDONLY)
                os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
                os.close(fd)
            except OSError:
                pass
EOP
}
evicter_pid=""
if [[ "${ALDRISE_EVICT_WEIGHTS_AT_START:-0}" == "1" ]] && command -v python3 >/dev/null 2>&1; then
  ( while :; do evict_weights; sleep "$EVICT_EVERY_S"; done ) & evicter_pid=$!
fi
stop_evicter() {
  [[ -n "$evicter_pid" ]] || return 0
  kill "$evicter_pid" 2>/dev/null || true; wait "$evicter_pid" 2>/dev/null || true; evicter_pid=""
  evict_weights
}
[[ "$SNAPSHOTS" == "1" ]] && mkdir -p "$SNAP_DIR"

engine_pid=""; http_pid=""
stop_all() { # exit status
  trap - TERM INT HUP
  [[ -n "$evicter_pid" ]] && { kill "$evicter_pid" 2>/dev/null || true; }
  echo "${SERVER_CMD}: stopping containers ${HTTP_NAME}, ${ENGINE_NAME}..." >&2
  # Both removed outright and at once, as the makers' script stops them (its line 14). Neither is asked to
  # stop first: the engine handles no signal, and the HTTP server's process outlives its own shutdown, so a
  # graceful stop only waits out its timeout -- longer than a job runner gives a cancelled job before it
  # kills this launcher, which then leaves the engine running (11 Dec 2026).
  docker rm -f "$HTTP_NAME" "$ENGINE_NAME" >/dev/null 2>&1 || true
  [[ -n "$http_pid" ]] && wait "$http_pid" 2>/dev/null || true
  [[ -n "$engine_pid" ]] && wait "$engine_pid" 2>/dev/null || true
  snapshot_report "at stop (removed now)"
  clear_state
  exit "${1:-0}"
}
trap 'stop_all 0' TERM INT HUP

docker "${ENGINE_DOCKER[@]}" "${ENGINE_ARGS[@]}" "$@" &
engine_pid=$!

# The engine opens its socket when the model is loaded.
timeout_s="${ENGINE_START_TIMEOUT:-${ALDRISE_ENGINE_START_TIMEOUT_S:-$ALDRISE_ENGINE_START_TIMEOUT_FALLBACK_S}}"
is_count "$timeout_s" || { echo "${SERVER_CMD}: ENGINE_START_TIMEOUT='$timeout_s' is not a number of seconds." >&2; stop_all 1; }
waited=0
until [[ -S "$SOCK" ]]; do
  if ! kill -0 "$engine_pid" 2>/dev/null; then
    rc=0; wait "$engine_pid" || rc=$?
    echo "${SERVER_CMD}: the engine exited while loading (status ${rc})." >&2
    [[ -n "$evicter_pid" ]] && { kill "$evicter_pid" 2>/dev/null || true; }
    engine_pid=""; clear_state
    (( rc != 0 )) || rc=1
    exit "$rc"
  fi
  if (( waited >= timeout_s )); then
    echo "${SERVER_CMD}: the engine's socket did not appear within ${timeout_s}s." >&2
    stop_all 1
  fi
  sleep "$WATCH_POLL_S"; waited=$(( waited + WATCH_POLL_S ))
done
echo "${SERVER_CMD}: engine ready after ${waited}s; starting the HTTP server" >&2

docker "${HTTP_DOCKER[@]}" "${HTTP_ARGS[@]}" &
http_pid=$!

# With the evicter on, keep it going until the server answers (its vision model
# is the last thing to load), then stop it.
if [[ -n "$evicter_pid" ]]; then
  waited=0
  until curl -sf --max-time "$PROBE_TIMEOUT_S" "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; do
    kill -0 "$http_pid" 2>/dev/null && kill -0 "$engine_pid" 2>/dev/null || break
    (( waited >= timeout_s )) && break
    sleep "$WATCH_POLL_S"; waited=$(( waited + WATCH_POLL_S ))
  done
  stop_evicter
  echo "${SERVER_CMD}: weight files' cached pages released" >&2
fi

# Either container ending ends the server: an HTTP server without its engine
# answers /health and nothing else.
while kill -0 "$engine_pid" 2>/dev/null && kill -0 "$http_pid" 2>/dev/null; do
  sleep "$WATCH_POLL_S"
done
if kill -0 "$http_pid" 2>/dev/null; then echo "${SERVER_CMD}: the engine container ended." >&2
else echo "${SERVER_CMD}: the HTTP container ended." >&2; fi
stop_all 1
