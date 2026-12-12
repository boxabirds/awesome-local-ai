# qwen4_fast (https://github.com/chenwainuo/qwen4_fast, Apache-2.0), release v0.3.1, as one image holding four builds
# of its engine. The project publishes no image. lib/qwen4_fast.sh builds this one only when the installer is
# run with Q4F_BUILD_IMAGE=1; an ordinary install uses an image that is already on the machine and compiles nothing.
#
#   /opt/q4f/bin/qwen4_fast_iq.release     the project's own release binary, checked against the SHA-256 on its release
#   /opt/q4f/bin/qwen4_fast_iq.src         the same source (the commit below), compiled here with the project's own
#                                          command: the control for the two builds that follow
#   /opt/q4f/bin/qwen4_fast_iq.cache       that source with prefix-cache.patch applied, compiled the same way
#   /opt/q4f/bin/qwen4_fast_iq.cachealign  that source with prefix-cache-aligned.patch applied, compiled the same way
#
# entrypoint.sh picks one with BUILD=release|src|cache|cachealign. The tools, tokenizer and drafter are the same for
# all four.
#
# prefix-cache.patch is the prompt-cache part, and only that part, of the unmerged pull request 6 to
# chenwainuo/qwen4_fast (head 663b24f9031252ceb441ae5dab495b60477dc6d6, Apache-2.0 like the project): the new file
# csrc/prefix_cache.cuh unchanged, and its changes to csrc/engine_iq.cu. The pull request's Windows memory mapping, its
# Windows guards and its changes to the Python tools are left out. It saves and restores about 73 MiB of the model's
# running state per slot in pinned system memory, so a request that begins with the tokens of the one before it does
# not read them again.
#
# prefix-cache-aligned.patch is the same cache with its checkpoint moved to a boundary the unpatched reading loop
# already reaches, so the prompt is read in the same chunks with and without the cache.
#
# thinking-budget.patch is a change to the server, not to the engine: tools/serve.py gains --thinking-budget N (and a
# request field, thinking_budget). When a reply's thinking reaches N tokens without ending, the server ends the
# thinking block itself and lets the model go on to its answer or tool call in the same reply, instead of the reply
# being cut off at its token limit with nothing but thinking in it. It is applied to the one server every build is
# served by. With no budget set (the default, 0) the server's replies are unchanged, so an image with it serves the
# four builds as an image without it does. The patch is the lab's own (Apache-2.0 like the project), written against
# the project's main branch, whose tools/serve.py is the same file as this release's; its tests (a fake engine, no GPU)
# are run when the image is built. It holds tools/serve.py and tools/test_thinking_budget.py only (the change's README
# section is left out: it describes a tree without the prefix cache, and two builds here have one).
#
# Everything fetched is pinned: the source by commit, the release binary, the drafter and the tokenizer by SHA-256, the
# three patches by SHA-256. lib/qwen4_fast.sh tags the image from the commit and the hash of this folder's files, so a
# change to any of them is a different image. The model's weights are not in the image: they are mounted read-only,
# and entrypoint.sh says how (a two-part GGUF repacked at start, or the project's own pack).
FROM nvidia/cuda:12.8.1-devel-ubuntu22.04 AS build
ARG REPO_COMMIT=719172b8bff436db943da9c11b0ec4f8fdcfb8af
ARG PATCH_SHA256=39686b5fa3facda5321266f8119fa842ad98d4c504ae0c1590acadf4761790e1
# Since 12 Dec 2026 prefix-cache-aligned.patch also fixes the drafter's ring after a resume (a checkpoint kept a ring
# that depended on the length of the prompt that took it, so a resumed read left a ring a cold read would not; replies
# were not affected, the drafter's acceptance was). The fix was checked on the project's main branch, where it was
# made; at this version it is the same three hunks, compiled but not yet run on a card. An image built before that
# date does not have it: its tag differs, because this file and the patch are part of the tag.
ARG ALIGNED_PATCH_SHA256=b7eeedad61bc4f25ca2f59a2b4d0f2f7d405943bb4cb03d75a8639f91ed125d7
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git && rm -rf /var/lib/apt/lists/*
RUN git init -q /src && cd /src && git remote add origin https://github.com/chenwainuo/qwen4_fast \
 && git fetch -q --depth 1 origin "${REPO_COMMIT}" && git checkout -q --detach FETCH_HEAD && test "$(git rev-parse HEAD)" = "${REPO_COMMIT}"
WORKDIR /src
# The project's own compile command for this binary (.github/workflows/build-release.yml at the commit above), unchanged.
RUN mkdir -p /out && test -f csrc/sampling.cuh && nvcc --version \
 && nvcc -O3 -std=c++17 --use_fast_math -Icsrc \
      -gencode arch=compute_80,code=sm_80 -gencode arch=compute_86,code=sm_86 -gencode arch=compute_89,code=sm_89 \
      -gencode arch=compute_90,code=sm_90 -gencode arch=compute_120,code=sm_120 \
      csrc/engine_iq.cu -lcublas -o /out/qwen4_fast_iq.src
COPY prefix-cache.patch /tmp/prefix-cache.patch
RUN echo "${PATCH_SHA256}  /tmp/prefix-cache.patch" | sha256sum -c - && git apply /tmp/prefix-cache.patch && test -f csrc/prefix_cache.cuh \
 && nvcc -O3 -std=c++17 --use_fast_math -Icsrc \
      -gencode arch=compute_80,code=sm_80 -gencode arch=compute_86,code=sm_86 -gencode arch=compute_89,code=sm_89 \
      -gencode arch=compute_90,code=sm_90 -gencode arch=compute_120,code=sm_120 \
      csrc/engine_iq.cu -lcublas -o /out/qwen4_fast_iq.cache
COPY prefix-cache-aligned.patch /tmp/prefix-cache-aligned.patch
RUN echo "${ALIGNED_PATCH_SHA256}  /tmp/prefix-cache-aligned.patch" | sha256sum -c - && git checkout -q -- csrc/engine_iq.cu && rm -f csrc/prefix_cache.cuh && git apply /tmp/prefix-cache-aligned.patch && test -f csrc/prefix_cache.cuh \
 && nvcc -O3 -std=c++17 --use_fast_math -Icsrc \
      -gencode arch=compute_80,code=sm_80 -gencode arch=compute_86,code=sm_86 -gencode arch=compute_89,code=sm_89 \
      -gencode arch=compute_90,code=sm_90 -gencode arch=compute_120,code=sm_120 \
      csrc/engine_iq.cu -lcublas -o /out/qwen4_fast_iq.cachealign \
 && ls -l /out && sha256sum /out/*

FROM nvidia/cuda:12.8.1-runtime-ubuntu22.04
ARG REPO_COMMIT=719172b8bff436db943da9c11b0ec4f8fdcfb8af
ARG RELEASE=v0.3.1
ARG BINARY_SHA256=5f9998407b4eb456cb81f1bf96e18e0cc6032adf810bb87dcc7b73c7651cd167
ARG HF_REPO=chenwainuo/Qwen4-35B-A3B-qwen4_fast
ARG HF_REVISION=19470ce0e2f23c891123b288879d9396980a437e
ARG DFLASH_SHA256=315ed661c82d1be9ca05885bb631689ac075f2e732137939a26d355168d4d208
ARG TOKENIZER_SHA256=acfb8b5f1aefe5b6705cb33f4bd82e0525efcd6c26658f26a15397696983262e
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git python3 python3-pip && rm -rf /var/lib/apt/lists/*
RUN git init -q /app && cd /app && git remote add origin https://github.com/chenwainuo/qwen4_fast \
 && git fetch -q --depth 1 origin "${REPO_COMMIT}" && git checkout -q --detach FETCH_HEAD && test "$(git rev-parse HEAD)" = "${REPO_COMMIT}"
WORKDIR /app
RUN curl -fsSLO "https://github.com/chenwainuo/qwen4_fast/releases/download/${RELEASE}/qwen4_fast-linux-x86_64.tar.gz" \
 && echo "${BINARY_SHA256}  qwen4_fast-linux-x86_64.tar.gz" | sha256sum -c - \
 && tar xzf qwen4_fast-linux-x86_64.tar.gz && rm qwen4_fast-linux-x86_64.tar.gz \
 && mkdir -p /opt/q4f/bin && mv qwen4_fast_iq /opt/q4f/bin/qwen4_fast_iq.release
RUN pip3 install --no-cache-dir tokenizers jinja2 numpy
# The tokenizer and the drafter (421 MB, Apache-2.0) are baked in, so a start downloads nothing.
RUN mkdir -p /opt/q4f/tokenizer-compat /opt/q4f/iq3_xxs && cd /opt/q4f \
 && for f in chat_template.jinja merges.txt tokenizer_config.json tokenizer.json vocab.json; do \
      curl -fsSL -o "tokenizer-compat/$f" "https://huggingface.co/${HF_REPO}/resolve/${HF_REVISION}/tokenizer-compat/$f"; done \
 && echo "${TOKENIZER_SHA256}  tokenizer-compat/tokenizer.json" | sha256sum -c - \
 && curl -fsSL -o iq3_xxs/dflash2_q4.q4iq "https://huggingface.co/${HF_REPO}/resolve/${HF_REVISION}/iq3_xxs/dflash2_q4.q4iq" \
 && echo "${DFLASH_SHA256}  iq3_xxs/dflash2_q4.q4iq" | sha256sum -c -
COPY --from=build /out/qwen4_fast_iq.src /out/qwen4_fast_iq.cache /out/qwen4_fast_iq.cachealign /opt/q4f/bin/
# The server's thinking budget (see the header): Python only, so nothing is compiled for it. The patch's own tests run
# here and a failure stops the build.
ARG THINK_PATCH_SHA256=95af55b6c9987aaa72b1224a667e16c05ec83aeb662e236b21556e5f2ecaadd4
COPY thinking-budget.patch /tmp/thinking-budget.patch
# The tests compare a budget of 0 with the server before the change, which they take from git as the merge base with
# a branch named main: this checkout is one detached commit, so the name is given to it here (the patch is applied to
# the working files and never committed, so that commit holds the unchanged server).
RUN echo "${THINK_PATCH_SHA256}  /tmp/thinking-budget.patch" | sha256sum -c - && git apply /tmp/thinking-budget.patch \
 && grep -q -- "--thinking-budget" tools/serve.py && git update-ref refs/heads/main HEAD && python3 tools/test_thinking_budget.py
# The entrypoint is named for the engine: a run's record takes the container's command line as the engine's own
# (benchmarks/spec-bench/harness/engine_settings.py, ENGINE_MARKERS), and answers --version from these two values.
ENV Q4F_RELEASE=${RELEASE} Q4F_COMMIT=${REPO_COMMIT}
COPY entrypoint.sh /opt/q4f/qwen4_fast-serve
RUN chmod 755 /opt/q4f/qwen4_fast-serve
ENTRYPOINT ["/opt/q4f/qwen4_fast-serve"]
