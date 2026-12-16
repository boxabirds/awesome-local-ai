#!/usr/bin/env bash
# aldrise backend: the pins in its combination, the rule that an install does
# not compile and accepts only the pinned commit's server, weights found in a
# local models folder before anything is downloaded, the file that gives the
# server a default reasoning effort, and the exact docker / engine / server
# argv the launcher builds for its two containers -- all without Docker, a GPU
# or a download. `docker` is a stub on PATH that records what it was asked to
# do, so these assert the command lines themselves.
set -uo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$DIR/.." && pwd)"
LOG_FILE="$(mktemp)"; export LOG_FILE
. "$DIR/lib.sh"
. "$REPO_ROOT/lib/common.sh"
INSTALL_ROOT="$(mktemp -d)"
. "$REPO_ROOT/lib/model.sh"

COMBO="qwen/4/35b-a3b/ubuntu/dgx-spark/aldrise-pi"
CFG="$REPO_ROOT/combinations/$COMBO/config.sh"
TSV="$REPO_ROOT/combinations/$COMBO/profiles.tsv"
HELP="$REPO_ROOT/combinations/$COMBO/help.txt"
LAUNCHER="$REPO_ROOT/lib/runtime/server-aldrise.sh"
SHIM="$REPO_ROOT/lib/runtime/aldrise/serve_with_default_effort.py"
. "$CFG"
. "$REPO_ROOT/lib/aldrise.sh"

WORK="$(mktemp -d)"
# A Unix socket's path is short (about 100 characters), so the stand-in for /dev/shm is too.
SHM="$(mktemp -d /tmp/ald.XXXXXX)"
trap 'rm -rf "$WORK" "$SHM" "$INSTALL_ROOT" "$LOG_FILE"' EXIT
sha256_of() { shasum -a 256 "$1" | cut -d' ' -f1; }
cfg() { bash -c ". '$CFG'; $1"; }

