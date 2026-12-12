#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/ubuntu/dgx-spark/aldrise-pi/config.sh
#
# Qwen4-35B-A3B on an NVIDIA DGX Spark (GB10: Arm CPU, Blackwell GPU sm_121,
# 128 GB unified memory) under DGX OS (Ubuntu 24.04), served by ALDRISE Engine
# V5.9.2 (https://github.com/Aldrise/aldrise-qwen4-spark, Apache-2.0) from a
# container image, driven by pi.
#
# This file is DATA. All the logic lives in lib/ (lib/aldrise.sh,
# lib/runtime/server-aldrise.sh, lib/runtime/aldrise/).
#
# THIS IS NOT THE UNMODIFIED MODEL, in four ways a score must be read with
# (help.txt says the same to whoever runs it):
#
#   1. THE WEIGHTS are the engine makers' own "compact" bundle, not the
#      published model's: routed experts at 3.25 bits per weight (QTIP), the
#      per-layer token table at 4 bits, everything else at 8 bits (FP8), and a
#      1-bit first pass over a 32,768-token "hot" vocabulary in the output
#      layer (their model card; `--dense-mode fp8 --lm-pass1-1bit` below).
#   2. AN EXPERT CAP ON COPIED TEXT. The makers' serve script passes
#      `--moe-sam-ecap 32` (scripts/serve_tp1.sh:80). The model routes every
#      token to its own 8 of 256 experts per layer (src/q4_plan.h:30-31). When
#      the engine drafts a run of 16 to 160 tokens copied from the prompt (a
#      file being quoted or edited; never inside thinking), that whole step
#      shares at most 32 experts per layer, where 16 to 160 tokens would
#      otherwise use up to 128 to 256 (src/q4_engine.cu:4813-4816, 4935, 8480,
#      8518). The engine then keeps each token's first expert and merges the
#      rest (src/q4_engine.cu:1188-1194). Ordinary steps are not capped
#      (`--moe-ecap` is not passed; its default is 0, src/q4_engine.cu:694).
#      Their documentation names no setting without it; in the source the
#      flag's "off" is -1 (src/q4_engine.cu:701). An agent's edits are
#      exactly the steps this applies to.
#   3. THE ENGINE ENDS LONG THINKING ITSELF: after 12,288 thinking tokens, or
#      when it detects a loop, it writes the end-of-thinking token and the
#      model goes on (src/q4_engine.cu:8032-8035, 8826; at most twice a
#      reply). With effort low it also does so at half of the reply's token
#      limit (server/server_ipc.py:1384-1385, src/q4_engine.cu:8801-8803).
#      Nothing here sets or changes these; they are the engine's defaults.
#   4. SAMPLING IS THE SERVER'S when a request names none (pi names none):
#      temperature 0.6, top_p 0.95, top_k 20 (server/server_ipc.py:721-731),
#      and 0.93 inside thinking (`--temp-think 0.93`, scripts/serve_tp1.sh:75).
#      The model's own generation_config.json says temperature 1.0.
#
# RUN ONCE THROUGH THIS INSTALLER (2026-12-11, one DGX Spark). See
# profiles.tsv for what was measured and help.txt for what was not.

# ---- identity -------------------------------------------------------------
INSTALL_ID="qwen4-35b-a3b-aldrise"
DISPLAY_NAME="Qwen4-35B-A3B (ALDRISE Engine, DGX Spark)"
MODEL_DISPLAY_NAME="Qwen4-35B-A3B ALDRISE-SM121 (3.25 bpw compact)"
ROOT_ENV_VAR="QWEN4_ALDRISE_ROOT"

# Its own weights and an expert cap: never offered by ./install.sh as the
# automatic best fit. It is listed as compatible and installable by name.
AUTO_SELECT=0

# ---- platform -------------------------------------------------------------
TARGET_OS="ubuntu"
TARGET_OS_VERSION="24.04"                 # DGX OS 7 is Ubuntu 24.04
ACCEL="cuda"                              # -> lib/accel/cuda.sh
BACKEND="aldrise"                         # -> lib/aldrise.sh
CLIENT="${CLIENT:-pi}"

# Docker and the NVIDIA Container Toolkit are checked (not installed) by
# lib/aldrise.sh; DGX OS ships both.
SYSTEM_PACKAGES=(curl python3)

