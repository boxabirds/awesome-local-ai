#!/usr/bin/env bash
# qwen4_fast backend: the pins in its Dockerfile, the deterministic image tag
# and the rule that an install does not compile, weights found in a local models folder
# before anything is downloaded, the manifest round-trip, and the exact
# docker / server argv the launcher builds for each kind of weights -- all
# without Docker, a GPU or a download. `docker` is a stub on PATH that records
# what it was asked to do, so these assert the command line itself.
set -uo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$DIR/.." && pwd)"
LOG_FILE="$(mktemp)"; export LOG_FILE
. "$DIR/lib.sh"
. "$REPO_ROOT/lib/common.sh"
INSTALL_ROOT="$(mktemp -d)"
. "$REPO_ROOT/lib/model.sh"
. "$REPO_ROOT/lib/qwen4_fast.sh"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK" "$INSTALL_ROOT" "$LOG_FILE"' EXIT

CTX_DIR="$REPO_ROOT/lib/runtime/qwen4_fast"
LAUNCHER="$REPO_ROOT/lib/runtime/server-qwen4_fast.sh"
TC="qwen/4-thinkingcap/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi"   # a fine-tune: one-file GGUF, table pinned apart
THINK="qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-pi"       # the 4090 combination with a thinking budget
XHIGH="qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-xhigh-pi" # ...the same at reasoning effort xhigh, fixed
SWIFT="qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-swift-pi" # ...and a fine-tune beside it: two-part GGUF, no pack
SWIFT3090="qwen/4/35b-a3b/ubuntu/nvidia3090/qwen4_fast-think-swift-pi" # the same fine-tune on an RTX 3090
COMBOS="qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi qwen/4/35b-a3b/ubuntu/nvidia3090/qwen4_fast-pi $TC $THINK $XHIGH $SWIFT $SWIFT3090"
NO_PACK=" $TC $SWIFT $SWIFT3090 "               # fine-tunes: the engine's makers publish a pack of the base model only
ONE_FILE_GGUF=" $TC "
sha256_of() { shasum -a 256 "$1" | cut -d' ' -f1; }

echo "the Dockerfile's pins"
assert_ok "the engine is pinned to a full commit" \
  bash -c "[[ '$(q4f_dockerfile_arg REPO_COMMIT)' =~ ^[0-9a-f]{40}\$ ]]"
assert_eq "prefix-cache.patch is the file its pinned hash names" \
  "$(q4f_dockerfile_arg PATCH_SHA256)" "$(sha256_of "$CTX_DIR/prefix-cache.patch")"
assert_eq "prefix-cache-aligned.patch is the file its pinned hash names" \
  "$(q4f_dockerfile_arg ALIGNED_PATCH_SHA256)" "$(sha256_of "$CTX_DIR/prefix-cache-aligned.patch")"
assert_eq "thinking-budget.patch is the file its pinned hash names" \
  "$(q4f_dockerfile_arg THINK_PATCH_SHA256)" "$(sha256_of "$CTX_DIR/thinking-budget.patch")"
assert_ok "the server's thinking budget is applied where the server is, after the engine builds are copied in" bash -c "
  awk '/^COPY --from=build/ {seen=1} seen && /git apply \/tmp\/thinking-budget.patch/ {ok=1} END {exit !ok}' '$CTX_DIR/Dockerfile'"
assert_ok "the patch's own tests run in the image build" grep -q 'python3 tools/test_thinking_budget.py' "$CTX_DIR/Dockerfile"
assert_ok "the patch changes the server and no engine source" bash -c "
  ! grep '^diff --git' '$CTX_DIR/thinking-budget.patch' | grep -q ' a/csrc/'"
for pin in BINARY_SHA256 DFLASH_SHA256 TOKENIZER_SHA256; do
  assert_ok "$pin is a sha256" bash -c "[[ '$(q4f_dockerfile_arg $pin)' =~ ^[0-9a-f]{64}\$ ]]"
done
assert_ok "the Hub revision for the tokenizer and drafter is a full commit" \
  bash -c "[[ '$(q4f_dockerfile_arg HF_REVISION)' =~ ^[0-9a-f]{40}\$ ]]"
assert_eq "the host CUDA floor is read from the runtime base image" "12.8" "$(q4f_min_host_cuda)"
for b in $Q4F_BUILDS; do
  assert_ok "the image holds the '$b' build" grep -q "qwen4_fast_iq\.$b" "$CTX_DIR/Dockerfile"
done
assert_ok "the entrypoint is installed under the engine's name" \
  grep -qx 'ENTRYPOINT \["/opt/q4f/qwen4_fast-serve"\]' "$CTX_DIR/Dockerfile"

echo
echo "the image tag"
TAG="$(q4f_image_tag)"
COMMIT="$(q4f_dockerfile_arg REPO_COMMIT)"
assert_ok "tag is <repo>:<release>-<commit>-<folder hash>" \
  bash -c "[[ '$TAG' =~ ^awesome-local-ai/qwen4_fast:v[0-9.]+-${COMMIT:0:$Q4F_TAG_HASH_LEN}-[0-9a-f]{$Q4F_TAG_HASH_LEN}\$ ]]"
assert_eq "the same files give the same tag" "$TAG" "$(q4f_image_tag)"
for f in $Q4F_CONTEXT_FILES; do
  cp -R "$CTX_DIR" "$WORK/ctx"
  echo "# changed" >> "$WORK/ctx/$f"
  changed="$(Q4F_CONTEXT_DIR="$WORK/ctx" q4f_image_tag)"
  assert_ok "a change to $f gives another tag" test "$changed" != "$TAG"
  rm -rf "$WORK/ctx"
done
assert_ok "every file the Dockerfile copies in is part of the tag" bash -c "
  for f in \$(sed -nE 's/^COPY ([^ -][^ ]*) .*/\1/p' '$CTX_DIR/Dockerfile'); do
    [[ ' $Q4F_CONTEXT_FILES ' == *\" \$f \"* ]] || exit 1
  done"

echo
echo "build folders kept as a series ran them (as-tested/)"
AS_TESTED_DIR="$CTX_DIR/as-tested"
AS_TESTED_NAME="0.3.1-cache-think1"
AS_TESTED_TAG="awesome-local-ai/qwen4_fast:v0.3.1-719172b8bff4-5a5e3adcc782"   # install_manifest.Q4F_IMAGE of its runs
AS_TESTED_SERIES="$REPO_ROOT/combinations/$THINK/benchmarks/vidi"
as_tested() { # env... -- the build folder and tag the launcher settles on, in a clean shell
  env -u Q4F_CONTEXT_DIR -u Q4F_AS_TESTED "$@" bash -c "
    set -euo pipefail
    . '$REPO_ROOT/lib/common.sh'; . '$REPO_ROOT/lib/qwen4_fast.sh'
    _q4f_check_context; echo \"\$Q4F_CONTEXT_DIR\"; q4f_image_tag" 2>/dev/null
}
for d in "$AS_TESTED_DIR"/*/; do
  name="$(basename "$d")"
  assert_ok "as-tested/$name has a README" test -f "$d/README.md"
  for f in $Q4F_CONTEXT_FILES; do
    listed="$(sed -nE "s/^\| \`${f//./\\.}\` \| \`([0-9a-f]{64})\` \|$/\1/p" "$d/README.md")"
    assert_eq "as-tested/$name/$f is the file its README lists" "$listed" "$(sha256_of "$d/$f")"
  done
  assert_ok "as-tested/$name holds only the build files and its README" bash -c "
    [[ \"\$(cd '$d' && ls -A | sort | tr '\n' ' ')\" == \"\$(printf '%s\n' README.md $Q4F_CONTEXT_FILES | sort | tr '\n' ' ')\" ]]"
done
assert_eq "Q4F_AS_TESTED=$AS_TESTED_NAME builds from that folder, under the tag its series' records name" \
  "$(printf '%s\n%s' "$AS_TESTED_DIR/$AS_TESTED_NAME" "$AS_TESTED_TAG")" "$(as_tested Q4F_AS_TESTED="$AS_TESTED_NAME")"
assert_ok "...and the README says so" grep -qF "$AS_TESTED_TAG" "$AS_TESTED_DIR/$AS_TESTED_NAME/README.md"
assert_ok "...and it is not the current folder's tag" test "$(as_tested Q4F_AS_TESTED="$AS_TESTED_NAME" | tail -n 1)" != "$TAG"
AS_TESTED_RUNS=5
assert_eq "the series' $AS_TESTED_RUNS runs are published" "$AS_TESTED_RUNS" \
  "$(find "$AS_TESTED_SERIES" -mindepth 2 -maxdepth 2 -path '*/v2-q4f031think12k-r*/run.json' | wc -l | tr -d ' ')"
for r in "$AS_TESTED_SERIES"/v2-q4f031think12k-r*/; do
  assert_eq "$(basename "$r")'s record names the as-tested tag" "$AS_TESTED_TAG" \
    "$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["identity"]["install_manifest"]["Q4F_IMAGE"])' "$r/run.json")"
done
assert_eq "without Q4F_AS_TESTED the current folder is used" "$(printf '%s\n%s' "$CTX_DIR" "$TAG")" "$(as_tested)"
assert_fails "an unknown kept build is refused" as_tested Q4F_AS_TESTED=no-such-build
assert_fails "a name that climbs out of as-tested/ is refused" as_tested Q4F_AS_TESTED=../qwen4_fast
assert_fails "Q4F_AS_TESTED with Q4F_CONTEXT_DIR is refused" \
  as_tested Q4F_AS_TESTED="$AS_TESTED_NAME" Q4F_CONTEXT_DIR="$CTX_DIR"
assert_ok "the refusal lists the kept builds" bash -c "
  env -u Q4F_CONTEXT_DIR Q4F_AS_TESTED=no-such-build bash -c \". '$REPO_ROOT/lib/common.sh'; . '$REPO_ROOT/lib/qwen4_fast.sh'; _q4f_check_context\" 2>&1 \
    | grep -qF '$AS_TESTED_NAME'"

echo
echo "ensure_backend: an install does not compile"
mkdir -p "$WORK/bin"
# The stub has an image once IMAGE_PRESENT=1 says so, or once a build or a pull has "made" one.
cat > "$WORK/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "CALL $*" >> "$DOCKER_LOG"
case "$1" in
  info)  case "$*" in *Runtimes*) echo '{"nvidia":{}}' ;; *) echo 27.0.0 ;; esac ;;
  image) [[ "${IMAGE_PRESENT:-0}" == "1" || -e "$DOCKER_LOG.made" ]] || exit 1
         case "$*" in *Entrypoint*) echo "${IMAGE_ENTRYPOINT:-[\"/opt/q4f/qwen4_fast-serve\"]}" ;; esac ;;
  build) [[ "${BUILD_RC:-0}" == "0" ]] || exit 1; : > "$DOCKER_LOG.made" ;;
  pull)  : > "$DOCKER_LOG.made" ;;
  run)   echo "GPU 0: stub" ;;
