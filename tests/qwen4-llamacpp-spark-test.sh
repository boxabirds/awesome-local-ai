#!/usr/bin/env bash
# The llama.cpp reference combination for Qwen4-35B-A3B on a DGX Spark: its pins
# (engine by tag, weights by commit and SHA-256), the argv the launcher builds
# from it, and the one thing a tag pin needs of lib/llamacpp.sh -- that a
# re-run of the installer stays on the tag instead of failing. No GPU, no
# download, no build: llama-server is a stub that prints its argv, and the
# engine's source is a small git repository made here.
set -uo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$DIR/.." && pwd)"
. "$DIR/lib.sh"

COMBO="qwen/4/35b-a3b/ubuntu/dgx-spark/llamacpp-pi"
Q4F_COMBO="qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi"     # reads the same two files
CFG="$REPO_ROOT/combinations/$COMBO/config.sh"
TSV="$REPO_ROOT/combinations/$COMBO/profiles.tsv"
SCRATCH="$(mktemp -d)"
trap 'rm -rf "$SCRATCH"' EXIT
cfg() { bash -c "LOG_FILE=/dev/null; . '$REPO_ROOT/lib/common.sh'; . '$CFG'; $1"; }

echo "the combination's pins"
assert_eq "backend and accelerator" "llamacpp cuda 121" "$(cfg 'echo $BACKEND $ACCEL $ACCEL_ARCHS_VERIFIED')"
assert_eq "its install id" "qwen4-35b-a3b-llamacpp-spark" "$(cfg 'echo $INSTALL_ID')"
assert_eq "stock llama.cpp" "https://github.com/ggml-org/llama.cpp.git" "$(cfg 'echo $LLAMA_REPO_URL')"
assert_ok "pinned to a release build's tag, not a branch" cfg '[[ "$LLAMA_BRANCH" =~ ^b[0-9]+$ ]]'
assert_ok "the weights are pinned to a full commit" cfg '[[ "$MODEL_REVISION" =~ ^[0-9a-f]{40}$ ]]'
assert_eq "two files: part 1 is the model, part 2 rides beside it" "model shard" \
  "$(cfg 'echo "$MODEL_ASSETS"' | awk -F'|' 'NF {printf "%s%s", sep, $3; sep=" "}')"
assert_eq "every file has a SHA-256" "2" "$(cfg 'echo "$MODEL_SHA256"' | grep -cE '^[0-9a-f]{64}  UD-IQ4_XS/.+\.gguf$')"
assert_eq "they are the files the qwen4_fast combination repacks: same repository and commit" \
  "$(bash -c ". '$REPO_ROOT/combinations/$Q4F_COMBO/config.sh'; echo \$Q4F_GGUF_REPO \$Q4F_GGUF_REVISION")" \
  "$(cfg 'echo $MODEL_REPO $MODEL_REVISION')"
assert_eq "...and the same SHA-256 for each" \
  "$(bash -c ". '$REPO_ROOT/combinations/$Q4F_COMBO/config.sh'; echo \"\$Q4F_GGUF_FILES\"" | awk -F'|' 'NF==3 {print $3 "  " $1}' | sort)" \
  "$(cfg 'echo "$MODEL_SHA256"' | grep . | sort)"
