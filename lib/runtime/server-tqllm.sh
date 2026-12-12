#!/usr/bin/env bash
# local-ai-tqllm-server -- tqLLM-in-a-container launcher for awesome-local-ai.
#
# One launcher serves every tqllm combination. Everything that varies -- the
# image, the weights, the profiles -- is read at run time from the install
# manifest written by the installer:
#
#   $ROOT/install.env    key=value manifest (TQLLM_* fields from lib/tqllm.sh)
#   $ROOT/profiles.tsv   name|ctx|kv|drafter|need_mib|basis|summary
#   $ROOT/help.txt       combination-specific prose for --help
#
# No machine-specific paths: the install root and the weights resolve from
# $HOME at run time.
#
# HOW THE ENGINE IS STARTED. The image is its makers' own, and so is the way
# in: their entry script reads the common settings from the container's
# environment (MODEL_FILE, CONTEXT, PARALLEL, MAX_TOKENS, REASONING, KV_FORMAT,
# TOKENIZER_FILE) and appends what follows the image name to the server's
# command line. Inside the container the server listens on every address, port
# 8086, and that is not changed: Docker publishes it on HOST:PORT of this
# machine, 127.0.0.1 by default, as the makers' own `docker run` line does.
#
# WHAT IS PROVEN AND WHAT IS NOT. Every setting below marked [RUN] was used in
# this form on an RTX 3090 and a GB10 on 2026-12-11 and 12 and the server came
# up and answered correctly. Every setting marked [DOC] is in the engine's
# documentation at v3.1.0 (docs/reference/options.md, docker/entrypoint.sh)
# and has NOT been started by this repository: the first start through this
# launcher is its test.
#
# The container is run in the background and this script waits on it, so a
# SIGTERM from the session manager or a benchmark's job runner removes the
# container -- not an orphan still holding 22 GB of a card after its launcher
# died.

set -euo pipefail

# What this engine accepts. The same lists are in lib/tqllm.sh (this file is
# installed alone and cannot source it); tests/tqllm-test.sh holds them equal.
TQLLM_KV_FORMATS="auto bf16 q8 q8/q4"
TQLLM_DRAFTERS="mtp off"
# The memory format the engine chooses for itself when none is named.
TQLLM_KV_AUTO="auto"
TQLLM_DRAFTER_OFF="off"
# The range the engine documents for --draft-max.
TQLLM_DRAFT_MAX_MIN=1
TQLLM_DRAFT_MAX_MAX=15
# Inside the container: the port the image's entry script binds, where the
# weights are mounted, and where the files this launcher hands over are put.
TQLLM_CONTAINER_PORT=8086
TQLLM_CONTAINER_MODELS="/models"
TQLLM_CONTAINER_RUN="/run/tqllm"
TQLLM_CONTAINER_KEY="${TQLLM_CONTAINER_RUN}/api.key"
TQLLM_CONTAINER_MANIFEST="${TQLLM_CONTAINER_RUN}/model.tqfn"
# The engine keeps nothing on disk for a GGUF; CUDA writes its own cache under
# HOME. /tmp is in the image, is writable, and goes with the container.
TQLLM_CONTAINER_HOME="/tmp"
# The entry script's words for thinking on and off (its REASONING).
TQLLM_REASONING_ON="on"
TQLLM_REASONING_OFF="off"
# One request at a time unless a run asks for more; CONTEXT is then divided.
TQLLM_PARALLEL_DEFAULT=1
PROBE_TIMEOUT_S=2
LOW_MEM_PAUSE_S=5
KB_PER_MIB=1024
KEY_FILE_MODE=600
# profiles.tsv column of need_mib, for sorting the profiles by what they need.
NEED_MIB_COLUMN=5

: "${HOME:=$(getent passwd "$(id -u)" 2>/dev/null | cut -d: -f6)}"
if [[ -z "${HOME:-}" ]]; then
  echo "local-ai-tqllm-server: cannot determine HOME; set HOME or LOCAL_AI_ROOT." >&2
  exit 1
fi

if [[ -z "${LOCAL_AI_INSTALL_REL:-}" ]]; then
  echo "local-ai-tqllm-server: LOCAL_AI_INSTALL_REL is not set." >&2
  echo "Run the per-combination command (e.g. qwen4-35b-a3b-tqllm-server) instead of this file." >&2
  exit 1