esac
STUB
printf '#!/usr/bin/env bash\necho "| NVIDIA-SMI 580.00   Driver Version: 580.00   CUDA Version: %s |"\n' '${SMI_CUDA:-13.0}' > "$WORK/bin/nvidia-smi"
chmod +x "$WORK/bin/docker" "$WORK/bin/nvidia-smi"
ensure() { # env... -- ensure_backend in a clean shell with the stubs first on PATH; prints the image it settled on
  : > "$WORK/docker.log"; rm -f "$WORK/docker.log.made"
  env -u Q4F_IMAGE -u Q4F_IMAGE_REF -u Q4F_BUILD_IMAGE PATH="$WORK/bin:$PATH" DOCKER_LOG="$WORK/docker.log" "$@" bash -c "
    set -euo pipefail
    . '$REPO_ROOT/lib/common.sh'; . '$REPO_ROOT/lib/qwen4_fast.sh'
    ensure_backend >'$WORK/ensure.out' 2>&1
    echo \"\$Q4F_IMAGE\"" 2>/dev/null
}
built()  { grep -q '^CALL build' "$WORK/docker.log"; }
pulled() { grep -q '^CALL pull' "$WORK/docker.log"; }
DIGEST_REF="registry.example/qwen4_fast@sha256:$(printf 'a%.0s' $(seq 1 64))"

assert_eq "an image already present under the deterministic tag is used" "$TAG" "$(ensure IMAGE_PRESENT=1)"
assert_fails "...nothing is built" built
assert_fails "...nothing is pulled" pulled
assert_ok "...and the GPU is checked from inside that image" \
  grep -qE "^CALL run --rm --gpus device=0 --entrypoint nvidia-smi $TAG -L\$" "$WORK/docker.log"

assert_fails "no image on the machine: the install stops" ensure IMAGE_PRESENT=0
assert_fails "...WITHOUT building" built
assert_fails "...and without pulling (no published image is named)" pulled
assert_ok "...naming the image it wanted" grep -qF "$TAG" "$WORK/ensure.out"
assert_ok "...and the opt-in that builds it" grep -qF "Q4F_BUILD_IMAGE=1" "$WORK/ensure.out"
assert_ok "...and that none is published yet" grep -qiF "none is published yet" "$WORK/ensure.out"

assert_eq "Q4F_BUILD_IMAGE=1 is the only way an install builds" "$TAG" "$(ensure IMAGE_PRESENT=0 Q4F_BUILD_IMAGE=1)"
assert_ok "...with docker build -t <tag> <the build folder>" \
  grep -qxF "CALL build -t $TAG $CTX_DIR" "$WORK/docker.log"
assert_fails "a failed build stops the install" ensure IMAGE_PRESENT=0 Q4F_BUILD_IMAGE=1 BUILD_RC=1
ensure IMAGE_PRESENT=1 Q4F_BUILD_IMAGE=1 >/dev/null
assert_fails "an image that is already there is not rebuilt, even when asked" built
assert_eq "Q4F_AS_TESTED with Q4F_BUILD_IMAGE=1 builds the kept folder under its own tag" \
  "$AS_TESTED_TAG" "$(ensure IMAGE_PRESENT=0 Q4F_BUILD_IMAGE=1 Q4F_AS_TESTED="$AS_TESTED_NAME")"
assert_ok "...with docker build -t <its tag> <the kept folder>" \
  grep -qxF "CALL build -t $AS_TESTED_TAG $AS_TESTED_DIR/$AS_TESTED_NAME" "$WORK/docker.log"

assert_eq "a published image named by digest is pulled, and is what the launcher will run" \
  "$DIGEST_REF" "$(ensure IMAGE_PRESENT=0 Q4F_IMAGE_REF="$DIGEST_REF")"
assert_ok "...with docker pull <that reference>" grep -qxF "CALL pull $DIGEST_REF" "$WORK/docker.log"
assert_fails "...and nothing is built" built
ensure IMAGE_PRESENT=0 Q4F_IMAGE_REF="$DIGEST_REF" Q4F_BUILD_IMAGE=1 >/dev/null
assert_fails "pulling comes before building when both are possible" built
assert_fails "a published image named by tag, not digest, is refused" ensure IMAGE_PRESENT=0 Q4F_IMAGE_REF="registry.example/qwen4_fast:latest"
assert_fails "...and not pulled" pulled

assert_eq "Q4F_IMAGE names an image already on the machine under another name" \
  "local/q4f:mine" "$(ensure IMAGE_PRESENT=1 Q4F_IMAGE=local/q4f:mine)"
assert_fails "an image with another entrypoint is refused: its engine would not get the launcher's settings" \
  ensure IMAGE_PRESENT=1 Q4F_IMAGE=local/other:1 IMAGE_ENTRYPOINT='["/entrypoint.sh"]'
assert_ok "...and the refusal says so" grep -qF '/entrypoint.sh' "$WORK/ensure.out"

assert_fails "a driver older than the image's CUDA is refused" ensure IMAGE_PRESENT=0 Q4F_BUILD_IMAGE=1 SMI_CUDA=12.4
assert_fails "...before anything is built" built
assert_fails "an unknown default build is refused" ensure IMAGE_PRESENT=1 Q4F_BUILD=nightly
for c in $COMBOS; do
  assert_ok "$c: names no published image (none exists yet)" grep -qxF 'Q4F_IMAGE_REF=""' "$REPO_ROOT/combinations/$c/config.sh"
done

