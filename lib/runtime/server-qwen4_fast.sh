#!/usr/bin/env bash
# local-ai-qwen4_fast-server -- qwen4_fast-in-a-container launcher for
# awesome-local-ai.
#
# One launcher serves every qwen4_fast combination. Everything that varies --
# the image, the weights, the profiles -- is read at run time
# from the install manifest written by the installer:
#
#   $ROOT/install.env    key=value manifest (Q4F_* fields from lib/qwen4_fast.sh)
#   $ROOT/profiles.tsv   name|ctx|kv|mode|need_mib|basis|summary
#   $ROOT/help.txt       combination-specific prose for --help
#
# No machine-specific paths: the install root and the weight cache resolve
# from $HOME at run time.
#
# The container is run in the background and this script waits on it, so a
# SIGTERM from the session manager or systemd becomes a `docker stop` -- not an
# orphaned container still holding 22 GB of VRAM after its launcher died.
#
# The container shares the host's network and the engine's own server binds
# HOST:PORT itself, so the default (127.0.0.1) is reachable from this machine
# only and needs no key. The engine wants a bearer key when it listens anywhere
# else, so HOST off loopback is refused without Q4F_API_KEY.

set -euo pipefail

# What this engine accepts. The same lists are in lib/qwen4_fast.sh (this file
# is installed alone and cannot source it); tests/qwen4_fast-test.sh holds them equal.
Q4F_BUILDS="release src cache cachealign"
Q4F_KV_MODES="int8 int4 fp8 bf16"
Q4F_MODES="hybrid nospec"
Q4F_BUILD_FALLBACK="release"
# Where the weights are mounted in the container, by kind (lib/runtime/qwen4_fast/entrypoint.sh): a GGUF's two
# parts are named to the entrypoint by path; the project's own pack is found at the entrypoint's default.
Q4F_CONTAINER_GGUF_DIR="/models"
Q4F_CONTAINER_TABLE_DIR="/table"
Q4F_CONTAINER_PACK_DIR="/weights"
Q4F_CONTAINER_STATE_DIR="/state"
# The server's word for "no thinking" on --reasoning-effort.
Q4F_EFFORT_OFF="off"
PROBE_TIMEOUT_S=2
LOW_VRAM_PAUSE_S=5
STOP_TIMEOUT_DEFAULT_S=20
# profiles.tsv column of need_mib, for sorting the profiles by what they need.
NEED_MIB_COLUMN=5

: "${HOME:=$(getent passwd "$(id -u)" 2>/dev/null | cut -d: -f6)}"
if [[ -z "${HOME:-}" ]]; then
  echo "local-ai-qwen4_fast-server: cannot determine HOME; set HOME or LOCAL_AI_ROOT." >&2
  exit 1
fi

if [[ -z "${LOCAL_AI_INSTALL_REL:-}" ]]; then
  echo "local-ai-qwen4_fast-server: LOCAL_AI_INSTALL_REL is not set." >&2
  echo "Run the per-combination command (e.g. qwen4-35b-a3b-q4f-server) instead of this file." >&2
  exit 1
fi

ROOT="${LOCAL_AI_ROOT:-$HOME/$LOCAL_AI_INSTALL_REL}"
[[ -f "$ROOT/install.env" ]] || {
  echo "local-ai-qwen4_fast-server: no install manifest at $ROOT/install.env" >&2
  echo "Re-run the install-*.sh script for this combination." >&2
  exit 1; }

# shellcheck disable=SC1091
. "$ROOT/install.env"

if [[ -n "${ROOT_ENV_VAR:-}" && -n "${!ROOT_ENV_VAR:-}" ]]; then
  ROOT="${!ROOT_ENV_VAR}"
fi

# The weights are looked for where the installer looked, in the same order: the machine's models folder, then
# this backend's cache. Both resolve from $HOME unless overridden, so the manifest holds only relative names.
# MODEL=<dir> names the folder outright.
weights_in() { # dir -> 0 when every listed file is in it
  local f
  for f in $Q4F_WEIGHT_FILES; do [[ -s "$1/$f" ]] || return 1; done
}
MODELS_DIR="${Q4F_MODELS_DIR:-$HOME/$Q4F_MODELS_DIR_REL}"
MODEL_CACHE="${Q4F_MODEL_CACHE:-$HOME/$Q4F_MODEL_CACHE_REL}"
if [[ -z "${MODEL:-}" ]]; then
  for base in "$MODELS_DIR" "$MODEL_CACHE"; do
    if weights_in "$base/$Q4F_WEIGHTS_REL"; then MODEL="$base/$Q4F_WEIGHTS_REL"; break; fi
  done
