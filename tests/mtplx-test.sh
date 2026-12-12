#!/usr/bin/env bash
# MTPLX backend: bringing an installed MTPLX up to the combination's floor, without MTPLX, a model or the network.
# `mtplx` and `uv` are stubs on PATH. The `uv` stub behaves as uv does for a tool installed with an exact version pin
# (`uv tool install mtplx==2.12.2`): `uv tool upgrade mtplx` keeps the pin and changes nothing, while
# `uv tool install` with a new requirement replaces it.
set -uo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$DIR/.." && pwd)"
LOG_FILE="$(mktemp)"; export LOG_FILE
. "$DIR/lib.sh"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK" "$LOG_FILE"' EXIT

PINNED_VERSION="2.12.2"      # what the M5 Max had on 8 Nov 2026, installed pinned
LATEST_VERSION="2.12.3"      # the release that fixed MTPLX issue 605
FLOOR="2.12.3"

# bin/mtplx answers --version from $WORK/version; bin/uv logs its arguments and, like uv, leaves a pinned tool
# alone on `tool upgrade` and installs the newest version on `tool install` with any requirement but an exact pin.
mkdir -p "$WORK/bin" "$WORK/home/.local/bin"
cat > "$WORK/bin/mtplx" <<STUB
#!/usr/bin/env bash
case "\${1:-}" in
  --version) echo "mtplx \$(cat "$WORK/version")" ;;
  hardware) exit 0 ;;
esac
exit 0
STUB
cat > "$WORK/bin/uv" <<STUB
#!/usr/bin/env bash
echo "\$*" >> "$WORK/uv.log"
if [[ "\$1 \$2" == "tool upgrade" ]]; then
  echo "hint: \\\`mtplx\\\` is pinned to \\\`\$(cat "$WORK/version")\\\` (installed with an exact version pin)" >&2
  exit 0
fi
if [[ "\$1 \$2" == "tool install" ]]; then
  spec="\${@: -1}"
  case "\$spec" in
    mtplx==*) echo "\${spec#mtplx==}" > "$WORK/version" ;;
    mtplx*)   echo "$LATEST_VERSION" > "$WORK/version" ;;
  esac
  exit 0
fi
exit 0
STUB
chmod +x "$WORK/bin/mtplx" "$WORK/bin/uv"

ensure() { # floor -> the version ensure_mtplx left installed, or "failed"
  ( HOME="$WORK/home"; PATH="$WORK/bin:/usr/bin:/bin"
    . "$REPO_ROOT/lib/common.sh"
    MIN_MTPLX_VERSION="$1"
    . "$REPO_ROOT/lib/mtplx.sh"
    ( ensure_mtplx ) >"$WORK/ensure.out" 2>&1 || { echo failed; exit 0; }   # err exits: keep it in its own shell
    cat "$WORK/version" )
}

echo "an MTPLX installed with an exact pin, older than the combination's floor"
echo "$PINNED_VERSION" > "$WORK/version"; : > "$WORK/uv.log"
assert_eq "the install is brought up to the floor" "$LATEST_VERSION" "$(ensure "$FLOOR")"
assert_ok "and uv was asked for at least the floor, not a bare upgrade" grep -q -- "tool install mtplx>=$FLOOR" "$WORK/uv.log"

echo "an MTPLX already at the floor"
echo "$LATEST_VERSION" > "$WORK/version"; : > "$WORK/uv.log"
assert_eq "it is left as it is" "$LATEST_VERSION" "$(ensure "$FLOOR")"
assert_eq "and uv is not run" "" "$(cat "$WORK/uv.log")"


# ---- MTPLX 3 combinations: a pinned copy in the install root, a pack used in place, offline serving ----------
# The same backend and launcher serve the 2.x combinations above and these. Everything below runs against stubs.
Q4="qwen/4/35b-a3b/macos/128GB"
Q4_COMBOS="$Q4/mtplx-pi $Q4/mtplx-optspeed-pi $Q4/mtplx-barespeed-pi"
V2_COMBO="qwen/3.8/flash-next/macos/128GB/mtplx-pi"
LAUNCHER="$REPO_ROOT/lib/runtime/server-mtplx.sh"

# bin3/uv behaves as `uv tool install` does with UV_TOOL_BIN_DIR set: it puts an mtplx there, at the version asked.
mkdir -p "$WORK/bin3"
cat > "$WORK/bin3/uv" <<STUB
#!/usr/bin/env bash
echo "UV_TOOL_DIR=\${UV_TOOL_DIR:-} UV_TOOL_BIN_DIR=\${UV_TOOL_BIN_DIR:-} \$*" >> "$WORK/uv3.log"
spec="\${@: -1}"
[[ "\$1 \$2" == "tool install" && -n "\${UV_TOOL_BIN_DIR:-}" && "\$spec" == mtplx==* ]] || exit 0
mkdir -p "\$UV_TOOL_BIN_DIR"
printf '#!/usr/bin/env bash\ncase "\${1:-}" in --version) echo "mtplx %s" ;; esac\nexit 0\n' "\${UV_STUB_VERSION:-\${spec#mtplx==}}" > "\$UV_TOOL_BIN_DIR/mtplx"
chmod +x "\$UV_TOOL_BIN_DIR/mtplx"
STUB
chmod +x "$WORK/bin3/uv"
# PATH also holds a machine-wide 2.x mtplx ($WORK/bin/mtplx): a pinned install must neither use nor change it.
pinned() { # [VAR=value ...] -> "<version of the copy in the install root>|<MTPLX_BIN_REL>", or "failed"
  ( HOME="$WORK/home3"; PATH="$WORK/bin3:$WORK/bin:/usr/bin:/bin"; INSTALL_ROOT="$WORK/home3/.local/share/x"
    . "$REPO_ROOT/lib/common.sh"
    MTPLX_VERSION="3.0.0"; MTPLX_PYTHON="3.12"; MIN_MTPLX_VERSION="3.0.0"
    for kv in "$@"; do export "${kv?}"; done
    . "$REPO_ROOT/lib/mtplx.sh"
    ( ensure_backend; printf '%s|%s' "$("$MTPLX_BIN" --version | awk '{print $NF}')" "$MTPLX_BIN_REL" > "$WORK/pinned" ) \
      >"$WORK/ensure.out" 2>&1 || { echo failed; exit 0; }
    cat "$WORK/pinned" )
}