fi

ROOT="${LOCAL_AI_ROOT:-$HOME/$LOCAL_AI_INSTALL_REL}"
[[ -f "$ROOT/install.env" ]] || {
  echo "local-ai-tqllm-server: no install manifest at $ROOT/install.env" >&2
  echo "Re-run the install-*.sh script for this combination." >&2
  exit 1; }

# shellcheck disable=SC1091
. "$ROOT/install.env"

if [[ -n "${ROOT_ENV_VAR:-}" && -n "${!ROOT_ENV_VAR:-}" ]]; then
  ROOT="${!ROOT_ENV_VAR}"
fi

# The weights are looked for where the installer looked, in the same order: the
# machine's models folder, then this backend's cache. MODEL=<dir> names the
# folder outright.
weights_in() { # dir -> 0 when every listed file is in it
  local f
  for f in $TQLLM_WEIGHT_FILES; do [[ -s "$1/$f" ]] || return 1; done
}
MODELS_DIR="${TQLLM_MODELS_DIR:-$HOME/$TQLLM_MODELS_DIR_REL}"
MODEL_CACHE="${TQLLM_MODEL_CACHE:-$HOME/$TQLLM_MODEL_CACHE_REL}"
if [[ -z "${MODEL:-}" ]]; then
  for base in "$MODELS_DIR" "$MODEL_CACHE"; do
    if weights_in "$base/$TQLLM_WEIGHTS_REL"; then MODEL="$base/$TQLLM_WEIGHTS_REL"; break; fi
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
  ${SERVER_CMD} [--help] [extra tqserve options...]
  PROFILE=<name> ${SERVER_CMD}

  Unrecognised arguments are appended to the server's command line inside
  the container, after everything this launcher set.

PROFILES                                          (default: ${DEFAULT_PROFILE})
HDR
  awk -F'|' '!/^[[:space:]]*(#|$)/ {
    printf "  %-9s %8s ctx  kv %-5s drafter %-3s %6s MiB  %-26s %s\n", $1, $2, $3, $4, $5, $6, $7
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
  echo "${SERVER_CMD}: weights not found (${TQLLM_WEIGHT_FILES// /, }). Looked in" >&2
  if [[ -n "${MODEL:-}" ]]; then echo "  $MODEL" >&2
  else echo "  $MODELS_DIR/$TQLLM_WEIGHTS_REL" >&2; echo "  $MODEL_CACHE/$TQLLM_WEIGHTS_REL" >&2; fi
  echo "Set TQLLM_MODELS_DIR or TQLLM_MODEL_CACHE if they live elsewhere, or MODEL for a specific" >&2
  echo "directory, or re-run the install script to (re)download." >&2
  exit 1
fi

PROFILE="${PROFILE:-$DEFAULT_PROFILE}"
row="$(profile_row "$PROFILE")" || {
  echo "unknown PROFILE '$PROFILE' ($(profile_names))" >&2
  echo "run '${SERVER_CMD} --help' for the profile table" >&2
  exit 1; }
IFS='|' read -r _ D_CTX D_KV D_DRAFTER D_NEED D_BASIS _ <<< "$row"

# ---- settings, validated before anything slow ------------------------------
USER_TUNED="${CTX:-}${KV:-}${PARALLEL:-}"
CTX="${CTX:-$D_CTX}"
KV="${KV:-$D_KV}"
DRAFTER="${DRAFTER:-$D_DRAFTER}"
PARALLEL="${PARALLEL:-$TQLLM_PARALLEL_DEFAULT}"
MAX_TOKENS="${MAX_TOKENS:-${OUTPUT_LIMIT:-}}"
is_count "$CTX" || { echo "${SERVER_CMD}: CTX='$CTX' is not a number of tokens." >&2; exit 1; }
is_count "$PARALLEL" || { echo "${SERVER_CMD}: PARALLEL='$PARALLEL' is not a number of requests." >&2; exit 1; }
is_count "$MAX_TOKENS" || {
  echo "${SERVER_CMD}: MAX_TOKENS='$MAX_TOKENS' is not a number of tokens (the image's own default would cut replies at 1024)." >&2
  exit 1; }
