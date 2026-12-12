#!/usr/bin/env bash
# tqllm backend: the pins in its combinations, the rule that an install pulls
# the makers' image by digest and never builds, weights found in a local models
# folder before anything is downloaded, the manifest round-trip, and the exact
# docker command line, container environment and server options the launcher
# builds -- all without Docker, a GPU or a download. `docker` is a stub on PATH
# that records what it was asked to do, so these assert the command line itself.
set -uo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$DIR/.." && pwd)"
LOG_FILE="$(mktemp)"; export LOG_FILE
. "$DIR/lib.sh"
. "$REPO_ROOT/lib/common.sh"
INSTALL_ROOT="$(mktemp -d)"
. "$REPO_ROOT/lib/model.sh"

X090="qwen/4/35b-a3b/ubuntu/nvidia4090/tqllm-pi"     # a 24 GB card
SPARK="qwen/4/35b-a3b/ubuntu/dgx-spark/tqllm-pi"     # unified memory, the image's arm64 build
Q4F="qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi" # the combination whose GGUF pin this one shares
COMBOS="$X090 $SPARK"
CFG="$REPO_ROOT/combinations/$X090/config.sh"
TSV="$REPO_ROOT/combinations/$X090/profiles.tsv"
HELP="$REPO_ROOT/combinations/$X090/help.txt"
LAUNCHER="$REPO_ROOT/lib/runtime/server-tqllm.sh"
. "$CFG"
. "$REPO_ROOT/lib/tqllm.sh"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK" "$INSTALL_ROOT" "$LOG_FILE"' EXIT
sha256_of() { shasum -a 256 "$1" | cut -d' ' -f1; }
var() { bash -c ". '$REPO_ROOT/combinations/$1/config.sh'; printf '%s' \"\${$2:-}\""; }
rows() { grep -vE '^[[:space:]]*(#|$)' "$REPO_ROOT/combinations/$1/profiles.tsv"; }

# What is asserted about the pins, named once.
DIGEST_RE='^ghcr\.io/turbo-tan/tqllm@sha256:[0-9a-f]{64}$'
BASIS_RE='^(MEASURED-3090-[0-9]{4}-[0-9]{2}-[0-9]{2}|MEASURED-[0-9]{4}-[0-9]{2}-[0-9]{2}|UNMEASURED)$'
PROFILE_COLUMNS=7
STOP_WITHIN_S=5