assert_ok "every required variable is set" bash -c "
  LOG_FILE=/dev/null; INSTALL_ROOT='$SCRATCH/r'; . '$REPO_ROOT/lib/common.sh'; . '$CFG'; . '$REPO_ROOT/lib/llamacpp.sh'
  for v in \$BACKEND_REQUIRED_VARS; do [[ -n \"\${!v:-}\" ]] || exit 1; done"
assert_ok "opts out of automatic selection" grep -qE '^AUTO_SELECT=0$' "$CFG"
assert_eq "effort low by default, as the other engines' series ran" "low" "$(cfg 'echo $REASONING_EFFORT_DEFAULT')"
assert_eq "the drafter is inside the GGUF, depth 2" "1 2" "$(cfg 'echo $SPEC_BUILTIN $SPEC_DRAFT_N_MAX')"
assert_eq "the default profile is 131072, f16, one slot" "131072|f16|0|1" "$(awk -F'|' '$1 == "coding" {print $2 "|" $3 "|" $4 "|" $5}' "$TSV")"
assert_eq "the client's limit is the default profile's window" "131072" "$(cfg 'echo $CONTEXT_LIMIT')"
assert_ok "profiles.tsv declares the llama.cpp schema on line 1" bash -c "head -1 '$TSV' | grep -qx '# name|ctx|kv_type|vision|np|ub|need_mib|summary'"
assert_ok "every profile row has 8 columns" bash -c "awk -F'|' '!/^[[:space:]]*(#|\$)/ && NF!=8 {bad=1} END{exit bad}' '$TSV'"
assert_ok "every memory figure is marked as an estimate" bash -c "awk -F'|' '!/^[[:space:]]*(#|\$)/ && \$8 !~ /ESTIMATE/ {bad=1} END{exit bad}' '$TSV'"
assert_ok "its root installer points at it" grep -qxF "COMBINATION=\"$COMBO\"" "$REPO_ROOT/install-qwen-4-35b-a3b-ubuntu-dgx-spark-llamacpp-pi.sh"
assert_ok "...and is executable" test -x "$REPO_ROOT/install-qwen-4-35b-a3b-ubuntu-dgx-spark-llamacpp-pi.sh"

echo
echo "the launcher's argv, as a benchmark harness starts it"
FH="$SCRATCH/home"; REL=".local/share/qwen4-35b-a3b-llamacpp-spark"; R="$FH/$REL"
MODEL_REL="UD-IQ4_XS/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf"
mkdir -p "$R/models/Qwen4-35B-A3B-GGUF/UD-IQ4_XS" "$R/llama.cpp/build/bin" "$SCRATCH/bin"
: > "$R/models/Qwen4-35B-A3B-GGUF/$MODEL_REL"
cp "$TSV" "$REPO_ROOT/combinations/$COMBO/help.txt" "$R/"
printf '#!/usr/bin/env bash\n[[ "${1:-}" == "--help" ]] && { echo "usage --spec-draft-device"; exit 0; }\nprintf "%%s\\n" "$@" > "$ARGV_OUT"\n' \
  > "$R/llama.cpp/build/bin/llama-server"
chmod +x "$R/llama.cpp/build/bin/llama-server"
# A GB10 answers [N/A] for its memory; the launcher then reads /proc/meminfo.
cat > "$SCRATCH/bin/nvidia-smi" <<'SMI'
#!/usr/bin/env bash
case "$*" in *--query-compute-apps*) exit 0 ;; *compute_cap*) echo "12.1" ;; *memory*) echo "[N/A]" ;; *) echo "NVIDIA GB10" ;; esac
SMI
printf '#!/usr/bin/env bash\nexit 0\n' > "$SCRATCH/bin/ps"
chmod +x "$SCRATCH/bin/nvidia-smi" "$SCRATCH/bin/ps"
printf 'MemTotal:       127598832 kB\nMemAvailable:   115000000 kB\n' > "$SCRATCH/meminfo"
# The manifest, through the installer's own writer for the fields the launcher reads.
bash -c 'LOG_FILE=/dev/null; . "'"$REPO_ROOT"'/lib/common.sh"; . "'"$CFG"'"
cat <<MANIFEST
INSTALL_ID="$INSTALL_ID"; DISPLAY_NAME="$DISPLAY_NAME"; BACKEND="$BACKEND"; ACCEL="$ACCEL"; ROOT_ENV_VAR="$ROOT_ENV_VAR"
MODEL_SUBDIR="$MODEL_SUBDIR"; MODEL_FILE="'"$MODEL_REL"'"; MMPROJ_FILE=""; MTP_FILE=""
MODEL_ALIAS_DEFAULT="$MODEL_ALIAS_DEFAULT"; DEFAULT_PROFILE="$DEFAULT_PROFILE"; SAFE_KV_TYPES="$SAFE_KV_TYPES"
REASONING_EFFORT_DEFAULT="$REASONING_EFFORT_DEFAULT"; REASONING_EFFORTS="$REASONING_EFFORTS"; REASONING_BUDGET_DEFAULT=""
SAMPLING_THINKING="$SAMPLING_THINKING"; SAMPLING_INSTRUCT="$SAMPLING_INSTRUCT"; SPEC_DRAFT_N_MAX="$SPEC_DRAFT_N_MAX"; SPEC_DRAFT_P_MIN="${SPEC_DRAFT_P_MIN:-}"; SPEC_BUILTIN="$SPEC_BUILTIN"
LLAMA_BATCH="$LLAMA_BATCH"; LLAMA_EXTRA_ARGS="$LLAMA_EXTRA_ARGS"; SPEC_NGRAM_ARGS=""
SERVER_CMD="${INSTALL_ID}-server"
MANIFEST' > "$R/install.env"
ARGV="$SCRATCH/argv"
launch() { # env...
  rm -f "$ARGV"
  env -i PATH="$SCRATCH/bin:/usr/bin:/bin" HOME="$FH" LOCAL_AI_INSTALL_REL="$REL" PORT=18010 ARGV_OUT="$ARGV" \
      PROC_MEMINFO="$SCRATCH/meminfo" "$@" bash "$REPO_ROOT/lib/runtime/server-llamacpp.sh" > "$SCRATCH/launch.out" 2>&1
}
has_pair() { awk -v a="$1" -v b="$2" 'p==a && $0==b {f=1} {p=$0} END{exit !f}' "$ARGV"; }
has_arg()  { grep -qxF -- "$1" "$ARGV"; }
launch REASONING_EFFORT=low
assert_ok "the server was started" test -s "$ARGV"
assert_ok "part 1 of the pinned file"              has_pair -m "$R/models/Qwen4-35B-A3B-GGUF/$MODEL_REL"
assert_ok "under the model's stable id"            has_pair -a qwen4-35b-a3b
assert_ok "a 131072 window"                        has_pair -c 131072
assert_ok "one slot"                               has_pair -np 1
assert_ok "16-bit conversation memory"             has_pair --cache-type-k f16
assert_ok "llama.cpp's own batch"                  has_pair -b 2048
assert_ok "effort low, from the harness"           has_pair --reasoning-effort low
assert_ok "the model's own drafter"                has_pair --spec-type draft-mtp
assert_ok "...at depth 2"                          has_pair --spec-draft-n-max 2
assert_fails "...and no second model file"         has_arg -md
assert_ok "the token table on the CPU side"        has_pair -ot per_layer_token_embd=CPU
assert_ok "the model's sampler"                    has_pair --temp 1.0
assert_ok "loopback only"                          has_pair --host 127.0.0.1
assert_fails "no thinking budget is set"           has_arg --reasoning-budget
launch SPEC_MTP=0
assert_fails "SPEC_MTP=0 runs without the drafter" has_arg --spec-type
launch REASONING_EFFORT=xhigh
assert_ok "a run may name another effort"          has_pair --reasoning-effort xhigh