one_of "$KV" "$TQLLM_KV_FORMATS" || {
  echo "${SERVER_CMD}: KV='$KV' is not a conversation-memory format this launcher passes (${TQLLM_KV_FORMATS})." >&2; exit 1; }
one_of "$DRAFTER" "$TQLLM_DRAFTERS" || {
  echo "${SERVER_CMD}: DRAFTER='$DRAFTER' is not supported here (${TQLLM_DRAFTERS})." >&2; exit 1; }

# Drafts a step, fixed (--draft-max). Empty leaves the engine's own choice
# (adaptive). It means nothing with the drafter off, and is then refused.
DRAFT_MAX="${DRAFT_MAX:-${TQLLM_DRAFT_MAX_DEFAULT:-}}"
if [[ -n "$DRAFT_MAX" ]]; then
  if ! is_count "$DRAFT_MAX" || (( DRAFT_MAX < TQLLM_DRAFT_MAX_MIN || DRAFT_MAX > TQLLM_DRAFT_MAX_MAX )); then
    echo "${SERVER_CMD}: DRAFT_MAX='$DRAFT_MAX' is not a number of drafts from ${TQLLM_DRAFT_MAX_MIN} to ${TQLLM_DRAFT_MAX_MAX}." >&2
    exit 1
  fi
  if [[ "$DRAFTER" == "$TQLLM_DRAFTER_OFF" ]]; then
    echo "${SERVER_CMD}: DRAFT_MAX=${DRAFT_MAX} with the drafter off: choose one." >&2
    exit 1
  fi
fi

# Thinking. The server's own default is off, and so is the image's. THINKING=0
# keeps it off. Otherwise the server is started with thinking on [DOC:
# REASONING=on], and REASONING_EFFORT names the level it is started at [DOC:
# --reasoning-effort]; 'default' passes no level and leaves the engine's own.
# A request that names a thinking setting of its own still decides for itself
# [RUN: chat_template_kwargs.enable_thinking true and false].
THINKING="${THINKING:-1}"
REASONING_EFFORT="${REASONING_EFFORT:-${REASONING_EFFORT_DEFAULT:-default}}"
if [[ "$THINKING" != "0" && "$REASONING_EFFORT" != "default" ]] \
   && ! one_of "$REASONING_EFFORT" "${REASONING_EFFORTS:-default}"; then
  echo "${SERVER_CMD}: REASONING_EFFORT='$REASONING_EFFORT' is not a level this combination passes." >&2
  echo "         Supported: ${REASONING_EFFORTS:-default} ('default' = the engine's own; THINKING=0 for none)." >&2
  exit 1
fi

# A thinking budget is the server's --reasoning-budget [DOC]: a reply that has
# thought for that many tokens has its thinking ended by the server and goes
# on to its answer. THINKING_BUDGET names it for one run, else the
# combination's REASONING_BUDGET_DEFAULT; neither set passes no flag, and the
# server then ends nothing (its default, -1). 0 ends thinking at once.
THINKING_BUDGET="${THINKING_BUDGET:-${REASONING_BUDGET_DEFAULT:-}}"
if [[ -n "$THINKING_BUDGET" && ! "$THINKING_BUDGET" =~ ^[0-9]+$ ]]; then
  echo "${SERVER_CMD}: THINKING_BUDGET='$THINKING_BUDGET' is not a number of tokens (0 or more)." >&2
  exit 1
fi

# A limit on the container's memory (docker --memory). The engine keeps the
# experts and the per-layer token table in pinned system memory and plans
# from what the limit leaves, so a limit changes what it decides. Unset, the
# combination's TQLLM_MEMORY_MB_DEFAULT applies; failing that, none.
MEMORY_MB="${TQLLM_MEMORY_MB:-${TQLLM_MEMORY_MB_DEFAULT:-}}"
if [[ -n "$MEMORY_MB" ]] && ! is_count "$MEMORY_MB"; then
  echo "${SERVER_CMD}: TQLLM_MEMORY_MB='$MEMORY_MB' is not a number of megabytes." >&2
  exit 1
fi