echo "the combinations' pins"
for c in $COMBOS; do
  assert_ok "$c: the image is the makers', pinned by a full digest" bash -c "[[ '$(var "$c" TQLLM_IMAGE_REF)' =~ $DIGEST_RE ]]"
  assert_ok "$c: the weights are pinned to a full commit" bash -c "[[ '$(var "$c" TQLLM_GGUF_REVISION)' =~ ^[0-9a-f]{40}\$ ]]"
  assert_ok "$c: two files, each listed as path|bytes|sha256" bash -c "
    . '$REPO_ROOT/combinations/$c/config.sh'; n=0
    while IFS= read -r l; do [[ -z \"\$l\" ]] && continue; n=\$((n+1))
      [[ \"\$l\" =~ ^[^|[:space:]]+\\|[0-9]+\\|[0-9a-f]{64}\$ ]] || exit 1; done <<< \"\$TQLLM_GGUF_FILES\"
    (( n == $TQLLM_GGUF_PARTS ))"
  assert_eq "$c: the GGUF is the one the qwen4_fast combination pins: repository, revision, sizes and hashes" \
    "$(var "$Q4F" Q4F_GGUF_REPO)|$(var "$Q4F" Q4F_GGUF_REVISION)|$(var "$Q4F" Q4F_GGUF_FILES)" \
    "$(var "$c" TQLLM_GGUF_REPO)|$(var "$c" TQLLM_GGUF_REVISION)|$(var "$c" TQLLM_GGUF_FILES)"
  assert_ok "$c: every required variable is set" bash -c "
    . '$REPO_ROOT/combinations/$c/config.sh'; for v in $BACKEND_REQUIRED_VARS; do [[ -n \"\${!v:-}\" ]] || exit 1; done"
  assert_eq "$c: the engine's fixed options are its makers' line for this file" "on 4096" "$(var "$c" TQLLM_EXACT) $(var "$c" TQLLM_QSA_FROM)"
  assert_eq "$c: opts out of automatic selection" "0" "$(var "$c" AUTO_SELECT)"
  assert_eq "$c: the default effort is low" "low" "$(var "$c" REASONING_EFFORT_DEFAULT)"
  assert_eq "$c: the levels offered are the documented ones, without medium (a request's medium means no thinking)" \
    "default low xhigh" "$(var "$c" REASONING_EFFORTS)"
  assert_eq "$c: no thinking budget is set" "" "$(var "$c" REASONING_BUDGET_DEFAULT)"
  assert_ok "$c: profiles.tsv declares the tqllm schema on line 1" bash -c "head -1 '$REPO_ROOT/combinations/$c/profiles.tsv' | grep -qx '# $PROFILE_SCHEMA'"
  assert_eq "$c: every profile row has $PROFILE_COLUMNS columns" "" "$(rows "$c" | awk -F'|' -v n="$PROFILE_COLUMNS" 'NF != n')"
  assert_eq "$c: every row says where its memory figure came from" "" "$(rows "$c" | awk -F'|' -v re="$BASIS_RE" '$6 !~ re')"
  assert_eq "$c: every row's memory format and drafter are ones the launcher takes" "" \
    "$(rows "$c" | awk -F'|' -v kv=" $TQLLM_KV_FORMATS " -v d=" $TQLLM_DRAFTERS " 'index(kv, " " $3 " ") == 0 || index(d, " " $4 " ") == 0')"
  assert_eq "$c: a row with no memory figure says so and carries 0, never a guess" "" \
    "$(rows "$c" | awk -F'|' '($6 == "UNMEASURED") != ($5 == 0)')"
  assert_eq "$c: the client's limit is the default profile's window" \
    "$(rows "$c" | awk -F'|' -v p="$(var "$c" DEFAULT_PROFILE)" '$1 == p {print $2}')" "$(var "$c" CONTEXT_LIMIT)"
  inst="$REPO_ROOT/install-$(printf '%s' "$c" | tr '/' '-').sh"
  assert_ok "$c: its root installer exists and is executable" test -x "$inst"
  assert_ok "$c: its root installer points at it" grep -qxF "COMBINATION=\"$c\"" "$inst"
  for word in 'NOT YET RUN THROUGH THIS INSTALLER' 'THINKING OFF'; do
    assert_ok "$c: config.sh says: $word" grep -qF -- "$word" "$REPO_ROOT/combinations/$c/config.sh"
  done
  for word in 'NOT YET RUN THROUGH THIS INSTALLER' 'NOT VERIFIED: THINKING AT EFFORT LOW' 'KNOWN FAULT' 'api-key-file' '127K'; do
    assert_ok "$c: help.txt says: $word" grep -qF -- "$word" "$REPO_ROOT/combinations/$c/help.txt"
  done
done
assert_ok "the 4090 combination says it was never run on that card, in both files" bash -c \
  "grep -q 'NEVER RUN ON AN RTX 4090' '$CFG' && grep -q 'NEVER RUN ON AN RTX 4090' '$HELP'"
assert_eq "its figures are an RTX 3090's on every row, and say so" "" "$(rows "$X090" | awk -F'|' '$6 !~ /^MEASURED-3090-/')"
assert_eq "...and only that card's architecture is called verified" "86" "$(var "$X090" ACCEL_ARCHS_VERIFIED)"
assert_eq "the default profile is 131072, the engine's own memory format, the MTP drafter" "131072|auto|mtp" \
  "$(rows "$X090" | awk -F'|' '$1 == "coding" {print $2 "|" $3 "|" $4}')"
assert_ok "the device floor is below a 24 GB card and above no profile's need by accident" bash -c \
  "(( $(var "$X090" MIN_DEVICE_MEM_MIB) < 24576 ))"
assert_eq "both combinations name the same image" "$(var "$X090" TQLLM_IMAGE_REF)" "$(var "$SPARK" TQLLM_IMAGE_REF)"
assert_eq "the Spark's is run under the memory limit it was measured under; the card's under none" \
  "100000|" "$(var "$SPARK" TQLLM_MEMORY_MB_DEFAULT)|$(var "$X090" TQLLM_MEMORY_MB_DEFAULT)"
assert_eq "the Spark's verified architecture is the GB10's" "121" "$(var "$SPARK" ACCEL_ARCHS_VERIFIED)"
assert_eq "the Spark offers no window above the largest its makers publish for it" "262144" \
  "$(rows "$SPARK" | awk -F'|' '$2 > m {m = $2} END {print m}')"
assert_eq "the lists the launcher checks against are the adapter's" "$TQLLM_KV_FORMATS|$TQLLM_DRAFTERS" \
  "$(bash -c "$(grep -E '^TQLLM_(KV_FORMATS|DRAFTERS)=' "$LAUNCHER"); printf '%s|%s' \"\$TQLLM_KV_FORMATS\" \"\$TQLLM_DRAFTERS\"")"
# Loopback and "every address" are the only addresses these files may hold.
assert_eq "no machine address, tailnet name or account is in the new files" "" \
  "$(grep -rhoE '([0-9]{1,3}\.){3}[0-9]{1,3}|[a-z0-9-]+\.ts\.net|/home/[a-z][a-z0-9]*|/Users/[A-Za-z][A-Za-z0-9]*' \
       "$REPO_ROOT/combinations/$X090" "$REPO_ROOT/combinations/$SPARK" "$REPO_ROOT/lib/tqllm.sh" "$LAUNCHER" \
       "$REPO_ROOT"/install-qwen-4-35b-a3b-ubuntu-*-tqllm-pi.sh \
     | grep -vxE '127\.0\.0\.1|0\.0\.0\.0|13\.0\.1' | sort -u | tr '\n' ' ')"

echo
echo "ensure_backend: the makers' image by digest, never built"
mkdir -p "$WORK/bin"
cat > "$WORK/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "CALL $*" >> "$DOCKER_LOG"
case "$1" in
  info)  case "$*" in *Runtimes*) echo '{"nvidia":{}}' ;; *) echo 29.0.0 ;; esac ;;
  image) [[ "${IMAGE_PRESENT:-0}" == "1" || -e "$DOCKER_LOG.made" ]] || exit 1
         case "$*" in *Entrypoint*) echo "${ENTRYPOINT_JSON:-[\"tqllm-entrypoint\"]}" ;; esac ;;
  build) : > "$DOCKER_LOG.built" ;;
  pull)  : > "$DOCKER_LOG.made" ;;
  run)   echo "GPU 0: stub" ;;