fi
# A token table pinned apart from the weights (a model whose GGUF is one file) is looked for the same way.
# MODEL_TABLE=<dir> names its folder outright.
if [[ -n "${Q4F_TABLE_REL:-}" && -z "${MODEL_TABLE:-}" ]]; then
  for base in "$MODELS_DIR" "$MODEL_CACHE"; do
    if [[ -s "$base/$Q4F_TABLE_REL/$Q4F_TABLE_FILE_REL" ]]; then MODEL_TABLE="$base/$Q4F_TABLE_REL"; break; fi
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
  ${SERVER_CMD} [--help] [extra tools/serve.py args...]
  PROFILE=<name> ${SERVER_CMD}
  Q4F_BUILD=<${Q4F_BUILDS// /|}> ${SERVER_CMD}

  Unrecognised arguments are appended to the server's argv inside the
  container, after everything the profile set (argparse: the last occurrence
  wins).

PROFILES                                          (default: ${DEFAULT_PROFILE})
HDR
  awk -F'|' '!/^[[:space:]]*(#|$)/ {
    printf "  %-9s %8s ctx  kv %-5s %-7s %6s MiB  %-20s %s\n", $1, $2, $3, $4, $5, $6, $7
  }' "$ROOT/profiles.tsv"
  echo
  [[ -f "$ROOT/help.txt" ]] && cat "$ROOT/help.txt"
}

case "${1:-}" in
  -h|--help|help) show_help; exit 0 ;;
esac

one_of() { [[ " $2 " == *" $1 "* ]]; }

command -v docker >/dev/null 2>&1 || {
  echo "${SERVER_CMD}: docker is not on PATH. Re-run the combination's installer." >&2
  exit 1; }

if [[ -z "${MODEL:-}" ]] || ! weights_in "$MODEL"; then
  echo "${SERVER_CMD}: weights not found (${Q4F_WEIGHT_FILES// /, }). Looked in" >&2
  if [[ -n "${MODEL:-}" ]]; then echo "  $MODEL" >&2
  else echo "  $MODELS_DIR/$Q4F_WEIGHTS_REL" >&2; echo "  $MODEL_CACHE/$Q4F_WEIGHTS_REL" >&2; fi
  echo "Set Q4F_MODELS_DIR or Q4F_MODEL_CACHE if they live elsewhere, or MODEL for a specific" >&2
  echo "directory, or re-run the install script to (re)download." >&2
  exit 1
fi

if [[ -n "${Q4F_TABLE_REL:-}" ]] && [[ -z "${MODEL_TABLE:-}" || ! -s "${MODEL_TABLE:-}/$Q4F_TABLE_FILE_REL" ]]; then
  echo "${SERVER_CMD}: the per-layer token table was not found ($Q4F_TABLE_FILE_REL). Looked in" >&2
  if [[ -n "${MODEL_TABLE:-}" ]]; then echo "  $MODEL_TABLE" >&2
  else echo "  $MODELS_DIR/$Q4F_TABLE_REL" >&2; echo "  $MODEL_CACHE/$Q4F_TABLE_REL" >&2; fi
  echo "Set Q4F_MODELS_DIR or Q4F_MODEL_CACHE if it lives elsewhere, or MODEL_TABLE for a specific" >&2
  echo "directory, or re-run the install script to (re)download." >&2
  exit 1
fi

PROFILE="${PROFILE:-$DEFAULT_PROFILE}"
row="$(profile_row "$PROFILE")" || {
  echo "unknown PROFILE '$PROFILE' ($(profile_names))" >&2
  echo "run '${SERVER_CMD} --help' for the profile table" >&2
  exit 1; }
IFS='|' read -r _ D_CTX D_KV D_MODE D_NEED D_BASIS _ <<< "$row"

# ---- settings, validated before anything slow ------------------------------
BUILD="${Q4F_BUILD:-${Q4F_BUILD_DEFAULT:-$Q4F_BUILD_FALLBACK}}"
one_of "$BUILD" "$Q4F_BUILDS" || {
  echo "${SERVER_CMD}: Q4F_BUILD='$BUILD' is not one of this image's engine builds (${Q4F_BUILDS})." >&2
  exit 1; }

