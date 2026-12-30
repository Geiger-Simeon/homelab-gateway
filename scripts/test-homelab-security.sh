#!/usr/bin/env bash
# checks what homelab-security reads from the logs, apt, occ and github (ADR 0032)
# usage: bash scripts/test-homelab-security.sh   (runs in ci, needs jq)
set -euo pipefail

script="$(dirname "$0")/../configs/pi/usr/local/sbin/homelab-security"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failed=0

check() {
    local name=$1 actual=$2 expected=$3
    if [[ $actual == "$expected" ]]; then
        echo "ok: $name"
    else
        printf 'FAILED: %s\n  expected: %s\n  actual:   %s\n' "$name" "$expected" "$actual"
        failed=1
    fi
}

# hour (utc), message, address, optional day
audit() {
    jq -cn --arg time "$(date -u -d "${4:-yesterday}" +%Y-%m-%d)T$1:00:00+00:00" --arg message "$2" --arg ip "$3" \
        '{reqId: "x", level: 1, time: $time, remoteAddr: $ip, user: "--", app: "admin_audit", message: $message, userAgent: "Mozilla/5.0 Firefox/150.0"}'
}

# hour (local time +0100), request, status, address
access() {
    printf '%s - - [%s:%s:00:00 +0100] "GET %s HTTP/2.0" %s 512 "-" "curl/8.14"\n' \
        "$4" "$(LC_ALL=C date -u -d yesterday +%d/%b/%Y)" "$1" "$2" "$3"
}

run_logins() {
    OUT_DIR="$tmp" AUDIT_LOG="$tmp/audit.log" NGINX_LOG="$tmp/access.log" bash "$script" logins
}

{
    audit 08 'Login successful: "user-1"' 203.0.113.5
    # user_oidc sends the event twice
    audit 08 'Login successful: "user-1"' 203.0.113.5
    audit 09 'Login failed: "admin"' 198.51.100.7
    audit 10 'Login failed: "admin"' 198.51.100.7
    audit 11 'Login failed: "a" b"' 2001:db8::1
    audit 11 'Login failed: "old"' 198.51.100.7 '-5 days'
    audit 11 'Login successful: "occ"' 127.0.0.1
    audit 11 'Login attempt: "admin"' 198.51.100.7
    echo '{"message":"Login failed: broken'
} > "$tmp/audit.log"
{
    access 12 '/oauth2/callback?code=secret-code&state=x' 403 192.0.2.9
    access 13 '/oauth2/callback?code=x' 302 192.0.2.9
    access 14 '/apps/user_oidc/code?code=x' 403 192.0.2.9
    access 15 '/index.php/apps/files' 403 192.0.2.9
} > "$tmp/access.log"
run_logins
day=$(date -u -d yesterday +%Y-%m-%d)
check "logins" \
    "$(jq -r '.logins[] | "\(.service) \(.result) \(.account)|\(.ip) \(.attempts) \(.first) \(.last)"' "$tmp/logins.json")" \
    "NEXTCLOUD SUCCESS user-1|203.0.113.5 2 ${day}T08:00:00Z ${day}T08:00:00Z
NEXTCLOUD DENIED |192.0.2.9 1 ${day}T13:00:00Z ${day}T13:00:00Z
PORTAL DENIED |192.0.2.9 1 ${day}T11:00:00Z ${day}T11:00:00Z
NEXTCLOUD FAILED a\" b|2001:db8::1 1 ${day}T11:00:00Z ${day}T11:00:00Z
NEXTCLOUD FAILED admin|198.51.100.7 2 ${day}T09:00:00Z ${day}T10:00:00Z"
check "no codes from the access log" "$(grep -c secret-code "$tmp/logins.json" || true)" 0

for i in {1..150}; do audit 12 'Login failed: "admin"' "198.51.100.$i"; done >> "$tmp/audit.log"
run_logins
check "a flood keeps the successful login" "$(jq -r '"\(.logins | length) \(.logins[0].result)"' "$tmp/logins.json")" "101 SUCCESS"

rm "$tmp/audit.log" "$tmp/access.log"
run_logins
check "missing logs" "$(jq -c '[.sources[].state, (.logins | length)]' "$tmp/logins.json")" '["FAIL","FAIL",0]'

# apt-get, runuser and curl from here instead of the real ones
mkdir "$tmp/bin"
cat > "$tmp/bin/apt-get" <<'SH'
#!/bin/sh
echo 'Inst openssl [3.5.1-1] (3.5.1-1+deb13u1 Debian-Security:13/stable-security [arm64])'
echo 'Inst vim [9.1-1] (9.1-2 Debian:13.3/stable [arm64])'
SH
cat > "$tmp/bin/runuser" <<'SH'
#!/bin/sh
echo 'Nextcloud 33.0.9 is available. Get more information on how to update at https://docs.nextcloud.com.'
echo 'Update for calendar to version 6.1.0 is available.'
echo '2 updates available'
SH
cat > "$tmp/bin/curl" <<'SH'
#!/bin/sh
grep -q 'Bearer test-token' || exit 22
cat <<'JSON'
[{"number": 7, "html_url": "https://github.com/o/r/security/dependabot/7",
  "dependency": {"package": {"ecosystem": "maven", "name": "org.example:lib"}, "manifest_path": "portal/backend/pom.xml"},
  "security_advisory": {"summary": "Example"},
  "security_vulnerability": {"severity": "high", "first_patched_version": null}}]
JSON
SH
chmod +x "$tmp"/bin/*
run_vulnerabilities() {
    PATH="$tmp/bin:$PATH" OUT_DIR="$tmp" GITHUB_REPO=$1 GITHUB_TOKEN_FILE="$tmp/token" bash "$script" vulnerabilities
}

printf 'test-token' > "$tmp/token"
run_vulnerabilities o/r
check "vulnerabilities" \
    "$(jq -r '.vulnerabilities[] | "\(.id) \(.severity) \(.title) \(.fixedIn)"' "$tmp/vulnerabilities.json")" \
    "dependabot-7 HIGH org.example:lib null
debian-openssl null openssl 3.5.1-1+deb13u1
nextcloud-nextcloud null Nextcloud 33.0.9
nextcloud-calendar null calendar 6.1.0"
check "all sources checked" "$(jq -c '[.sources[].state]' "$tmp/vulnerabilities.json")" '["OK","OK","OK"]'

printf 'expired' > "$tmp/token"
run_vulnerabilities o/r 2> /dev/null
check "expired token" "$(jq -c '[.sources[].state]' "$tmp/vulnerabilities.json")" '["FAIL","OK","OK"]'
run_vulnerabilities ''
check "no github repo" "$(jq -c '[.sources[].state]' "$tmp/vulnerabilities.json")" '["OFF","OK","OK"]'

exit "$failed"
