#!/usr/bin/env bash
# checks how homelab-status takes over the values the vps sends (trust boundary, ADR 0026)
# usage: bash scripts/test-homelab-status.sh   (runs in ci, needs jq; system values of the runner are ignored)
set -euo pipefail

script="$(dirname "$0")/../configs/shared/usr/local/sbin/homelab-status"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failed=0

# vps file content, expected "id state value" lines of the VPS group, optional age of the file
check() {
    local name=$1 content=$2 expected=$3 written=${4:-now} actual
    if [[ -n $content ]]; then
        printf '%s' "$content" > "$tmp/vps.json"
        touch -d "$written" "$tmp/vps.json"
    else
        rm -f "$tmp/vps.json"
    fi
    HOST=pi DATA_DIR=/ STATUS_FILE="$tmp/status.json" VPS_FILE="$tmp/vps.json" bash "$script" 2> /dev/null
    actual=$(jq -r '.checks[] | select(.group == "VPS") | "\(.id) \(.state) \(.value)"' "$tmp/status.json")
    if [[ $actual == "$expected" ]]; then
        echo "ok: $name"
    else
        printf 'FAILED: %s\n  expected: %s\n  actual:   %s\n' "$name" "$expected" "$actual"
        failed=1
    fi
}

now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
ahead=$(date -u -d '+1 year' +%Y-%m-%dT%H:%M:%SZ)
old=$(date -d '-20 min' +%s)

check "fresh file" \
    '{"generatedAt":"'"$now"'","checks":[{"id":"cpu","label":"CPU-Last","value":"3 %","state":"OK"}]}' \
    "cpu OK 3 %"
check "invalid checks are dropped" \
    '{"generatedAt":"'"$now"'","checks":[{"id":"cpu","label":"CPU-Last","value":"3 %","state":"OK"},
      {"id":"BAD","label":"l","value":"v","state":"OK"},{"id":"x","label":"l","value":"v","state":"MAYBE"},
      {"id":"y","label":"l","value":"'"$(printf 'v%.0s' {1..61})"'","state":"OK"},{"id":"z","label":"l","state":"OK"}]}' \
    "cpu OK 3 %"
check "group from the vps is replaced" \
    '{"generatedAt":"'"$now"'","checks":[{"id":"cpu","label":"CPU-Last","value":"3 %","state":"OK","group":"Pi"}]}' \
    "cpu OK 3 %"
check "at most 12 checks" \
    '{"generatedAt":"'"$now"'","checks":['"$(for i in {1..13}; do printf '{"id":"c","label":"l","value":"%s","state":"OK"},' "$i"; done | sed 's/,$//')"']}' \
    "$(for i in {1..12}; do echo "c OK $i"; done)"
# the age comes from the file, a vps clock a year ahead doesn't keep it fresh
check "old file" \
    '{"generatedAt":"'"$ahead"'","checks":[]}' \
    "vps FAIL Keine Daten seit $(date -d "@$old" '+%d.%m. %H:%M')" \
    "@$old"
check "broken file" 'not json' "vps FAIL Ungültige Daten"
check "no file" "" "vps FAIL Keine Daten"

exit "$failed"