esac
STUB
printf '#!/usr/bin/env bash\necho "| NVIDIA-SMI 580.00   Driver Version: 580.00   CUDA Version: %s |"\n' '${SMI_CUDA:-13.0}' > "$WORK/bin/nvidia-smi"
chmod +x "$WORK/bin/docker" "$WORK/bin/nvidia-smi"
ensure() { # env... -- ensure_backend in a clean shell with the stubs first on PATH; prints the image it settled on
  : > "$WORK/docker.log"; rm -f "$WORK/docker.log.made" "$WORK/docker.log.built"
  env -u TQLLM_IMAGE -u GPU_DEVICE PATH="$WORK/bin:$PATH" DOCKER_LOG="$WORK/docker.log" "$@" bash -c "
    set -euo pipefail
    . '$REPO_ROOT/lib/common.sh'; . '$CFG'; [[ -z \"\${REF:-}\" ]] || TQLLM_IMAGE_REF=\"\$REF\"; . '$REPO_ROOT/lib/tqllm.sh'
    ensure_backend >'$WORK/ensure.out' 2>&1
    echo \"\$TQLLM_IMAGE\"" 2>/dev/null
}
built()  { grep -q '^CALL build' "$WORK/docker.log"; }
pulled() { grep -q '^CALL pull' "$WORK/docker.log"; }
REF="$TQLLM_IMAGE_REF"
PINNED_DIGEST="${REF##*@}"
MIRROR="registry.example/mirror/tqllm@${PINNED_DIGEST}"
OTHER_DIGEST="sha256:$(printf 'a%.0s' $(seq 1 64))"

assert_eq "the pinned image already on the machine is used" "$REF" "$(ensure IMAGE_PRESENT=1)"
assert_fails "...nothing is pulled" pulled
assert_fails "...nothing is built" built
assert_ok "...the GPU is checked from inside it" grep -qxF "CALL run --rm --gpus all --entrypoint nvidia-smi $REF -L" "$WORK/docker.log"
assert_eq "not on the machine: it is pulled, by its digest" "$REF" "$(ensure IMAGE_PRESENT=0)"
assert_ok "...with docker pull <the pinned reference>" grep -qxF "CALL pull $REF" "$WORK/docker.log"
assert_fails "...and nothing is built" built
assert_eq "a copy in another registry under the same digest is accepted" "$MIRROR" "$(ensure IMAGE_PRESENT=1 TQLLM_IMAGE="$MIRROR")"
assert_fails "an image named with another digest is refused" ensure IMAGE_PRESENT=1 TQLLM_IMAGE="registry.example/mirror/tqllm@${OTHER_DIGEST}"
assert_fails "...before Docker is asked about any image" grep -q '^CALL image' "$WORK/docker.log"
assert_ok "...and the refusal names the pinned digest" grep -qF "$PINNED_DIGEST" "$WORK/ensure.out"
assert_fails "an image named by tag is refused" ensure IMAGE_PRESENT=1 TQLLM_IMAGE="ghcr.io/turbo-tan/tqllm:3.1.0"
assert_fails "a combination that pins a tag, not a digest, is refused" ensure IMAGE_PRESENT=1 REF="ghcr.io/turbo-tan/tqllm:latest"
assert_fails "...and nothing is pulled" pulled
assert_fails "a digest that is not 64 hex characters is refused" ensure IMAGE_PRESENT=1 REF="ghcr.io/turbo-tan/tqllm@sha256:abc"
assert_fails "an image with another entrypoint is refused (the settings would not reach its server)" \
  ensure IMAGE_PRESENT=1 ENTRYPOINT_JSON='["/bin/sh"]'
assert_fails "a driver older than the image's CUDA is refused" ensure IMAGE_PRESENT=1 SMI_CUDA=12.8
assert_fails "...before the image is looked at" grep -q '^CALL image' "$WORK/docker.log"
ensure IMAGE_PRESENT=1 GPU_DEVICE=1 >/dev/null
assert_ok "GPU_DEVICE names the card the probe uses" grep -qxF "CALL run --rm --gpus device=1 --entrypoint nvidia-smi $REF -L" "$WORK/docker.log"
assert_eq "the version string names the release and the engine" "3.1.0, engine 9510d82" "$(tqllm_sha)"

echo
echo "weights: found locally first, downloaded only when absent"
mk_weights() { mkdir -p "$1/Q"; printf 'one\n' > "$1/Q/a-00001-of-00002.gguf"; printf 'two\n' > "$1/Q/a-00002-of-00002.gguf"; }
mk_weights "$WORK/ref"
RECORDS="
Q/a-00001-of-00002.gguf|4|$(sha256_of "$WORK/ref/Q/a-00001-of-00002.gguf")
Q/a-00002-of-00002.gguf|4|$(sha256_of "$WORK/ref/Q/a-00002-of-00002.gguf")
"
REV="aaaa1111bbbbccccdddd2222eeeeffff00009999"
REL="example/repo@aaaa1111bbbb"
FILES="Q/a-00001-of-00002.gguf Q/a-00002-of-00002.gguf"
# `hf` is a stub that records the call; with HF_COPY_FROM it also "downloads" the one file asked for by copying it.
cat > "$WORK/bin/hf" <<'STUB'
#!/usr/bin/env bash
echo "CALL $*" >> "$HF_LOG"
[[ "$1" == "download" && -n "${HF_COPY_FROM:-}" ]] || exit 0
while (( $# )); do case "$1" in --local-dir) d="$2"; shift ;; --include) f="$2"; shift ;; esac; shift; done
mkdir -p "$d/$(dirname "$f")" && cp "$HF_COPY_FROM/$f" "$d/$f"
STUB
chmod +x "$WORK/bin/hf"
fetch() { # env... -- backend_fetch_model in a clean shell; prints "<artifact dir>|<MODEL_SUBDIR>|<rel>|<files>"
  env PATH="$WORK/bin:$PATH" HF_LOG="$WORK/hf.log" HOME="$WORK/home" "$@" bash -c "
    set -euo pipefail
    . '$REPO_ROOT/lib/common.sh'; . '$REPO_ROOT/lib/model.sh'; . '$CFG'; . '$REPO_ROOT/lib/tqllm.sh'
    MODEL_DISPLAY_NAME=x TQLLM_GGUF_REPO=example/repo TQLLM_GGUF_REVISION=$REV TQLLM_GGUF_FILES=\"\${RECS:-$RECORDS}\"
    backend_fetch_model
    echo \"\$MODEL_ARTIFACT|\$MODEL_SUBDIR|\$TQLLM_WEIGHTS_REL|\$TQLLM_WEIGHT_FILES\"" 2>/dev/null | tail -1
}
CACHE_REL=".cache/awesome-local-ai/tqllm-models"
mkdir -p "$WORK/home"

: > "$WORK/hf.log"; mk_weights "$WORK/home/models/$REL"
assert_eq "files in \$HOME/models/<org>/<repo>@<short rev>/ at the listed sizes are used where they are" \
  "$WORK/home/models/$REL|models/example|$REL|$FILES" "$(fetch)"
assert_fails "...and nothing is downloaded" grep -q '^CALL download' "$WORK/hf.log"
assert_fails "...and nothing is written beside them" test -e "$WORK/home/models/$REL/.awesome-local-ai-verified"

: > "$WORK/hf.log"; mk_weights "$WORK/elsewhere/$REL"; rm -rf "$WORK/home/models"
out="$(fetch TQLLM_MODELS_DIR="$WORK/elsewhere")"
assert_eq "TQLLM_MODELS_DIR names another models folder" "$WORK/elsewhere/$REL" "${out%%|*}"
assert_fails "...and nothing is downloaded" grep -q '^CALL download' "$WORK/hf.log"

: > "$WORK/hf.log"; printf 'x' >> "$WORK/elsewhere/$REL/Q/a-00002-of-00002.gguf"
out="$(fetch TQLLM_MODELS_DIR="$WORK/elsewhere" HF_COPY_FROM="$WORK/ref")"
assert_eq "a local file of the wrong size is not used: the cache is filled instead" \
  "$WORK/home/$CACHE_REL/$REL|$CACHE_REL/example|$REL|$FILES" "$out"
assert_eq "...one listed file per call, at the pinned revision" \
  "CALL download example/repo --revision $REV --include Q/a-00001-of-00002.gguf --local-dir $WORK/home/$CACHE_REL/$REL|CALL download example/repo --revision $REV --include Q/a-00002-of-00002.gguf --local-dir $WORK/home/$CACHE_REL/$REL" \
  "$(grep '^CALL download' "$WORK/hf.log" | tr '\n' '|' | sed 's/|$//')"
MODEL_REVISION="$REV"
assert_eq "downloaded and hash-verified files leave a marker: valid at this revision" "valid" \
  "$(hf_pinned_state "$WORK/home/$CACHE_REL/$REL")"
: > "$WORK/hf.log"; fetch >/dev/null
assert_fails "a second install downloads nothing" grep -q '^CALL download' "$WORK/hf.log"
rm -rf "$WORK/home/$CACHE_REL"
BAD="${RECORDS//$(sha256_of "$WORK/ref/Q/a-00002-of-00002.gguf")/$(printf '0%.0s' $(seq 1 64))}"
assert_fails "a download that does not match its pinned hash is refused" fetch RECS="$BAD" HF_COPY_FROM="$WORK/ref"
assert_eq "...and leaves no verified marker" "absent" "$(hf_pinned_state "$WORK/home/$CACHE_REL/$REL")"
rm -rf "$WORK/home/$CACHE_REL"
assert_fails "a download that leaves a file missing is refused" fetch

# ---- the launcher, end to end against a docker stub -----------------------
# A fake install (manifest via the real backend_manifest_extra, so the %q
# round-trip is exercised) and lib/runtime/server-tqllm.sh. The stub records
# its argv one word a line, and what the two files the launcher may hand over
# held when the container "started"; unless DOCKER_IDLE=1 it ends at once.
FAKE_HOME="$WORK/fhome"
mk_install() { # combination, install folder beneath the fake home -- prints the weights folder
  local combo="$1" rel="$2"
  (
    set -e
    . "$REPO_ROOT/combinations/$combo/config.sh"; TQLLM_IMAGE=""; . "$REPO_ROOT/lib/tqllm.sh"
    TQLLM_WEIGHTS_REL="${TQLLM_GGUF_REPO}@${TQLLM_GGUF_REVISION:0:$TQLLM_SHORT_REV_LEN}"
    TQLLM_WEIGHT_FILES="$(_tqllm_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
    base="$FAKE_HOME/$TQLLM_MODELS_DIR_REL"
    for f in $TQLLM_WEIGHT_FILES; do mkdir -p "$(dirname "$base/$TQLLM_WEIGHTS_REL/$f")"; echo x > "$base/$TQLLM_WEIGHTS_REL/$f"; done
    mkdir -p "$FAKE_HOME/$rel"
    {
      printf 'INSTALL_ID=%q\nDISPLAY_NAME=%q\nBACKEND=tqllm\nACCEL=cuda\n' "$INSTALL_ID" "$DISPLAY_NAME"
      printf 'MODEL_ALIAS_DEFAULT=%q\nDEFAULT_PROFILE=%q\nDEFAULT_PORT=8080\n' "$MODEL_ALIAS_DEFAULT" "$DEFAULT_PROFILE"
      printf 'REASONING_EFFORT_DEFAULT=%q\nREASONING_EFFORTS=%q\nREASONING_BUDGET_DEFAULT=%q\n' \
        "$REASONING_EFFORT_DEFAULT" "$REASONING_EFFORTS" "$REASONING_BUDGET_DEFAULT"
      printf 'CONTEXT_LIMIT=%q\nOUTPUT_LIMIT=%q\nSERVER_CMD=test-server\n' "$CONTEXT_LIMIT" "$OUTPUT_LIMIT"
      backend_manifest_extra
    } > "$FAKE_HOME/$rel/install.env"
    cp "$REPO_ROOT/combinations/$combo/profiles.tsv" "$REPO_ROOT/combinations/$combo/help.txt" "$FAKE_HOME/$rel/"
    printf '%s' "$base/$TQLLM_WEIGHTS_REL"
  )
}
mkdir -p "$FAKE_HOME/bin"
WEIGHTS="$(mk_install "$X090" .local/share/x)"
mk_install "$SPARK" .local/share/s >/dev/null
ENV_FILE="$FAKE_HOME/.local/share/x/install.env"
cat > "$FAKE_HOME/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "CALL $*" >> "$DOCKER_LOG"
arg_after() { local want="$1"; shift; while (( $# )); do [[ "$1" == "$want" ]] && { echo "$2"; return; }; shift; done; }
case "$1" in
  inspect) [[ -n "${CONTAINER_STATE:-}" ]] || exit 1; echo "$CONTAINER_STATE" ;;
  stop) sleep "${STOP_HANGS_S:-0}"; exit 0 ;;
  rm)   shift; for name in "$@"; do kill "$(cat "$DOCKER_LOG.pid.$name" 2>/dev/null)" 2>/dev/null; done; exit 0 ;;
  run)
    shift; name="$(arg_after --name "$@")"
    printf '%s\n' "$@" > "$DOCKER_ARGV"
    # What the container would find: the key file and the manifest it was given, as they are at the start.
    for v in "$@"; do
      case "$v" in
        *:/run/tqllm/api.key:ro)
          f="${v%:/run/tqllm/api.key:ro}"; cat "$f" > "$DOCKER_ARGV.key"
          python3 -c 'import os, sys; print(oct(os.stat(sys.argv[1]).st_mode & 0o777)[2:])' "$f" > "$DOCKER_ARGV.keymode" ;;
        *:/run/tqllm/model.tqfn:ro) cat "${v%:/run/tqllm/model.tqfn:ro}" > "$DOCKER_ARGV.manifest" ;;
      esac
    done
    [[ "${ENGINE_FAILS:-0}" == "1" ]] && exit 7
    [[ "${DOCKER_IDLE:-0}" == "1" ]] || exit 0
    echo $$ > "$DOCKER_LOG.pid.$name"; exec sleep 30 ;;
esac
STUB
# `ps` is stubbed so the guard against a second model server sees only what a test asks; `nvidia-smi` answers the
# launcher's two questions: the card's architecture and its free memory.
printf '#!/usr/bin/env bash\nprintf "%%s\\n" "${PS_OUT:-}"\n' > "$FAKE_HOME/bin/ps"
cat > "$FAKE_HOME/bin/nvidia-smi" <<'STUB'
#!/usr/bin/env bash
echo "SMI $*" >> "$DOCKER_LOG"
case "$*" in
  *compute_cap*) echo "${SMI_CC:-8.6}" ;;
  *memory.free*) echo "${SMI_FREE:-24000}" ;;
