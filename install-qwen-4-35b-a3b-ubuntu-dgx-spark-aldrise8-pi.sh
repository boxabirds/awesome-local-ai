#!/usr/bin/env bash
# Qwen4-35B-A3B NVFP4 + ALDRISE V8 sidecars  |  Ubuntu (DGX OS)  |  DGX Spark (GB10, 128GB)  |  ALDRISE Engine V8.1 (Docker) + pi
#
# A pointer, nothing more. The config lives in combinations/<this path>/ and
# every line of logic lives in lib/. Not the unmodified model -- see its help.txt.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMBINATION="qwen/4/35b-a3b/ubuntu/dgx-spark/aldrise8-pi"
. "${REPO_ROOT}/lib/bootstrap.sh"
