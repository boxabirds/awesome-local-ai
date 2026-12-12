#!/usr/bin/env bash
# Qwen4-35B-A3B UD-IQ4_XS  |  DGX OS (Ubuntu 24.04)  |  DGX Spark 128GB  |  llama.cpp b12973 (CUDA) + pi
#
# A pointer, nothing more. The config lives in combinations/<this path>/ and
# every line of logic lives in lib/. Not yet run through this installer -- see its help.txt.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMBINATION="qwen/4/35b-a3b/ubuntu/dgx-spark/llamacpp-pi"
. "${REPO_ROOT}/lib/bootstrap.sh"