# Unified memory: nvidia-smi reports no device memory on a GB10, so
# lib/accel/cuda.sh takes MemTotal. The floor is the default profile's
# measured need with room for the operating system; a Spark reports about
# 124,600 MiB.
MIN_DEVICE_MEM_MIB=48000
MIN_DRIVER_VERSION=580                    # 580.178 on the Spark this was run on
# The image's base is nvidia/cuda:13.0.0 (the makers' Dockerfile, line 2).
ALDRISE_MIN_HOST_CUDA="13.0"

# The image is compiled for one architecture (the makers' Dockerfile, line 4:
# SM_ARCH=sm_121a, the GB10). Their README also names sm_120a, a separate build.
ACCEL_ARCHS_VERIFIED="121"

# ---- engine ---------------------------------------------------------------
# An install does not compile (lib/aldrise.sh). It uses the image already on
# the machine under aldrise-qwen4:<version>-<commit> (or under ALDRISE_IMAGE,
# if that is set in the installer's environment); else it pulls the published
# image named here, by digest; else it stops and says how to get one. Building
# from the makers' Dockerfile at the pinned commit happens only with
# ALDRISE_BUILD_IMAGE=1. Its makers publish no image, so this is empty.
ALDRISE_IMAGE_REF=""

ALDRISE_VERSION="5.9.2"
ALDRISE_REPO_URL="https://github.com/Aldrise/aldrise-qwen4-spark.git"
ALDRISE_COMMIT="42ec68eb1f2b355607295fce34aa164dd73631bd"
# sha256 of server/server_ipc.py at that commit: an image is accepted only
# when the server inside it is this file (the image carries no commit label).
ALDRISE_SERVER_SHA256="f74d880dae1d1f7c60cc78815f4e514509264f62a496f6ddd627feb48b740f46"

# The engine's command line, from the makers' scripts/serve_tp1.sh at the
# pinned commit, lines 67 to 82, for ONE stream in compact mode, minus what
# the launcher owns (--cache-dir, --max-ctx, --max-batch, --prefill-chunk,
# --snap-dir, --ipc-sock). Line by line:
#   67     --model /weights/base_dense_bf16      the dense part and the tokenizer
#   68     --dense-mode fp8 --lm-pass1-1bit      8-bit dense; 1-bit first pass in the output layer
#   69     --lm-hot-vocab ...                    that pass's 32,768-token vocabulary
#   71-74  --ple-4bit, --dspark16-dir, --moe-qtip-w13, --moe-qtip-w2   the bundle's files
#   75     --temp-think 0.93 --thermal-kick 1.05 temperature inside thinking; a brief rise on a loop
#   78     --tree-mode linear --tree-m 12 --dspark-bs 12 --draft-temp-cap 0.50   the drafter
#   79-80  --sam-lib ..., --sam-min-match 6 --sam-bypass-m 160 --moe-sam-ecap 32
#                                                drafting copied text, and its EXPERT CAP (see the top)
#   81     --gdn-treewy --cuda-graph --rsm standard
# Compact mode: their script adds --disagg-nvfp4-prefill (lines 36-45) only
# when a second, optional weight set (about 17 GiB more) has been downloaded.
# This combination does not download it, so reading a prompt is at the compact
# mode's speed, not their headline figure.
ALDRISE_ENGINE_ARGS="--model /weights/base_dense_bf16 --dense-mode fp8 --lm-pass1-1bit --lm-hot-vocab /weights/vocab_q4_32768_hot.bin --ple-4bit /weights/q4_ple_4bit_tp1.bin --dspark16-dir /weights/dspark16_v3_q3 --moe-qtip-w13 /weights/q4_qtip_w13_optA_tp1.bin --moe-qtip-w2 /weights/q4_qtip_w2_353b_tp1.bin --temp-think 0.93 --thermal-kick 1.05 --tree-mode linear --tree-m 12 --dspark-bs 12 --draft-temp-cap 0.50 --sam-lib /app/bin/libdual_sam_v2.so --sam-min-match 6 --sam-bypass-m 160 --moe-sam-ecap 32 --gdn-treewy --cuda-graph --rsm standard"
# Lines 31-34: added by their script from 16 streams up. Not used by any
# profile here; carried so a MAX_BATCH override behaves as their script does.
ALDRISE_BATCH_STATE_MIN=16
ALDRISE_BATCH_STATE_ARGS="--gdn-state-int8 --qsa-k-bf16 --vl1-tau 0.08"
# The HTTP server's, lines 102-108, minus what the launcher owns (--ipc-sock,
# --tokenizer, --served-model-name, --max-batch, --max-ctx, --host, --port).
ALDRISE_HTTP_ARGS="--default-rsm standard"
# Lines 25-29: on a GB10 their script pins both containers to its ten
# performance cores, and pins nothing elsewhere.
ALDRISE_CPU_MATCH="Cortex-X925"
ALDRISE_CPUSET="5-9,15-19"
# Line 84: their script waits 180 s for the engine's socket. Kept longer here
# so a cold page cache (30 GB read from disk) does not fail a start; the
# launcher prints how long it took.
ALDRISE_ENGINE_START_TIMEOUT_S=600