PORT="${PORT:-${DEFAULT_PORT:-8080}}"
HOST="${HOST:-127.0.0.1}"
# Docker publishes on an address, not a name.
case "$HOST" in
  localhost) PUBLISH_HOST="127.0.0.1" ;;
  *:*)       PUBLISH_HOST="[${HOST}]" ;;
  *)         PUBLISH_HOST="$HOST" ;;
esac
MODEL_ALIAS="${MODEL_ALIAS:-$MODEL_ALIAS_DEFAULT}"
CONTAINER_NAME="${INSTALL_ID}-${PORT}"
STATE_DIR="${ROOT}/state"
KEY_COPY="${STATE_DIR}/api-${PORT}.key"
MANIFEST="${STATE_DIR}/model-${PORT}.tqfn"

# The key. A key is optional for the engine and none is set on loopback. The
# same port also serves a chat page, a monitor and an admin route, so anywhere
# else a key is required. It is given as a FILE (TQLLM_API_KEY_FILE, or
# TQLLM_API_KEY, which this launcher writes to a file only its owner can
# read): it is never on a command line, in the container's environment or in
# `docker inspect`. With a key every route wants it, /health included.
KEY_SOURCE=""
if [[ -n "${TQLLM_API_KEY_FILE:-}" ]]; then
  [[ -s "$TQLLM_API_KEY_FILE" ]] || {
    echo "${SERVER_CMD}: TQLLM_API_KEY_FILE names no readable, non-empty file." >&2; exit 1; }
  KEY_SOURCE="file"
elif [[ -n "${TQLLM_API_KEY:-}" ]]; then
  KEY_SOURCE="env"
fi
case "$HOST" in
  127.*|localhost|::1) ;;
  *) if [[ -z "$KEY_SOURCE" ]]; then
       echo "${SERVER_CMD}: HOST=${HOST} is not loopback, and the port also serves a chat page, a monitor and an admin route." >&2
       echo "         Set TQLLM_API_KEY_FILE=<file holding a key> (or TQLLM_API_KEY) as well, or leave HOST at 127.0.0.1." >&2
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
    echo "         Stop it with:  docker rm -f ${CONTAINER_NAME}" >&2
    exit 1
  fi
  docker rm "$CONTAINER_NAME" >/dev/null 2>&1 || true
fi

# ---- pre-flight: architecture and memory ------------------------------------
free_mib=""
if command -v nvidia-smi >/dev/null 2>&1; then
  cc="$(nvidia-smi --query-gpu=compute_cap --format=csv,noheader ${GPU_DEVICE:+-i "$GPU_DEVICE"} 2>/dev/null | head -1 | tr -d '. ')"
  if [[ -n "$cc" && -n "${ACCEL_ARCHS_VERIFIED:-}" && " ${ACCEL_ARCHS_VERIFIED} " != *" $cc "* ]]; then
    echo "WARNING: this GPU is sm_${cc}; this combination's figures come from sm_${ACCEL_ARCHS_VERIFIED// /, sm_}." >&2
    echo "         Untested architecture -- see the combination's help before trusting results." >&2
  fi
  free_mib="$(nvidia-smi --query-gpu=memory.free --format=csv,noheader,nounits ${GPU_DEVICE:+-i "$GPU_DEVICE"} 2>/dev/null | head -1)"
fi
# A card reports its own free memory; unified memory (a GB10) reports none, and
# what Linux can hand out is the figure instead.
if [[ ! "$free_mib" =~ ^[0-9]+$ && -r /proc/meminfo ]]; then
  free_mib=$(( $(awk '$1 == "MemAvailable:" {print $2}' /proc/meminfo) / KB_PER_MIB ))
