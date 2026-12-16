#!/usr/bin/env bash
# combinations/qwen/4/35b-a3b/ubuntu/dgx-spark/aldrise8-pi/config.sh
#
# Qwen4-35B-A3B on an NVIDIA DGX Spark (GB10, 128 GB unified memory) under DGX
# OS, served by ALDRISE Engine V8.1 (https://github.com/Aldrise/aldrise-qwen4-spark,
# tag v8.1.0, Apache-2.0), driven by pi. The same backend and launcher as
# aldrise-pi (V5.9.2); V8 is a different engine to serve, so it is its own
# combination.
#
# This file is DATA. All the logic lives in lib/ (lib/aldrise.sh,
# lib/runtime/server-aldrise.sh, lib/runtime/aldrise/).
#
# HOW V8.1 IS SERVED, from the makers' scripts/start_aldrise_v8.sh at the tag:
# two containers of the stock runtime image (vllm/vllm-openai:qwen4) with the
# engine's two binaries, its HTTP server and an environment file mounted in.
# Their Dockerfile builds only the binaries. This combination takes ONE image
# that holds the same pieces unchanged (the binaries built on a DGX Spark at
# the tag with their `make -j4`, server/, and unified_decode.env as ENV lines,
# as their script edits it); how it is made is the lab's
# node-aldrise8-image.sh, and the image is named at install (ALDRISE_IMAGE).
#
# THIS IS NOT THE UNMODIFIED MODEL. What a score must be read with
# (help.txt says the same to whoever runs it); [S] = read in the source at the
# tag, file and line given:
#
#   1. THE WEIGHTS are two sets: RadixArk's NVFP4 checkpoint of the model
#      (the base), and the makers' "sidecar" files beside it: the routed
#      experts re-encoded (QTIP, the osaq295 pair, their launcher's default),
#      a 4-bit per-layer token table, 8-bit dense layers, and four drafting
#      models (`--moe-qtip-w13/-w2`, `--ple-4bit`, `--dense-mode fp8`,
#      `--dspark-pool` below).
#   2. MORE EXPERTS INSIDE THINKING. The model routes each token to 8 of its
#      256 experts per layer. V8.1 routes thinking tokens to 12 and answers to
#      8 (`--moe-decode-topk 12 --moe-decode-thinking-only`, their launcher's
#      defaults, MOE_DECODE_TOPK=12) [S scripts/start_aldrise_v8.sh].
#   3. THE ENGINE ENDS THINKING ITSELF: when a reply's thinking reaches half of
#      its token limit (for limits of 4,096 and over; three quarters from
#      2,048), and on a loop it detects, at most twice a reply [S
#      src/q4_engine.cu:1311-1325]. Its 12,288-token thinking cap is OFF in
#      their environment file (Q4_MAX_THINK_TOKS=0, unified_decode.env).
#   4. SAMPLING when a request names none (pi names none): temperature 1.0,
#      top_p 0.95, top_k 20, the model's own generation_config.json [S
#      server/server_ipc.py:1041-1052]. V5.9.2's server used 0.6 instead.
#
# RUN THROUGH THIS INSTALLER (2026-12-16, one DGX Spark). See
# profiles.tsv for what was measured and help.txt for what was not.

# ---- identity -------------------------------------------------------------
INSTALL_ID="qwen4-35b-a3b-aldrise8"
DISPLAY_NAME="Qwen4-35B-A3B (ALDRISE Engine V8.1, DGX Spark)"
MODEL_DISPLAY_NAME="Qwen4-35B-A3B NVFP4 + ALDRISE V8 sidecars"
ROOT_ENV_VAR="QWEN4_ALDRISE8_ROOT"
AUTO_SELECT=0

# ---- platform -------------------------------------------------------------
TARGET_OS="ubuntu"
TARGET_OS_VERSION="24.04"
ACCEL="cuda"
BACKEND="aldrise"
CLIENT="${CLIENT:-pi}"
SYSTEM_PACKAGES=(curl python3)
MIN_DEVICE_MEM_MIB=80000
MIN_DRIVER_VERSION=580
ALDRISE_MIN_HOST_CUDA="13.0"
ACCEL_ARCHS_VERIFIED="121"

# ---- engine ---------------------------------------------------------------
ALDRISE_IMAGE_REF=""
ALDRISE_VERSION="8.1.0"
ALDRISE_REPO_URL="https://github.com/Aldrise/aldrise-qwen4-spark.git"
ALDRISE_COMMIT="f48d9e3e94b228d65f546f96bae5c24a663689c1"
ALDRISE_SERVER_SHA256="0f742539aab44dd99d36fe03bd7ab2b2627f9e542a01a3fc528f1ff3214441f5"