esac
STUB
chmod +x "$FAKE_HOME/bin/docker" "$FAKE_HOME/bin/ps" "$FAKE_HOME/bin/nvidia-smi"

ARGV="$WORK/argv"
TEST_PORT=39999
NAME="qwen4-35b-a3b-tqllm-${TEST_PORT}"
STATE="$FAKE_HOME/.local/share/x/state"
launch_in() { # install folder, env... -- runs the launcher under the fake home; the docker argv lands in $ARGV
  local rel="$1"; shift
  : > "$WORK/docker.log"; rm -f "$ARGV" "$ARGV".*
  env -i PATH="$FAKE_HOME/bin:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL="$rel" \
      DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" PORT="$TEST_PORT" "$@" \
      bash "$LAUNCHER" >"$WORK/launch.out" 2>&1
}
launch() { launch_in .local/share/x "$@"; }
launch_args() { # env... -- extra-args... : the same, with arguments for the launcher after a literal --
  local envs=(); while (( $# )) && [[ "$1" != "--" ]]; do envs+=("$1"); shift; done; shift
  : > "$WORK/docker.log"; rm -f "$ARGV" "$ARGV".*
  env -i PATH="$FAKE_HOME/bin:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL=.local/share/x \
      DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" PORT="$TEST_PORT" ${envs[@]+"${envs[@]}"} \
      bash "$LAUNCHER" "$@" >"$WORK/launch.out" 2>&1
}
has_arg()  { grep -qxF -- "$1" "${2:-$ARGV}"; }
has_pair() { awk -v a="$1" -v b="$2" 'p==a && $0==b {f=1} {p=$0} END{exit !f}' "${3:-$ARGV}"; }
ran() { grep -q '^CALL run' "$WORK/docker.log"; }
# What follows the image name: the server's own options, on one line.
server_args() { awk -v img="$REF" 'f {printf "%s%s", sep, $0; sep=" "} $0 == img {f=1} END {print ""}' "$ARGV"; }
# What precedes it, without the -e pairs: docker's own options, on one line.
docker_opts() { awk -v img="$REF" '$0 == img {exit} skip {skip=0; next} $0 == "-e" {skip=1; next} {printf "%s%s", sep, $0; sep=" "} END {print ""}' "$ARGV"; }
envs() { awk -v img="$REF" '$0 == img {exit} p == "-e" {print} {p=$0}' "$ARGV" | sort | tr '\n' ' ' | sed 's/ $//'; }
PART1="UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf"
PART2="UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf"

echo
echo "launcher: the default profile, as a benchmark harness starts it"
assert_ok "the manifest names the image by its digest" grep -qxF "TQLLM_IMAGE=$REF" "$ENV_FILE"
assert_fails "the manifest holds no absolute path" grep -qE "=(/|.*$WORK)" "$ENV_FILE"
launch REASONING_EFFORT=low
assert_ok "it starts the container" ran
assert_eq "docker's own options: removed at exit, named for the install and port, every GPU, memory locking, the port on loopback only, the weights read-only" \
  "--rm --name $NAME --gpus all --ulimit memlock=-1:-1 -p 127.0.0.1:${TEST_PORT}:8086 -v $WEIGHTS:/models:ro" "$(docker_opts)"
assert_eq "the image's own settings, through its environment" \
  "CONTEXT=131072 HOME=/tmp MAX_TOKENS=32768 MODEL_FILE=/models/$PART1 PARALLEL=1 REASONING=on" "$(envs)"
assert_eq "the server's options after the image name" \
  "--exact on --qsa-from 4096 --name qwen4-35b-a3b --reasoning-effort low" "$(server_args)"
assert_fails "no key is set on loopback" has_arg --api-key-file
assert_fails "...and the documented --api-key, which takes the key itself, is never used" grep -q -- '--api-key$' "$ARGV"
assert_fails "no memory format is named: the engine chooses" grep -q '^KV_FORMAT=' "$ARGV"
assert_fails "no memory limit on a card's combination" has_arg --memory
assert_fails "the container does not share the host's network" grep -q -- '--network' "$ARGV"
assert_ok "it says what it started" grep -q "PROFILE=coding (MEASURED-3090-2026-12-11) ctx=131072 parallel=1 kv=auto drafter=mtp thinking=low" "$WORK/launch.out"
assert_ok "an RTX 3090's architecture draws no warning" bash -c "! grep -q 'Untested architecture' '$WORK/launch.out'"
launch
assert_eq "with nothing said, the same: effort low is the install's" \
  "--exact on --qsa-from 4096 --name qwen4-35b-a3b --reasoning-effort low" "$(server_args)"
launch SMI_CC=8.9
assert_ok "on an RTX 4090 it says the figures come from another architecture" grep -q 'this GPU is sm_89; this combination.s figures come from sm_86' "$WORK/launch.out"
assert_ok "...and still starts" ran

echo
echo "launcher: thinking"
launch THINKING=0 REASONING_EFFORT=low
assert_ok "THINKING=0: the image's REASONING is off" has_arg REASONING=off
assert_eq "...and no level is passed" "--exact on --qsa-from 4096 --name qwen4-35b-a3b" "$(server_args)"
launch REASONING_EFFORT=default
assert_ok "REASONING_EFFORT=default: thinking on" has_arg REASONING=on
assert_fails "...with no level, the engine's own" has_arg --reasoning-effort
launch REASONING_EFFORT=xhigh
assert_ok "REASONING_EFFORT=xhigh is passed" has_pair --reasoning-effort xhigh
for bad in medium high none; do
  assert_fails "REASONING_EFFORT=$bad is refused" launch REASONING_EFFORT="$bad"
  assert_fails "...before anything starts" ran
done
launch THINKING_BUDGET=12000
assert_ok "THINKING_BUDGET is the server's --reasoning-budget" has_pair --reasoning-budget 12000
launch THINKING_BUDGET=0
assert_ok "a budget of 0 is passed as 0 (end thinking at once), not dropped" has_pair --reasoning-budget 0
launch THINKING=0 THINKING_BUDGET=12000
assert_fails "with thinking off no budget is passed" has_arg --reasoning-budget
assert_fails "a budget that is not a number is refused" launch THINKING_BUDGET=lots

echo
echo "launcher: profiles and per-run settings"
launch PROFILE=nodraft
assert_ok "drafter off: the server is given a manifest, not the GGUF" has_arg "MODEL_FILE=/run/tqllm/model.tqfn"
assert_ok "...and the GGUF's first part as its tokenizer" has_arg "TOKENIZER_FILE=/models/$PART1"
assert_eq "...the manifest names the same two files and no drafts" "gguf=/models/$PART1|gguf=/models/$PART2|drafts=0" \
  "$(tr '\n' '|' < "$ARGV.manifest" | sed 's/|$//')"
assert_ok "...mounted read-only from the install's state folder" has_pair -v "$STATE/model-${TEST_PORT}.tqfn:/run/tqllm/model.tqfn:ro"
assert_fails "...and removed when the container has ended" test -e "$STATE/model-${TEST_PORT}.tqfn"
launch PROFILE=q8
assert_ok "the q8 profile names the memory format through the image's KV_FORMAT" has_arg KV_FORMAT=q8
launch PROFILE=long
assert_ok "the long profile's window" has_arg CONTEXT=262144
launch CTX=65536 KV=q8/q4 PARALLEL=2 MAX_TOKENS=4096
assert_eq "CTX, KV, PARALLEL and MAX_TOKENS override the profile" "CONTEXT=65536 KV_FORMAT=q8/q4 MAX_TOKENS=4096 PARALLEL=2" \
  "$(envs | tr ' ' '\n' | grep -E '^(CONTEXT|KV_FORMAT|MAX_TOKENS|PARALLEL)=' | tr '\n' ' ' | sed 's/ $//')"
launch DRAFT_MAX=6
assert_ok "DRAFT_MAX fixes the drafts a step" has_pair --draft-max 6
for bad in 0 16 many; do assert_fails "DRAFT_MAX=$bad is refused" launch DRAFT_MAX="$bad"; done
assert_fails "DRAFT_MAX with the drafter off is refused" launch DRAFTER=off DRAFT_MAX=6
assert_fails "an unknown memory format is refused" launch KV=int8
assert_fails "an unknown drafter setting is refused" launch DRAFTER=dflash
assert_fails "a window that is not a number is refused" launch CTX=big
assert_fails "an unknown profile is refused" launch PROFILE=nope
assert_ok "...naming the ones there are" grep -q 'coding|nodraft|small|q8|long' "$WORK/launch.out"
launch GPU_DEVICE=1
assert_ok "GPU_DEVICE names one card" has_pair --gpus device=1
launch TQLLM_MEMORY_MB=56000
assert_ok "TQLLM_MEMORY_MB is docker's memory limit" has_pair --memory 56000m
launch_args -- --prefill-int8 on
assert_eq "extra arguments go to the server, after everything the launcher set" \
  "--exact on --qsa-from 4096 --name qwen4-35b-a3b --reasoning-effort low --prefill-int8 on" "$(server_args)"
launch_in .local/share/s
assert_ok "the Spark's install runs under the memory limit it was measured under" has_pair --memory 100000m
assert_ok "...with the same image and server options" bash -c "[[ '$(server_args)' == '--exact on --qsa-from 4096 --name qwen4-35b-a3b --reasoning-effort low' ]]"
launch_in .local/share/s PROFILE=coding SMI_FREE=100
assert_fails "a profile with no memory figure makes no memory check" grep -q 'was seen to use' "$WORK/launch.out"

echo
echo "launcher: the key"
SECRET="k-test-0123456789"
assert_fails "HOST off loopback without a key is refused" launch HOST=0.0.0.0
assert_fails "...before anything starts" ran
assert_ok "...saying why: the port serves more than the API" grep -q 'chat page, a monitor and an admin route' "$WORK/launch.out"
launch HOST=0.0.0.0 TQLLM_API_KEY="$SECRET"
assert_ok "with TQLLM_API_KEY it starts, published on that address" has_pair -p "0.0.0.0:${TEST_PORT}:8086"
assert_ok "the server is told where the key file is" has_pair --api-key-file /run/tqllm/api.key
assert_eq "the file the container is given holds the key" "$SECRET" "$(cat "$ARGV.key")"
assert_eq "...and only its owner can read it" "600" "$(cat "$ARGV.keymode")"
assert_fails "the key is on no docker command line" grep -qF "$SECRET" "$WORK/docker.log"
assert_fails "...in no container environment or argument" grep -qF "$SECRET" "$ARGV"
assert_fails "...and not in what the launcher prints" grep -qF "$SECRET" "$WORK/launch.out"
assert_fails "the launcher's copy of the key is removed when the container has ended" test -e "$STATE/api-${TEST_PORT}.key"
printf '%s' "$SECRET" > "$WORK/own.key"
launch TQLLM_API_KEY_FILE="$WORK/own.key"
assert_ok "TQLLM_API_KEY_FILE is mounted as it is, read-only" has_pair -v "$WORK/own.key:/run/tqllm/api.key:ro"
assert_ok "...and is left where it was" test -s "$WORK/own.key"
assert_fails "a key file that does not exist is refused" launch TQLLM_API_KEY_FILE="$WORK/none.key"
launch HOST=localhost
assert_ok "HOST=localhost is published on the loopback address" has_pair -p "127.0.0.1:${TEST_PORT}:8086"

echo
echo "launcher: what it refuses to start beside, and what it warns about"
assert_fails "another model server running is refused" launch PS_OUT="4242 /usr/local/bin/tqserve --model /models/x.gguf"
assert_fails "...before anything starts" ran
assert_fails "...another engine's too" launch PS_OUT="4242 /opt/llama/llama-server -m x"
launch PS_OUT="4242 /usr/local/bin/tqserve --model /models/x.gguf" ALLOW_COEXIST=1
assert_ok "ALLOW_COEXIST=1 starts anyway" ran
assert_fails "a container of this name still running is refused" launch CONTAINER_STATE=running
assert_ok "...with the command that removes it" grep -qF "docker rm -f $NAME" "$WORK/launch.out"
launch CONTAINER_STATE=exited
assert_ok "one that has exited is cleared, and the start goes on" bash -c "grep -qxF 'CALL rm $NAME' '$WORK/docker.log' && grep -q '^CALL run' '$WORK/docker.log'"
mv "$WEIGHTS/$PART2" "$WEIGHTS/$PART2.away"
assert_fails "a missing weight file is refused" launch
assert_fails "...before anything starts" ran
mv "$WEIGHTS/$PART2.away" "$WEIGHTS/$PART2"
launch MODEL="$WEIGHTS"
assert_ok "MODEL names the weights folder outright" has_pair -v "$WEIGHTS:/models:ro"
launch SMI_FREE=20000
assert_ok "less free memory than the profile was seen to use: a warning that the engine may serve a smaller window" \
  grep -q "profile 'coding' was seen to use ~23322 MiB; 20000 MiB is free" "$WORK/launch.out"
assert_ok "...and it starts all the same" ran
launch SMI_FREE=20000 CTX=65536
assert_fails "a window chosen by hand skips that check" grep -q 'was seen to use' "$WORK/launch.out"
launch ENGINE_FAILS=1; rc=$?
assert_eq "the container's exit status is the launcher's" "7" "$rc"

echo
echo "launcher: --help, and SIGTERM removes the container"
assert_ok "--help prints the profile table and the warnings" bash -c "
  env -i PATH='$FAKE_HOME/bin:/usr/bin:/bin' HOME='$FAKE_HOME' LOCAL_AI_INSTALL_REL=.local/share/x bash '$LAUNCHER' --help \
    | tr '\n' ' ' | grep -q 'coding .*131072 ctx  kv auto  drafter mtp .*NEVER RUN ON AN RTX 4090'"
# A job runner gives a cancelled job a fixed time and then SIGKILLs what is left. A graceful stop that hangs
# (STOP_HANGS_S) must not be waited for: the container is removed outright, and the launcher is gone in seconds.
: > "$WORK/docker.log"; rm -f "$ARGV" "$ARGV".*
env -i PATH="$FAKE_HOME/bin:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL=.local/share/x \
    DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" DOCKER_IDLE=1 STOP_HANGS_S=30 PORT="$TEST_PORT" \
    TQLLM_API_KEY="$SECRET" DRAFTER=off bash "$LAUNCHER" >/dev/null 2>&1 &
lpid=$!
for _ in $(seq 1 40); do [[ -f "$WORK/docker.log.pid.$NAME" ]] && break; sleep 0.3; done
assert_ok "the container is up before the signal, with its key file and manifest in place" \
  test -f "$WORK/docker.log.pid.$NAME" -a -f "$STATE/api-${TEST_PORT}.key" -a -f "$STATE/model-${TEST_PORT}.tqfn"
kill -TERM "$lpid" 2>/dev/null
for _ in $(seq 1 $(( STOP_WITHIN_S * 3 ))); do kill -0 "$lpid" 2>/dev/null || break; sleep 0.3; done
assert_fails "the launcher has exited within ${STOP_WITHIN_S}s of the signal" kill -0 "$lpid"
assert_ok "the container was removed outright" grep -qxF "CALL rm -f $NAME" "$WORK/docker.log"
assert_fails "no graceful stop was waited for" grep -q '^CALL stop' "$WORK/docker.log"
assert_fails "the key file is gone" test -e "$STATE/api-${TEST_PORT}.key"
assert_fails "the manifest is gone" test -e "$STATE/model-${TEST_PORT}.tqfn"
kill "$lpid" 2>/dev/null; pkill -f "sleep 30" 2>/dev/null || true

finish