echo
echo "an engine pinned by tag: a second run of the installer stays on it"
SRC="$SCRATCH/src"; mkdir -p "$SRC"
git -C "$SRC" init -q -b master
git -C "$SRC" -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m one
git -C "$SRC" tag b1
git -C "$SRC" -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m two
git -C "$SRC" tag b2
git -C "$SRC" -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m three
SHA_B1="$(git -C "$SRC" rev-parse b1)"; SHA_B2="$(git -C "$SRC" rev-parse b2)"; SHA_MASTER="$(git -C "$SRC" rev-parse master)"
ensure_at() { # ref checkout-dir -> the commit the checkout is left at; non-zero when ensure_llama_cpp fails
  bash -c '
    set -euo pipefail
    LOG_FILE=/dev/null; INSTALL_ROOT="'"$SCRATCH"'/root"; ACCEL=cuda; MIN_LLAMA_COMMIT_DATE=2026-01-01
    LLAMA_REPO_URL="file://'"$SRC"'"; LLAMA_BRANCH="$1"; LLAMA_DIR="$2"
    . "'"$REPO_ROOT"'/lib/common.sh"; . "'"$REPO_ROOT"'/lib/llamacpp.sh"
    accel_build_key() { echo k; }; accel_probe_binary() { return 0; }; _have_curl_dev() { return 0; }
    _llamacpp_build() { mkdir -p "$LLAMA_DIR/build/bin"; : > "$LLAMA_DIR/build/bin/llama-server"; chmod +x "$LLAMA_DIR/build/bin/llama-server"
                        echo "$(git -C "$LLAMA_DIR" rev-parse HEAD) $(_llamacpp_build_key)" > "$LLAMA_DIR/.build-stamp"; }
    _llamacpp_link() { :; }
    ensure_llama_cpp >/dev/null 2>&1
    git -C "$LLAMA_DIR" rev-parse HEAD' _ "$1" "$2"
}
assert_eq "the first install checks out the tag's commit" "$SHA_B1" "$(ensure_at b1 "$SCRATCH/co-tag")"
assert_eq "a second run succeeds and is still on it"      "$SHA_B1" "$(ensure_at b1 "$SCRATCH/co-tag")"
assert_eq "a combination that moves its pin moves the checkout" "$SHA_B2" "$(ensure_at b2 "$SCRATCH/co-tag")"
assert_eq "a branch is still followed: first install"     "$SHA_MASTER" "$(ensure_at master "$SCRATCH/co-branch")"
git -C "$SRC" -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m four
assert_eq "...and a second run moves to its new head"     "$(git -C "$SRC" rev-parse master)" "$(ensure_at master "$SCRATCH/co-branch")"

finish