USER_TUNED="${CTX:-}${KV:-}"
CTX="${CTX:-$D_CTX}"
KV="${KV:-$D_KV}"
MODE="${MODE:-$D_MODE}"
[[ "$CTX" =~ ^[0-9]+$ ]] || { echo "${SERVER_CMD}: CTX='$CTX' is not a number of tokens." >&2; exit 1; }
one_of "$KV" "$Q4F_KV_MODES" || {
  echo "${SERVER_CMD}: KV='$KV' is not a context-store precision this engine has (${Q4F_KV_MODES})." >&2; exit 1; }
one_of "$MODE" "$Q4F_MODES" || {
  echo "${SERVER_CMD}: MODE='$MODE' is not supported here (${Q4F_MODES})." >&2; exit 1; }

# Thinking is the server's --reasoning-effort: a level, or off. THINKING=0
# turns it off; otherwise REASONING_EFFORT names the level, and 'default'
# passes no flag and leaves the server's own default. A request that carries
# chat_template_kwargs.enable_thinking still decides for itself.
THINKING="${THINKING:-1}"
REASONING_EFFORT="${REASONING_EFFORT:-${REASONING_EFFORT_DEFAULT:-default}}"
# A combination that exists to be run at one effort (Q4F_FIXED_EFFORT in its manifest) is run at it by every
# caller. A benchmark harness passes its own default (low) to every launcher; without this the combination would
# quietly be the one beside it. THINKING=0 still turns thinking off.
if [[ -n "${Q4F_FIXED_EFFORT:-}" && "$REASONING_EFFORT" != "$Q4F_FIXED_EFFORT" ]]; then
  echo "${SERVER_CMD}: this combination is served at reasoning effort '${Q4F_FIXED_EFFORT}' only;" \
       "REASONING_EFFORT='${REASONING_EFFORT}' is ignored." >&2
  REASONING_EFFORT="$Q4F_FIXED_EFFORT"
fi
if [[ "$THINKING" != "0" && "$REASONING_EFFORT" != "default" ]] \
   && ! one_of "$REASONING_EFFORT" "${REASONING_EFFORTS:-default}"; then
  echo "${SERVER_CMD}: REASONING_EFFORT='$REASONING_EFFORT' is not a level this server takes." >&2
  echo "         Supported: ${REASONING_EFFORTS:-default} ('default' = the server's own; THINKING=0 for none)." >&2
  exit 1
fi

# A thinking budget is the server's --thinking-budget: when a reply has thought
# for that many tokens without finishing, the server ends the thinking block
# and the model goes on to its answer or tool call in the same reply.
# THINKING_BUDGET names it for one run, else the combination's
# REASONING_BUDGET_DEFAULT; neither set passes no flag, and the server then
# closes nothing (its default, 0). It needs the image built with
# thinking-budget.patch: an older image's server refuses the flag at start.
THINKING_BUDGET="${THINKING_BUDGET:-${REASONING_BUDGET_DEFAULT:-}}"
if [[ -n "$THINKING_BUDGET" && ! "$THINKING_BUDGET" =~ ^[0-9]+$ ]]; then
  echo "${SERVER_CMD}: THINKING_BUDGET='$THINKING_BUDGET' is not a number of tokens (0 or more; 0 = no budget)." >&2
  exit 1
fi

PORT="${PORT:-${DEFAULT_PORT:-8080}}"
HOST="${HOST:-127.0.0.1}"
GPU_DEVICE="${GPU_DEVICE:-0}"
MODEL_ALIAS="${MODEL_ALIAS:-$MODEL_ALIAS_DEFAULT}"
CONTAINER_NAME="${INSTALL_ID}-${PORT}"

case "$HOST" in
  127.*|localhost|::1) ;;
  *) if [[ -z "${Q4F_API_KEY:-}" ]]; then
       echo "${SERVER_CMD}: HOST=${HOST} is not loopback, and the engine wants a bearer key there." >&2
       echo "         Set Q4F_API_KEY=<key> as well, or leave HOST at 127.0.0.1." >&2
       exit 1
     fi ;;
esac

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