# Prefix snapshots on disk (their --snap-dir; ON by default in their script,
# lines 47-53). OFF here, which their script also offers (ALDRISE_SNAP_DIR="",
# line 47), and this is a fifth difference from what they ship. Why: the engine
# writes one after most turns and never deletes one (src/q4_engine.cu:2056-2058
# is its only removal, of a failed write). In the first benchmark run through
# this launcher (one DGX Spark, 2026-12-11) an agent's first 6 minutes of one
# story left 29 files, 16 GB, growing by about 3 GB a minute at a 74,000-token
# conversation: an eleven-story run would have filled a 1.8 TB disk. That run
# was stopped. What a run keeps without them: the engine's in-memory reuse of
# a conversation, which is separate, always on and ends with the engine -- with
# no snapshot on disk, a second turn reused the whole first turn (measured the
# same day). What it loses: reading back a conversation that has left the
# engine's memory, which one agent working through one conversation at a time
# does not do. NOT MEASURED: whether speed differs with them on.
# ALDRISE_SNAPSHOTS=1 for a start turns them on, in a folder of this install
# that the launcher EMPTIES AT EVERY START and removes at stop, so a reply can
# never read a snapshot an earlier start left.
ALDRISE_SNAPSHOTS_DEFAULT=0

# Thinking that was cut in the middle of a sentence (see 3 at the top). The
# engine ends repetitive thinking wherever the model is, so the thinking a
# client gets back can stop mid-sentence ("...Actually, let me"), and an agent
# client returns earlier thinking with every request. The launcher's
# serve_with_default_effort.py can return such a reply with the thinking ended
# at its last complete sentence and one fixed closing note
# (ALDRISE_TRIM_CUT_THINKING=1 for a start). OFF here, which is the makers'
# behaviour, because it was built as a fix for a loop of repeated tool calls
# and the test did not bear that out. Measured on one DGX Spark, 2026-12-12:
#   * In two stories of one benchmark run no reply's thinking ended unfinished
#     before the engine's first cut in the story (0 of 184 replies with
#     thinking); after it the model ended its own thinking the same way in
#     most replies the engine did not cut (749 of 896), and both stories ended
#     in a loop of repeated tool calls. The rule saw 187 of the 205 replies
#     the engine cut.
#   * One request from inside such a loop (98 earlier turns, 95 of them with
#     cut thinking), replayed 20 times, gave one and the same reply 20 times.
#     So did the same request with every earlier turn's thinking trimmed as
#     this setting trims it (the model then wrote the closing note itself, in
#     all 20), with the thinking trimmed and no note (the same tool call in
#     all 20), and with no earlier thinking at all (the same tool call in all
#     20). Unfinished thinking in the history is not what keeps that loop
#     going.
#   * One run of the same two stories with the trim on from the first reply
#     and the closing note left out, built on the earlier run's code as it
#     was before them (a partial rerun, so diagnostic). The client saw no
#     unfinished ending at all (93 replies trimmed), and the model stopped
#     ending its own thinking that way: 2 of the 97 replies after a story's
#     first cut that the engine did not cut, against 749 of 896. The first
#     story, which had ended in a loop twice before, was completed. The
#     second entered a loop all the same: after a cluster of engine cuts the
#     model repeated the previous reply's thinking (as trimmed, ending on a
#     full stop), text and tool call 13 times, until the harness stopped the
#     story at 8 identical calls. So a loop starts with no unfinished ending
#     in sight; whether the trim makes one less likely, one run cannot say.
#   * The turn after a trimmed reply read 512 tokens again, against 504 after
#     the same reply untrimmed, of about 87,400: the engine reused its copy of
#     the request and not of its own reply, either way.
# The cut is seen from the text (the engine signals nothing to its server);
# that file's header says what the rule gets wrong.
#
# The closing note can be left out (ALDRISE_CUT_THINKING_NOTE=0 for a start):
# in the replay above the model, shown the note at the end of 95 earlier
# turns, wrote it itself in 20 replies of 20. ON here, and it means nothing
# while the trim is off.
#
# Both defaults can be set for ONE INSTALL from the installer's environment
# (ALDRISE_TRIM_CUT_THINKING_DEFAULT=1 ALDRISE_CUT_THINKING_NOTE_DEFAULT=0
# ./install-...sh), so that a series of runs can be made with them through a
# harness that starts the launcher with no environment of its own. The install
# manifest records what was chosen, and a run's records copy the manifest.
ALDRISE_TRIM_CUT_THINKING_DEFAULT="${ALDRISE_TRIM_CUT_THINKING_DEFAULT:-0}"
ALDRISE_CUT_THINKING_NOTE_DEFAULT="${ALDRISE_CUT_THINKING_NOTE_DEFAULT:-1}"