echo "the combination's pins"
assert_ok "the engine is pinned to a full commit" bash -c "[[ '$ALDRISE_COMMIT' =~ ^[0-9a-f]{40}\$ ]]"
assert_ok "the weights are pinned to a full commit" bash -c "[[ '$ALDRISE_MODEL_REVISION' =~ ^[0-9a-f]{40}\$ ]]"
assert_ok "the server file's hash is a sha256" bash -c "[[ '$ALDRISE_SERVER_SHA256' =~ ^[0-9a-f]{64}\$ ]]"
assert_ok "every pinned file is listed as path|bytes|sha256" bash -c "
  . '$CFG'; n=0
  while IFS= read -r l; do [[ -z \"\$l\" ]] && continue; n=\$((n+1))
    [[ \"\$l\" =~ ^[^|[:space:]]+\\|[0-9]+\\|[0-9a-f]{64}\$ ]] || exit 1; done <<< \"\$ALDRISE_MODEL_FILES\"
  (( n >= 9 ))"
for f in base_dense_bf16/encoding_qwen4.py base_dense_bf16/tokenization_qwen4.py base_dense_bf16/tokenizer-compat/chat_template.jinja; do
  assert_ok "a tokenizer file that decides how a request is read is pinned: $f" bash -c ". '$CFG'; grep -q '^$f|' <<< \"\$ALDRISE_MODEL_FILES\""
done
assert_ok "every file the engine's command line names is a pinned file or its folder" bash -c "
  . '$CFG'
  for w in \$ALDRISE_ENGINE_ARGS; do
    [[ \"\$w\" == /weights/* ]] || continue
    grep -q \"^\${w#/weights/}[|/]\" <<< \"\$ALDRISE_MODEL_FILES\" || { echo \"\$w\"; exit 1; }
  done"
assert_eq "the image's name carries the release and the commit" "aldrise-qwen4:5.9.2-42ec68e" "$(aldrise_image_tag)"
assert_ok "names no published image (its makers publish none)" grep -qxF 'ALDRISE_IMAGE_REF=""' "$CFG"
assert_ok "every required variable is set" bash -c "
  . '$CFG'; for v in $BACKEND_REQUIRED_VARS; do [[ -n \"\${!v:-}\" ]] || exit 1; done"

echo
echo "the combination says what differs from the unmodified model"
assert_ok "the engine's command line carries the makers' expert cap" bash -c "[[ ' $ALDRISE_ENGINE_ARGS ' == *' --moe-sam-ecap 32 '* ]]"
for owned in --cache-dir --max-ctx --max-batch --prefill-chunk --snap-dir --ipc-sock --disagg-nvfp4-prefill; do
  assert_fails "the combination does not set $owned (the launcher or a profile owns it)" bash -c "[[ ' $ALDRISE_ENGINE_ARGS ' == *' $owned '* ]]"
done
for word in 'NOT THE UNMODIFIED MODEL' 'EXPERT CAP' 'moe-sam-ecap 32' '3.25' '12,288' 'temperature 0.6'; do
  assert_ok "config.sh says: $word" grep -qF -- "$word" "$CFG"
  assert_ok "help.txt says: $word" grep -qF -- "$word" "$HELP"
done
assert_ok "opts out of automatic selection" grep -qE '^AUTO_SELECT=0$' "$CFG"
assert_eq "the default effort is low" "low" "$(cfg 'echo $REASONING_EFFORT_DEFAULT')"
assert_fails "the levels offered do not include one the tokenizer lacks" bash -c "[[ ' $(cfg 'echo $REASONING_EFFORTS') ' == *' medium '* ]]"
assert_ok "the client's limit is the default profile's window" grep -qE '^CONTEXT_LIMIT=131072( |$)' "$CFG"
assert_ok "profiles.tsv declares the aldrise schema on line 1" bash -c "head -1 '$TSV' | grep -qx '# $PROFILE_SCHEMA'"
assert_ok "every profile row has 7 columns" bash -c "awk -F'|' '!/^[[:space:]]*(#|\$)/ && NF!=7 {bad=1} END{exit bad}' '$TSV'"
assert_ok "every row says where its memory figure came from" bash -c \
  "awk -F'|' '!/^[[:space:]]*(#|\$)/ && \$6 !~ /^(MEASURED-[0-9]{4}-[0-9]{2}-[0-9]{2}|MAKERS)\$/ {bad=1} END{exit bad}' '$TSV'"
assert_eq "the default profile is 131072, one stream, the makers' chunk" "131072|1|4096" \
  "$(awk -F'|' '$1 == "coding" {print $2 "|" $3 "|" $4}' "$TSV")"
assert_ok "the device floor covers the default profile's need" bash -c \
  "(( $(cfg 'echo $MIN_DEVICE_MEM_MIB') >= $(awk -F'|' '$1 == "coding" {print $5}' "$TSV") ))"
ROOT_INSTALLER="$REPO_ROOT/install-$(printf '%s' "$COMBO" | tr '/' '-').sh"
assert_ok "its root installer exists and is executable" test -x "$ROOT_INSTALLER"
assert_ok "its root installer points at it" grep -qxF "COMBINATION=\"$COMBO\"" "$ROOT_INSTALLER"
# Loopback and "every address" are the only addresses these files may hold.
assert_eq "no machine address, tailnet name or account is in the new files" "" \
  "$(grep -rhoE '([0-9]{1,3}\.){3}[0-9]{1,3}|[a-z0-9-]+\.ts\.net|/home/[a-z][a-z0-9]*' \
       "$REPO_ROOT/combinations/$COMBO" "$REPO_ROOT/lib/aldrise.sh" "$LAUNCHER" "$SHIM" "$ROOT_INSTALLER" \
     | grep -vxE '127\.0\.0\.1|0\.0\.0\.0' | sort -u | tr '\n' ' ')"

echo
echo "the default reasoning effort (serve_with_default_effort.py)"
py() { python3 -c "import sys; sys.path.insert(0, '$(dirname "$SHIM")'); import serve_with_default_effort as s
$1"; }
assert_eq "a request that names no thinking setting gets the level, for the engine and for the chat template" \
  '{"messages": [], "reasoning_effort": "low", "chat_template_kwargs": {"reasoning_effort": "low"}}' \
  "$(py 'print(s.with_default_effort(b"{\"messages\": []}", "low").decode())')"
for named in '{"reasoning_effort": "high"}' '{"enable_thinking": false}' '{"thinking": {"type": "disabled"}}' \
             '{"chat_template_kwargs": {"enable_thinking": true}}' '{"chat_template_kwargs": {"reasoning_effort": "xhigh"}}' \
             '{"reasoning_effort": null}'; do
  assert_eq "a request that names one is passed through byte for byte: $named" "$named" \
    "$(BODY="$named" py 'import os; b = os.environ["BODY"].encode(); r = s.with_default_effort(b, "low"); assert r is b; print(r.decode())')"
done
assert_eq "template arguments that are not about thinking do not count as naming one, and are kept" \
  '{"chat_template_kwargs": {"preserve_thinking": true, "reasoning_effort": "low"}, "reasoning_effort": "low"}' \
  "$(py 'print(s.with_default_effort(b"{\"chat_template_kwargs\": {\"preserve_thinking\": true}}", "low").decode())')"
assert_eq "a body that is not a JSON object is left alone" "not json|[1]" \
  "$(py 'print(s.with_default_effort(b"not json", "low").decode() + "|" + s.with_default_effort(b"[1]", "low").decode())')"
assert_eq "the levels are the tokenizer's" "low high xhigh off" "$(py 'print(" ".join(s.EFFORTS))')"
ASGI='
import asyncio, json
seen = {}
async def app(scope, receive, send):
    body = b""
    while True:
        m = await receive(); body += m.get("body", b"")
        if not m.get("more_body"): break
    seen["body"] = body; seen["length"] = dict(scope["headers"]).get(b"content-length")
def call(path, parts, method="POST"):
    msgs = [{"type": "http.request", "body": p, "more_body": i < len(parts) - 1} for i, p in enumerate(parts)]
    async def receive(): return msgs.pop(0)
    async def send(m): pass
    scope = {"type": "http", "method": method, "path": path, "headers": [(b"content-length", str(sum(map(len, parts))).encode())]}
    asyncio.run(s.DefaultEffort(app, "low")(scope, receive, send)); return seen
'
assert_eq "through the server wrapper: a chat request sent in pieces arrives whole, with the level and the right length" \
  "low True" "$(py "$ASGI
r = call('/v1/chat/completions', [b'{\"messages\"', b': []}'])
b = json.loads(r['body'])
print(b['chat_template_kwargs']['reasoning_effort'], b['reasoning_effort'] == 'low' and int(r['length']) == len(r['body']))")"
assert_eq "...a request on another path is not touched" '{"prompt": "x"}' \
  "$(py "$ASGI
print(call('/tokenize', [b'{\"prompt\": \"x\"}'])['body'].decode())")"
assert_eq "...nor is the Anthropic endpoint, whose client always says" '{"messages": []}' \
  "$(py "$ASGI
print(call('/v1/messages', [b'{\"messages\": []}'])['body'].decode())")"
assert_fails "it refuses a level the tokenizer lacks" python3 "$SHIM" --default-reasoning-effort medium /dev/null
assert_fails "it refuses to start without a level" python3 "$SHIM" /dev/null
mkdir -p "$WORK/fakeuv"
cat > "$WORK/fakeuv/uvicorn.py" <<'PY'
def run(app, **kw): print("RUN", type(app).__name__, app.effort, sorted(kw))
PY
printf 'import sys, uvicorn\nprint("ARGV", sys.argv[1:])\nuvicorn.run(object(), host="h", port=1)\n' > "$WORK/fakeuv/server.py"
mkdir -p "$WORK/fakeuv2"
cat > "$WORK/fakeuv2/uvicorn.py" <<'PY'
def run(app, **kw): print("RUN", type(app).__name__, getattr(app, "effort", "-"), type(app.app).__name__, sorted(kw))
PY
cp "$WORK/fakeuv/server.py" "$WORK/fakeuv2/server.py"
assert_eq "it runs the server's own file with the server's own arguments, wrapped" \
  "ARGV ['--port', '1']|[default-effort] chat requests that name no thinking setting get reasoning_effort=low|RUN DefaultEffort low ['host', 'port']" \
  "$(PYTHONPATH="$WORK/fakeuv" python3 "$SHIM" --default-reasoning-effort low "$WORK/fakeuv/server.py" --port 1 | tr '\n' '|' | sed 's/|$//')"

echo
echo "thinking that was cut loses its unfinished sentence (serve_with_default_effort.py, --trim-cut-thinking)"
TRIM_CASES="$DIR/aldrise-trim-thinking-cases.py"
TRIM_FIXTURE="$DIR/data/aldrise-recorded-thinking.json"
while IFS=$'\t' read -r check_id description; do
  assert_ok "$description" python3 "$TRIM_CASES" "$SHIM" "$TRIM_FIXTURE" "$check_id"
done < <(python3 "$TRIM_CASES" --list "$TRIM_FIXTURE")
assert_eq "the closing note is one fixed sentence in brackets" "(Thinking was stopped here; answering with what I have.)" \
  "$(py 'print(s.CUT_THINKING_NOTE)')"
assert_eq "it runs the server wrapped for both when both are asked for, the effort outermost" \
  "ARGV ['--port', '1']|[default-effort] chat requests that name no thinking setting get reasoning_effort=low|[trim-cut-thinking] on: thinking that ends in an unfinished sentence is cut back to its last complete one|RUN DefaultEffort low TrimCutThinking ['host', 'port']" \
  "$(PYTHONPATH="$WORK/fakeuv2" python3 "$SHIM" --default-reasoning-effort low --trim-cut-thinking on "$WORK/fakeuv2/server.py" --port 1 | tr '\n' '|' | sed 's/|$//')"
assert_eq "...'off' wraps for the effort alone" "RUN DefaultEffort low object ['host', 'port']" \
  "$(PYTHONPATH="$WORK/fakeuv2" python3 "$SHIM" --default-reasoning-effort low --trim-cut-thinking off "$WORK/fakeuv2/server.py" --port 1 | tail -1)"
assert_eq "...and the trim alone, with no level, leaves requests as they are" "RUN TrimCutThinking - object ['host', 'port']" \
  "$(PYTHONPATH="$WORK/fakeuv2" python3 "$SHIM" --trim-cut-thinking on "$WORK/fakeuv2/server.py" --port 1 | tail -1)"
assert_fails "it refuses a value that is not on or off" python3 "$SHIM" --trim-cut-thinking maybe /dev/null
assert_eq "--cut-thinking-note off: the trim still wraps the server, and says no note is added" \
  "[trim-cut-thinking] on: thinking that ends in an unfinished sentence is cut back to its last complete one; no closing note is added|RUN TrimCutThinking - object ['host', 'port']" \
  "$(PYTHONPATH="$WORK/fakeuv2" python3 "$SHIM" --trim-cut-thinking on --cut-thinking-note off "$WORK/fakeuv2/server.py" --port 1 | tail -2 | tr '\n' '|' | sed 's/|$//')"
assert_eq "...in either order, and the wrapper it runs has the note off" "False" \
  "$(py 'print(s.parse_args(["x", "--cut-thinking-note", "off", "--trim-cut-thinking", "on", "server.py"])[2])')"
assert_eq "the note is on unless turned off" "True True" \
  "$(py 'print(s.parse_args(["x", "--trim-cut-thinking", "on", "server.py"])[2], s.parse_args(["x", "--trim-cut-thinking", "on", "--cut-thinking-note", "on", "server.py"])[2])')"
assert_fails "it refuses a note value that is not on or off" python3 "$SHIM" --trim-cut-thinking on --cut-thinking-note maybe /dev/null
assert_fails "the note setting alone, with no level and no trim, is nothing to do" python3 "$SHIM" --cut-thinking-note off /dev/null
assert_fails "it refuses to start with nothing to do" python3 "$SHIM" --trim-cut-thinking off /dev/null

echo
echo "ensure_backend: an install does not compile, and takes only the pinned commit's server"
mkdir -p "$WORK/bin"
cat > "$WORK/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "CALL $*" >> "$DOCKER_LOG"
case "$1" in
  info)  case "$*" in *Runtimes*) echo '{"nvidia":{}}' ;; *) echo 29.0.0 ;; esac ;;
  image) [[ "${IMAGE_PRESENT:-0}" == "1" || -e "$DOCKER_LOG.made" ]] || exit 1 ;;
  build) : > "$DOCKER_LOG.made" ;;
  pull)  : > "$DOCKER_LOG.made" ;;
  run)   case "$*" in *sha256sum*) echo "${SERVER_SHA:-none}  /app/server/server_ipc.py" ;; *) echo "GPU 0: stub" ;; esac ;;