echo
echo "a combination that pins MTPLX: installed into the install root, beside a machine-wide 2.x"
rm -rf "$WORK/home3"; mkdir -p "$WORK/home3"; echo "$PINNED_VERSION" > "$WORK/version"; : > "$WORK/uv3.log"
assert_eq "the pinned version is installed, and is the one the launcher will run" "3.0.0|bin/mtplx" "$(pinned)"
assert_ok "uv was asked for exactly that version, with the combination's Python" \
  grep -qE 'tool install --force --python 3\.12 mtplx==3\.0\.0$' "$WORK/uv3.log"
assert_ok "into the install root, not uv's shared tool folder" grep -qF \
  "UV_TOOL_DIR=$WORK/home3/.local/share/x/mtplx-tool UV_TOOL_BIN_DIR=$WORK/home3/.local/share/x/bin " "$WORK/uv3.log"
assert_eq "the machine's own mtplx is left at its version" "$PINNED_VERSION" "$(cat "$WORK/version")"
: > "$WORK/uv3.log"
assert_eq "a second install finds the pinned copy" "3.0.0|bin/mtplx" "$(pinned)"
assert_eq "and does not run uv" "" "$(cat "$WORK/uv3.log")"
rm -rf "$WORK/home3"; mkdir -p "$WORK/home3"
assert_eq "an install that yields another version is refused" "failed" "$(pinned UV_STUB_VERSION=3.0.1)"
assert_eq "a pin below the combination's own floor is refused" "failed" "$(pinned MTPLX_VERSION=2.13.3)"
rm -rf "$WORK/home3"; mkdir -p "$WORK/home3"; : > "$WORK/uv3.log"
assert_eq "a session-cache mode MTPLX does not have is refused before anything is installed" "failed" "$(pinned MTPLX_SESSION_CACHE=sometimes)"
assert_fails "...uv was never run for it" grep -q 'tool install' "$WORK/uv3.log"
assert_eq "a fixed effort the combination does not list is refused" "failed" "$(pinned MTPLX_FIXED_EFFORT=medium REASONING_EFFORTS="low high xhigh")"
for mode in off on write-only; do
  rm -rf "$WORK/home3"; mkdir -p "$WORK/home3"
  assert_eq "session-cache mode '$mode' is accepted" "3.0.0|bin/mtplx" "$(pinned MTPLX_SESSION_CACHE=$mode)"
done