# A container of this name left behind by a launcher that was SIGKILLed: if it
# is still running it holds the GPU, so say so; if it exited, clear it.
if state="$(docker inspect --format '{{.State.Status}}' "$CONTAINER_NAME" 2>/dev/null)"; then
  if [[ "$state" == "running" ]]; then
    echo "${SERVER_CMD}: container '${CONTAINER_NAME}' is already running (still loading, or orphaned)." >&2
    echo "         Stop it with:  docker stop ${CONTAINER_NAME}" >&2
    exit 1
  fi
  docker rm "$CONTAINER_NAME" >/dev/null 2>&1 || true
fi

# ---- pre-flight: GPU ------------------------------------------------------
if command -v nvidia-smi >/dev/null 2>&1; then
  cc="$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader -i "$GPU_DEVICE" 2>/dev/null | head -1 | tr -d '. ')"
  if [[ -n "$cc" && -n "${ACCEL_ARCHS_VERIFIED:-}" && " ${ACCEL_ARCHS_VERIFIED} " != *" $cc "* ]]; then
    echo "WARNING: GPU ${GPU_DEVICE} is sm_${cc}; this combination has only been run on sm_${ACCEL_ARCHS_VERIFIED// /, sm_}." >&2
    echo "         Untested architecture -- see the combination's help before trusting results." >&2
  fi

  # The engine allocates its context store for the whole window when it starts,
  # so a desktop or another process on the card makes the load fail. Check
  # first, name the fix.
  if [[ -z "$USER_TUNED" ]]; then
    free_mib="$(nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits -i "$GPU_DEVICE" 2>/dev/null | head -1)"
    if [[ "$free_mib" =~ ^[0-9]+$ ]] && (( free_mib < D_NEED )); then
      echo "WARNING: profile '$PROFILE' needs ~${D_NEED} MiB free on GPU ${GPU_DEVICE}; ${free_mib} MiB is free." >&2
      nvidia-smi --query-compute-apps=pid,used_memory,process_name \
                 --format=csv,noheader -i "$GPU_DEVICE" 2>/dev/null | sed 's/^/           /' >&2 || true
      suggestion=""
      while IFS='|' read -r n c k m need rest; do
        [[ -z "${n// }" || "$n" == \#* ]] && continue
        (( free_mib >= need )) && { suggestion="$n"; break; }
      done < <(sort -t'|' -k"${NEED_MIB_COLUMN},${NEED_MIB_COLUMN}nr" "$ROOT/profiles.tsv")
      if [[ -n "$suggestion" ]]; then
        echo "         Try: PROFILE=$suggestion" >&2
      else
        echo "         Not enough memory for any profile; free the device first." >&2
      fi
      echo "         Continuing anyway in ${LOW_VRAM_PAUSE_S}s (Ctrl-C to abort)..." >&2
      sleep "$LOW_VRAM_PAUSE_S"
    fi
  fi
fi

# ---- argv -----------------------------------------------------------------
# Every setting goes on the entrypoint's command line, build included, because
# that command line is what a run's record reads (`docker inspect`): the
# settings a run was served with are then in its record, not only here.
ARGS=(
  --build "$BUILD"
  --host "$HOST"
  --port "$PORT"
  --track "$Q4F_TRACK"
  --max-seq "$CTX"
  --kv "$KV"
  --mode "$MODE"
)
if [[ "$THINKING" == "0" ]]; then
  ARGS+=(--reasoning-effort "$Q4F_EFFORT_OFF")
elif [[ "$REASONING_EFFORT" != "default" ]]; then
  ARGS+=(--reasoning-effort "$REASONING_EFFORT")
fi
[[ -n "$THINKING_BUDGET" ]] && ARGS+=(--thinking-budget "$THINKING_BUDGET")

DOCKER=(
  run --rm --name "$CONTAINER_NAME"
  --gpus "device=${GPU_DEVICE}"
  # The engine's server binds HOST:PORT itself (see the header).
  --network host
  # The engine pins its per-layer token table (about 10.7 GiB) in system memory.
  --ulimit memlock=-1:-1
  -e "BUILD=${BUILD}"
)
if [[ "$Q4F_WEIGHTS_KIND" == "gguf" ]]; then
  # Part 1 is repacked by the engine's own tool when the container starts; part 2, the per-layer token table, is
  # used as it is. Part 2 is the weights' second file, unless the combination pins the table apart from them.
  read -r GGUF_PART1 GGUF_PART2 _ <<< "$Q4F_WEIGHT_FILES"
  DOCKER+=(
    -v "${MODEL}:${Q4F_CONTAINER_GGUF_DIR}:ro"
    -e "GGUF_PART1=${Q4F_CONTAINER_GGUF_DIR}/${GGUF_PART1}"
  )
  if [[ -n "${Q4F_TABLE_REL:-}" ]]; then
    DOCKER+=(
      -v "${MODEL_TABLE}:${Q4F_CONTAINER_TABLE_DIR}:ro"
      -e "GGUF_PART2=${Q4F_CONTAINER_TABLE_DIR}/${Q4F_TABLE_FILE_REL}"
    )
  else
    DOCKER+=(-e "GGUF_PART2=${Q4F_CONTAINER_GGUF_DIR}/${GGUF_PART2}")
  fi
  # The repacked model (about 21 GB) is written inside the container and goes with it, so every start repacks.
  # Q4F_STATE_DIR=<a folder on this machine> keeps it between starts instead, in a folder of its own per
  # repository and revision, so one model's repacked file is never loaded for another. The container writes it
  # as root.
  if [[ -n "${Q4F_STATE_DIR:-}" ]]; then
    STATE="${Q4F_STATE_DIR}/${Q4F_WEIGHTS_REL//\//--}"
    mkdir -p "$STATE"
    DOCKER+=(-v "${STATE}:${Q4F_CONTAINER_STATE_DIR}")
  fi
else
  DOCKER+=(-v "${MODEL}:${Q4F_CONTAINER_PACK_DIR}:ro")
fi
# The key is handed over by name, so it is never on a command line.
if [[ -n "${Q4F_API_KEY:-}" ]]; then
  export API_KEY="$Q4F_API_KEY"
  DOCKER+=(-e API_KEY)
fi

echo "${SERVER_CMD}: weights ${Q4F_WEIGHTS_KIND} from ${MODEL}" >&2
echo "${SERVER_CMD}: PROFILE=${PROFILE} (${D_BASIS}) build=${BUILD} ctx=${CTX} kv=${KV} mode=${MODE} effort=$([[ "$THINKING" == "0" ]] && echo "$Q4F_EFFORT_OFF" || echo "$REASONING_EFFORT") thinking_budget=${THINKING_BUDGET:-none} gpu=${GPU_DEVICE} -> http://${HOST}:${PORT}/v1" >&2

stop_container() {
  trap - TERM INT HUP
  echo "${SERVER_CMD}: stopping container ${CONTAINER_NAME}..." >&2
  docker stop -t "${STOP_TIMEOUT:-$STOP_TIMEOUT_DEFAULT_S}" "$CONTAINER_NAME" >/dev/null 2>&1 || true
  wait "$child" 2>/dev/null || true
  exit 0
}

# One model server at a time: each holds tens of gigabytes, and two on one machine means swap, which stops the
# story that is running (6 Oct 2026: an installer's smoke test beside a live run took swap 0.13 -> 35.47 GB).
# The pattern is the one every launcher has, and knows every engine we run plus the common desktop ones: a
# launcher that only recognised its own kind let the others past. This one also knows qwen4_fast's own engine
# binary (qwen4_fast_iq, which shows in the host's process list from inside its container); the other launchers
# do not yet, because a changed launcher has to be installed again on every machine before a run will start.
# The process list is captured before it is filtered, so the filter's own text is not in it, and this shell is
# skipped by pid so it never matches itself.
if [[ "${ALLOW_COEXIST:-0}" != "1" ]]; then
  snapshot="$(ps -axo pid=,command= 2>/dev/null || true)"
  others="$(printf '%s\n' "$snapshot" | awk -v self="$$" '$1 == self { next }
    /llama-server|mtplx\.server|mtplx +serve|mlx-serve .*--serve|mlx-serve +serve|mlx_lm\.server|gufo +serve|gufo-runtime|tensorfold +serve|serve\/server\.py --engine strata|engine\/strata|MLX-Serve\.app|qwen4_fast_iq|ollama +serve|LM Studio/ {
      sub(/^ +/, ""); print }')"
  if [[ -n "$others" ]]; then
    echo "${SERVER_CMD}: another model server is running:" >&2
    printf '%s\n' "$others" | cut -c1-160 | sed 's/^/           /' >&2
    echo "         Stop it first, or set ALLOW_COEXIST=1 if you are sure it is small." >&2
    exit 1
  fi
fi

docker "${DOCKER[@]}" "$Q4F_IMAGE" "${ARGS[@]}" "$@" &
child=$!
trap stop_container TERM INT HUP
rc=0
wait "$child" || rc=$?
exit "$rc"