fi
# The engine fills what is free and, when the window asked for does not fit,
# SERVES A SMALLER ONE and says so only in its log and /health. So less free
# memory than the profile was seen to use is worth a warning before the start.
if [[ -z "$USER_TUNED" && "$free_mib" =~ ^[0-9]+$ && "$D_NEED" =~ ^[1-9][0-9]*$ ]] && (( free_mib < D_NEED )); then
  echo "WARNING: profile '$PROFILE' was seen to use ~${D_NEED} MiB; ${free_mib} MiB is free." >&2
  echo "         The engine may serve a smaller window than ${CTX} without failing: read 'context' and 'fit' in /health." >&2
  suggestion=""
  while IFS='|' read -r n _ _ _ need _; do
    [[ -z "${n// }" || "$n" == \#* ]] && continue
    [[ "$need" =~ ^[1-9][0-9]*$ ]] && (( free_mib >= need )) && { suggestion="$n"; break; }
  done < <(sort -t'|' -k"${NEED_MIB_COLUMN},${NEED_MIB_COLUMN}nr" "$ROOT/profiles.tsv")
  if [[ -n "$suggestion" ]]; then echo "         Try: PROFILE=$suggestion" >&2
  else echo "         Less than any profile was seen to use; free the device first." >&2; fi
  echo "         Continuing anyway in ${LOW_MEM_PAUSE_S}s (Ctrl-C to abort)..." >&2
  sleep "$LOW_MEM_PAUSE_S"
fi

# One model server at a time: each holds tens of gigabytes, and two on one machine means swap, which stops the
# story that is running (6 Oct 2026: an installer's smoke test beside a live run took swap 0.13 -> 35.47 GB).
# The pattern is the one every launcher has, and knows every engine we run plus the common desktop ones. This
# one also knows qwen4_fast's engine binary, ALDRISE Engine's and tqLLM's own (tqserve, which shows in the
# host's process list from inside its container); the older launchers do not know tqserve yet, because a
# changed launcher has to be installed again on every machine before a run will start.
# The process list is captured before it is filtered, so the filter's own text is not in it, and this shell is
# skipped by pid so it never matches itself.
if [[ "${ALLOW_COEXIST:-0}" != "1" ]]; then
  snapshot="$(ps -axo pid=,command= 2>/dev/null || true)"
  others="$(printf '%s\n' "$snapshot" | awk -v self="$$" '$1 == self { next }
    /llama-server|mtplx\.server|mtplx +serve|mlx-serve .*--serve|mlx-serve +serve|mlx_lm\.server|gufo +serve|gufo-runtime|tensorfold +serve|serve\/server\.py --engine strata|engine\/strata|MLX-Serve\.app|qwen4_fast_iq|bin\/q4_engine|tqserve|ollama +serve|LM Studio/ {
      sub(/^ +/, ""); print }')"
  if [[ -n "$others" ]]; then
    echo "${SERVER_CMD}: another model server is running:" >&2
    printf '%s\n' "$others" | cut -c1-160 | sed 's/^/           /' >&2
    echo "         Stop it first, or set ALLOW_COEXIST=1 if you are sure it is small." >&2
    exit 1
  fi
fi

# ---- what is handed to the container ----------------------------------------
read -r GGUF_PART1 GGUF_PART2 _ <<< "$TQLLM_WEIGHT_FILES"
C_PART1="${TQLLM_CONTAINER_MODELS}/${GGUF_PART1}"
C_PART2="${TQLLM_CONTAINER_MODELS}/${GGUF_PART2}"

DOCKER=(
  run --rm --name "$CONTAINER_NAME"
  --gpus "${GPU_DEVICE:+device=}${GPU_DEVICE:-all}"
  # The engine pins the packed experts and the per-layer token table in system memory.
  --ulimit memlock=-1:-1
  # The server inside listens on every address of the container; only this is reachable from outside it.
  -p "${PUBLISH_HOST}:${PORT}:${TQLLM_CONTAINER_PORT}"
  -v "${MODEL}:${TQLLM_CONTAINER_MODELS}:ro"
  -e "HOME=${TQLLM_CONTAINER_HOME}"
  -e "CONTEXT=${CTX}"
  -e "PARALLEL=${PARALLEL}"
  -e "MAX_TOKENS=${MAX_TOKENS}"
)
[[ -n "$MEMORY_MB" ]] && DOCKER+=(--memory "${MEMORY_MB}m")

# Thinking on or off is the entry script's REASONING. [RUN: off. DOC: on.]
if [[ "$THINKING" == "0" ]]; then DOCKER+=(-e "REASONING=${TQLLM_REASONING_OFF}")
else DOCKER+=(-e "REASONING=${TQLLM_REASONING_ON}"); fi

# The memory format: named, or left to the engine. [RUN: unset, q8.]
[[ "$KV" != "$TQLLM_KV_AUTO" ]] && DOCKER+=(-e "KV_FORMAT=${KV}")

mkdir -p "$STATE_DIR"
rm -f "$KEY_COPY" "$MANIFEST"
# The drafter. On: the server is given the GGUF, as its makers document, and
# the model's own MTP block drafts. Off has no switch of its own: the server
# is given a manifest that names the same two files and `drafts=0`, and the
# GGUF's first part as its tokenizer. [RUN: both.]
if [[ "$DRAFTER" == "$TQLLM_DRAFTER_OFF" ]]; then
  printf 'gguf=%s\ngguf=%s\ndrafts=0\n' "$C_PART1" "$C_PART2" > "$MANIFEST"
  DOCKER+=(
    -v "${MANIFEST}:${TQLLM_CONTAINER_MANIFEST}:ro"
    -e "MODEL_FILE=${TQLLM_CONTAINER_MANIFEST}"
    -e "TOKENIZER_FILE=${C_PART1}"
  )
else
  DOCKER+=(-e "MODEL_FILE=${C_PART1}")
fi

# What follows the image name: the server's own options. [RUN: --exact,
# --qsa-from, --name, --api-key-file, --draft-max. DOC: --reasoning-effort,
# --reasoning-budget.]
ARGS=(--exact "$TQLLM_EXACT" --qsa-from "$TQLLM_QSA_FROM" --name "$MODEL_ALIAS")
if [[ -n "$KEY_SOURCE" ]]; then
  if [[ "$KEY_SOURCE" == "env" ]]; then
    ( umask 077; printf '%s' "$TQLLM_API_KEY" > "$KEY_COPY" )
    chmod "$KEY_FILE_MODE" "$KEY_COPY"
    key_file="$KEY_COPY"
  else
    key_file="$TQLLM_API_KEY_FILE"
  fi
  DOCKER+=(-v "${key_file}:${TQLLM_CONTAINER_KEY}:ro")
  ARGS+=(--api-key-file "$TQLLM_CONTAINER_KEY")
fi
[[ -n "$DRAFT_MAX" ]] && ARGS+=(--draft-max "$DRAFT_MAX")
EFFORT_SHOWN="off"
if [[ "$THINKING" != "0" ]]; then
  EFFORT_SHOWN="on, the engine's own level"
  if [[ "$REASONING_EFFORT" != "default" ]]; then
    ARGS+=(--reasoning-effort "$REASONING_EFFORT"); EFFORT_SHOWN="$REASONING_EFFORT"
  fi
  [[ -n "$THINKING_BUDGET" ]] && ARGS+=(--reasoning-budget "$THINKING_BUDGET")
fi

echo "${SERVER_CMD}: weights from ${MODEL}" >&2
echo "${SERVER_CMD}: PROFILE=${PROFILE} (${D_BASIS}) ctx=${CTX} parallel=${PARALLEL} kv=${KV} drafter=${DRAFTER}${DRAFT_MAX:+ draft_max=${DRAFT_MAX}} thinking=${EFFORT_SHOWN} thinking_budget=${THINKING_BUDGET:-none} max_tokens=${MAX_TOKENS} memory_limit=${MEMORY_MB:-none} key=${KEY_SOURCE:-none} gpu=${GPU_DEVICE:-all} -> http://${HOST}:${PORT}/v1" >&2

clear_state() {
  rm -f "$KEY_COPY" "$MANIFEST"
  return 0
}

child=""
stop_container() { # exit status
  trap - TERM INT HUP
  echo "${SERVER_CMD}: stopping container ${CONTAINER_NAME}..." >&2
  # Removed outright, not asked to stop first: the engine keeps nothing on disk that a graceful stop would
  # save, and how long its server takes over SIGTERM has not been measured. A job runner gives a cancelled
  # job a fixed time and then kills this launcher, which would leave the container holding the card (the
  # fault another launcher here had on 11 Dec 2026).
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
  [[ -n "$child" ]] && wait "$child" 2>/dev/null || true
  clear_state
  exit "${1:-0}"
}
trap 'stop_container 0' TERM INT HUP

docker "${DOCKER[@]}" "$TQLLM_IMAGE" "${ARGS[@]}" "$@" &
child=$!
rc=0
wait "$child" || rc=$?
clear_state
exit "$rc"