# ---- the pack: found in the machine's models folder, else this backend's cache, else downloaded ----
REC1="model-00001-of-00002.safetensors"; REC2="ngram-table.safetensors"
mk_pack() { # dir -- a complete pack: two large files of 4 bytes, and the small files a pack cannot be served without
  mkdir -p "$1"; printf 'one\n' > "$1/$REC1"; printf 'two\n' > "$1/$REC2"
  echo '{}' > "$1/config.json"; echo '{}' > "$1/mtplx_runtime.json"
  printf '{"weight_map": {"a": "%s"}}' "$REC1" > "$1/model.safetensors.index.json"
}
mk_pack "$WORK/ref"
sha() { shasum -a 256 "$1" | cut -d' ' -f1; }
RECORDS="
$REC1|4|$(sha "$WORK/ref/$REC1")
$REC2|4|$(sha "$WORK/ref/$REC2")
"
REV="aaaa1111bbbb2222cccc3333dddd4444eeee5555"; REL="example/pack@aaaa1111bbbb"
PCACHE=".cache/awesome-local-ai/mtplx-packs"
cat > "$WORK/bin3/hf" <<'STUB'
#!/usr/bin/env bash
echo "CALL $*" >> "$HF_LOG"
[[ "$1" == "download" && -n "${HF_COPY_FROM:-}" ]] || exit 0
while (( $# )); do case "$1" in --local-dir) d="$2"; shift ;; esac; shift; done
mkdir -p "$d" && cp -R "$HF_COPY_FROM"/. "$d"/
STUB
printf '#!/usr/bin/env bash\necho "$*" >> "$MTPLX_LOG"\n[[ "$1" == "inspect" && "${INSPECT_RC:-0}" != "0" ]] && exit 1\nexit 0\n' > "$WORK/bin3/mtplx"
chmod +x "$WORK/bin3/hf" "$WORK/bin3/mtplx"
fetch3() { # [VAR=value ...] -> "<pack dir>|<MODEL_SUBDIR>|<MTPLX_PACK_REL>|<allow fetch>", or "failed"
  ( HOME="$WORK/home3"; PATH="$WORK/bin3:/usr/bin:/bin"; export HF_LOG="$WORK/hf.log" MTPLX_LOG="$WORK/mtplx3.log"
    . "$REPO_ROOT/lib/common.sh"
    MODEL_DISPLAY_NAME="test pack"; MODEL_REPO="example/pack"; MODEL_REVISION="$REV"; MODEL_FILES="$RECORDS"
    for kv in "$@"; do export "${kv?}"; done
    . "$REPO_ROOT/lib/mtplx.sh"
    MTPLX_BIN="$WORK/bin3/mtplx"
    ( backend_fetch_model
      printf '%s|%s|%s|%s' "$MODEL_ARTIFACT" "$MODEL_SUBDIR" "$MTPLX_PACK_REL" "${MTPLX_ALLOW_FETCH:-0}" > "$WORK/artifact3" ) \
      >"$WORK/fetch.out" 2>&1 || { echo failed; exit 0; }
    cat "$WORK/artifact3" )
}
reset3() { rm -rf "$WORK/home3" "$WORK/elsewhere"; mkdir -p "$WORK/home3"; : > "$WORK/hf.log"; : > "$WORK/mtplx3.log"; }

echo
echo "a prepared pack already in the machine's models folder"
reset3; mk_pack "$WORK/home3/models/$REL"
assert_eq "it is used where it is, and the installer's smoke test may fetch the drafter" \
  "$WORK/home3/models/$REL|models/example|$REL|1" "$(fetch3)"
assert_fails "nothing is downloaded" grep -q '^CALL download' "$WORK/hf.log"
assert_fails "nothing is written into the models folder" test -e "$WORK/home3/models/$REL/.awesome-local-ai-verified"
assert_fails "nothing is built or pulled by MTPLX" grep -qE '^(forge|pull|models --update) ' "$WORK/mtplx3.log"
assert_ok "its MTP head is checked with the installed MTPLX" grep -qxF "inspect $WORK/home3/models/$REL --require-mtp" "$WORK/mtplx3.log"
reset3; mk_pack "$WORK/elsewhere/$REL"
assert_eq "MTPLX_MODELS_DIR names another models folder" "$WORK/elsewhere/$REL" \
  "$(fetch3 MTPLX_MODELS_DIR="$WORK/elsewhere" | cut -d'|' -f1)"
assert_eq "MTPLX_DRAFTER=none: the smoke test is not allowed to fetch one" "0" "$(fetch3 MTPLX_MODELS_DIR="$WORK/elsewhere" MTPLX_DRAFTER=none | cut -d'|' -f4)"
assert_eq "an unknown drafter policy is refused" "failed" "$(fetch3 MTPLX_MODELS_DIR="$WORK/elsewhere" MTPLX_DRAFTER=always)"
assert_eq "a pack without a usable MTP head is refused" "failed" "$(fetch3 MTPLX_MODELS_DIR="$WORK/elsewhere" INSPECT_RC=1)"
assert_eq "a revision that is not a full commit is refused" "failed" "$(fetch3 MTPLX_MODELS_DIR="$WORK/elsewhere" MODEL_REVISION=main)"

echo
echo "a prepared pack that is not on the machine, or not whole"
reset3; mk_pack "$WORK/home3/models/$REL"; printf 'x' >> "$WORK/home3/models/$REL/$REC2"
assert_eq "a file of the wrong size: the pack is downloaded into this backend's cache instead" \
  "$WORK/home3/$PCACHE/$REL|$PCACHE/example|$REL|1" "$(fetch3 HF_COPY_FROM="$WORK/ref")"
assert_ok "at the pinned commit" grep -qxF \
  "CALL download example/pack --revision $REV --local-dir $WORK/home3/$PCACHE/$REL" "$WORK/hf.log"
assert_ok "and every listed hash was checked: the marker says verified" \
  grep -q '"sha256_verified": true' "$WORK/home3/$PCACHE/$REL/.awesome-local-ai-verified"
: > "$WORK/hf.log"
assert_eq "a second install uses the downloaded pack" "$WORK/home3/$PCACHE/$REL" "$(fetch3 | cut -d'|' -f1)"
assert_fails "and downloads nothing" grep -q '^CALL download' "$WORK/hf.log"
reset3
assert_eq "a download that leaves a file missing is refused" "failed" "$(fetch3)"
reset3
BAD="${RECORDS//$(sha "$WORK/ref/$REC2")/$(printf '0%.0s' $(seq 1 64))}"
assert_eq "a download that does not match a published hash is refused" "failed" "$(fetch3 MODEL_FILES="$BAD" HF_COPY_FROM="$WORK/ref")"
reset3; mk_pack "$WORK/home3/models/$REL"; rm "$WORK/home3/models/$REL/mtplx_runtime.json"
assert_eq "a folder with the weights but not the pack's runtime file is not taken for a pack" \
  "$WORK/home3/$PCACHE/$REL" "$(fetch3 HF_COPY_FROM="$WORK/ref" | cut -d'|' -f1)"

echo
echo "a pack built on the machine (MTPLX_LOCAL_PACK_REL): used in the models folder, hashed, never downloaded"
LREL="forged/local-pack@abc-forge9"
local3() { fetch3 MTPLX_LOCAL_PACK_REL="$LREL" MODEL_REVISION= MTPLX_LOCAL_PACK_HOWTO="BUILD-IT-LIKE-THIS" "$@"; }
reset3; mk_pack "$WORK/home3/models/$LREL"
assert_eq "it is used where it is, with no Hub revision, and the smoke test may fetch the drafter" \
  "$WORK/home3/models/$LREL|models/forged|$LREL|1" "$(local3)"
assert_ok "every listed file was hashed" bash -c "[[ \$(grep -c 'sha256 OK' '$WORK/fetch.out') == 2 ]]"
assert_ok "its MTP head is checked with the installed MTPLX" grep -qxF "inspect $WORK/home3/models/$LREL --require-mtp" "$WORK/mtplx3.log"
assert_fails "nothing is downloaded" grep -q '^CALL download' "$WORK/hf.log"
assert_fails "nothing is built or pulled by MTPLX" grep -qE '^(forge|pull|models --update) ' "$WORK/mtplx3.log"
reset3; mk_pack "$WORK/home3/models/$LREL"; printf 'eno\n' > "$WORK/home3/models/$LREL/$REC1"
assert_eq "a file of the right size and other contents is refused: sizes cannot tell two packs apart" "failed" "$(local3)"
assert_eq "MTPLX_LOCAL_PACK_HASH=0 accepts it on its sizes" "$WORK/home3/models/$LREL" "$(local3 MTPLX_LOCAL_PACK_HASH=0 | cut -d'|' -f1)"
assert_ok "...and the install says it was not hashed" grep -q 'accepted on its sizes alone' "$WORK/fetch.out"
reset3
assert_eq "a pack that is not there is refused" "failed" "$(local3 HF_COPY_FROM="$WORK/ref")"
assert_fails "...and is not downloaded in its place" grep -q '^CALL download' "$WORK/hf.log"
assert_fails "...nor looked for in the download cache" test -e "$WORK/home3/$PCACHE"
assert_ok "...and the combination's own build instructions are printed" grep -q 'BUILD-IT-LIKE-THIS' "$WORK/fetch.out"
reset3; mk_pack "$WORK/home3/$PCACHE/$LREL"
assert_eq "a copy in the download cache is not taken for it" "failed" "$(local3)"

echo
echo "the Qwen4 combinations"
for c in $Q4_COMBOS; do
  cfg="$REPO_ROOT/combinations/$c/config.sh"; tsv="$REPO_ROOT/combinations/$c/profiles.tsv"
  q() { bash -c ". '$cfg'; $1"; }
  assert_eq "$c: pins MTPLX 3.0.0, and its floor is the same" "3.0.0 3.0.0" "$(q 'echo $MTPLX_VERSION $MIN_MTPLX_VERSION')"
  assert_ok "$c: the pack's revision is a full commit" q '[[ "$MODEL_REVISION" =~ ^[0-9a-f]{40}$ ]]'
  assert_ok "$c: every large file is listed as path|bytes|sha256" q '
    n=0; while IFS= read -r l; do [[ -z "$l" ]] && continue; n=$((n+1))
      [[ "$l" =~ ^[^|[:space:]]+\|[0-9]+\|[0-9a-f]{64}$ ]] || exit 1; done <<< "$MODEL_FILES"; (( n >= 10 ))'
  assert_ok "$c: nothing is built: no Forge recipe" q '[[ -z "${FORGE_SOURCE_REPO:-}${FORGE_RECIPE:-}" ]]'
  assert_ok "$c: opts out of automatic selection" grep -qE '^AUTO_SELECT=0$' "$cfg"
  assert_eq "$c: the session cache on SSD is off, and no effort is fixed" "off|" "$(q 'echo "$MTPLX_SESSION_CACHE|${MTPLX_FIXED_EFFORT:-}"')"
  assert_ok "$c: its help says the session cache is off and how to turn it on" bash -c \
    "grep -q 'session cache on SSD is OFF' '$REPO_ROOT/combinations/$c/help.txt' && grep -q 'SESSION_CACHE=off|on|write-only' '$REPO_ROOT/combinations/$c/help.txt'"
  assert_eq "$c: context limit 131072, effort low" "131072 low" "$(q 'echo $CONTEXT_LIMIT $REASONING_EFFORT_DEFAULT')"
  assert_ok "$c: 'medium' is not offered: Qwen4 has no such level" q '[[ " $REASONING_EFFORTS " != *" medium "* ]]'
  assert_ok "$c: profiles.tsv declares the schema the config names" \
    bash -c ". '$cfg'; head -1 '$tsv' | grep -qxF \"# \$PROFILE_SCHEMA\""
  assert_ok "$c: every profile row has 8 columns" bash -c \
    "awk -F'|' '!/^[[:space:]]*(#|\$)/ && NF!=8 {bad=1} END{exit bad}' '$tsv'"
  assert_eq "$c: the default profile is the lossless one: no extra serve flags" "coding|131072|low|" \
    "$(q 'echo $DEFAULT_PROFILE' | xargs -I{} awk -F'|' -v p={} '$1 == p {print $1 "|" $2 "|" $4 "|" $8}' "$tsv")"
  assert_ok "$c: only the profile marked LOSSY turns S-Mode on" bash -c \
    "awk -F'|' '!/^[[:space:]]*(#|\$)/ && ((\$8 ~ /--s-mode/) != (\$7 ~ /^LOSSY/)) {bad=1} END{exit bad}' '$tsv'"
  assert_ok "$c: every memory figure is marked UNMEASURED, as 0" bash -c \
    "awk -F'|' '!/^[[:space:]]*(#|\$)/ && (\$6 != 0 || \$7 !~ /UNMEASURED/) {bad=1} END{exit bad}' '$tsv'"
  root="$REPO_ROOT/install-$(printf '%s' "$c" | tr '/' '-').sh"
  assert_ok "$c: its root installer is executable and points at it" bash -c "test -x '$root' && grep -qxF 'COMBINATION=\"$c\"' '$root'"
done
assert_eq "the three have different install ids, packs and model ids" "3 3 3" "$(for v in INSTALL_ID MODEL_REPO MODEL_ALIAS_DEFAULT; do
  for c in $Q4_COMBOS; do bash -c ". '$REPO_ROOT/combinations/$c/config.sh'; echo \$$v"; done | sort -u | grep -c .; done | tr '\n' ' ' | sed 's/ $//')"
assert_eq "the unsuffixed combination is the quality pack: quality before speed" \
  "Youssofal/Qwen4-35B-A3B-MTPLX-Optimized-Quality" "$(bash -c ". '$REPO_ROOT/combinations/$Q4/mtplx-pi/config.sh'; echo \$MODEL_REPO")"

# ---- the two xhigh combinations: the base model's settings variant, and the Swift fine-tune's forged pack ----
XHIGH="$Q4/mtplx-xhigh-pi"; SWIFT="$Q4/mtplx-swift-pi"; BASE="$Q4/mtplx-pi"
var() { bash -c ". '$REPO_ROOT/combinations/$1/config.sh'; printf '%s' \"\${$2:-}\""; }
echo
echo "mtplx-xhigh-pi: mtplx-pi with the effort and the MTPLX release changed, and nothing else"
for v in MTPLX_VERSION MIN_MTPLX_VERSION MTPLX_PYTHON; do
  assert_eq "$v is mtplx-swift-pi's, so the two arms run one MTPLX" "$(var "$SWIFT" $v)" "$(var "$XHIGH" $v)"
done
assert_eq "...which is 3.0.1, not mtplx-pi's 3.0.0" "3.0.1 3.0.0" "$(var "$XHIGH" MTPLX_VERSION) $(var "$BASE" MTPLX_VERSION)"
assert_ok "its help names the release it pins" grep -q 'MTPLX 3.0.1 exactly' "$REPO_ROOT/combinations/$XHIGH/help.txt"
assert_fails "...and does not name the old one as pinned" grep -q 'MTPLX 3.0.0 exactly' "$REPO_ROOT/combinations/$XHIGH/help.txt"
for v in MODEL_REPO MODEL_REVISION MODEL_FILES CONTEXT_LIMIT OUTPUT_LIMIT \
         SAMPLING_THINKING SAMPLING_INSTRUCT MTPLX_SESSION_CACHE MTPLX_DRAFTER DEFAULT_PROFILE DEFAULT_PORT CLIENT \
         PROFILE_SCHEMA MIN_DEVICE_MEM_MIB REASONING_EFFORTS; do
  assert_eq "$v is mtplx-pi's" "$(var "$BASE" $v)" "$(var "$XHIGH" $v)"
done
assert_eq "its effort is xhigh, and fixed" "xhigh xhigh" "$(var "$XHIGH" REASONING_EFFORT_DEFAULT) $(var "$XHIGH" MTPLX_FIXED_EFFORT)"
assert_ok "its install id, model id, provider and root variable are its own" bash -c "
  for v in INSTALL_ID MODEL_ALIAS_DEFAULT DEFAULT_PROVIDER ROOT_ENV_VAR; do
    a=\$(. '$REPO_ROOT/combinations/$BASE/config.sh'; eval echo \\\$\$v); b=\$(. '$REPO_ROOT/combinations/$XHIGH/config.sh'; eval echo \\\$\$v)
    [[ -n \"\$b\" && \"\$a\" != \"\$b\" ]] || exit 1; done"
assert_eq "its profiles are mtplx-pi's with the effort column changed" \
  "$(awk -F'|' '!/^[[:space:]]*(#|$)/ {print $1 "|" $2 "|" $3 "|" $5 "|" $6 "|" $8}' "$REPO_ROOT/combinations/$BASE/profiles.tsv")" \
  "$(awk -F'|' '!/^[[:space:]]*(#|$)/ {print $1 "|" $2 "|" $3 "|" $5 "|" $6 "|" $8}' "$REPO_ROOT/combinations/$XHIGH/profiles.tsv")"
assert_eq "...to xhigh on every row" "xhigh" "$(awk -F'|' '!/^[[:space:]]*(#|$)/ {print $4}' "$REPO_ROOT/combinations/$XHIGH/profiles.tsv" | sort -u)"

echo
echo "mtplx-swift-pi: a pack built on the machine, MTPLX 3.0.1, effort xhigh"
assert_eq "pins MTPLX 3.0.1, the version that built and verified the pack" "3.0.1 3.0.1 3.0.1" \
  "$(var "$SWIFT" MTPLX_VERSION) $(var "$SWIFT" MIN_MTPLX_VERSION) $(var "$SWIFT" MTPLX_LOCAL_PACK_FORGE_VERSION)"
assert_eq "the pack is a local one, named for its source commit and the Forge that made it" \
  "forged/Swift-Qwen4-35B-A3B-MTPLX-Optimized-Quality@b4be5d497ee6-forge3.0.1" "$(var "$SWIFT" MTPLX_LOCAL_PACK_REL)"
assert_ok "its source is named at a full commit" bash -c "[[ '$(var "$SWIFT" MODEL_SOURCE_REPO)' == ukisai/Swift-Qwen4-35B-A3B && '$(var "$SWIFT" MODEL_SOURCE_REVISION)' =~ ^[0-9a-f]{40}$ ]]"
assert_eq "it names no Hub revision of its own: there is nothing to download" "" "$(var "$SWIFT" MODEL_REVISION)"
assert_ok "nothing is built by the installer: no Forge variables" bash -c ". '$REPO_ROOT/combinations/$SWIFT/config.sh'; [[ -z \"\${FORGE_SOURCE_REPO:-}\${FORGE_RECIPE:-}\" ]]"
assert_ok "every large file is listed as path|bytes|sha256" bash -c ". '$REPO_ROOT/combinations/$SWIFT/config.sh'
  n=0; while IFS= read -r l; do [[ -z \"\$l\" ]] && continue; n=\$((n+1))
    [[ \"\$l\" =~ ^[^|[:space:]]+\\|[0-9]+\\|[0-9a-f]{64}$ ]] || exit 1; done <<< \"\$MODEL_FILES\"; (( n >= 10 ))"
assert_ok "its weights are not the base model's: no shard hash is shared" bash -c "
  a=\$(. '$REPO_ROOT/combinations/$BASE/config.sh'; echo \"\$MODEL_FILES\" | grep '^model-0' | cut -d'|' -f3 | sort)
  b=\$(. '$REPO_ROOT/combinations/$SWIFT/config.sh'; echo \"\$MODEL_FILES\" | grep '^model-0' | cut -d'|' -f3 | sort)
  [[ -n \"\$b\" && -z \$(comm -12 <(echo \"\$a\") <(echo \"\$b\")) ]]"
assert_ok "the build instructions name the source, the recipe and the folder, and no machine" bash -c ". '$REPO_ROOT/combinations/$SWIFT/config.sh'
  h=\"\$MTPLX_LOCAL_PACK_HOWTO\"; [[ \"\$h\" == *'mtplx forge build'* && \"\$h\" == *\"\$MODEL_SOURCE_REVISION\"* && \"\$h\" == *'--recipe qwen4-optimized-quality'* \\
    && \"\$h\" == *\"\$MTPLX_LOCAL_PACK_REL\"* && \"\$h\" != */Users/* && \"\$h\" != */home/* ]]"
assert_ok "its help gives the same build command and says what was not measured" bash -c "
  grep -q 'mtplx forge build --repo <source> --recipe qwen4-optimized-quality' '$REPO_ROOT/combinations/$SWIFT/help.txt' \\
  && grep -q 'NOT measured' '$REPO_ROOT/combinations/$SWIFT/help.txt'"
assert_eq "effort xhigh, fixed; session cache off" "xhigh xhigh off" \
  "$(var "$SWIFT" REASONING_EFFORT_DEFAULT) $(var "$SWIFT" MTPLX_FIXED_EFFORT) $(var "$SWIFT" MTPLX_SESSION_CACHE)"
for v in CONTEXT_LIMIT OUTPUT_LIMIT SAMPLING_THINKING CLIENT DEFAULT_PROFILE PROFILE_SCHEMA MTPLX_PYTHON MIN_DEVICE_MEM_MIB; do
  assert_eq "$v is the base model's combination's" "$(var "$BASE" $v)" "$(var "$SWIFT" $v)"
done
assert_eq "its profiles are mtplx-xhigh-pi's rows" "$(grep -v '^#' "$REPO_ROOT/combinations/$XHIGH/profiles.tsv")" "$(grep -v '^#' "$REPO_ROOT/combinations/$SWIFT/profiles.tsv")"
assert_ok "opts out of automatic selection" grep -qE '^AUTO_SELECT=0$' "$REPO_ROOT/combinations/$SWIFT/config.sh"
for c in $XHIGH $SWIFT; do
  root="$REPO_ROOT/install-$(printf '%s' "$c" | tr '/' '-').sh"
  assert_ok "$c: its root installer is executable and points at it" bash -c "test -x '$root' && grep -qxF 'COMBINATION=\"$c\"' '$root'"
  assert_ok "$c: profiles.tsv declares the schema the config names" \
    bash -c ". '$REPO_ROOT/combinations/$c/config.sh'; head -1 '$REPO_ROOT/combinations/$c/profiles.tsv' | grep -qxF \"# \$PROFILE_SCHEMA\""
done
assert_eq "the five Qwen4 MTPLX combinations have five install ids, model ids and providers" "5 5 5" "$(for v in INSTALL_ID MODEL_ALIAS_DEFAULT DEFAULT_PROVIDER; do
  for c in $Q4_COMBOS $XHIGH $SWIFT; do var "$c" $v; echo; done | sort -u | grep -c .; done | tr '\n' ' ' | sed 's/ $//')"

# ---- the launcher, end to end against an mtplx stub that records its argv ----
# The manifest is made as the installer makes it: the generic keys by hand, the backend's by backend_manifest_extra.
make_install() { # combination [where: models|cache] -> FAKE_HOME, PACK
  local combo="$1" where="${2:-models}"
  FAKE_HOME="$WORK/h-$(printf '%s' "$combo" | tr '/' '_')-$where"; rm -rf "$FAKE_HOME"
  mkdir -p "$FAKE_HOME/.local/share/x/bin" "$FAKE_HOME/.local/bin" "$FAKE_HOME/stub"
  PACK="$(
    set -e
    . "$REPO_ROOT/lib/common.sh"
    . "$REPO_ROOT/combinations/$combo/config.sh"
    . "$REPO_ROOT/lib/mtplx.sh"
    if [[ -n "${MODEL_FILES:-}" ]]; then
      MTPLX_PACK_REL="${MTPLX_LOCAL_PACK_REL:-${MODEL_REPO}@${MODEL_REVISION:0:$MTPLX_SHORT_REV_LEN}}"
      MTPLX_PACK_FILES="$(_mtplx_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
      MTPLX_BIN_REL="bin/mtplx"; MTPLX_DRAFTER="${MTPLX_DRAFTER:-install}"
      base="$FAKE_HOME/$MTPLX_MODELS_DIR_REL"; [[ "$where" == cache ]] && base="$FAKE_HOME/$MTPLX_PACK_CACHE_REL"
      pack="$base/$MTPLX_PACK_REL"; MODEL_SUBDIR="${pack%/*}"; MODEL_SUBDIR="${MODEL_SUBDIR#"$FAKE_HOME/"}"
      for f in $MTPLX_PACK_FILES; do mkdir -p "$(dirname "$pack/$f")"; echo x > "$pack/$f"; done
      MODEL_CACHE_ENV_VAR=""
    else
      MODEL_SUBDIR=".mtplx/models"; pack="$FAKE_HOME/$MODEL_SUBDIR/${MODEL_REPO//\//--}"; mkdir -p "$pack"
      MODEL_CACHE_ENV_VAR="MTPLX_CACHE_DIR"
    fi
    {
      printf 'INSTALL_ID=%q\nDISPLAY_NAME=%q\nBACKEND=mtplx\nACCEL=cpu\n' "$INSTALL_ID" "$DISPLAY_NAME"
      printf 'MODEL_SUBDIR=%q\nMODEL_FILE=%q\nMODEL_ALIAS_DEFAULT=%q\n' "$MODEL_SUBDIR" "$(basename "$pack")" "$MODEL_ALIAS_DEFAULT"
      printf 'MODEL_CACHE_ENV_VAR=%q\nDEFAULT_PROFILE=%q\nDEFAULT_PORT=%q\n' "$MODEL_CACHE_ENV_VAR" "$DEFAULT_PROFILE" "$DEFAULT_PORT"
      printf 'REASONING_EFFORT_DEFAULT=%q\nREASONING_EFFORTS=%q\nSERVER_CMD=test-server\n' "$REASONING_EFFORT_DEFAULT" "$REASONING_EFFORTS"
      printf 'SAMPLING_THINKING=%q\nSAMPLING_INSTRUCT=%q\n' "$SAMPLING_THINKING" "${SAMPLING_INSTRUCT:-}"
      backend_manifest_extra
    } > "$FAKE_HOME/.local/share/x/install.env"
    cp "$REPO_ROOT/combinations/$combo/profiles.tsv" "$REPO_ROOT/combinations/$combo/help.txt" "$FAKE_HOME/.local/share/x/"
    printf '%s' "$pack"
  )"
  # Two different mtplx: the install root's own (says "pinned"), and one on PATH (says "path").
  for w in "$FAKE_HOME/.local/share/x/bin:pinned" "$FAKE_HOME/stub:path"; do
    printf '#!/usr/bin/env bash\nprintf "%%s\\n" "%s" "$@" > "$MTPLX_ARGV"\n' "${w#*:}" > "${w%%:*}/mtplx"; chmod +x "${w%%:*}/mtplx"
  done
  printf '#!/usr/bin/env bash\nprintf "%%s\\n" "${PS_OUT:-}"\n' > "$FAKE_HOME/stub/ps"; chmod +x "$FAKE_HOME/stub/ps"
}
launch() { # env... -- runs the launcher under the fake home; what mtplx was given lands in $ARGV, one word per line
  rm -f "$ARGV"
  env -i PATH="$FAKE_HOME/stub:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL=.local/share/x \
      MTPLX_ARGV="$ARGV" PORT=39997 "$@" bash "$LAUNCHER" >/dev/null 2>&1
}
has_arg()  { grep -qxF -- "$1" "$ARGV"; }
has_pair() { awk -v a="$1" -v b="$2" 'p==a && $0==b {f=1} {p=$0} END{exit !f}' "$ARGV"; }
ARGV="$WORK/argv"

echo
echo "launcher: an MTPLX 2.x install is served exactly as before"
make_install "$V2_COMBO"
launch
assert_eq "the whole command line, word for word" \
  "path serve --model $PACK --model-id mtplx-flash-next-optimized-speed --cache-dir $FAKE_HOME/.mtplx/models --host 127.0.0.1 --port 39997 --depth 3 --context-window 131072 --max-tokens 32768 --yes --no-auth --reasoning on --default-temperature 1.0 --default-top-p 0.95 --default-top-k 20 --reasoning-effort low" \
  "$(tr '\n' ' ' < "$ARGV" | sed 's/ $//')"
assert_fails "its manifest gained no MTPLX 3 key" grep -q '^MTPLX_' "$FAKE_HOME/.local/share/x/install.env"
for removed in --draft-model --block-size --tree-budget --dflash-source --ddtree-source --draft-sliding-window-size; do
  assert_fails "the launcher never passes $removed (removed in MTPLX 3)" grep -q -- "$removed" "$LAUNCHER"
done

echo
echo "launcher: Qwen4 on MTPLX 3, the quality pack"
make_install "$Q4/mtplx-pi"
assert_eq "the pack is found in the machine's models folder, under <org>/<repo>@<short rev>" \
  "$FAKE_HOME/models/Youssofal/Qwen4-35B-A3B-MTPLX-Optimized-Quality@2cf058a48866" "$PACK"
assert_fails "the manifest holds no absolute path" grep -qE '=/' "$FAKE_HOME/.local/share/x/install.env"
launch
assert_eq "the install root's own MTPLX is run, not PATH's" "pinned" "$(head -1 "$ARGV")"
assert_ok "the pack is served in place"                       has_pair --model "$PACK"
assert_ok "under the combination's model id"                  has_pair --model-id mtplx-qwen4-35b-a3b-optimized-quality
assert_ok "with the 131072 window"                            has_pair --context-window 131072
assert_ok "thinking on, effort low, server-side"              bash -c "grep -qx -- '--reasoning' '$ARGV' && awk 'p==\"--reasoning-effort\" && \$0==\"low\" {f=1} {p=\$0} END{exit !f}' '$ARGV'"
assert_ok "offline: nothing is fetched while it runs"         has_arg --offline
assert_fails "the drafter is not refused: it is used if the install fetched it" has_arg --no-drafter
assert_fails "the default profile is lossless: no S-Mode"     grep -q -- '--s-mode' "$ARGV"
assert_fails "no --depth: MTPLX 3 chooses how it speculates"   has_arg --depth
assert_fails "the models folder is not named as MTPLX's cache" has_arg --cache-dir
assert_ok "the model's own sampler"                           has_pair --default-temperature 1.0
assert_ok "the session cache on SSD is turned off"            has_pair --ssd-session-cache off
assert_ok "...because the manifest says so"                   grep -qxF 'MTPLX_SESSION_CACHE=off' "$FAKE_HOME/.local/share/x/install.env"
launch SESSION_CACHE=on
assert_ok "SESSION_CACHE=on turns it back on for one start"   has_pair --ssd-session-cache on
launch SESSION_CACHE=write-only
assert_ok "SESSION_CACHE=write-only is passed as it is"       has_pair --ssd-session-cache write-only
assert_fails "a mode MTPLX does not have is refused before launch" launch SESSION_CACHE=sometimes
assert_fails "...and mtplx was never run" test -f "$ARGV"
sed -i.bak '/^MTPLX_SESSION_CACHE=/d' "$FAKE_HOME/.local/share/x/install.env"
launch
assert_fails "an install made before the setting existed passes no session-cache flag: MTPLX's default applies" has_arg --ssd-session-cache
mv "$FAKE_HOME/.local/share/x/install.env.bak" "$FAKE_HOME/.local/share/x/install.env"
launch REASONING_EFFORT=low
assert_ok "no effort is fixed: the caller's is used"          has_pair --reasoning-effort low
launch MTPLX_ALLOW_FETCH=1
assert_fails "the installer's smoke test is the one start that is not offline" has_arg --offline
launch PROFILE=s-mode
assert_ok "PROFILE=s-mode turns the lossy mode on, and only that profile does" has_arg --s-mode
launch THINKING=0
assert_ok "THINKING=0 passes --reasoning off"                 has_pair --reasoning off
assert_fails "...and no effort"                               has_arg --reasoning-effort
launch REASONING_EFFORT=xhigh
assert_ok "REASONING_EFFORT is passed to the server"          has_pair --reasoning-effort xhigh
assert_fails "an effort Qwen4 does not have is refused before launch" launch REASONING_EFFORT=medium
assert_fails "...and mtplx was never run" test -f "$ARGV"
launch DEPTH=2
assert_ok "DEPTH=<n> still sets --depth by hand"              has_pair --depth 2
mv "$PACK" "$WORK/moved-pack"
assert_fails "a missing pack is refused before launch" launch
assert_fails "...and mtplx was never run" test -f "$ARGV"
launch MODEL="$WORK/moved-pack"
assert_ok "MODEL names the pack folder outright" has_pair --model "$WORK/moved-pack"
rm "$FAKE_HOME/.local/share/x/bin/mtplx"
assert_fails "a missing pinned MTPLX is refused, not replaced by PATH's" launch MODEL="$WORK/moved-pack"
assert_fails "...and PATH's mtplx was never run" test -f "$ARGV"

echo
echo "launcher: a downloaded pack, and a combination installed with MTPLX_DRAFTER=none"
MTPLX_DRAFTER=none make_install "$Q4/mtplx-barespeed-pi" cache
assert_eq "the pack is found in this backend's cache" \
  "$FAKE_HOME/.cache/awesome-local-ai/mtplx-packs/Youssofal/Qwen4-35B-A3B-MTPLX-Bare-Speed@9d7fca1a8fed" "$PACK"
launch MTPLX_ALLOW_FETCH=1
assert_ok "served in place"                              has_pair --model "$PACK"
assert_ok "never a drafter"                              has_arg --no-drafter
assert_ok "and offline even when a fetch is allowed"     has_arg --offline
assert_ok "--help prints both profiles, the lossy one marked" bash -c "
  env -i PATH='$FAKE_HOME/stub:/usr/bin:/bin' HOME='$FAKE_HOME' LOCAL_AI_INSTALL_REL=.local/share/x bash '$LAUNCHER' --help \
    | grep -q 's-mode .*LOSSY'"

echo
echo "launcher: the base model at xhigh, under a harness that passes low"
make_install "$XHIGH"
assert_eq "the pack is mtplx-pi's" "$FAKE_HOME/models/Youssofal/Qwen4-35B-A3B-MTPLX-Optimized-Quality@2cf058a48866" "$PACK"
launch
assert_ok "with nothing said, effort xhigh"                   has_pair --reasoning-effort xhigh
launch REASONING_EFFORT=low
assert_ok "REASONING_EFFORT=low from the harness: still xhigh" has_pair --reasoning-effort xhigh
assert_fails "...and low is not passed"                       has_pair --reasoning-effort low
assert_ok "...and the launcher says it ignored it" bash -c "
  env -i PATH='$FAKE_HOME/stub:/usr/bin:/bin' HOME='$FAKE_HOME' LOCAL_AI_INSTALL_REL=.local/share/x MTPLX_ARGV='$ARGV' PORT=39997 \\
    REASONING_EFFORT=low bash '$LAUNCHER' 2>&1 >/dev/null | grep -q \"REASONING_EFFORT='low' is ignored\""
launch REASONING_EFFORT=medium
assert_ok "an effort the model lacks, from a caller: still xhigh, not a refusal" has_pair --reasoning-effort xhigh
launch THINKING=0
assert_ok "THINKING=0 still turns thinking off"               has_pair --reasoning off
launch
assert_ok "under its own model id"                            has_pair --model-id mtplx-qwen4-35b-a3b-optimized-quality-xhigh
assert_ok "session cache off, 131072 window, offline"         bash -c "grep -qx -- '--offline' '$ARGV' && grep -qx -- '131072' '$ARGV' && grep -qx -- '--ssd-session-cache' '$ARGV'"

echo
echo "launcher: the Swift fine-tune's forged pack"
make_install "$SWIFT"
assert_eq "the pack is found in the models folder, under forged/" \
  "$FAKE_HOME/models/forged/Swift-Qwen4-35B-A3B-MTPLX-Optimized-Quality@b4be5d497ee6-forge3.0.1" "$PACK"
assert_fails "the manifest holds no absolute path" grep -qE '=/' "$FAKE_HOME/.local/share/x/install.env"
assert_ok "the manifest names the pinned version" grep -qxF 'MTPLX_VERSION=3.0.1' "$FAKE_HOME/.local/share/x/install.env"
launch REASONING_EFFORT=low
assert_eq "the install root's own MTPLX is run, not PATH's" "pinned" "$(head -1 "$ARGV")"
assert_ok "the pack is served in place"                       has_pair --model "$PACK"
assert_ok "under the combination's model id"                  has_pair --model-id mtplx-swift-qwen4-35b-a3b-optimized-quality
assert_ok "effort xhigh, whatever the harness passed"         has_pair --reasoning-effort xhigh
assert_ok "session cache off"                                 has_pair --ssd-session-cache off
assert_ok "with the 131072 window"                            has_pair --context-window 131072
assert_ok "offline: nothing is fetched while it runs"         has_arg --offline
assert_fails "the models folder is not named as MTPLX's cache" has_arg --cache-dir
assert_fails "the default profile is lossless: no S-Mode"     grep -q -- '--s-mode' "$ARGV"
assert_ok "the makers' sampler"                               has_pair --default-top-k 20
mv "$PACK" "$WORK/moved-swift"
assert_fails "a missing pack is refused before launch" launch
assert_fails "...and mtplx was never run" test -f "$ARGV"

finish