esac
STUB
printf '#!/usr/bin/env bash\necho "| NVIDIA-SMI 580.00   Driver Version: 580.00   CUDA Version: %s |"\n' '${SMI_CUDA:-13.0}' > "$WORK/bin/nvidia-smi"
chmod +x "$WORK/bin/docker" "$WORK/bin/nvidia-smi"
ensure() { # env... -- ensure_backend in a clean shell with the stubs first on PATH; prints the image it settled on
  : > "$WORK/docker.log"; rm -f "$WORK/docker.log.made"; rm -rf "$WORK/root"; mkdir -p "$WORK/root"
  env -u ALDRISE_IMAGE -u ALDRISE_IMAGE_REF -u ALDRISE_BUILD_IMAGE PATH="$WORK/bin:$PATH" DOCKER_LOG="$WORK/docker.log" \
      SERVER_SHA="$ALDRISE_SERVER_SHA256" "$@" bash -c "
    set -euo pipefail
    . '$REPO_ROOT/lib/common.sh'; . '$CFG'; ALDRISE_IMAGE_REF=\"\${REF:-}\"; . '$REPO_ROOT/lib/aldrise.sh'
    INSTALL_ROOT='$WORK/root'
    ensure_backend >'$WORK/ensure.out' 2>&1
    echo \"\$ALDRISE_IMAGE\"" 2>/dev/null
}
built()  { grep -q '^CALL build' "$WORK/docker.log"; }
pulled() { grep -q '^CALL pull' "$WORK/docker.log"; }
TAG="$(aldrise_image_tag)"
DIGEST_REF="registry.example/aldrise@sha256:$(printf 'a%.0s' $(seq 1 64))"

assert_eq "an image already present under the expected name is used" "$TAG" "$(ensure IMAGE_PRESENT=1)"
assert_fails "...nothing is built" built
assert_fails "...nothing is pulled" pulled
assert_ok "...its server file is hashed inside the image" \
  grep -qxF "CALL run --rm --entrypoint sha256sum $TAG /app/server/server_ipc.py" "$WORK/docker.log"
assert_ok "...the GPU is checked from inside it" grep -qxF "CALL run --rm --gpus all --entrypoint nvidia-smi $TAG -L" "$WORK/docker.log"
assert_ok "...and the default-effort file is copied into the install root, unchanged" \
  cmp -s "$SHIM" "$WORK/root/aldrise/serve_with_default_effort.py"
assert_fails "an image whose server is another commit's is refused" ensure IMAGE_PRESENT=1 SERVER_SHA="$(printf '0%.0s' $(seq 1 64))"
assert_ok "...and the refusal names the pinned hash" grep -qF "$ALDRISE_SERVER_SHA256" "$WORK/ensure.out"

assert_fails "no image on the machine: the install stops" ensure IMAGE_PRESENT=0
assert_fails "...WITHOUT building" built
assert_fails "...and without pulling (no published image is named)" pulled
assert_ok "...naming the image it wanted" grep -qF "$TAG" "$WORK/ensure.out"
assert_ok "...the opt-in that builds it" grep -qF "ALDRISE_BUILD_IMAGE=1" "$WORK/ensure.out"
assert_ok "...and a registry of one's own, by placeholder" grep -qF '<your-registry>/aldrise@sha256:<digest>' "$WORK/ensure.out"

assert_eq "a published image named by digest is pulled, and is what the launcher will run" \
  "$DIGEST_REF" "$(ensure IMAGE_PRESENT=0 REF="$DIGEST_REF")"
assert_ok "...with docker pull <that reference>" grep -qxF "CALL pull $DIGEST_REF" "$WORK/docker.log"
assert_fails "...and nothing is built" built
assert_fails "a published image named by tag, not digest, is refused" ensure IMAGE_PRESENT=0 REF="registry.example/aldrise:latest"
assert_fails "...and not pulled" pulled
assert_eq "ALDRISE_IMAGE names an image already on the machine under another name" \
  "$DIGEST_REF" "$(ensure IMAGE_PRESENT=1 ALDRISE_IMAGE="$DIGEST_REF")"
assert_fails "a driver older than the image's CUDA is refused" ensure IMAGE_PRESENT=1 SMI_CUDA=12.8
assert_fails "...before the image is looked at" grep -q '^CALL image' "$WORK/docker.log"

