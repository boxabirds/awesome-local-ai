#!/usr/bin/env bash
# Swift-Qwen4-35B-A3B  |  macOS  |  128GB Apple silicon  |  MTPLX 3.0.1 (Swift fine-tune, pack built with Forge), effort xhigh + pi
#
# A pointer, nothing more. The config lives in combinations/<this path>/ and
# every line of logic lives in lib/. See its help.txt for what has been run.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMBINATION="qwen/4/35b-a3b/macos/128GB/mtplx-swift-pi"
. "${REPO_ROOT}/lib/bootstrap.sh"