# The engine's command line, from scripts/start_aldrise_v8.sh at the tag, with
# its launcher defaults (MOE_VARIANT=osaq295, KV_DTYPE=fp8, MIRROR=0,
# MOE_DECODE_TOPK=12, thinking-only, HOT32K=0, DENSE_KEEP_OUT=0), minus what
# the launcher owns (--cache-dir, --max-ctx, --max-batch, --prefill-chunk,
# --ipc-sock). Their mounts are renamed: /cal -> /weights (the sidecars),
# /hf -> /base (the checkpoint), /engine -> /app/bin (the image).
ALDRISE_ENGINE_ARGS="--model /base --tp 1 --threads 10 --dense-mode fp8 --no-qtip-short-prefill --dense-qtip /weights/q4_dense_qtip_allk7_tp1.bin --gdn-treewy --ple-4bit /weights/q4_ple_4bit_tp1.bin --disagg-nvfp4-prefill --moe-qtip-safe25b --moe-qtip-w13 /weights/q4_qtip_w13_osaq295_tp1.bin --moe-qtip-w2 /weights/q4_qtip_w2_osaq295_tp1.bin --judge-max-bridges 0 --l2-pin --cuda-graph --rsm standard --dspark16-3bit --dspark-bs 24 --tree-mode dtfork --sam-lib /app/bin/libdual_sam_v2.so --sam-bypass-m 160 --sam-min-match 9 --template-sam-corpus /weights/q4_slot_sam_corpus_v4_clean.ssam3 --moe-decode-topk 12 --prefix-cache --kv-dtype fp8 --dense-qtip-keep-out 0 --lm-cert-pca32 /weights/q4_lm_cert_pca32.bin --v8-tree-fill 1 --draft-temp-cap 0.55 --no-auto-0tv --temp 0 --dspark16-dir /weights/aldrise_q4_dspark24_v20_deep_98k_q3 --dspark-2pass 0 --dspark-pool cpp=/weights/aldrise_q4_dspark24_v20_deep_98k_q3,web=/weights/aldrise_q4_dspark24_v20_webpy_98k_q3,py=/weights/aldrise_q4_dspark24_v20_webpy_98k_q3,prose=/weights/aldrise_q4_dspark24_v20_think_98k_q3,go=/weights/aldrise_q4_dspark24_v20_go_98k_q3 --tree-m 16 --sam-graft-min-match 3 --template-sam-bypass-run 10 --template-sam-bypass-m 24 --moe-decode-thinking-only"
ALDRISE_BATCH_STATE_MIN=""
ALDRISE_BATCH_STATE_ARGS=""
ALDRISE_HTTP_ARGS="--default-rsm standard --preload-vision"
# Their server preloads a vision model on the GPU and must find it there.
ALDRISE_HTTP_GPU=1
ALDRISE_HTTP_ENV="Q4_REQUIRE_VISION_GPU=1 Q4_PRELOAD_VISION=1"
# Their script's container limits: equal memory and memory+swap, so no swap.
ALDRISE_DOCKER_EXTRA="--memory=120g --memory-swap=120g --init"
# Their script copies this sidecar into the engine's runtime folder.
ALDRISE_CACHE_SEED_FILES="q4_lt_algos_sm121.bin"
# V8.0's first start failed for page cache (see the launcher); 8.1's script
# releases the weights' cache only once ready. Released during the start too.
ALDRISE_EVICT_WEIGHTS_AT_START=1
ALDRISE_CPU_MATCH="Cortex-X925"
ALDRISE_CPUSET="5-9,15-19"
# Their script waits 420 s for the engine's socket.
ALDRISE_ENGINE_START_TIMEOUT_S=600
# V8 has no disk snapshots flag in their script; nothing to turn off.
ALDRISE_SNAPSHOTS_DEFAULT=0
ALDRISE_TRIM_CUT_THINKING_DEFAULT="${ALDRISE_TRIM_CUT_THINKING_DEFAULT:-0}"
ALDRISE_CUT_THINKING_NOTE_DEFAULT="${ALDRISE_CUT_THINKING_NOTE_DEFAULT:-1}"