echo
echo "weights: found locally first, downloaded only when absent"
mk_weights() { # dir -- three files, 4 bytes each
  mkdir -p "$1/sub"; printf 'one\n' > "$1/a.bin"; printf 'two\n' > "$1/sub/b.bin"; printf 'tok\n' > "$1/sub/encoding.py"
}
mk_weights "$WORK/ref"
RECORDS="
a.bin|4|$(sha256_of "$WORK/ref/a.bin")
sub/b.bin|4|$(sha256_of "$WORK/ref/sub/b.bin")
sub/encoding.py|4|$(sha256_of "$WORK/ref/sub/encoding.py")
"
REV="aaaa1111bbbbccccdddd2222eeeeffff00009999"
REL="example/repo@aaaa1111bbbb"
# `hf` is a stub that records the call; with HF_COPY_FROM it also "downloads" the whole repository by copying.
cat > "$WORK/bin/hf" <<'STUB'
#!/usr/bin/env bash
echo "CALL $*" >> "$HF_LOG"
[[ "$1" == "download" && -n "${HF_COPY_FROM:-}" ]] || exit 0
while (( $# )); do case "$1" in --local-dir) d="$2"; shift ;; esac; shift; done
mkdir -p "$d" && cp -R "$HF_COPY_FROM/." "$d/"
STUB
chmod +x "$WORK/bin/hf"
fetch() { # env... -- backend_fetch_model in a clean shell; prints "<artifact dir>|<MODEL_SUBDIR>|<rel>|<files>"
  env PATH="$WORK/bin:$PATH" HF_LOG="$WORK/hf.log" HOME="$WORK/home" "$@" bash -c "
    set -euo pipefail
    . '$REPO_ROOT/lib/common.sh'; . '$REPO_ROOT/lib/model.sh'; . '$CFG'; . '$REPO_ROOT/lib/aldrise.sh'
    MODEL_DISPLAY_NAME=x ALDRISE_MODEL_REPO=example/repo ALDRISE_MODEL_REVISION=$REV ALDRISE_MODEL_FILES=\"\${RECS:-$RECORDS}\"
    backend_fetch_model
    echo \"\$MODEL_ARTIFACT|\$MODEL_SUBDIR|\$ALDRISE_WEIGHTS_REL|\$ALDRISE_WEIGHT_FILES\"" 2>/dev/null | tail -1
}
CACHE_REL=".cache/awesome-local-ai/aldrise-models"
mkdir -p "$WORK/home"

: > "$WORK/hf.log"; mk_weights "$WORK/home/models/$REL"
assert_eq "files in \$HOME/models/<org>/<repo>@<short rev>/ at the listed sizes are used where they are" \
  "$WORK/home/models/$REL|models/example|$REL|a.bin sub/b.bin sub/encoding.py" "$(fetch)"
assert_fails "...and nothing is downloaded" grep -q '^CALL download' "$WORK/hf.log"
assert_fails "...and nothing is written beside them" test -e "$WORK/home/models/$REL/.awesome-local-ai-verified"

: > "$WORK/hf.log"; mk_weights "$WORK/elsewhere/$REL"; rm -rf "$WORK/home/models"
out="$(fetch ALDRISE_MODELS_DIR="$WORK/elsewhere")"
assert_eq "ALDRISE_MODELS_DIR names another models folder" "$WORK/elsewhere/$REL" "${out%%|*}"
assert_fails "...and nothing is downloaded" grep -q '^CALL download' "$WORK/hf.log"

: > "$WORK/hf.log"; printf 'x' >> "$WORK/elsewhere/$REL/sub/b.bin"
out="$(fetch ALDRISE_MODELS_DIR="$WORK/elsewhere" HF_COPY_FROM="$WORK/ref")"
assert_eq "a local file of the wrong size is not used: the cache is filled instead" \
  "$WORK/home/$CACHE_REL/$REL|$CACHE_REL/example|$REL|a.bin sub/b.bin sub/encoding.py" "$out"
assert_eq "...by asking the Hub for the whole repository at the pinned revision, as the makers' setup does" \
  "CALL download example/repo --revision $REV --local-dir $WORK/home/$CACHE_REL/$REL" "$(grep '^CALL download' "$WORK/hf.log")"
MODEL_REVISION="$REV"
assert_eq "downloaded and hash-verified files leave a marker: valid at this revision" "valid" \
  "$(hf_pinned_state "$WORK/home/$CACHE_REL/$REL")"
: > "$WORK/hf.log"; fetch >/dev/null
assert_fails "a second install downloads nothing" grep -q '^CALL download' "$WORK/hf.log"
rm -rf "$WORK/home/$CACHE_REL"
BAD="${RECORDS//$(sha256_of "$WORK/ref/sub/encoding.py")/$(printf '0%.0s' $(seq 1 64))}"
assert_fails "a download whose tokenizer file does not match its pinned hash is refused" fetch RECS="$BAD" HF_COPY_FROM="$WORK/ref"
assert_eq "...and leaves no verified marker" "absent" "$(hf_pinned_state "$WORK/home/$CACHE_REL/$REL")"
rm -rf "$WORK/home/$CACHE_REL"
assert_fails "a download that leaves a file missing is refused" fetch

# ---- the launcher, end to end against a docker stub -----------------------
# A fake install (manifest via the real backend_manifest_extra, so the %q
# round-trip is exercised) and lib/runtime/server-aldrise.sh. The stub's engine
# opens a real Unix socket where it was told to, as the engine does when the
# model is loaded; its HTTP server records its argv and, unless DOCKER_IDLE=1,
# ends at once -- which the launcher must answer by stopping both.
FAKE_HOME="$WORK/fhome"
mkdir -p "$FAKE_HOME/.local/share/x" "$FAKE_HOME/bin"
WEIGHTS="$(
  set -e
  ALDRISE_WEIGHTS_REL="${ALDRISE_MODEL_REPO}@${ALDRISE_MODEL_REVISION:0:$ALDRISE_SHORT_REV_LEN}"
  ALDRISE_WEIGHT_FILES="$(_aldrise_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
  base="$FAKE_HOME/$ALDRISE_MODELS_DIR_REL"
  for f in $ALDRISE_WEIGHT_FILES; do mkdir -p "$(dirname "$base/$ALDRISE_WEIGHTS_REL/$f")"; echo x > "$base/$ALDRISE_WEIGHTS_REL/$f"; done
  {
    printf 'INSTALL_ID=%q\nDISPLAY_NAME=%q\nBACKEND=aldrise\nACCEL=cuda\n' "$INSTALL_ID" "$DISPLAY_NAME"
    printf 'MODEL_ALIAS_DEFAULT=%q\nDEFAULT_PROFILE=%q\nDEFAULT_PORT=8080\n' "$MODEL_ALIAS_DEFAULT" "$DEFAULT_PROFILE"
    printf 'REASONING_EFFORT_DEFAULT=%q\nREASONING_EFFORTS=%q\nSERVER_CMD=test-server\n' "$REASONING_EFFORT_DEFAULT" "$REASONING_EFFORTS"
    backend_manifest_extra
  } > "$FAKE_HOME/.local/share/x/install.env"
  cp "$TSV" "$HELP" "$FAKE_HOME/.local/share/x/"
  mkdir -p "$FAKE_HOME/.local/share/x/aldrise"; cp "$SHIM" "$FAKE_HOME/.local/share/x/aldrise/"
  printf '%s' "$base/$ALDRISE_WEIGHTS_REL"
)"
ENV_FILE="$FAKE_HOME/.local/share/x/install.env"
cat > "$FAKE_HOME/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "CALL $*" >> "$DOCKER_LOG"
arg_after() { local want="$1"; shift; while (( $# )); do [[ "$1" == "$want" ]] && { echo "$2"; return; }; shift; done; }
case "$1" in
  inspect) exit 1 ;;
  stop) sleep "${STOP_HANGS_S:-0}"; kill "$(cat "$DOCKER_LOG.pid.${!#}" 2>/dev/null)" 2>/dev/null; exit 0 ;;
  rm)   shift; for name in "$@"; do kill "$(cat "$DOCKER_LOG.pid.$name" 2>/dev/null)" 2>/dev/null; done; exit 0 ;;
  run)
    shift; name="$(arg_after --name "$@")"
    if [[ "$name" == *-http ]]; then
      printf '%s\n' "$@" > "$DOCKER_ARGV.http"
      [[ "${DOCKER_IDLE:-0}" == "1" ]] || exit 0
      echo $$ > "$DOCKER_LOG.pid.$name"; exec sleep 30
    fi
    printf '%s\n' "$@" > "$DOCKER_ARGV"
    # What the engine would find when it starts: the snapshot folder it was given, and its /dev/shm folder.
    for v in "$@"; do [[ "$v" == *:/asnap ]] && ls -A "${v%:/asnap}" > "$DOCKER_ARGV.snap-at-start" 2>&1; done
    sock="$(arg_after --ipc-sock "$@")"
    ls -A "$(dirname "$sock")/cache" > "$DOCKER_ARGV.cache-at-start" 2>&1
    [[ "${ENGINE_FAILS:-0}" == "1" ]] && exit 7
    echo $$ > "$DOCKER_LOG.pid.$name"
    [[ "${ENGINE_NO_SOCKET:-0}" == "1" ]] && exec sleep 30
    exec python3 -c 'import socket, sys, time; s = socket.socket(socket.AF_UNIX); s.bind(sys.argv[1]); time.sleep(30)' "$sock" ;;
esac
STUB
# `ps` and `lscpu` are stubbed so the guard against a second model server and the core pinning see only what a test asks.
printf '#!/usr/bin/env bash\nprintf "%%s\\n" "${PS_OUT:-}"\n' > "$FAKE_HOME/bin/ps"
printf '#!/usr/bin/env bash\necho "Model name: ${CPU_MODEL:-Cortex-X925}"\n' > "$FAKE_HOME/bin/lscpu"
chmod +x "$FAKE_HOME/bin/docker" "$FAKE_HOME/bin/ps" "$FAKE_HOME/bin/lscpu"

ARGV="$WORK/argv"
NAME="qwen4-35b-a3b-aldrise-39999"
SNAP="$FAKE_HOME/.local/share/x/state/asnap-39999"
launch() { # env... -- runs the launcher under the fake home; the two argvs land in $ARGV and $ARGV.http
  : > "$WORK/docker.log"; rm -f "$ARGV" "$ARGV".*
  env -i PATH="$FAKE_HOME/bin:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL=.local/share/x \
      DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" ALDRISE_SHM_BASE="$SHM" PORT=39999 "$@" \
      bash "$LAUNCHER" >"$WORK/launch.out" 2>&1
}
has_arg()  { grep -qxF -- "$1" "${2:-$ARGV}"; }
has_pair() { awk -v a="$1" -v b="$2" 'p==a && $0==b {f=1} {p=$0} END{exit !f}' "${3:-$ARGV}"; }
ran() { grep -q '^CALL run' "$WORK/docker.log"; }
H="$ARGV.http"

echo
echo "launcher: the engine container"
assert_ok "the manifest names the image by release and commit" grep -qxF "ALDRISE_IMAGE=$TAG" "$ENV_FILE"
assert_ok "the manifest records the default-effort file's hash" grep -qxF "ALDRISE_SHIM_SHA256=$(sha256_of "$SHIM")" "$ENV_FILE"
assert_ok "the manifest records that the trim of cut thinking is off for this combination" grep -qxF "ALDRISE_TRIM_CUT_THINKING_DEFAULT=0" "$ENV_FILE"
assert_ok "the manifest records that the closing note is on for this combination" grep -qxF "ALDRISE_CUT_THINKING_NOTE_DEFAULT=1" "$ENV_FILE"
assert_ok "the help names the note's setting and its default" bash -c "grep -q 'ALDRISE_CUT_THINKING_NOTE=0 ' '$HELP' && grep -q 'ALDRISE_CUT_THINKING_NOTE=0|1 (default 1; only with the trim)' '$HELP'"
assert_ok "the help names the setting, its default and the closing note" bash -c "grep -q 'ALDRISE_TRIM_CUT_THINKING=1' '$HELP' && grep -q 'ALDRISE_TRIM_CUT_THINKING=0|1 (default 0)' '$HELP' && grep -qF 'Thinking was stopped here' '$HELP'"
assert_fails "the manifest holds no absolute path to a home" grep -qE '=/Users|=/home|=\$?.?/var' "$ENV_FILE"
mkdir -p "$SNAP" "$SHM/$NAME/cache"; echo old > "$SNAP/q4snap_0001024_00.asnap"; echo old > "$SHM/$NAME/cache/stale.bin"
launch
assert_ok "it is named <install id>-<port>: the name a run's record looks for" has_pair --name "$NAME"
assert_ok "it runs the engine binary from the manifest's image" bash -c "
  awk '\$0==\"--entrypoint\" {getline e; getline i; if (e==\"/app/bin/q4_engine\" && i==\"$TAG\") ok=1} END {exit !ok}' '$ARGV'"
assert_ok "coding: --max-ctx 131072"                      has_pair --max-ctx 131072
assert_ok "coding: --max-batch 1"                         has_pair --max-batch 1
assert_ok "coding: --prefill-chunk 4096"                  has_pair --prefill-chunk 4096
assert_ok "the makers' expert cap is on the command line a record reads" has_pair --moe-sam-ecap 32
assert_eq "every word of the combination's engine arguments is passed, in order" "$ALDRISE_ENGINE_ARGS" \
  "$(awk -v first="--model" '$0==first {on=1} on' "$ARGV" | head -"$(wc -w <<< "$ALDRISE_ENGINE_ARGS" | tr -d ' ')" | tr '\n' ' ' | sed 's/ $//')"
assert_fails "one stream: none of the makers' 16-stream arguments" has_arg --gdn-state-int8
assert_fails "compact mode: no second weight set is asked for" has_arg --disagg-nvfp4-prefill
assert_ok "the weights are found in the machine's models folder and mounted read-only" has_pair -v "$WEIGHTS:/weights:ro"
assert_ok "the host's shared memory is shared, as the makers do" bash -c "grep -qxF -- '--ipc=host' '$ARGV' && grep -qxF -- '$SHM:$SHM' '$ARGV'"
assert_ok "the host's network is shared"                  has_arg --network=host
assert_ok "locked memory is unlimited"                    has_pair --ulimit memlock=-1
assert_ok "all GPUs by default, as the makers do"         has_pair --gpus all
assert_ok "it runs as the invoking user"                  has_pair -u "$(id -u):$(id -g)"
assert_ok "on a GB10 it is pinned to the performance cores" has_arg --cpuset-cpus=5-9,15-19
assert_ok "its socket is this install's and this port's"  has_pair --ipc-sock "$SHM/$NAME/engine.sock"
assert_ok "its weight-derived cache is beside the socket" has_pair --cache-dir "$SHM/$NAME/cache"

echo
echo "launcher: disk snapshots are off unless asked for, and nothing is read from an earlier start"
assert_eq "the combination's default is off" "0" "$(cfg 'echo $ALDRISE_SNAPSHOTS_DEFAULT')"
assert_ok "...and says why, with the measurement" grep -q '29 files, 16 GB' "$CFG"
assert_fails "default: the engine is started without --snap-dir" has_arg --snap-dir
assert_fails "...and no snapshot folder is mounted" grep -q ':/asnap$' "$ARGV"
assert_fails "...and a snapshot folder an earlier start left is removed all the same" test -e "$SNAP"
assert_eq "the engine's cache under /dev/shm was empty when it started, though an earlier start had left a file" "" "$(cat "$ARGV.cache-at-start")"
assert_ok "the launcher says what it removed" grep -q 'left by an earlier start (removed now): 1 files' "$WORK/launch.out"
assert_fails "after the server ends, the socket and the cache are gone" test -e "$SHM/$NAME"
mkdir -p "$SNAP"; echo old > "$SNAP/q4snap_0001024_00.asnap"
launch ALDRISE_SNAPSHOTS=1
assert_ok "ALDRISE_SNAPSHOTS=1: --snap-dir, as the makers ship it" has_pair --snap-dir /asnap
assert_ok "...in a folder of this install and this port"  has_pair -v "$SNAP:/asnap"
assert_eq "...which was EMPTY when the engine started, though an earlier start had left a snapshot" "" "$(cat "$ARGV.snap-at-start")"
assert_fails "...and is gone after the server ends" test -e "$SNAP"
launch

echo
echo "launcher: the HTTP container"
assert_ok "it is named <install id>-<port>-http"          has_pair --name "$NAME-http" "$H"
assert_ok "it binds loopback"                             has_pair --host 127.0.0.1 "$H"
assert_ok "...on the requested port"                      has_pair --port 39999 "$H"
assert_ok "it talks to the engine's socket"               has_pair --ipc-sock "$SHM/$NAME/engine.sock" "$H"
assert_ok "it reads the tokenizer from the mounted weights" has_pair --tokenizer /weights/base_dense_bf16 "$H"
assert_ok "it lists the combination's model id"           has_pair --served-model-name qwen4-35b-a3b-aldrise "$H"
assert_ok "the makers' --default-rsm standard"            has_pair --default-rsm standard "$H"
assert_ok "its window and streams are the engine's"       bash -c "
  awk 'p==\"--max-ctx\" && \$0==\"131072\" {c=1} p==\"--max-batch\" && \$0==\"1\" {b=1} {p=\$0} END {exit !(c && b)}' '$H'"
assert_ok "it is told not to reach the Hub"               has_pair -e HF_HUB_OFFLINE=1 "$H"
assert_fails "it gets no GPU"                             has_arg --gpus "$H"
assert_ok "the default-effort file is mounted read-only"  has_pair -v "$FAKE_HOME/.local/share/x/aldrise/serve_with_default_effort.py:/opt/awesome-local-ai/serve_with_default_effort.py:ro" "$H"
assert_eq "python3 runs that file with the level, then the server's own file, then the server's arguments" \
  "python3 $TAG /opt/awesome-local-ai/serve_with_default_effort.py --default-reasoning-effort low /app/server/server_ipc.py --ipc-sock" \
  "$(awk '$0=="--entrypoint" {on=1; next} on' "$H" | head -7 | tr '\n' ' ' | sed 's/ $//')"
assert_ok "the launcher says the trim of cut thinking is off" grep -q 'trim_cut_thinking=0' "$WORK/launch.out"
assert_ok "the HTTP server ending stops the engine too"   grep -qxF "CALL rm -f $NAME-http $NAME" "$WORK/docker.log"
assert_ok "...and the launcher says which one ended"      grep -q 'the HTTP container ended' "$WORK/launch.out"

echo
echo "launcher: thinking"
launch REASONING_EFFORT=xhigh
assert_ok "REASONING_EFFORT is the level given to requests that name none" has_pair --default-reasoning-effort xhigh "$H"
launch THINKING=0
assert_ok "THINKING=0 makes that level 'off'"             has_pair --default-reasoning-effort off "$H"
launch
assert_fails "the trim of cut thinking is off unless asked for" has_arg --trim-cut-thinking "$H"
launch ALDRISE_TRIM_CUT_THINKING=1
assert_eq "ALDRISE_TRIM_CUT_THINKING=1 runs that file with the level and the trim" \
  "python3 $TAG /opt/awesome-local-ai/serve_with_default_effort.py --default-reasoning-effort low --trim-cut-thinking on /app/server/server_ipc.py --ipc-sock" \
  "$(awk '$0=="--entrypoint" {on=1; next} on' "$H" | head -9 | tr '\n' ' ' | sed 's/ $//')"
assert_ok "...and the launcher says so"                   grep -q 'trim_cut_thinking=1' "$WORK/launch.out"
assert_fails "...and the note is not turned off unless asked for" has_arg --cut-thinking-note "$H"
assert_ok "...the launcher says the note is on"           grep -q 'cut_thinking_note=1' "$WORK/launch.out"
launch ALDRISE_TRIM_CUT_THINKING=1 ALDRISE_CUT_THINKING_NOTE=0
assert_eq "ALDRISE_CUT_THINKING_NOTE=0 with the trim: the file is run with the note off" \
  "python3 $TAG /opt/awesome-local-ai/serve_with_default_effort.py --default-reasoning-effort low --trim-cut-thinking on --cut-thinking-note off /app/server/server_ipc.py --ipc-sock" \
  "$(awk '$0=="--entrypoint" {on=1; next} on' "$H" | head -11 | tr '\n' ' ' | sed 's/ $//')"
assert_ok "...and the launcher says so"                   grep -q 'trim_cut_thinking=1 cut_thinking_note=0' "$WORK/launch.out"
launch ALDRISE_CUT_THINKING_NOTE=0
assert_fails "ALDRISE_CUT_THINKING_NOTE=0 without the trim passes nothing on" has_arg --cut-thinking-note "$H"
assert_fails "a note value that is not 0 or 1 is refused before launch" launch ALDRISE_TRIM_CUT_THINKING=1 ALDRISE_CUT_THINKING_NOTE=no
assert_fails "...and docker was never run" ran
assert_fails "a value that is not 0 or 1 is refused before launch" launch ALDRISE_TRIM_CUT_THINKING=yes
assert_fails "...and docker was never run" ran
launch REASONING_EFFORT=default ALDRISE_TRIM_CUT_THINKING=1
assert_fails "REASONING_EFFORT=default gives requests no level" has_arg --default-reasoning-effort "$H"
assert_eq "...and with the trim asked for the file still runs, for the trim alone" \
  "python3 $TAG /opt/awesome-local-ai/serve_with_default_effort.py --trim-cut-thinking on /app/server/server_ipc.py --ipc-sock" \
  "$(awk '$0=="--entrypoint" {on=1; next} on' "$H" | head -7 | tr '\n' ' ' | sed 's/ $//')"
launch REASONING_EFFORT=default
assert_fails "REASONING_EFFORT=default serves without the file" has_arg "/opt/awesome-local-ai/serve_with_default_effort.py" "$H"
assert_eq "...the makers' own command: python3 <image> <their server> <its arguments>" \
  "python3 $TAG /app/server/server_ipc.py --ipc-sock" "$(awk '$0=="--entrypoint" {on=1; next} on' "$H" | head -4 | tr '\n' ' ' | sed 's/ $//')"
assert_fails "an effort the tokenizer does not take is refused before launch" launch REASONING_EFFORT=medium
assert_fails "...and docker was never run" ran
echo "# edited" >> "$FAKE_HOME/.local/share/x/aldrise/serve_with_default_effort.py"
assert_fails "a default-effort file that is not the one installed is refused" launch
assert_fails "...and docker was never run" ran
launch REASONING_EFFORT=default
assert_ok "...but not needed when no level and no trim are asked for" ran
cp "$SHIM" "$FAKE_HOME/.local/share/x/aldrise/"

echo
echo "launcher: overrides and refusals"
launch CTX=65536 MAX_BATCH=16 PREFILL_CHUNK=2048 GPU_DEVICE=1 CPUSET_PCORES=none
assert_ok "CTX overrides the profile's window"            has_pair --max-ctx 65536
assert_ok "MAX_BATCH overrides the profile's streams"     has_pair --max-batch 16
assert_ok "...and from 16 up the makers' extra arguments follow" has_pair --vl1-tau 0.08
assert_ok "PREFILL_CHUNK overrides the profile's"         has_pair --prefill-chunk 2048
assert_ok "GPU_DEVICE selects the card"                   has_pair --gpus device=1
assert_fails "CPUSET_PCORES=none pins nothing"            grep -q -- '--cpuset-cpus' "$ARGV"
launch CPU_MODEL="Some x86 CPU"
assert_fails "another processor is not pinned, as in the makers' script" grep -q -- '--cpuset-cpus' "$ARGV"
launch PROFILE=full
assert_ok "full: the makers' 1M-token window"             has_pair --max-ctx 1048576
: > "$WORK/docker.log"; rm -f "$ARGV" "$ARGV".*
env -i PATH="$FAKE_HOME/bin:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL=.local/share/x DOCKER_LOG="$WORK/docker.log" \
    DOCKER_ARGV="$ARGV" ALDRISE_SHM_BASE="$SHM" PORT=39999 bash "$LAUNCHER" --moe-sam-ecap -1 >/dev/null 2>&1
assert_ok "unrecognised arguments go to the engine, last (so they win)" bash -c "tail -2 '$ARGV' | tr '\n' ' ' | grep -qx -- '--moe-sam-ecap -1 '"
for bad in CTX=128k MAX_BATCH=0 PREFILL_CHUNK=big PROFILE=nope ALDRISE_SNAPSHOTS=yes; do
  assert_fails "$bad is refused before launch" launch "$bad"
  assert_fails "...and docker was never run" ran
done
assert_fails "HOST off loopback is refused: the server has no key" launch HOST=0.0.0.0
assert_fails "...and docker was never run" ran
launch HOST=0.0.0.0 ALDRISE_ALLOW_REMOTE=1
assert_ok "ALDRISE_ALLOW_REMOTE=1 says the network is trusted" has_pair --host 0.0.0.0 "$H"
assert_fails "another model server running is a refusal" launch PS_OUT="  77 /usr/bin/llama-server -m x.gguf"
assert_fails "...and docker was never run" ran
assert_fails "this engine's own binary counts as a model server" launch PS_OUT="  78 /app/bin/q4_engine --model /weights/base_dense_bf16"
launch PS_OUT="  78 /app/bin/q4_engine --model /weights/base_dense_bf16" ALLOW_COEXIST=1
assert_ok "ALLOW_COEXIST=1 overrides the refusal" ran
mv "$WEIGHTS" "$WORK/moved-weights"
assert_fails "missing weights are refused before launch" launch
assert_fails "...and docker was never run" ran
launch MODEL="$WORK/moved-weights"
assert_ok "MODEL names the folder outright" has_pair -v "$WORK/moved-weights:/weights:ro"
mv "$WORK/moved-weights" "$WEIGHTS"

echo
echo "launcher: an engine that does not come up"
assert_fails "an engine that exits while loading fails the start" launch ENGINE_FAILS=1
assert_ok "...saying so, with its status" grep -q 'the engine exited while loading (status 7)' "$WORK/launch.out"
assert_fails "...and the HTTP server is never started" test -f "$H"
assert_fails "an engine whose socket never appears fails the start" launch ENGINE_NO_SOCKET=1 ENGINE_START_TIMEOUT=1
assert_ok "...after the time allowed" grep -q 'did not appear within 1s' "$WORK/launch.out"
assert_ok "...and the engine is removed" grep -qxF "CALL rm -f $NAME-http $NAME" "$WORK/docker.log"

echo
echo "launcher: --help, and SIGTERM stops both containers"
assert_ok "--help prints the profile table and the warning" bash -c "
  env -i PATH='$FAKE_HOME/bin:/usr/bin:/bin' HOME='$FAKE_HOME' LOCAL_AI_INSTALL_REL=.local/share/x bash '$LAUNCHER' --help \
    | tr '\n' ' ' | grep -q 'coding .*131072 ctx  batch 1 .*NOT THE UNMODIFIED MODEL'"
# 11 Dec 2026, the first benchmark run: the job runner gives a cancelled job 20 s and then SIGKILLs what is left.
# The launcher asked the HTTP server to stop gracefully first; that server's process outlives its own shutdown,
# so the wait ran its full 20 s, the launcher was killed in it, and the engine was left running with 45 GB of
# the machine's memory and 16 GB of snapshots. So: a graceful stop that would hang (STOP_HANGS_S) must not be
# waited for, and both containers must be gone within seconds.
STOP_WITHIN_S=5
: > "$WORK/docker.log"; rm -f "$ARGV" "$ARGV".*
env -i PATH="$FAKE_HOME/bin:/usr/bin:/bin" HOME="$FAKE_HOME" LOCAL_AI_INSTALL_REL=.local/share/x \
    DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" ALDRISE_SHM_BASE="$SHM" DOCKER_IDLE=1 STOP_HANGS_S=30 PORT=39999 \
    ALDRISE_SNAPSHOTS=1 bash "$LAUNCHER" >/dev/null 2>&1 &
lpid=$!
for _ in $(seq 1 40); do [[ -f "$H" ]] && break; sleep 0.3; done
assert_ok "both containers are up before the signal" test -f "$H" -a -S "$SHM/$NAME/engine.sock"
echo snap > "$SNAP/q4snap_0002048_00.asnap"
kill -TERM "$lpid" 2>/dev/null
for _ in $(seq 1 $(( STOP_WITHIN_S * 3 ))); do kill -0 "$lpid" 2>/dev/null || break; sleep 0.3; done
assert_fails "the launcher has exited within ${STOP_WITHIN_S}s of the signal" kill -0 "$lpid"
assert_ok "both containers were removed outright, in one call, as the makers' --stop does" \
  grep -qxF "CALL rm -f $NAME-http $NAME" "$WORK/docker.log"
assert_fails "no graceful stop was waited for" grep -q '^CALL stop' "$WORK/docker.log"
assert_fails "the snapshots written during that start are gone" test -e "$SNAP"
assert_fails "the socket and cache are gone" test -e "$SHM/$NAME"
kill "$lpid" 2>/dev/null; pkill -f "sleep 30" 2>/dev/null || true

# ---- V8.x (aldrise8-pi): a second weight set, a server on the GPU, a seeded cache --
echo
echo "V8.1 combination (aldrise8-pi)"
CFG8="$REPO_ROOT/combinations/qwen/4/35b-a3b/ubuntu/dgx-spark/aldrise8-pi/config.sh"
assert_ok "V8.1: the engine, both weight sets and the server file are pinned" bash -c "
  . '$CFG8'; [[ \$ALDRISE_COMMIT =~ ^[0-9a-f]{40}\$ && \$ALDRISE_MODEL_REVISION =~ ^[0-9a-f]{40}\$ \
    && \$ALDRISE_BASE_MODEL_REVISION =~ ^[0-9a-f]{40}\$ && \$ALDRISE_SERVER_SHA256 =~ ^[0-9a-f]{64}\$ ]]"
assert_ok "V8.1: every file of both sets is listed as path|bytes|sha256" bash -c "
  . '$CFG8'; for l in \$ALDRISE_MODEL_FILES \$ALDRISE_BASE_MODEL_FILES; do
    [[ \"\$l\" =~ ^[^|[:space:]]+\\|[0-9]+\\|[0-9a-f]{64}\$ ]] || { echo \"\$l\"; exit 1; }; done"
assert_ok "V8.1: every /weights path on the engine's command line is a pinned sidecar or its folder" bash -c "
  . '$CFG8'
  for w in \$(tr ' ,=' '\n\n\n' <<< \"\$ALDRISE_ENGINE_ARGS\"); do
    [[ \"\$w\" == /weights/* ]] || continue
    grep -q \"^\${w#/weights/}[|/]\" <<< \"\$ALDRISE_MODEL_FILES\" || { echo \"\$w\"; exit 1; }
  done"
assert_ok "V8.1: the seeded cache file is a pinned sidecar" bash -c ". '$CFG8'; grep -q \"^\$ALDRISE_CACHE_SEED_FILES|\" <<< \"\$ALDRISE_MODEL_FILES\""
for owned in --cache-dir --max-ctx --max-batch --prefill-chunk --ipc-sock; do
  assert_fails "V8.1: the launcher owns $owned, so the combination does not pass it" bash -c ". '$CFG8'; [[ ' \$ALDRISE_ENGINE_ARGS ' == *' $owned '* ]]"
done
H8="$WORK/fhome8"; mkdir -p "$H8/.local/share/x" "$H8/bin"; cp "$FAKE_HOME"/bin/* "$H8/bin/"
BASE8="$(
  set -e; . "$CFG8"; . "$REPO_ROOT/lib/aldrise.sh"
  ALDRISE_WEIGHTS_REL="${ALDRISE_MODEL_REPO}@${ALDRISE_MODEL_REVISION:0:$ALDRISE_SHORT_REV_LEN}"
  ALDRISE_WEIGHT_FILES="$(_aldrise_records | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
  ALDRISE_BASE_WEIGHTS_REL="${ALDRISE_BASE_MODEL_REPO}@${ALDRISE_BASE_MODEL_REVISION:0:$ALDRISE_SHORT_REV_LEN}"
  ALDRISE_BASE_WEIGHT_FILES="$(_aldrise_records "$ALDRISE_BASE_MODEL_FILES" | cut -d'|' -f1 | tr '\n' ' ' | sed 's/ $//')"
  m="$H8/$ALDRISE_MODELS_DIR_REL"
  for f in $ALDRISE_WEIGHT_FILES; do mkdir -p "$(dirname "$m/$ALDRISE_WEIGHTS_REL/$f")"; echo x > "$m/$ALDRISE_WEIGHTS_REL/$f"; done
  for f in $ALDRISE_BASE_WEIGHT_FILES; do mkdir -p "$(dirname "$m/$ALDRISE_BASE_WEIGHTS_REL/$f")"; echo x > "$m/$ALDRISE_BASE_WEIGHTS_REL/$f"; done
  {
    printf 'INSTALL_ID=%q\nDISPLAY_NAME=%q\nBACKEND=aldrise\nACCEL=cuda\n' "$INSTALL_ID" "$DISPLAY_NAME"
    printf 'MODEL_ALIAS_DEFAULT=%q\nDEFAULT_PROFILE=%q\nDEFAULT_PORT=8080\n' "$MODEL_ALIAS_DEFAULT" "$DEFAULT_PROFILE"
    printf 'REASONING_EFFORT_DEFAULT=%q\nREASONING_EFFORTS=%q\nSERVER_CMD=test-server\n' "$REASONING_EFFORT_DEFAULT" "$REASONING_EFFORTS"
    backend_manifest_extra
  } > "$H8/.local/share/x/install.env"
  cp "$(dirname "$CFG8")/profiles.tsv" "$(dirname "$CFG8")/help.txt" "$H8/.local/share/x/"
  mkdir -p "$H8/.local/share/x/aldrise"; cp "$SHIM" "$H8/.local/share/x/aldrise/"
  printf '%s|%s' "$m/$ALDRISE_WEIGHTS_REL" "$m/$ALDRISE_BASE_WEIGHTS_REL"
)"
SIDE8="${BASE8%%|*}"; BASE8="${BASE8#*|}"
NAME8="qwen4-35b-a3b-aldrise8-39999"
: > "$WORK/docker.log"; rm -f "$ARGV" "$ARGV".*
env -i PATH="$H8/bin:/usr/bin:/bin" HOME="$H8" LOCAL_AI_INSTALL_REL=.local/share/x \
    DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" ALDRISE_SHM_BASE="$SHM" PORT=39999 \
    bash "$LAUNCHER" >"$WORK/launch8.out" 2>&1
assert_ok "V8.1: the sidecars are mounted read-only at /weights" has_pair -v "$SIDE8:/weights:ro"
assert_ok "V8.1: the base checkpoint is found in the models folder and mounted read-only at /base" has_pair -v "$BASE8:/base:ro"
assert_ok "V8.1: ...in the HTTP server's container too" has_pair -v "$BASE8:/base:ro" "$H"
assert_ok "V8.1: the server reads its tokenizer from the base checkpoint" has_pair --tokenizer /base "$H"
assert_ok "V8.1: the server is given the GPU for its vision model" has_pair --gpus all "$H"
assert_ok "V8.1: ...and its makers' environment for it" has_pair -e Q4_REQUIRE_VISION_GPU=1 "$H"
assert_ok "V8.1: the makers' memory limit (no swap) is on both containers" bash -c "grep -qxF -- '--memory-swap=120g' '$ARGV' && grep -qxF -- '--memory-swap=120g' '$H'"
assert_eq "V8.1: the engine's cache held the seeded sidecar when it started" "q4_lt_algos_sm121.bin" "$(cat "$ARGV.cache-at-start")"
assert_ok "V8.1: coding: --max-ctx 131072 --max-batch 1 --prefill-chunk 8192" bash -c "
  grep -A1 -xF -- --max-ctx '$ARGV' | grep -qx 131072 && grep -A1 -xF -- --max-batch '$ARGV' | grep -qx 1 && grep -A1 -xF -- --prefill-chunk '$ARGV' | grep -qx 8192"
assert_ok "V8.1: the weight files' cached pages are released at start" grep -q "cached pages released" "$WORK/launch8.out"
rm -rf "$BASE8"
env -i PATH="$H8/bin:/usr/bin:/bin" HOME="$H8" LOCAL_AI_INSTALL_REL=.local/share/x \
    DOCKER_LOG="$WORK/docker.log" DOCKER_ARGV="$ARGV" ALDRISE_SHM_BASE="$SHM" PORT=39999 \
    bash "$LAUNCHER" >"$WORK/launch8.out" 2>&1
assert_ok "V8.1: no base checkpoint: the launcher refuses and names it" grep -q "base checkpoint RadixArk/Qwen4-35B-A3B-NVFP4@7d83fac3c8f0 was not found" "$WORK/launch8.out"

finish
