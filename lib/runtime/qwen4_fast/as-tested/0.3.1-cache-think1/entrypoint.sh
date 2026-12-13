#!/bin/sh
# qwen4_fast-serve: the image's entrypoint. Serves Qwen4-35B-A3B with qwen4_fast's own server (tools/serve.py).
#
#   qwen4_fast-serve [--build NAME] [serve.py options ...]
#   qwen4_fast-serve --version
#
#   BUILD        which of the image's engine binaries to run: release (default), src, cache or cachealign (see the
#                Dockerfile). --build NAME says the same on the command line, where a run's record can read it.
#
# The weights, one of two ways:
#   GGUF_PART1, GGUF_PART2   the two parts of a UD-IQ4_XS GGUF, mounted read-only. Part 1 is repacked into the engine's
#                            format by the engine's own tool (tools/pack_gguf_iq.py) when no pack is in STATE_DIR yet;
#                            part 2 is the per-layer token table and is used as it is.
#   WEIGHTS_DIR              when GGUF_PART1 is not set: the project's own published pack, mounted read-only (default
#                            /weights), in its Hub repository's layout, e.g. ud_iq4_xs/qwen4_ud_iq4xs.q4iq and
#                            iq3_xxs/Qwen4-35B-A3B-ngram-IQ4_NL.gguf
#
#   API_KEY      bearer key, passed to the server when set. The engine wants one when it listens off loopback
#   STATE_DIR    a writable folder (default /state). With GGUF_PART1 it needs room for the repacked model, about 21 GB;
#                inside the container it is gone when the container is, so the model is repacked at every start
#
# Everything after --build is passed to tools/serve.py unchanged: --host, --port, --track, --max-seq, --kv, --mode,
# --reasoning-effort, and --thinking-budget (this image's server has it: see thinking-budget.patch in the Dockerfile). lib/runtime/server-qwen4_fast.sh is what builds that list.
set -eu
BUILD="${BUILD:-release}"
if [ "${1:-}" = "--build" ]; then
  BUILD="${2:?--build needs a name}"
  shift 2
fi
if [ "${1:-}" = "--version" ]; then
  echo "qwen4_fast ${Q4F_RELEASE:-?} (${Q4F_COMMIT:-?}) build ${BUILD}"
  exit 0
fi
BIN="/opt/q4f/bin/qwen4_fast_iq.$BUILD"
[ -x "$BIN" ] || { echo "qwen4_fast-serve: no engine build named '$BUILD' (release, src, cache or cachealign)" >&2; exit 2; }

# serve.py looks for everything under one --models-dir. The weights are mounted read-only and the tokenizer and the
# drafter are in the image, so that folder is assembled from links (and, for a GGUF, the repacked model).
M="${STATE_DIR:-/state}/models"
mkdir -p "$M/iq3_xxs"
if [ -n "${GGUF_PART1:-}" ]; then
  : "${GGUF_PART2:?set GGUF_PART2 with GGUF_PART1}"
  [ -f "$GGUF_PART1" ] && [ -f "$GGUF_PART2" ] || { echo "qwen4_fast-serve: GGUF_PART1 or GGUF_PART2 is not a file" >&2; exit 2; }
  mkdir -p "$M/ud_iq4_xs"
  ln -sfn "$GGUF_PART2" "$M/iq3_xxs/Qwen4-35B-A3B-ngram-IQ4_NL.gguf"
  PACK="$M/ud_iq4_xs/qwen4_ud_iq4xs.q4iq"
  if [ ! -s "$PACK" ]; then
    echo "qwen4_fast-serve: packing $(basename "$GGUF_PART1") for this engine (its own tool)"
    python3 /app/tools/pack_gguf_iq.py --gguf "$GGUF_PART1" --out "$PACK.partial"
    mv "$PACK.partial" "$PACK"
  fi
else
  WEIGHTS_DIR="${WEIGHTS_DIR:-/weights}"
  [ -d "$WEIGHTS_DIR" ] || { echo "qwen4_fast-serve: no GGUF_PART1, and no weights mounted at $WEIGHTS_DIR" >&2; exit 2; }
  for d in "$WEIGHTS_DIR"/*/; do
    [ -d "$d" ] || continue
    sub="$(basename "$d")"
    mkdir -p "$M/$sub"
    for f in "$d"*; do
      if [ -f "$f" ]; then ln -sfn "$f" "$M/$sub/$(basename "$f")"; fi
    done
  done
fi
ln -sfn /opt/q4f/tokenizer-compat "$M/tokenizer-compat"
ln -sfn /opt/q4f/iq3_xxs/dflash2_q4.q4iq "$M/iq3_xxs/dflash2_q4.q4iq"

ln -sfn "$BIN" /app/qwen4_fast_iq
echo "qwen4_fast-serve: engine build '$BUILD' ($(sha256sum "$BIN" | cut -c1-16))"
cd /app
if [ -n "${API_KEY:-}" ]; then
  exec python3 tools/serve.py --models-dir "$M" "$@" --api-key "$API_KEY"
fi
exec python3 tools/serve.py --models-dir "$M" "$@"
