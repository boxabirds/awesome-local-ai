#!/usr/bin/env bash
# ThinkingCap Qwen4-35B-A3B IQ4_XS  |  Ubuntu  |  RTX 4090 (24GB)  |  qwen4_fast (Docker) + pi
#
# A pointer, nothing more. The config lives in combinations/<this path>/ and
# every line of logic lives in lib/. Never run on a GPU -- see its help.txt.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMBINATION="qwen/4-thinkingcap/35b-a3b/ubuntu/nvidia4090/qwen4_fast-pi"
. "${REPO_ROOT}/lib/bootstrap.sh"