# ---- weights --------------------------------------------------------------
# The sidecars their launcher selects by default (scripts/check_v8_assets.py
# selected_files with HOT32K=0 and the osaq295 pair: 33 of the 40 files in
# SHA256SUMS.sidecars), mounted at /weights. Sizes and sha256 are the Hub's
# (LFS) or computed on the files (the four config.json), 2026-12-16.
ALDRISE_MODEL_REPO="ALDRISE/Qwen4-35B-A3B-ALDRISE-SM121"
ALDRISE_MODEL_REVISION="c3ec3195aad055550da53d7508ea34936b79fd0b"
ALDRISE_MODEL_FILES="
q4_ple_4bit_tp1.bin|10400233088|12ad78743f07a13773a1ea081e6a31c1de8dc65d557590fc4dd8d66d9790525e
q4_dense_qtip_allk7_tp1.bin|560769088|67590bdbaef1e261f463fd90bc17f47dad68d464c1d7bcd898a005869c233cd8
q4_lt_algos_sm121.bin|9088|914b4556b34de747b6da48246723930d4ac591f0c4db839bb0d16deaaa561f22
q4_slot_sam_corpus_v4_clean.ssam3|28896765|5d6cb8aebdd3314a14430e2d28e21692a9166aef629d370b643fa060d4f20b8c
spancast_v28.tc3|3194880|4016c01f9bec66fa4421b50b09b2cb5cdb7eeaf0b906a114784f889b602f5baa
models/mix5_fp16.bin|433428|182571d7d18cc6cd66bc8f807cd3ec9f8c0f51cb0f39db1a335cae9178d05cad
models/mix13_fp16.bin|433428|cef83ffa63914f73b1cb17fa603012a9206bad85e38fa171b163fd72e8d1fe7b
q4_qtip_w13_osaq295_tp1.bin|7277242368|1696fa1f854d92148cc45f02b1859bacf3d18d1007aa015b63d8564aa3c537d8
q4_qtip_w2_osaq295_tp1.bin|4441253888|bce3b5a922ca4802a91713236434743818a6c214519503ee98800a7c1cfa74a5
q4_lm_cert_pca32.bin|17016960|cdb3bdd0c1572c0c31b403fbe3ba7e30850d8c0f1e3cdd2ee816f1bc924d7f0e
models/mix12.bin|432404|8ef6c85b527c59db0bc9c1b893709144217191a27f615cd5e664f243676c37c1
models/mix12_longcode_fp16.bin|432404|adb99aca44329e9541be93d893931079d338490c3ceb5cbf5381a33f028cb46a
models/mix16.bin|432404|9f7ce0a74dea4f78689f3d23b74c7a73cde5588b8fcc6b83ca67eb9867846780
aldrise_q4_dspark24_v20_deep_98k_q3/config.json|4998|b31851b9f0d641289ff0ad6d919dc181d3035627420c3c23f9bff3d9dff0bc93
aldrise_q4_dspark24_v20_deep_98k_q3/model.safetensors|3298980872|d9f0179925c1b4da541a2750477d2522780a19a3da1f737e8a384289778881d5
aldrise_q4_dspark24_v20_deep_98k_q3/vocab_q4_dspark_98304.bin|393216|4cbf342f9eb0fe8d0553818339443e55f7d7c8ed8a3f6360f1b58102ceb24842
aldrise_q4_dspark24_v20_deep_98k_q3/q4_dspark16_3bit_had32.bin|192973472|d8143c2333bd50a4f6dabbe54c152a7f154a77105bb54b3a3fd1aa8d6819ce79
aldrise_q4_dspark24_v20_deep_98k_q3/q4_dspark16_markov_int8.bin|25559064|5cf84511d839ef6de021c1f81bcfc4452d433f7e2b51da75d2a1796e0cc59c71
aldrise_q4_dspark24_v20_think_98k_q3/config.json|4997|0e1cff030fba9d0f13190d145014d0b01a8453d3e1174a9bbc353593edd514ce
aldrise_q4_dspark24_v20_think_98k_q3/model.safetensors|3298980872|8f72f50812091ebf35f92f0554e04456daf1a049f4e5cbadde781f1431f904e4
aldrise_q4_dspark24_v20_think_98k_q3/vocab_q4_dspark_98304.bin|393216|4cbf342f9eb0fe8d0553818339443e55f7d7c8ed8a3f6360f1b58102ceb24842
aldrise_q4_dspark24_v20_think_98k_q3/q4_dspark16_3bit_had32.bin|192973472|e92f8d285dce322aa74e651ae7e90f5971ca46a8d985840b8550d0b04bf5cbe7
aldrise_q4_dspark24_v20_think_98k_q3/q4_dspark16_markov_int8.bin|25559064|da28e324a017fbbb1e25dec8e1477186ae30fa9a7dac542eda7eb12a6352f2d9
aldrise_q4_dspark24_v20_webpy_98k_q3/config.json|4997|7f16fd45e1f299033d5d0fe0bd7027f9550b4dc214d284ed286f1011bd2c8399
aldrise_q4_dspark24_v20_webpy_98k_q3/model.safetensors|3298980872|314e53241919f1cb5000e0c63b51e528b4a531ffcd9162b728841c21edf7143b
aldrise_q4_dspark24_v20_webpy_98k_q3/vocab_q4_dspark_98304.bin|393216|4cbf342f9eb0fe8d0553818339443e55f7d7c8ed8a3f6360f1b58102ceb24842
aldrise_q4_dspark24_v20_webpy_98k_q3/q4_dspark16_3bit_had32.bin|192973472|a48f75fcfcef36b8215fa2faf63677a56ad4d7acc14e05bfe3e8dbe0f1752027
aldrise_q4_dspark24_v20_webpy_98k_q3/q4_dspark16_markov_int8.bin|25559064|cc1e918b3ab01c5183e0674b523e4f27ed4a2fb1bff7d1d8707446fa97b691c8
aldrise_q4_dspark24_v20_go_98k_q3/config.json|4996|f6545eceaef4f1d1bf856caabfcb90dc91816a56369200397b3317e11e29d808
aldrise_q4_dspark24_v20_go_98k_q3/model.safetensors|3298980872|80f1a2f324ba199797267e7cab73e7835552c3f99b2875077e81c3af1c1bf621
aldrise_q4_dspark24_v20_go_98k_q3/vocab_q4_dspark_98304.bin|393216|4cbf342f9eb0fe8d0553818339443e55f7d7c8ed8a3f6360f1b58102ceb24842
aldrise_q4_dspark24_v20_go_98k_q3/q4_dspark16_3bit_had32.bin|192973472|0864fb9a78805d4a745aee47d7f50bea910aaa2198ac904e0aead1b368f3b8d4
aldrise_q4_dspark24_v20_go_98k_q3/q4_dspark16_markov_int8.bin|25559064|a9149897a7651e4d423f041ed9608461339039383a61819feb5b0c54f2c674e2
"
# The base checkpoint at the revision their script pins, mounted at /base:
# every file but the repository's READMEs and tests.
ALDRISE_BASE_MODEL_REPO="RadixArk/Qwen4-35B-A3B-NVFP4"
ALDRISE_BASE_MODEL_REVISION="7d83fac3c8f038eebf69d6373e332853fb5001a7"
ALDRISE_BASE_MOUNT="/base"
ALDRISE_TOKENIZER_DIR="/base"
ALDRISE_BASE_MODEL_FILES="
config.json|26083|a8ef46632c62dbc4a69372d806da844df0a7add1da899a8c9d4b973666f684e7
encoding_qwen4.py|31642|87779bb0f88dae1a3be428138ca02ea7d4b827fcd41005f1c24a12eac927fd32
generation_config.json|201|fd7aeda4b1c5c23c80381ab32a06bde66a1da9a0266a3ae75eff7395c83a09fc
hf_quant_config.json|19278|dacf3dea8f63a9bc102a4b87368266b19af6a5d1a15284921ce8e1f2902fe228
model-00001-of-00011.safetensors|4320101152|566336d97ebfd9aeb83093cf024d40a73240790201dc6c4010e3aa442f189f63
model-00002-of-00011.safetensors|4320101160|8cb0444328c504137fca8ade50c3b4a9f6220cdd94c4a41e25a0bd77d30d5ab5
model-00003-of-00011.safetensors|4320101160|af172e98b6e71431dcaf0ce3c54c418af3b5771703d15d6bb11c19e52de9d35a
model-00004-of-00011.safetensors|4320101168|082608a9178ef1ef898637e4efcdf538db94a22257f704cc9d359254e13950f3
model-00005-of-00011.safetensors|3200074952|8fbb9547980711d6650a4711561d72df9495c657912726d5c567cf24070a970b
model-00006-of-00011.safetensors|5001858732|ffb28872f4e6b7ded5d607543b3efe7a2e4227997cd6688b8d3a22da18c4899f
model-00007-of-00011.safetensors|5003655704|a9c6ee89bdf9226257a667c6dde66d8a9ae981f1ae8282a8c8937439642b5bd3
model-00008-of-00011.safetensors|4985053736|44312db528b88f06f84f33a2b18a5c8635ecbfa9d56fbfb10ab4474d2564239d
model-00009-of-00011.safetensors|5003360472|268bd47f06b70c160ecd70a151e2ed5cc18c30af3c3b3f939b7841445fc8a307
model-00010-of-00011.safetensors|4783456968|6679357c331d9c9939dfef1ae087a025c5160d9f7583a08cf915c56d92a885ba
model-00011-of-00011.safetensors|1620050576|7b9c7021126ca84d276d0be9e93030d1b747985c794ed360cd7630d307172623
model.safetensors.index.json|13708825|d9a3a102b669ec1be69fb9fd532e4f8dab63a6505240c677ae3a276ab215294c
preprocessor_config.json|476|87f21cf5bc2c54d3932ae6f9c1a7a7bae4fa08f622a78b92242ff291f1aaad3b
processing_qwen4.py|31336|8dc71255f89c3011b1b5ff58fc273b924c758a7cc08b80655a319d41b582bef8
processor_config.json|132|7d9a7834fe6f1b1510142f99002d51cef1654761976925642f08997b4dc276af
qwen4_detector.py|7781|c2d6667ed07497bda43030ad7e5b971d5248dd36a1e95f85fa2d80c8f42c3e05
tiktoken.model|4827458|0962a705e31bbe4a227efd28017240ad97378a5aeb16ea0fa0b818048dda7315
tokenization_qwen4.py|14370|e0c51e62841fe03a8b064d8057f0af17e8645c4329398ac40698d9778de65e70
tokenizer-compat/chat_template.jinja|11373|50383841da44f207c2963a785171af043576cd160e905140878537cf72dd4e78
tokenizer-compat/merges.txt|3600846|c816d8f77053cf52c4e3f7eca130460b3f6cc72c1eac31bb0251db38a86a75dd
tokenizer-compat/tokenizer.json|13305274|acfb8b5f1aefe5b6705cb33f4bd82e0525efcd6c26658f26a15397696983262e
tokenizer-compat/tokenizer_config.json|8313|370f3e904d062c22c95d05e4e0d1249f5e7c7b7143efef594395d7166b4dc3f0
tokenizer-compat/vocab.json|6970804|af00aa80af1c7596b813f6f4123ffc70791aeafcf903f66dc5506cf8d93b7b42
tokenizer_config.json|7334|905ca410d792e6ac350c8b3047f49ea51ab5e9a2e83f054226a68cf458112d15
video_preprocessor_config.json|471|c84e9c5e79d3d05b7cdd19362a03d9b41cc1cc1af4c41b7ddabe399c1628a85a
"

