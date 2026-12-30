#!/usr/bin/env bash
# prints a hash over everything setup-pi.sh installs besides the portal itself
# the release workflow stores it in the release, setup-pi.sh on the pi; homelab-portal-update compares both (ADR 0033)
set -euo pipefail
export LC_ALL=C
cd "$(dirname "$0")/.."
find configs/pi configs/shared scripts/setup-pi.sh scripts/lib.sh -type f -print0 | sort -z \
    | xargs -0 sha256sum | sha256sum | cut -d' ' -f1