# ---- weights --------------------------------------------------------------
# The makers' own bundle (Apache-2.0), 30.5 GiB, pinned to a commit. The
# installer first looks in a models folder the machine already keeps --
# ALDRISE_MODELS_DIR, default $HOME/models -- under
# <org>/<repo>@<first 12 characters of the revision>/, and uses the files
# there without downloading when their sizes match. Otherwise it downloads
# the whole repository into its own cache (ALDRISE_MODEL_CACHE) and checks
# these files against these hashes.
#
# path | bytes | sha256. The weight files, and the tokenizer files that
# decide how a request is turned into tokens: the model's own code, and the
# tokenizer-compat/ files the server falls back to (see "WHICH TOKENIZER
# SERVES" below), whose chat template holds the default reasoning effort.
# Sizes and hashes of the weight files are the Hub's, and were also computed
# on the files on 2026-12-11; the tokenizer files' were computed on the files.
ALDRISE_MODEL_REPO="ALDRISE/Qwen4-35B-A3B-ALDRISE-SM121"
ALDRISE_MODEL_REVISION="e4a1629fd7a50695edf74bf4dc8bcd7e9c7a8a06"
ALDRISE_MODEL_FILES="
base_dense_bf16/model-00001-of-00001.safetensors|5650830328|2924e6bb15eb939042ce18b849a2f9428e61a03ebaabee69b4554d4185b367b1
q4_qtip_w13_optA_tp1.bin|8375060480|16c81720c7e3f46fabb943c39f22820a3a7323bd284f75e2f4f7800dfbfe283b
q4_qtip_w2_353b_tp1.bin|4758079488|eae85a599030124bb91069c81e5bfc29fc978bf461d1e82b19fa6fc4638b602b
q4_ple_4bit_tp1.bin|10400233088|12ad78743f07a13773a1ea081e6a31c1de8dc65d557590fc4dd8d66d9790525e
vocab_q4_32768_hot.bin|131072|153a73f2cff8de2f39d0d48566fd5b067d782a46287efcbb9501d2337f550cdb
dspark16_v3_q3/model.safetensors|2996204552|865b8643d279de019218256211f4989cad3ce0a12e6d0578a8394f63059eeed1
dspark16_v3_q3/q4_dspark16_3bit_had32.bin|138447520|dc0fd7c26d0f35e9dae189ecc3d124a873093f1b05ca399353c59afb100f0d0c
dspark16_v3_q3/q4_dspark16_markov_int8.bin|8519704|01666d97aa5fa977ced75509918b87e1f74bcd4d209cc780eaf22f9c6598e706
dspark16_v3_q3/vocab_q4_dspark_32768.bin|131072|2189d2ccdd337d1bfe8d2bc9b00e51fd6bdf1e8f4a61f9186396329965cc0b40
base_dense_bf16/tiktoken.model|4827458|0962a705e31bbe4a227efd28017240ad97378a5aeb16ea0fa0b818048dda7315
base_dense_bf16/encoding_qwen4.py|32745|65b904c1196040fce39387469b9c94a80d005a031eef441fdcdc282f2ee50ad7
base_dense_bf16/tokenization_qwen4.py|14766|ce4252e2cbc736892abbb28b20270c3aa72246c42699367d926de1128e6eaa18
base_dense_bf16/tokenizer-compat/chat_template.jinja|11897|33d8fe1cbc49b3320af4afe54b00b9cb14dbf26745e2284fa601bbf46eb958e0
base_dense_bf16/tokenizer-compat/tokenizer.json|13305274|acfb8b5f1aefe5b6705cb33f4bd82e0525efcd6c26658f26a15397696983262e
base_dense_bf16/tokenizer-compat/tokenizer_config.json|8645|316eca8075beddb07a7b31357de252d0a208b9e550d44ec723459e46c8dafda9
"

