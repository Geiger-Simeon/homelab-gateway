#!/usr/bin/env bash
# checks homelab-backup-stream (ADR 0030) against stubs for occ, mariadb and mariadb-dump:
# stdout is a valid tar, the excludes hit only previews and upload caches, a failed dump ends
# with an error and leaves the nextcloud maintenance mode off
# usage: bash scripts/test-homelab-backup-stream.sh   (runs in ci, needs jq; touches nothing outside a temp dir)
set -euo pipefail

script="$(dirname "$0")/../configs/pi/usr/local/sbin/homelab-backup-stream"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
failed=0

ok() { echo "ok: $1"; }
fail() {
    echo "FAILED: $1"
    failed=1
}

# a fake root with a nextcloud data directory
root=$tmp/root
data=$root/mnt/data/nextcloud-data
mkdir -p "$root/etc" "$root/var/www/nextcloud/config" "$root/var/lib/homelab-portal" \
    "$data/appdata_abc/preview/1" "$data/user1/cache" "$data/user1/files/cache" "$data/user1/files/x/preview"
echo secret > "$root/etc/shadow"
echo '<?php' > "$root/var/www/nextcloud/config/config.php"
echo thumb > "$data/appdata_abc/preview/1/a.jpg"
echo chunk > "$data/user1/cache/upload.part"
echo kept > "$data/user1/files/cache/note.txt"
echo kept > "$data/user1/files/x/preview/photo.jpg"
echo "DATA_DIR=\"$tmp/data\"" > "$tmp/default"
mkdir -p "$tmp/data"

# stubs; switches are files in $tmp: dbdown, dumpfail, maint (maintenance mode is on)
mkdir "$tmp/bin"
cat > "$tmp/bin/runuser" << 'EOF'
#!/usr/bin/env bash
# runuser -u www-data -- php occ ...
shift 3
exec "$@"
EOF
cat > "$tmp/bin/php" << EOF
#!/usr/bin/env bash
shift
echo "occ \$*" >> "$tmp/occ.log"
case "\$1 \${2:-}" in
    "config:system:get datadirectory") echo /mnt/data/nextcloud-data ;;
    "config:system:get maintenance") if [[ -f $tmp/maint ]]; then echo true; else echo false; fi ;;
    "maintenance:mode --on") touch "$tmp/maint" ;;
    "maintenance:mode --off") rm -f "$tmp/maint" ;;
    "status --output=json") echo '{"versionstring":"31.0.0"}' ;;
esac
EOF
cat > "$tmp/bin/mariadb" << EOF
#!/usr/bin/env bash
[[ -f $tmp/dbdown ]] && { echo "ERROR 2002" >&2; exit 1; }
case "\$*" in
    *SHOW*) printf 'information_schema\nmysql\nnextcloud\nhomelab_portal\nsys\nperformance_schema\n' ;;
    *VERSION*) echo 10.11 ;;
esac
EOF
cat > "$tmp/bin/mariadb-dump" << EOF
#!/usr/bin/env bash
[[ -f $tmp/dumpfail ]] && { echo "dump failed" >&2; exit 2; }
echo "-- dump \$*"
EOF
chmod +x "$tmp/bin/"*

# the script with its fixed paths moved into the temp dir; the data directory check and the
# tar root point to the fake root
sed -e "s|/etc/default/homelab-backup|$tmp/default|" \
    -e "s|/run/homelab-backup.lock|$tmp/lock|" \
    -e "s|\[\[ -d \$datadir \]\]|[[ -d $root\$datadir ]]|" \
    -e "s|\[\[ -d /\$p \]\]|[[ -d $root/\$p ]]|" \
    -e "s|-C / |-C $root |" \
    "$script" > "$tmp/stream"
grep -q "$root" "$tmp/stream" || { echo "FAILED: path replacement in the script"; exit 1; }

run() { PATH="$tmp/bin:$PATH" bash "$tmp/stream" > "$tmp/out.tar" 2> "$tmp/err.log"; }

# normal run
rm -f "$tmp/occ.log"
if run && tar -tf "$tmp/out.tar" > "$tmp/list"; then
    ok "stream is a valid tar"
else
    fail "stream is a valid tar: $(cat "$tmp/err.log")"
fi
for p in homelab-backup/manifest.txt homelab-backup/mariadb.sql etc/shadow var/www/nextcloud/config/config.php \
    mnt/data/nextcloud-data/user1/files/cache/note.txt mnt/data/nextcloud-data/user1/files/x/preview/photo.jpg; do
    grep -qx "$p" "$tmp/list" && ok "contains $p" || fail "contains $p"
done
for p in mnt/data/nextcloud-data/appdata_abc/preview/1/a.jpg mnt/data/nextcloud-data/user1/cache/upload.part; do
    grep -qx "$p" "$tmp/list" && fail "excludes $p" || ok "excludes $p"
done
tar -xOf "$tmp/out.tar" homelab-backup/mariadb.sql | grep -q -- '--databases nextcloud homelab_portal' \
    && ok "dump has the non-system databases" || fail "dump has the non-system databases"
[[ ! -f $tmp/maint ]] && ok "maintenance mode off after the run" || fail "maintenance mode off after the run"
[[ ! -d $tmp/data/backup-staging ]] && ok "staging removed" || fail "staging removed"

# maintenance mode already on before: the script leaves it on
touch "$tmp/maint"
run || true
[[ -f $tmp/maint ]] && ok "maintenance mode set by someone else stays on" || fail "maintenance mode set by someone else stays on"
rm -f "$tmp/maint"

# failed dump
touch "$tmp/dumpfail"
if run; then fail "failed dump ends with an error"; else ok "failed dump ends with an error"; fi
[[ ! -f $tmp/maint ]] && ok "maintenance mode off after a failed dump" || fail "maintenance mode off after a failed dump"
[[ ! -d $tmp/data/backup-staging ]] && ok "staging removed after a failed dump" || fail "staging removed after a failed dump"
rm -f "$tmp/dumpfail"

# database down
touch "$tmp/dbdown"
if run; then fail "database down ends with an error"; else ok "database down ends with an error"; fi
rm -f "$tmp/dbdown"

# arguments (SSH_ORIGINAL_COMMAND never reaches the script, but sudo would pass arguments)
if PATH="$tmp/bin:$PATH" bash "$tmp/stream" id > /dev/null 2>&1; then
    fail "arguments are refused"
else
    ok "arguments are refused"
fi

exit "$failed"
