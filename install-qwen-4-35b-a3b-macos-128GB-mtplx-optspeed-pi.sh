#!/usr/bin/env bash
# Qwen4-35B-A3B  |  macOS  |  128GB Apple silicon  |  MTPLX 3.0.0 (Optimized-Speed pack) + pi
#
# A pointer, nothing more. The config lives in combinations/<this path>/ and
# every line of logic lives in lib/. Not run by this repo yet -- see its help.txt.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMBINATION="qwen/4/35b-a3b/macos/128GB/mtplx-optspeed-pi"
. "${REPO_ROOT}/lib/bootstrap.sh"
