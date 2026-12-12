#!/usr/bin/env bash
# Swift Qwen4-35B-A3B IQ4_XS  |  Ubuntu  |  RTX 4090 (24GB)  |  qwen4_fast (Docker), thinking budget, effort xhigh + pi
#
# A pointer, nothing more. The config lives in combinations/<this path>/ and
# every line of logic lives in lib/. Not yet run through this installer -- see its help.txt.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMBINATION="qwen/4/35b-a3b/ubuntu/nvidia4090/qwen4_fast-think-swift-pi"
. "${REPO_ROOT}/lib/bootstrap.sh"
