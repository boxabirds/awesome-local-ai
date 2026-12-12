#!/usr/bin/env bash
# Qwen4-35B-A3B UD-IQ4_XS  |  Ubuntu (DGX OS)  |  DGX Spark (GB10, 128GB)  |  tqLLM (Docker) + pi
#
# A pointer, nothing more. The config lives in combinations/<this path>/ and
# every line of logic lives in lib/. Not yet run through this installer -- see its help.txt.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMBINATION="qwen/4/35b-a3b/ubuntu/dgx-spark/tqllm-pi"
. "${REPO_ROOT}/lib/bootstrap.sh"