# ---- serving --------------------------------------------------------------
# The id the server lists at /v1/models (its --served-model-name). The makers'
# script uses "Qwen/Qwen4-35B-A3B"; this one has no slash, which a client that
# writes <provider>/<model> would misread, and says which engine served.
MODEL_ALIAS_DEFAULT="qwen4-35b-a3b-aldrise"
DEFAULT_PROFILE="coding"

# The server takes temperature, top_p, top_k and seed from each request and
# applies its own when a request names none (see 4 at the top); the launcher
# passes no sampling flags. This value is informational only.
SAMPLING_THINKING="per request; the server's own when unset (0.6 / 0.95 / 20; 0.93 inside thinking)"

# Thinking. The server reads it from each request and has NO default of its
# own: a request that names none is rendered at "high" (the bundle's
# tokenizer-compat/chat_template.jinja:103; the model's own tokenizer code
# says the same, encoding_qwen4.py:135). pi names none. So the launcher puts
# lib/runtime/aldrise/serve_with_default_effort.py in front of the server: a
# chat request with no thinking setting is given this level, and every other
# request is untouched. 'default' serves without that file.
#
# WHICH TOKENIZER SERVES. The server first tries the model's own tokenizer
# code (trust_remote_code) and, when that fails, falls back to the bundle's
# plain tokenizer and chat template (server/server_ipc.py:203-212). In the
# makers' image it fails every time: that code needs the Python package
# xgrammar (tokenization_qwen4.py:121), which their Dockerfile does not
# install (lines 12-16). Seen on 2026-12-11 in the server's own start
# message. Two things follow, both the makers' as shipped:
#   * prompts are built by tokenizer-compat/ (pinned below with the rest);
#   * a request's top-level "reasoning_effort" does NOT reach the template
#     (the server forwards it only with the model's own tokenizer,
#     server_ipc.py:1345): measured the same day, the same conversation sent
#     with "low" and with "high" was one and the same prompt to the engine.
#     Only chat_template_kwargs.reasoning_effort changes the prompt, which is
#     where the file above puts the level (and at top level too, for the
#     engine's own handling of low).
# The levels are the template's (chat_template.jinja:99); it has no "medium".
REASONING_EFFORT_DEFAULT="low"
REASONING_EFFORTS="default low high xhigh"

# The installer's smoke test waits this long for the model to load.
SMOKE_TIMEOUT=900
SERVER_START_TIMEOUT_DEFAULT=900
IDLE_TIMEOUT_DEFAULT=1800

# ---- client ---------------------------------------------------------------
DEFAULT_PROVIDER="qwen4-aldrise-spark"
CONTEXT_LIMIT=131072                      # the default profile's window
OUTPUT_LIMIT=32768

# ---- hooks ----------------------------------------------------------------
arch_advice() {
  local cc="$1"
  warn " The image this combination pins is compiled for sm_121a (the GB10) only."
  warn " The makers' README names a separate build for sm_120a (SM_ARCH=sm_120a);"
  warn " sm_${cc} has not been run by this repo."
}

low_memory_advice() {
  warn " The default profile took 45,178 MiB of a DGX Spark's memory when measured"
  warn " (the makers give 28.86 GiB for the weights and 1.27 GiB for a 131,072-token"
  warn " window). There is one size of this bundle; a smaller machine cannot run it."
}

combination_troubleshooting() {
  cat <<'TXT'
Container cannot see GPU  NVIDIA Container Toolkit -- see the installer's hint
Socket did not appear     the engine is still loading or failed: read its output above the message
'--snap-dir' or other flag refused   the image is not the pinned commit's; the installer checks this
Every reply thinks at length   the server was started with REASONING_EFFORT=default (the model's own is high)
Disk fills during long use     only with ALDRISE_SNAPSHOTS=1: the engine never prunes its snapshots
A second request waits    by design in this profile: one stream (MAX_BATCH=1)
TXT
}