echo
echo "weights: found locally first, downloaded only when absent"
REC_A="UD/a-00001-of-00002.gguf"; REC_B="UD/a-00002-of-00002.gguf"
mk_weights() { # dir -- the two files, 4 bytes each
  mkdir -p "$1/UD"; printf 'one\n' > "$1/$REC_A"; printf 'two\n' > "$1/$REC_B"
}
mk_weights "$WORK/ref"
SHA_A="$(sha256_of "$WORK/ref/$REC_A")"; SHA_B="$(sha256_of "$WORK/ref/$REC_B")"
GGUF_RECORDS="
$REC_A|4|$SHA_A
$REC_B|4|$SHA_B
"
REL="example/repo@aaaa1111bbbb"
# `hf` is a stub that records the call; with HF_COPY_FROM it also "downloads" by copying from there.
cat > "$WORK/bin/hf" <<'STUB'
#!/usr/bin/env bash
echo "CALL $*" >> "$HF_LOG"
[[ "$1" == "download" && -n "${HF_COPY_FROM:-}" ]] || exit 0
while (( $# )); do case "$1" in --include) f="$2"; shift ;; --local-dir) d="$2"; shift ;; esac; shift; done
mkdir -p "$d/$(dirname "$f")" && cp "$HF_COPY_FROM/$f" "$d/$f"
STUB
chmod +x "$WORK/bin/hf"
fetch() { # env... -- backend_fetch_model in a clean shell; prints "<artifact dir>|<MODEL_SUBDIR>|<rel>|<files>"
  env PATH="$WORK/bin:$PATH" HF_LOG="$WORK/hf.log" HOME="$WORK/home" "$@" bash -c "
    set -euo pipefail
    . '$REPO_ROOT/lib/common.sh'; . '$REPO_ROOT/lib/model.sh'; . '$REPO_ROOT/lib/qwen4_fast.sh'
    MODEL_DISPLAY_NAME=x
    Q4F_GGUF_REPO=example/repo Q4F_GGUF_REVISION=\"\${REV:-aaaa1111bbbbcccc}\" Q4F_GGUF_FILES=\"\${RECORDS:-$GGUF_RECORDS}\"
    Q4F_PACK_REPO=example/pack Q4F_PACK_REVISION=dddd2222eeeeffff Q4F_PACK_FILES='pk/p.q4iq|4|$SHA_A'
    if [[ -n \"\${TABLE:-}\" ]]; then
      Q4F_TABLE_REPO=example/base Q4F_TABLE_REVISION=9999aaaa8888bbbb Q4F_TABLE_FILE=\"\$TABLE\"
    fi
    backend_fetch_model
    echo \"\$MODEL_ARTIFACT|\$MODEL_SUBDIR|\$Q4F_WEIGHTS_REL|\$Q4F_WEIGHT_FILES\${TABLE:+|\$Q4F_TABLE_REL|\$Q4F_TABLE_FILE_REL|\$MODEL_REPO}\"" 2>/dev/null | tail -1
}
CACHE_REL=".cache/awesome-local-ai/qwen4_fast-models"
mkdir -p "$WORK/home"

: > "$WORK/hf.log"; mk_weights "$WORK/home/models/$REL"
out="$(fetch)"
assert_eq "files in \$HOME/models/<org>/<repo>@<short rev>/ at the listed sizes are used where they are" \
  "$WORK/home/models/$REL|models/example|$REL|$REC_A $REC_B" "$out"
assert_fails "...and nothing is downloaded" grep -q '^CALL download' "$WORK/hf.log"
assert_fails "...and nothing is written beside them" test -e "$WORK/home/models/$REL/.awesome-local-ai-verified"
assert_fails "...and no cache is made" test -e "$WORK/home/$CACHE_REL"

: > "$WORK/hf.log"; mk_weights "$WORK/elsewhere/$REL"; rm -rf "$WORK/home/models"
out="$(fetch Q4F_MODELS_DIR="$WORK/elsewhere")"
assert_eq "Q4F_MODELS_DIR names another models folder" "$WORK/elsewhere/$REL" "${out%%|*}"
assert_fails "...and nothing is downloaded" grep -q '^CALL download' "$WORK/hf.log"
assert_fails "...and no absolute path reaches the manifest" bash -c "[[ '$out' == *'|/'* ]]"

: > "$WORK/hf.log"; printf 'x' >> "$WORK/elsewhere/$REL/$REC_B"
out="$(fetch Q4F_MODELS_DIR="$WORK/elsewhere" HF_COPY_FROM="$WORK/ref")"
assert_eq "a local file of the wrong size is not used: the cache is filled instead" \
  "$WORK/home/$CACHE_REL/$REL|$CACHE_REL/example|$REL|$REC_A $REC_B" "$out"
for f in "$REC_A" "$REC_B"; do
  assert_ok "...by asking the Hub for $f at the pinned revision" grep -qxF \
    "CALL download example/repo --revision aaaa1111bbbbcccc --include $f --local-dir $WORK/home/$CACHE_REL/$REL" "$WORK/hf.log"
done
assert_eq "...and for nothing else" "2" "$(grep -c '^CALL download' "$WORK/hf.log")"
assert_ok "the wrong-sized local file was left alone" test "$(wc -c < "$WORK/elsewhere/$REL/$REC_B" | tr -d ' ')" = 5
MODEL_REVISION=aaaa1111bbbbcccc
assert_eq "downloaded and hash-verified files leave a marker: valid at this revision" "valid" \
  "$(hf_pinned_state "$WORK/home/$CACHE_REL/$REL")"
: > "$WORK/hf.log"; fetch >/dev/null
assert_fails "a second install downloads nothing" grep -q '^CALL download' "$WORK/hf.log"

rm -rf "$WORK/home/$CACHE_REL"; : > "$WORK/hf.log"
BAD="${GGUF_RECORDS//$SHA_B/$(printf '0%.0s' $(seq 1 64))}"
assert_fails "a download that does not match its published hash is refused" fetch RECORDS="$BAD" HF_COPY_FROM="$WORK/ref"
assert_eq "...and leaves no verified marker" "absent" "$(hf_pinned_state "$WORK/home/$CACHE_REL/$REL")"
rm -rf "$WORK/home/$CACHE_REL"
assert_fails "a download that leaves a file missing is refused" fetch

rm -rf "$WORK/home/$CACHE_REL"; : > "$WORK/hf.log"; mkdir -p "$WORK/ref/pk"; cp "$WORK/ref/$REC_A" "$WORK/ref/pk/p.q4iq"
out="$(fetch Q4F_WEIGHTS=pack HF_COPY_FROM="$WORK/ref")"
assert_eq "Q4F_WEIGHTS=pack fetches the project's pack instead" \
  "$WORK/home/$CACHE_REL/example/pack@dddd2222eeee|$CACHE_REL/example|example/pack@dddd2222eeee|pk/p.q4iq" "$out"
assert_fails "a kind of weights this backend does not know is refused" fetch Q4F_WEIGHTS=safetensors

echo
echo "weights from one repository, the token table from another"
# A fine-tune whose GGUF is one file: the weights are $REC_A alone, the table is the base model's file.
ONE="
$REC_A|4|$SHA_A
"
TREL="example/base@9999aaaa8888"; TFILE="T/base-00002-of-00002.gguf"
mkdir -p "$WORK/ref/T"; printf 'tbl\n' > "$WORK/ref/$TFILE"; SHA_T="$(sha256_of "$WORK/ref/$TFILE")"
TABLE_REC="$TFILE|4|$SHA_T"
rm -rf "$WORK/home/models" "$WORK/home/$CACHE_REL"; : > "$WORK/hf.log"
mkdir -p "$WORK/home/models/$REL/UD" "$WORK/home/models/$TREL/T"
cp "$WORK/ref/$REC_A" "$WORK/home/models/$REL/$REC_A"; cp "$WORK/ref/$TFILE" "$WORK/home/models/$TREL/$TFILE"
out="$(fetch RECORDS="$ONE" TABLE="$TABLE_REC")"
assert_eq "both are found in the models folder, each under its own <org>/<repo>@<short rev>" \
  "$WORK/home/models/$REL|models/example|$REL|$REC_A|$TREL|$TFILE|example/repo" "$out"
assert_fails "...and nothing is downloaded" grep -q '^CALL download' "$WORK/hf.log"

rm -rf "$WORK/home/models/$TREL"; : > "$WORK/hf.log"
out="$(fetch RECORDS="$ONE" TABLE="$TABLE_REC" HF_COPY_FROM="$WORK/ref")"
assert_eq "a table that is not there is downloaded; weights that are there are not" \
  "CALL download example/base --revision 9999aaaa8888bbbb --include $TFILE --local-dir $WORK/home/$CACHE_REL/$TREL" \
  "$(grep '^CALL download' "$WORK/hf.log")"
assert_eq "...and the weights are still the ones in the models folder" "$WORK/home/models/$REL" "${out%%|*}"
MODEL_REVISION=9999aaaa8888bbbb
assert_eq "...the downloaded table is hash-verified" "valid" "$(hf_pinned_state "$WORK/home/$CACHE_REL/$TREL")"
rm -rf "$WORK/home/$CACHE_REL"
assert_fails "a table that does not match its published hash is refused" \
  fetch RECORDS="$ONE" TABLE="$TFILE|4|$(printf '0%.0s' $(seq 1 64))" HF_COPY_FROM="$WORK/ref"
assert_fails "a table source that lists two files is refused" \
  fetch RECORDS="$ONE" TABLE="$TABLE_REC"$'\n'"$REC_B|4|$SHA_B"
out="$(fetch RECORDS="$ONE")"
assert_eq "with no table source set, nothing about a table reaches the manifest" "" \
  "$(LOG_FILE=/dev/null bash -c ". '$REPO_ROOT/lib/common.sh'; . '$REPO_ROOT/lib/qwen4_fast.sh'; backend_manifest_extra" | sed -nE 's/^Q4F_TABLE_(REL|FILE_REL)=(.+)$/\2/p' | tr -d "'")"

echo "combination configs"
ids=""
for c in $COMBOS; do
  cfg="$REPO_ROOT/combinations/$c/config.sh"; tsv="$REPO_ROOT/combinations/$c/profiles.tsv"
  assert_ok "$c: backend is qwen4_fast" grep -qE '^BACKEND="qwen4_fast"' "$cfg"
  assert_ok "$c: the default weights are the GGUF" grep -qxF 'Q4F_WEIGHTS="${Q4F_WEIGHTS:-gguf}"' "$cfg"
  assert_ok "$c: the GGUF's revision is a full commit" grep -qE '^Q4F_GGUF_REVISION="[0-9a-f]{40}"' "$cfg"
  if [[ "$NO_PACK" != *" $c "* ]]; then
  assert_ok "$c: the pack's revision is the image's tokenizer and drafter revision" \
    grep -qxF "Q4F_PACK_REVISION=\"$(q4f_dockerfile_arg HF_REVISION)\"" "$cfg"
  fi
  assert_ok "$c: opts out of automatic selection" grep -qE '^AUTO_SELECT=0$' "$cfg"
  assert_ok "$c: the client's limit is the default profile's window" grep -qE '^CONTEXT_LIMIT=131072( |$)' "$cfg"
  assert_ok "$c: every required variable is set" bash -c "
    . '$cfg'; for v in $BACKEND_REQUIRED_VARS; do [[ -n \"\${!v:-}\" ]] || exit 1; done"
  if [[ "$ONE_FILE_GGUF" != *" $c "* ]]; then
  kinds="GGUF PACK"; [[ "$NO_PACK" == *" $c "* ]] && kinds="GGUF"
  for kind in $kinds; do
    assert_ok "$c: every $kind file is listed as path|bytes|sha256" bash -c "
      . '$cfg'; v=Q4F_${kind}_FILES; n=0
      while IFS= read -r l; do [[ -z \"\$l\" ]] && continue; n=\$((n+1))
        [[ \"\$l\" =~ ^[^|[:space:]]+\\|[0-9]+\\|[0-9a-f]{64}\$ ]] || exit 1; done <<< \"\${!v}\"
      (( n == 2 ))"
  done
  assert_ok "$c: the GGUF's part 1 is listed before its part 2" bash -c "
    . '$cfg'; grep -v '^\$' <<< \"\$Q4F_GGUF_FILES\" | head -1 | grep -q -- '-00001-of-00002.gguf|'"
  [[ "$NO_PACK" == *" $c "* ]] || \
  assert_ok "$c: the pack holds the track's folder" bash -c ". '$cfg'; grep -q \"^\$Q4F_TRACK/\" <<< \"\$Q4F_PACK_FILES\""
  fi
  assert_ok "$c: profiles.tsv declares the qwen4_fast schema on line 1" \
    bash -c "head -1 '$tsv' | grep -qx '# $PROFILE_SCHEMA'"
  assert_ok "$c: every profile row has 7 columns" bash -c \
    "awk -F'|' '!/^[[:space:]]*(#|\$)/ && NF!=7 {bad=1} END{exit bad}' '$tsv'"
  assert_ok "$c: every row's kv and mode are ones the engine has" bash -c \
    "awk -F'|' -v kv=' $Q4F_KV_MODES ' -v md=' $Q4F_MODES ' '!/^[[:space:]]*(#|\$)/ && (index(kv, \" \" \$3 \" \") == 0 || index(md, \" \" \$4 \" \") == 0) {bad=1} END{exit bad}' '$tsv'"
  assert_ok "$c: every row says where its memory figure came from" bash -c \
    "awk -F'|' '!/^[[:space:]]*(#|\$)/ && \$6 !~ /^(MEASURED-(BASE-)?[0-9]{4}-[0-9]{2}-[0-9]{2}|EXTRAPOLATED)\$/ {bad=1} END{exit bad}' '$tsv'"
  assert_eq "$c: the default profile is 131072, int8, hybrid" "131072|int8|hybrid" \
    "$(awk -F'|' '$1 == "coding" {print $2 "|" $3 "|" $4}' "$tsv")"
  ids+="$(sed -nE 's/^INSTALL_ID="(.*)"/\1/p' "$cfg")"$'\n'
  root="$REPO_ROOT/install-$(printf '%s' "$c" | tr '/' '-').sh"
  assert_ok "$c: its root installer exists and is executable" test -x "$root"
  assert_ok "$c: its root installer points at it" grep -qxF "COMBINATION=\"$c\"" "$root"
done
assert_eq "every combination's install has its own id" "$(wc -w <<<"$COMBOS" | tr -d ' ')" "$(printf '%s' "$ids" | sort -u | grep -c .)"

echo
echo "the thinking-budget combination"
think() { bash -c ". '$REPO_ROOT/combinations/$THINK/config.sh'; $1"; }
base4090() { bash -c ". '$REPO_ROOT/combinations/qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi/config.sh'; $1"; }
assert_eq "its install id" "qwen4-35b-a3b-q4f-think" "$(think 'echo $INSTALL_ID')"
assert_ok "it sets a thinking budget, a whole number of tokens above 0" think '[[ "$REASONING_BUDGET_DEFAULT" =~ ^[1-9][0-9]*$ ]]'
assert_eq "the base combination sets none" "" "$(base4090 'echo $REASONING_BUDGET_DEFAULT')"
assert_eq "its build default is the aligned prompt cache" "cachealign" "$(think 'echo $Q4F_BUILD')"
for v in Q4F_GGUF_REPO Q4F_GGUF_REVISION Q4F_GGUF_FILES Q4F_TRACK MODEL_ALIAS_DEFAULT REASONING_EFFORT_DEFAULT CONTEXT_LIMIT OUTPUT_LIMIT Q4F_IMAGE_REF; do
  assert_eq "its $v is the base combination's" "$(base4090 "echo \$$v")" "$(think "echo \$$v")"
done
assert_ok "its profiles are the base combination's" \
  cmp -s "$REPO_ROOT/combinations/qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi/profiles.tsv" "$REPO_ROOT/combinations/$THINK/profiles.tsv"
assert_ok "its help names its own budget" \
  grep -q "THINKING_BUDGET=<tokens> (default here: $(think 'echo $REASONING_BUDGET_DEFAULT');" "$REPO_ROOT/combinations/$THINK/help.txt"
assert_fails "no placeholder is left in it (its run records, binary code bundles among them, are not templates)" grep -rq --exclude-dir=benchmarks '@@' "$REPO_ROOT/combinations/$THINK"

echo
echo "the two xhigh combinations: the base model's settings variant, and the Swift fine-tune beside it"
xhigh() { bash -c ". '$REPO_ROOT/combinations/$XHIGH/config.sh'; $1"; }
swift() { bash -c ". '$REPO_ROOT/combinations/$SWIFT/config.sh'; $1"; }
settings() { grep -vE '^[[:space:]]*(#|$)' "$1"; }   # a config's settings, without its comments
assert_eq "xhigh: its install id" "qwen4-35b-a3b-q4f-think-xhigh" "$(xhigh 'echo $INSTALL_ID')"
assert_eq "xhigh: its effort is xhigh, and fixed" "xhigh xhigh" "$(xhigh 'echo $REASONING_EFFORT_DEFAULT $Q4F_FIXED_EFFORT')"
assert_eq "the thinking-budget combination fixes no effort" "low|" "$(think 'echo "$REASONING_EFFORT_DEFAULT|${Q4F_FIXED_EFFORT:-}"')"
for v in Q4F_GGUF_REPO Q4F_GGUF_REVISION Q4F_GGUF_FILES Q4F_PACK_REPO Q4F_PACK_REVISION Q4F_PACK_FILES Q4F_TRACK Q4F_BUILD \
         REASONING_BUDGET_DEFAULT REASONING_EFFORTS MODEL_ALIAS_DEFAULT DEFAULT_PROFILE CONTEXT_LIMIT OUTPUT_LIMIT Q4F_IMAGE_REF \
         MIN_DEVICE_MEM_MIB MIN_DRIVER_VERSION ACCEL_ARCHS_VERIFIED; do
  assert_eq "xhigh: its $v is the thinking-budget combination's" "$(think "echo \$$v")" "$(xhigh "echo \$$v")"
done
assert_eq "xhigh: its settings differ from the thinking-budget combination's in the effort and its own names only" \
  "DEFAULT_PROVIDER DISPLAY_NAME INSTALL_ID Q4F_FIXED_EFFORT REASONING_EFFORT_DEFAULT ROOT_ENV_VAR" \
  "$(diff <(settings "$REPO_ROOT/combinations/$THINK/config.sh") <(settings "$REPO_ROOT/combinations/$XHIGH/config.sh") \
       | sed -nE 's/^[<>] ([A-Z0-9_]+)=.*/\1/p' | sort -u | tr '\n' ' ' | sed 's/ $//')"
assert_ok "xhigh: its profiles are the thinking-budget combination's" \
  cmp -s "$REPO_ROOT/combinations/$THINK/profiles.tsv" "$REPO_ROOT/combinations/$XHIGH/profiles.tsv"
assert_ok "xhigh: its help says the effort is fixed" grep -q "FIXED at" "$REPO_ROOT/combinations/$XHIGH/help.txt"
assert_ok "xhigh: its help says the budget was not examined at xhigh" grep -q "At xhigh it has" "$REPO_ROOT/combinations/$XHIGH/help.txt"

assert_eq "swift: its install id" "swift-qwen4-35b-a3b-q4f-think" "$(swift 'echo $INSTALL_ID')"
assert_eq "swift: its weights are the fine-tune's own GGUF at a full commit" \
  "ukisai/Swift-Qwen4-35B-A3B-GGUF 660ec6cb76afef682697c24d03c331ee2d9c0d05" "$(swift 'echo $Q4F_GGUF_REPO $Q4F_GGUF_REVISION')"
assert_eq "swift: its token table (part 2) is the base model's, byte for byte" \
  "$(base4090 'echo "$Q4F_GGUF_FILES"' | sed -nE 's/.*-00002-of-00002\.gguf\|([0-9]+\|[0-9a-f]{64})$/\1/p')" \
  "$(swift 'echo "$Q4F_GGUF_FILES"' | sed -nE 's/.*-00002-of-00002\.gguf\|([0-9]+\|[0-9a-f]{64})$/\1/p')"
assert_fails "swift: its part 1 is not the base model's" bash -c "
  [[ \"$(base4090 'echo "$Q4F_GGUF_FILES"' | sed -nE 's/.*-00001-of-00002\.gguf\|[0-9]+\|([0-9a-f]{64})$/\1/p')\" == \
     \"$(swift 'echo "$Q4F_GGUF_FILES"' | sed -nE 's/.*-00001-of-00002\.gguf\|[0-9]+\|([0-9a-f]{64})$/\1/p')\" ]]"
assert_eq "swift: no pack is named, and no separate table" "||" "$(swift 'echo "${Q4F_PACK_REPO:-}|${Q4F_PACK_FILES:-}|${Q4F_TABLE_REPO:-}"')"
assert_fails "swift: Q4F_WEIGHTS=pack is refused" bash -c "
  LOG_FILE=/dev/null; . '$REPO_ROOT/lib/common.sh'; Q4F_WEIGHTS=pack; . '$REPO_ROOT/combinations/$SWIFT/config.sh'
  . '$REPO_ROOT/lib/qwen4_fast.sh'; _q4f_select_weights"
for v in Q4F_TRACK Q4F_BUILD REASONING_BUDGET_DEFAULT REASONING_EFFORT_DEFAULT REASONING_EFFORTS Q4F_FIXED_EFFORT \
         MODEL_ALIAS_DEFAULT DEFAULT_PROFILE CONTEXT_LIMIT OUTPUT_LIMIT Q4F_IMAGE_REF MIN_DEVICE_MEM_MIB MIN_DRIVER_VERSION; do
  assert_eq "swift: its $v is the base model's xhigh combination's" "$(xhigh "echo \$$v")" "$(swift "echo \$$v")"
done
assert_eq "swift: its settings differ from the base model's xhigh combination's in the weights and its own names only" \
  "DEFAULT_PROVIDER DISPLAY_NAME INSTALL_ID MODEL_DISPLAY_NAME Q4F_GGUF_REPO Q4F_GGUF_REVISION Q4F_PACK_REPO Q4F_PACK_REVISION ROOT_ENV_VAR" \
  "$(diff <(settings "$REPO_ROOT/combinations/$XHIGH/config.sh") <(settings "$REPO_ROOT/combinations/$SWIFT/config.sh") \
       | sed -nE 's/^[<>] ([A-Z0-9_]+)=.*/\1/p' | grep -vE '^Q4F_(GGUF|PACK)_FILES$' | sort -u | tr '\n' ' ' | sed 's/ $//')"
assert_eq "swift: its profiles are the base model's rows, marked as the base model's figures" \
  "$(grep -v '^#' "$REPO_ROOT/combinations/$XHIGH/profiles.tsv" | sed 's/|MEASURED-/|MEASURED-BASE-/')" \
  "$(grep -v '^#' "$REPO_ROOT/combinations/$SWIFT/profiles.tsv")"
echo
echo "the Swift fine-tune on an RTX 3090: the RTX 4090's Swift combination with the card's figures"
swift3090() { bash -c ". '$REPO_ROOT/combinations/$SWIFT3090/config.sh'; $1"; }
BASE3090_TSV="$REPO_ROOT/combinations/qwen/4/35b-a3b/ubuntu/nvidia3090/qwen4_fast-pi/profiles.tsv"
assert_eq "swift3090: its install id" "swift-qwen4-35b-a3b-q4f-think-3090" "$(swift3090 'echo $INSTALL_ID')"
assert_eq "swift3090: its effort is xhigh, and fixed (Swift is valid at xhigh only)" "xhigh xhigh" \
  "$(swift3090 'echo $REASONING_EFFORT_DEFAULT $Q4F_FIXED_EFFORT')"
assert_eq "swift3090: its settings differ from the RTX 4090's Swift combination's in the install id only" \
  "INSTALL_ID" \
  "$(diff <(settings "$REPO_ROOT/combinations/$SWIFT/config.sh") <(settings "$REPO_ROOT/combinations/$SWIFT3090/config.sh") \
       | sed -nE 's/^[<>] ([A-Z0-9_]+)=.*/\1/p' | sort -u | tr '\n' ' ' | sed 's/ $//')"
assert_eq "swift3090: its profiles are the RTX 3090 base combination's rows, marked as the base model's figures" \
  "$(grep -v '^#' "$BASE3090_TSV" | sed 's/|MEASURED-/|MEASURED-BASE-/')" \
  "$(grep -v '^#' "$REPO_ROOT/combinations/$SWIFT3090/profiles.tsv")"
assert_eq "swift3090: its profiles have the RTX 4090 Swift combination's names, windows, stores and modes" \
  "$(grep -v '^#' "$REPO_ROOT/combinations/$SWIFT/profiles.tsv" | cut -d'|' -f1-4)" \
  "$(grep -v '^#' "$REPO_ROOT/combinations/$SWIFT3090/profiles.tsv" | cut -d'|' -f1-4)"
assert_ok "swift3090: its installer points at it" \
  grep -qxF 'COMBINATION="'"$SWIFT3090"'"' "$REPO_ROOT/install-qwen-4-35b-a3b-ubuntu-nvidia3090-qwen4_fast-think-swift-pi.sh"
assert_ok "swift3090: its help names its own command" grep -q 'swift-qwen4-35b-a3b-q4f-think-3090-server' "$REPO_ROOT/combinations/$SWIFT3090/help.txt"
assert_fails "swift3090: its help names the RTX 4090 install's command" \
  grep -qE 'swift-qwen4-35b-a3b-q4f-think-server' "$REPO_ROOT/combinations/$SWIFT3090/help.txt"
for c in "$XHIGH" "$SWIFT" "$SWIFT3090"; do
  assert_fails "$c: no placeholder is left in it" grep -rq --exclude-dir=benchmarks '@@' "$REPO_ROOT/combinations/$c"
  assert_fails "$c: its help names no other install's command" grep -qE '(^|[^-])qwen4-35b-a3b-q4f-think-server' "$REPO_ROOT/combinations/$c/help.txt"
done
assert_fails "a fixed effort the combination does not list is refused at install" ensure IMAGE_PRESENT=1 Q4F_FIXED_EFFORT=medium REASONING_EFFORTS="default low high xhigh"
assert_ok "...and the refusal names it" grep -qF "Q4F_FIXED_EFFORT='medium'" "$WORK/ensure.out"
assert_fails "'default' cannot be a fixed effort: the record would not say which" ensure IMAGE_PRESENT=1 Q4F_FIXED_EFFORT=default REASONING_EFFORTS="default low high xhigh"
assert_eq "a fixed effort the combination lists is accepted" "$TAG" "$(ensure IMAGE_PRESENT=1 Q4F_FIXED_EFFORT=xhigh REASONING_EFFORTS="default low high xhigh")"

echo
echo "the ThinkingCap combination"
cfg="$REPO_ROOT/combinations/$TC/config.sh"; tsv="$REPO_ROOT/combinations/$TC/profiles.tsv"
BASE4090="$REPO_ROOT/combinations/qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi"
tc() { bash -c ". '$cfg'; $1"; }
assert_eq "its install id" "thinkingcap-qwen4-35b-a3b-q4f" "$(tc 'echo $INSTALL_ID')"
assert_eq "its weights are one GGUF file, with size and hash" \
  "bottlecapai_ThinkingCap-Qwen4-35B-A3B-IQ4_XS.gguf|32227349152|466090e395672afa0ec853b0d554a58758ea178248438101d85de30f7b9960d7" \
  "$(tc 'echo $Q4F_GGUF_FILES' | tr -d ' ')"
assert_eq "...from the pinned repository and commit" \
  "bartowski/bottlecapai_ThinkingCap-Qwen4-35B-A3B-GGUF@672ee7c46d284b5fa53021e0d272b83f03a4e378" \
  "$(tc 'echo $Q4F_GGUF_REPO@$Q4F_GGUF_REVISION')"
assert_eq "its token table is the base combination's part 2: the same repository and commit" \
  "$(bash -c ". '$BASE4090/config.sh'; echo \$Q4F_GGUF_REPO@\$Q4F_GGUF_REVISION")" "$(tc 'echo $Q4F_TABLE_REPO@$Q4F_TABLE_REVISION')"
assert_eq "...and the same file, size and hash" \
  "$(bash -c ". '$BASE4090/config.sh'; echo \$Q4F_GGUF_FILES" | tr ' ' '\n' | grep -- '-00002-of-00002')" "$(tc 'echo $Q4F_TABLE_FILE' | tr -d ' ')"
assert_ok "it has no pack to select" tc '[[ -z "${Q4F_PACK_REPO:-}" ]]'
assert_eq "its build default is the base combination's" "release" "$(tc 'echo $Q4F_BUILD')"
assert_eq "its profiles are the base combination's, row for row, but for the basis" \
  "$(grep -v '^#' "$BASE4090/profiles.tsv")" "$(grep -v '^#' "$tsv" | sed 's/|MEASURED-BASE-/|MEASURED-/')"
assert_ok "every figure is marked as the base model's" bash -c \
  "awk -F'|' '!/^[[:space:]]*(#|\$)/ && \$6 !~ /^MEASURED-BASE-/ {bad=1} END{exit bad}' '$tsv'"
for unproven in 'packer' 'drafter' 'NEVER RUN'; do
  assert_ok "its help says what is unproven: $unproven" grep -q "$unproven" "$REPO_ROOT/combinations/$TC/help.txt"
done

echo
echo "the launcher and the adapter agree on what the engine accepts"
for v in Q4F_BUILDS Q4F_KV_MODES Q4F_MODES Q4F_BUILD_FALLBACK; do
  assert_eq "$v is the same in both" "${!v}" "$(sed -nE "s/^$v=\"(.*)\"/\1/p" "$LAUNCHER")"
done

echo
echo "the entrypoint"
assert_ok "parses as POSIX sh" sh -n "$CTX_DIR/entrypoint.sh"
assert_eq "--version names the release, the commit and the build from the environment" \
  "qwen4_fast v9 (abc) build cache" "$(Q4F_RELEASE=v9 Q4F_COMMIT=abc BUILD=cache sh "$CTX_DIR/entrypoint.sh" --version)"
assert_eq "--build on the command line names the build" \
  "qwen4_fast v9 (abc) build src" "$(Q4F_RELEASE=v9 Q4F_COMMIT=abc sh "$CTX_DIR/entrypoint.sh" --build src --version)"
assert_fails "a build the image does not hold is refused" sh "$CTX_DIR/entrypoint.sh" --build nightly
assert_ok "a GGUF's part 1 is repacked by the engine's own tool only when no pack is there yet" bash -c "
  grep -q 'if \[ ! -s \"\$PACK\" \]' '$CTX_DIR/entrypoint.sh' && grep -q 'tools/pack_gguf_iq.py --gguf \"\$GGUF_PART1\"' '$CTX_DIR/entrypoint.sh'"
assert_ok "a GGUF's part 2 is linked as the engine's token table" \
  grep -qF 'ln -sfn "$GGUF_PART2" "$M/iq3_xxs/Qwen4-35B-A3B-ngram-IQ4_NL.gguf"' "$CTX_DIR/entrypoint.sh"

# ---- the launcher, end to end against a docker stub -----------------------
# Builds a fake install (manifest via the real backend_manifest_extra, so the
# %q round-trip is exercised) and runs lib/runtime/server-qwen4_fast.sh.
make_install() { # combination [kind] [where: models|cache] -> sets FAKE_HOME, WEIGHTS
  local combo="$1" kind="${2:-gguf}" where="${3:-models}"
  FAKE_HOME="$WORK/home-$(printf '%s' "$combo" | tr '/' '_')-$kind-$where"
  mkdir -p "$FAKE_HOME/.local/share/x" "$FAKE_HOME/bin"
  WEIGHTS="$(
    set -e
    Q4F_WEIGHTS="$kind"
    . "$REPO_ROOT/combinations/$combo/config.sh"
    . "$REPO_ROOT/lib/qwen4_fast.sh"
    _q4f_select_weights
    Q4F_WEIGHTS_REL="${MODEL_REPO}@${MODEL_REVISION:0:$Q4F_SHORT_REV_LEN}"
    Q4F_WEIGHT_FILES="$(_q4f_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
    base="$FAKE_HOME/$Q4F_MODELS_DIR_REL"; [[ "$where" == cache ]] && base="$FAKE_HOME/$Q4F_MODEL_CACHE_REL"
    for f in $Q4F_WEIGHT_FILES; do mkdir -p "$(dirname "$base/$Q4F_WEIGHTS_REL/$f")"; echo x > "$base/$Q4F_WEIGHTS_REL/$f"; done
    if [[ "$kind" == gguf && -n "${Q4F_TABLE_REPO:-}" ]]; then   # the table always in the models folder
      Q4F_TABLE_REL="${Q4F_TABLE_REPO}@${Q4F_TABLE_REVISION:0:$Q4F_SHORT_REV_LEN}"
      Q4F_TABLE_FILE_REL="$(Q4F_FILE_RECORDS="$Q4F_TABLE_FILE" _q4f_records | cut -d'|' -f1)"
      mkdir -p "$(dirname "$FAKE_HOME/$Q4F_MODELS_DIR_REL/$Q4F_TABLE_REL/$Q4F_TABLE_FILE_REL")"
      echo t > "$FAKE_HOME/$Q4F_MODELS_DIR_REL/$Q4F_TABLE_REL/$Q4F_TABLE_FILE_REL"
    fi
    {
      printf 'INSTALL_ID=%q\nDISPLAY_NAME=%q\nBACKEND=qwen4_fast\nACCEL=cuda\n' "$INSTALL_ID" "$DISPLAY_NAME"
      printf 'MODEL_SUBDIR=models\nMODEL_FILE=x\nMODEL_ALIAS_DEFAULT=%q\n' "$MODEL_ALIAS_DEFAULT"
      printf 'MODEL_CACHE_ENV_VAR=\nDEFAULT_PROFILE=%q\nDEFAULT_PORT=8080\n' "$DEFAULT_PROFILE"
      printf 'REASONING_EFFORT_DEFAULT=%q\nREASONING_EFFORTS=%q\nSERVER_CMD=test-server\n' \
        "$REASONING_EFFORT_DEFAULT" "$REASONING_EFFORTS"
      printf 'REASONING_BUDGET_DEFAULT=%q\n' "${REASONING_BUDGET_DEFAULT:-}"   # the generic manifest carries it (lib/launcher.sh)
      backend_manifest_extra
    } > "$FAKE_HOME/.local/share/x/install.env"
    cp "$REPO_ROOT/combinations/$combo/profiles.tsv" "$REPO_ROOT/combinations/$combo/help.txt" "$FAKE_HOME/.local/share/x/"
    printf '%s' "$base/$Q4F_WEIGHTS_REL"
  )"
  cat > "$FAKE_HOME/bin/docker" <<'STUB'
#!/usr/bin/env bash
# records every call; `run` prints its argv one per line then idles
echo "CALL $*" >> "$DOCKER_LOG"
case "$1" in
  inspect) exit 1 ;;
  stop)    kill "$(cat "$DOCKER_LOG.pid" 2>/dev/null)" 2>/dev/null; exit 0 ;;
  run)     shift; printf '%s\n' "$@" > "$DOCKER_ARGV"; printf '%s' "${API_KEY:-}" > "$DOCKER_ARGV.key"
           if [[ "${DOCKER_IDLE:-0}" == "1" ]]; then echo $$ > "$DOCKER_LOG.pid"; exec sleep 30; fi
           exit 0 ;;
esac
STUB
  chmod +x "$FAKE_HOME/bin/docker"
  # `ps` is stubbed so the guard against a second model server sees only what a test asks it to.
  printf '#!/usr/bin/env bash\nprintf "%%s\\n" "${PS_OUT:-}"\n' > "$FAKE_HOME/bin/ps"
  chmod +x "$FAKE_HOME/bin/ps"
}

launch() { # env... -- runs the launcher under the fake home; argv lands in $ARGV
  env -i PATH="$FAKE_HOME/bin:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL=.local/share/x \
      DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" PORT=39999 "$@" \
      bash "$LAUNCHER" >/dev/null 2>&1
}
has_arg()  { grep -qxF -- "$1" "$ARGV"; }
has_pair() { awk -v a="$1" -v b="$2" 'p==a && $0==b {f=1} {p=$0} END{exit !f}' "$ARGV"; }

ARGV="$WORK/argv"

echo
echo "launcher: RTX 4090 combination"
make_install qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi
assert_ok "the manifest names the image by its deterministic tag" \
  grep -qxF "Q4F_IMAGE=$TAG" "$FAKE_HOME/.local/share/x/install.env"
assert_ok "the manifest records the default build" \
  grep -qxF "Q4F_BUILD_DEFAULT=release" "$FAKE_HOME/.local/share/x/install.env"
assert_ok "the manifest records the kind of weights" \
  grep -qxF "Q4F_WEIGHTS_KIND=gguf" "$FAKE_HOME/.local/share/x/install.env"
rm -f "$ARGV"; launch
assert_ok "default profile runs the manifest's image"      has_arg "$TAG"
assert_ok "coding: --max-seq 131072"                      has_pair --max-seq 131072
assert_ok "coding: --kv int8"                             has_pair --kv int8
assert_ok "coding: --mode hybrid"                         has_pair --mode hybrid
assert_ok "the track is the combination's"                has_pair --track ud_iq4_xs
assert_ok "the default build goes in as BUILD"            has_pair -e BUILD=release
assert_ok "...and on the command line, for the record"    has_pair --build release
assert_ok "the server binds loopback itself"              has_pair --host 127.0.0.1
assert_ok "...on the requested port"                      has_pair --port 39999
assert_ok "the container shares the host's network"       has_pair --network host
assert_ok "locked memory is unlimited (pinned table)"     has_pair --ulimit memlock=-1:-1
G="UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS"
assert_eq "the GGUF is found in the machine's models folder, under <org>/<repo>@<short rev>" \
  "$FAKE_HOME/models/unsloth/Qwen4-35B-A3B-GGUF@85a51187d937" "$WEIGHTS"
assert_ok "that folder is mounted read-only"              has_pair -v "$WEIGHTS:/models:ro"
assert_ok "part 1 is named to the entrypoint for repacking" has_pair -e "GGUF_PART1=/models/$G-00001-of-00002.gguf"
assert_ok "part 2 is named to the entrypoint as the token table" has_pair -e "GGUF_PART2=/models/$G-00002-of-00002.gguf"
assert_fails "no state folder is mounted: the pack is made anew each start" grep -q ':/state$' "$ARGV"
assert_fails "the manifest holds no absolute path" grep -qE '=/|=\$?.?/Users|=\$?.?/home' "$FAKE_HOME/.local/share/x/install.env"
assert_ok "GPU 0 by default"                              has_pair --gpus device=0
assert_ok "the container is named <install id>-<port>"    has_pair --name qwen4-35b-a3b-q4f-39999
assert_ok "server-side effort defaults to low"            has_pair --reasoning-effort low
assert_fails "no key is passed on loopback"               has_arg API_KEY

for b in $Q4F_BUILDS; do
  rm -f "$ARGV"; launch Q4F_BUILD="$b"
  assert_ok "Q4F_BUILD=$b reaches the container as BUILD=$b" has_pair -e "BUILD=$b"
  assert_ok "Q4F_BUILD=$b is on the command line the record reads" has_pair --build "$b"
done
rm -f "$ARGV"
assert_fails "a build the image does not hold is refused before launch" launch Q4F_BUILD=nightly
assert_fails "...and docker was never run" test -f "$ARGV"

rm -f "$ARGV"; launch PROFILE=nospec
assert_ok "nospec: --mode nospec"                         has_pair --mode nospec
rm -f "$ARGV"; launch PROFILE=long
assert_ok "long: --max-seq 262144"                        has_pair --max-seq 262144
assert_ok "long: --kv int4"                               has_pair --kv int4
rm -f "$ARGV"; launch CTX=65536 KV=fp8 MODE=nospec GPU_DEVICE=1
assert_ok "CTX overrides the profile's window"            has_pair --max-seq 65536
assert_ok "KV overrides the profile's context store"      has_pair --kv fp8
assert_ok "MODE overrides the profile's mode"             has_pair --mode nospec
assert_ok "GPU_DEVICE selects the card"                   has_pair --gpus device=1
rm -f "$ARGV"
assert_fails "a context-store precision the engine lacks is refused" launch KV=q4_0
assert_fails "a mode this launcher does not know is refused"         launch MODE=turbo
assert_fails "a window that is not a number is refused"              launch CTX=128k
assert_fails "an unknown profile is refused"                         launch PROFILE=nope
assert_fails "...and docker was never run" test -f "$ARGV"

rm -f "$ARGV"; launch THINKING=0
assert_ok "THINKING=0 turns thinking off server-side"     has_pair --reasoning-effort off
rm -f "$ARGV"; launch REASONING_EFFORT=xhigh
assert_ok "REASONING_EFFORT is passed to the server"      has_pair --reasoning-effort xhigh
rm -f "$ARGV"; launch REASONING_EFFORT=default
assert_fails "REASONING_EFFORT=default passes no effort flag" has_arg --reasoning-effort
rm -f "$ARGV"
assert_fails "an effort the server does not take is refused before launch" launch REASONING_EFFORT=medium

rm -f "$ARGV"; launch
assert_fails "no thinking budget set: no --thinking-budget flag"   has_arg --thinking-budget
rm -f "$ARGV"; launch THINKING_BUDGET=12000
assert_ok "THINKING_BUDGET is passed to the server"                has_pair --thinking-budget 12000
assert_ok "...after the effort, on the command line the record reads" bash -c "
  awk '\$0==\"--reasoning-effort\" {e=NR} \$0==\"--thinking-budget\" {b=NR} END {exit !(e && b > e)}' '$ARGV'"
rm -f "$ARGV"; launch THINKING_BUDGET=0
assert_ok "THINKING_BUDGET=0 says 'no budget' outright"            has_pair --thinking-budget 0
rm -f "$ARGV"; launch THINKING=0 THINKING_BUDGET=4000
assert_ok "with THINKING=0 the budget is still passed (a request may turn thinking on)" has_pair --thinking-budget 4000
for bad in -1 12k 1.5 " " many; do
  rm -f "$ARGV"
  assert_fails "THINKING_BUDGET='$bad' is refused before launch" launch THINKING_BUDGET="$bad"
  assert_fails "...and docker was never run" test -f "$ARGV"
done
assert_fails "...and docker was never run" test -f "$ARGV"

rm -f "$ARGV"
assert_fails "HOST off loopback without a key is refused" launch HOST=0.0.0.0
assert_fails "...and docker was never run" test -f "$ARGV"
launch HOST=0.0.0.0 Q4F_API_KEY=test-key-not-a-secret
assert_ok    "with a key, the server binds the requested host" has_pair --host 0.0.0.0
assert_ok    "the key is handed over by name"                  has_pair -e API_KEY
assert_eq    "...its value in docker's environment"            "test-key-not-a-secret" "$(cat "$ARGV.key")"
assert_fails "...and never on a command line"                  grep -q 'test-key-not-a-secret' "$ARGV"

rm -f "$ARGV"
env -i PATH="$FAKE_HOME/bin:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL=.local/share/x \
    DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" PORT=39999 bash "$LAUNCHER" --extra-flag value >/dev/null 2>&1
assert_ok "unrecognised arguments go to the server, last" bash -c "tail -2 '$ARGV' | tr '\n' ' ' | grep -qx -- '--extra-flag value '"

rm -f "$ARGV"
assert_fails "another model server running is a refusal" launch PS_OUT="  77 /usr/bin/llama-server -m x.gguf"
assert_fails "...and docker was never run" test -f "$ARGV"
assert_fails "this engine's own binary counts as a model server" launch PS_OUT="  78 /app/qwen4_fast_iq --serve-stdin"
launch PS_OUT="  78 /app/qwen4_fast_iq --serve-stdin" ALLOW_COEXIST=1
assert_ok "ALLOW_COEXIST=1 overrides the refusal" test -f "$ARGV"

rm -f "$ARGV"; launch Q4F_STATE_DIR="$WORK/state"
assert_ok "Q4F_STATE_DIR keeps the repacked model, in a folder of this repository and revision" \
  has_pair -v "$WORK/state/unsloth--Qwen4-35B-A3B-GGUF@85a51187d937:/state"
assert_fails "the table has no mount of its own: it is the weights' second file" grep -q ':/table:ro$' "$ARGV"

mv "$WEIGHTS" "$WORK/moved-gguf"; rm -f "$ARGV"
assert_fails "missing weights are refused before launch" launch
assert_fails "...and docker was never run" test -f "$ARGV"
mkdir -p "$WORK/other-models/unsloth"; mv "$WORK/moved-gguf" "$WORK/other-models/unsloth/Qwen4-35B-A3B-GGUF@85a51187d937"
launch Q4F_MODELS_DIR="$WORK/other-models"
assert_ok "Q4F_MODELS_DIR at run time finds them in another models folder" \
  has_pair -v "$WORK/other-models/unsloth/Qwen4-35B-A3B-GGUF@85a51187d937:/models:ro"
rm -f "$ARGV"; launch MODEL="$WORK/other-models/unsloth/Qwen4-35B-A3B-GGUF@85a51187d937"
assert_ok "MODEL names the folder outright" has_pair -v "$WORK/other-models/unsloth/Qwen4-35B-A3B-GGUF@85a51187d937:/models:ro"

make_install qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi gguf cache
rm -f "$ARGV"; launch
assert_ok "a GGUF that was downloaded is found in this backend's cache" \
  has_pair -v "$FAKE_HOME/.cache/awesome-local-ai/qwen4_fast-models/unsloth/Qwen4-35B-A3B-GGUF@85a51187d937:/models:ro"

echo
echo "launcher: the project's own pack (Q4F_WEIGHTS=pack at install)"
make_install qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi pack cache
assert_ok "the manifest records the kind of weights" grep -qxF "Q4F_WEIGHTS_KIND=pack" "$FAKE_HOME/.local/share/x/install.env"
rm -f "$ARGV"; launch
assert_ok "the pack is mounted read-only where the entrypoint looks" \
  has_pair -v "$FAKE_HOME/.cache/awesome-local-ai/qwen4_fast-models/chenwainuo/Qwen4-35B-A3B-qwen4_fast@19470ce0e2f2:/weights:ro"
assert_fails "nothing is named for repacking" grep -q '^GGUF_PART' "$ARGV"
assert_ok "the track is still the combination's" has_pair --track ud_iq4_xs

echo
echo "launcher: ThinkingCap (weights from one folder, token table from another)"
make_install "$TC" gguf cache
TABLE_DIR="$FAKE_HOME/models/unsloth/Qwen4-35B-A3B-GGUF@85a51187d937"
assert_eq "its GGUF is looked for under its own <org>/<repo>@<short rev>" \
  "$FAKE_HOME/.cache/awesome-local-ai/qwen4_fast-models/bartowski/bottlecapai_ThinkingCap-Qwen4-35B-A3B-GGUF@672ee7c46d28" "$WEIGHTS"
rm -f "$ARGV"; launch
assert_ok "the GGUF's folder is mounted read-only"         has_pair -v "$WEIGHTS:/models:ro"
assert_ok "the one file is named for repacking"            has_pair -e "GGUF_PART1=/models/bottlecapai_ThinkingCap-Qwen4-35B-A3B-IQ4_XS.gguf"
assert_ok "the base model's folder is mounted read-only, apart" has_pair -v "$TABLE_DIR:/table:ro"
assert_ok "the token table is named from that folder"      has_pair -e "GGUF_PART2=/table/UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf"
assert_eq "GGUF_PART2 is given once" "1" "$(grep -c '^GGUF_PART2=' "$ARGV")"
assert_ok "the profile, build and container name are its own" bash -c "
  grep -qx 131072 '$ARGV' && grep -qx 'BUILD=release' '$ARGV' && grep -qx 'thinkingcap-qwen4-35b-a3b-q4f-39999' '$ARGV'"
rm -f "$ARGV"; launch Q4F_STATE_DIR="$WORK/state"
assert_ok "its repacked model is kept apart from the base model's" \
  has_pair -v "$WORK/state/bartowski--bottlecapai_ThinkingCap-Qwen4-35B-A3B-GGUF@672ee7c46d28:/state"
mv "$TABLE_DIR" "$WORK/moved-table"; rm -f "$ARGV"
assert_fails "a missing token table is refused before launch" launch
assert_fails "...and docker was never run" test -f "$ARGV"
launch MODEL_TABLE="$WORK/moved-table"
assert_ok "MODEL_TABLE names the table's folder outright" has_pair -v "$WORK/moved-table:/table:ro"

echo
echo "launcher: the thinking-budget combination"
make_install "$THINK"
WANT_BUDGET="$(think 'echo $REASONING_BUDGET_DEFAULT')"
rm -f "$ARGV"; launch
assert_ok "its budget reaches the server with no setting at run time" has_pair --thinking-budget "$WANT_BUDGET"
assert_ok "its default build is cachealign, on the command line the record reads" has_pair --build cachealign
assert_ok "it runs the same image as the base combination"  has_arg "$TAG"
assert_ok "its container has its own name"                  has_pair --name qwen4-35b-a3b-q4f-think-39999
rm -f "$ARGV"; launch THINKING_BUDGET=4000
assert_ok "a run's THINKING_BUDGET wins over the combination's" has_pair --thinking-budget 4000
assert_fails "...and the combination's is not passed as well" has_pair --thinking-budget "$WANT_BUDGET"
rm -f "$ARGV"; launch THINKING_BUDGET=0
assert_ok "THINKING_BUDGET=0 at run time turns its budget off" has_pair --thinking-budget 0

rm -f "$ARGV"; launch REASONING_EFFORT=high
assert_ok "it fixes no effort: a caller's REASONING_EFFORT is passed"    has_pair --reasoning-effort high
assert_fails "its manifest has no fixed-effort line" grep -q '^Q4F_FIXED_EFFORT=' "$FAKE_HOME/.local/share/x/install.env"

echo
echo "launcher: the base model at xhigh, under a harness that passes low"
make_install "$XHIGH"
assert_ok "the manifest carries the fixed effort" grep -qxF "Q4F_FIXED_EFFORT=xhigh" "$FAKE_HOME/.local/share/x/install.env"
rm -f "$ARGV"; launch
assert_ok "with nothing said, effort xhigh"                    has_pair --reasoning-effort xhigh
assert_ok "the thinking budget is the thinking-budget combination's" has_pair --thinking-budget "$WANT_BUDGET"
assert_ok "the build is cachealign"                            has_pair --build cachealign
assert_ok "it runs the same image as the base combination"     has_arg "$TAG"
assert_ok "its container has its own name"                     has_pair --name qwen4-35b-a3b-q4f-think-xhigh-39999
rm -f "$ARGV"; launch REASONING_EFFORT=low
assert_ok "REASONING_EFFORT=low from the harness: still xhigh" has_pair --reasoning-effort xhigh
assert_fails "...and low is not passed as well"                has_pair --reasoning-effort low
assert_ok "...and the launcher says it ignored low" bash -c "
  env -i PATH='$FAKE_HOME/bin:/usr/bin:/bin' HOME='$FAKE_HOME' LOCAL_AI_INSTALL_REL=.local/share/x DOCKER_LOG='$WORK/docker.log' \
      DOCKER_ARGV='$ARGV' PORT=39999 REASONING_EFFORT=low bash '$LAUNCHER' 2>&1 >/dev/null \
    | grep -q \"served at reasoning effort 'xhigh' only; REASONING_EFFORT='low' is ignored\""
rm -f "$ARGV"; launch REASONING_EFFORT=medium
assert_ok "an effort the server lacks, from a caller: still xhigh, not a refusal" has_pair --reasoning-effort xhigh
rm -f "$ARGV"; launch REASONING_EFFORT=default
assert_ok "'default' from a caller: still xhigh"               has_pair --reasoning-effort xhigh
rm -f "$ARGV"; launch THINKING=0 REASONING_EFFORT=low
assert_ok "THINKING=0 still turns thinking off"                has_pair --reasoning-effort off
rm -f "$ARGV"; launch THINKING_BUDGET=24000 REASONING_EFFORT=low
assert_ok "a run's THINKING_BUDGET still wins"                 has_pair --thinking-budget 24000

echo
echo "launcher: the Swift fine-tune at xhigh"
make_install "$SWIFT"
rm -f "$ARGV"; launch REASONING_EFFORT=low
assert_ok "effort xhigh, whatever the harness passed"          has_pair --reasoning-effort xhigh
assert_ok "the same budget and build as the base model's arm"  bash -c "
  awk 'p==\"--thinking-budget\" && \$0==\"$WANT_BUDGET\" {a=1} p==\"--build\" && \$0==\"cachealign\" {b=1} {p=\$0} END{exit !(a&&b)}' '$ARGV'"
assert_ok "the same image as the base model's arm"             has_arg "$TAG"
assert_ok "its own weights are mounted"                        has_pair -v "$WEIGHTS:/models:ro"
assert_ok "part 1 is the fine-tune's"  has_pair -e "GGUF_PART1=/models/IQ4_XS/Swift-Qwen4-35B-A3B-IQ4_XS-00001-of-00002.gguf"
assert_ok "part 2 is the file beside it" has_pair -e "GGUF_PART2=/models/IQ4_XS/Swift-Qwen4-35B-A3B-IQ4_XS-00002-of-00002.gguf"
assert_fails "no separate table is mounted"                    grep -q ':/table:ro' "$ARGV"
assert_ok "its container has its own name"                     has_pair --name swift-qwen4-35b-a3b-q4f-think-39999
assert_fails "the base model's file is not what it serves"     grep -q 'unsloth' "$ARGV"

echo
echo "launcher: the Swift fine-tune at xhigh on an RTX 3090"
make_install "$SWIFT3090"
assert_ok "the manifest carries the fixed effort" grep -qxF "Q4F_FIXED_EFFORT=xhigh" "$FAKE_HOME/.local/share/x/install.env"
rm -f "$ARGV"; launch REASONING_EFFORT=low
assert_ok "effort xhigh, whatever the harness passed"          has_pair --reasoning-effort xhigh
assert_fails "...and low is not passed as well"                has_pair --reasoning-effort low
assert_ok "the RTX 4090 Swift arm's budget"                    has_pair --thinking-budget "$WANT_BUDGET"
assert_ok "the build is cachealign"                            has_pair --build cachealign
assert_ok "coding: --max-seq 131072, int8, hybrid" bash -c "grep -qx 131072 '$ARGV' && grep -qx int8 '$ARGV' && grep -qx hybrid '$ARGV'"
assert_ok "part 1 is the fine-tune's"  has_pair -e "GGUF_PART1=/models/IQ4_XS/Swift-Qwen4-35B-A3B-IQ4_XS-00001-of-00002.gguf"
assert_ok "its container has its own name"                     has_pair --name swift-qwen4-35b-a3b-q4f-think-3090-39999
assert_fails "the base model's file is not what it serves"     grep -q 'unsloth' "$ARGV"
rm -f "$ARGV"; launch REASONING_EFFORT=default
assert_ok "'default' from a caller: still xhigh"               has_pair --reasoning-effort xhigh

echo
echo "launcher: RTX 3090 combination"
make_install qwen/4/35b-a3b/ubuntu/nvidia3090/qwen4_fast-pi
rm -f "$ARGV"; launch
assert_ok "coding: --max-seq 131072, int8, hybrid" bash -c "grep -qx 131072 '$ARGV' && grep -qx int8 '$ARGV' && grep -qx hybrid '$ARGV'"
assert_ok "its container has its own name"         has_pair --name qwen4-35b-a3b-q4f-3090-39999
assert_ok "--help prints the profile table and the builds" bash -c "
  env -i PATH='$FAKE_HOME/bin:/usr/bin:/bin' HOME='$FAKE_HOME' LOCAL_AI_INSTALL_REL=.local/share/x bash '$LAUNCHER' --help \
    | grep -q 'coding .*131072 ctx  kv int8 .*hybrid .*MEASURED-2026-12-09'"

echo
echo "launcher: SIGTERM stops the container"
: > "$WORK/docker.log"
env -i PATH="$FAKE_HOME/bin:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL=.local/share/x \
    DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" DOCKER_IDLE=1 PORT=39998 \
    bash "$LAUNCHER" >/dev/null 2>&1 &
lpid=$!
for _ in 1 2 3 4 5 6 7 8 9 10; do grep -q 'CALL run' "$WORK/docker.log" 2>/dev/null && break; sleep 0.3; done
kill -TERM "$lpid" 2>/dev/null
for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$lpid" 2>/dev/null || break; sleep 0.3; done
assert_ok "docker stop was called for the named container" \
  grep -qE '^CALL stop -t [0-9]+ qwen4-35b-a3b-q4f-3090-39998$' "$WORK/docker.log"
assert_fails "the launcher exited" kill -0 "$lpid"
kill "$(cat "$WORK/docker.log.pid" 2>/dev/null)" 2>/dev/null || true

finish