# ---- serving --------------------------------------------------------------
MODEL_ALIAS_DEFAULT="qwen4-35b-a3b-aldrise8"
DEFAULT_PROFILE="coding"
SAMPLING_THINKING="per request; the server's own when unset (1.0 / 0.95 / 20)"

# Thinking. In V8.1's image the server loads the model's own tokenizer code,
# so a top-level reasoning_effort reaches the template, and a request that
# names none is served at high (measured on one DGX Spark, 2026-12-14 for
# V8.0.1 and 2026-12-16 for V8.1: low and high give different replies, none
# gives high's). The launcher's file in front of the server gives a request
# that names none this level, as for V5.9.2, so the two are served alike.
REASONING_EFFORT_DEFAULT="low"
REASONING_EFFORTS="default low high xhigh"

SMOKE_TIMEOUT=900
SERVER_START_TIMEOUT_DEFAULT=900
IDLE_TIMEOUT_DEFAULT=1800

# ---- client ---------------------------------------------------------------
DEFAULT_PROVIDER="qwen4-aldrise8-spark"
CONTEXT_LIMIT=131072
OUTPUT_LIMIT=32768

# ---- hooks ----------------------------------------------------------------
arch_advice() {
  warn " This combination's image holds binaries compiled for sm_121a (the GB10) only;"
  warn " sm_${1} has not been run by this repo."
}

low_memory_advice() {
  warn " V8.1 holds the NVFP4 checkpoint and its sidecars in memory; see profiles.tsv for"
  warn " what a start took on a DGX Spark. A smaller machine cannot run it."
}

combination_troubleshooting() {
  cat <<'TXT'
HTTP server out of memory at start   page cache: the launcher releases the weight files' pages while starting
Socket did not appear     the engine is still loading or failed: read its output above the message
Every reply thinks at length   the server was started with REASONING_EFFORT=default (the model's own is high)
A second request waits    by design in this profile: one stream (MAX_BATCH=1)
TXT
}
