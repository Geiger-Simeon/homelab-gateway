#!/usr/bin/env bash
# runs homelab-portal-update in a debian container with systemd and mariadb: updates, failures, power loss
# usage: bash scripts/test-portal-update.sh   (runs in ci, needs docker and a jdk)
# the portal is a small stand-in jar, github and cosign are stubs; IMAGE takes a prepared image instead of building one
set -euo pipefail

cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
box=portal-update-test-$$
trap 'docker rm -f "$box" > /dev/null 2>&1 || true; rm -rf "$tmp"' EXIT

if [[ -z ${IMAGE:-} ]]; then
    IMAGE=portal-update-test
    docker build -q -t "$IMAGE" - > /dev/null <<'EOF'
FROM debian:trixie
RUN apt-get update -q && DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends \
    systemd systemd-sysv mariadb-server openjdk-21-jre-headless curl jq unzip
CMD ["/sbin/init"]
EOF
fi

# answers 401 like the portal; Sql in the manifest plays the flyway migration, Crash a failing start
cat > "$tmp/Portal.java" <<'EOF'
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.jar.Manifest;

public class Portal {
    public static void main(final String[] args) throws Exception {
        final var in = Portal.class.getResourceAsStream("/META-INF/MANIFEST.MF");
        final var attributes = new Manifest(in).getMainAttributes();
        final String sql = attributes.getValue("Sql");
        if (sql != null) {
            new ProcessBuilder("mariadb", "-uhomelab_portal", "-p" + System.getenv("PORTAL_DB_PASSWORD"),
                    "homelab_portal", "-e", sql).inheritIO().start().waitFor();
        }
        if (attributes.getValue("Crash") != null) {
            throw new IllegalStateException("broken release");
        }
        int port = 8081;
        for (final String arg : args) {
            if (arg.startsWith("--server.port=")) {
                port = Integer.parseInt(arg.substring(14));
            }
        }
        final HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.createContext("/", exchange -> {
            exchange.sendResponseHeaders(401, -1);
            exchange.close();
        });
        server.start();
    }
}
EOF
javac --release 17 -d "$tmp/classes" "$tmp/Portal.java"

# version, last commit of the host files, version in release.json, more manifest lines
release() {
    local version=$1 host=$2 inner=$3 dir=$tmp/srv/v$1
    shift 3
    mkdir -p "$dir/files/browser" "$dir/files/start"
    printf '%s\n' "Main-Class: Portal" "Implementation-Version: $inner" "$@" > "$tmp/manifest"
    jar cfm "$dir/files/homelab-portal.jar" "$tmp/manifest" -C "$tmp/classes" .
    echo "$version" | tee "$dir/files/browser/index.html" > "$dir/files/start/index.html"
    echo "{\"version\": \"$inner\", \"hostCommit\": \"$host\"}" > "$dir/files/release.json"
    tar -czf "$dir/homelab-portal.tar.gz" -C "$dir/files" .
    touch "$dir/homelab-portal.tar.gz.sigstore.json"
}
release 1.0.0 old 1.0.0
release 1.1.0 old 1.1.0 "Sql: ALTER TABLE recipe ADD COLUMN IF NOT EXISTS note VARCHAR(20)"
release 1.2.0 deployed 1.2.0 "Sql: DROP TABLE recipe" "Crash: yes"
release 1.3.0 newer 1.3.0
release 1.4.0 deployed 1.0.0
release 1.5.0 deployed 1.5.0

docker run -d --name "$box" --privileged --cgroupns=private --tmpfs /run --tmpfs /tmp "$IMAGE" /sbin/init > /dev/null
in_box() { docker exec -i "$box" bash -c "$1"; }
docker cp -q "$tmp/srv" "$box:/srv/releases"
docker cp -q configs/pi/usr/local/sbin/homelab-portal-update "$box:/usr/local/sbin/"
for unit in homelab-portal homelab-portal-update; do
    docker cp -q "configs/pi/etc/systemd/system/$unit.service" "$box:/etc/systemd/system/"
done

in_box 'cat > /usr/local/bin/curl' <<'EOF'
#!/bin/bash
# https goes to /srv/releases, the rest to the real curl
url=${*: -1}
[[ $url == https://* ]] || exec /usr/bin/curl "$@"
if [[ $url == https://api.github.com/* ]]; then
    echo "{\"tag_name\": \"v$(cat /srv/latest)\"}"
    exit
fi
while [[ $1 != -o ]]; do shift; done
cp "/srv/releases/${url#*/download/}" "$2"
EOF
in_box 'cat > /usr/local/bin/cosign' <<'EOF'
#!/bin/bash
[[ ! -f /srv/bad-signature && $* == *"/release.yml@refs/heads/main"* ]]
EOF
in_box 'set -e
    chmod 755 /usr/local/bin/curl /usr/local/bin/cosign /usr/local/sbin/homelab-portal-update
    for _ in {1..60}; do mariadb -e "SELECT 1" > /dev/null 2>&1 && break; sleep 1; done
    useradd --system --no-create-home homelab-portal
    mkdir -p /etc/homelab-portal /opt/homelab-portal /var/www /var/lib/homelab-portal-update
    touch /etc/homelab-portal/portal.env
    echo "PORTAL_DB_PASSWORD=\"test\"" > /etc/homelab-portal/db.env
    printf "REPO=\"owner/repo\"\nSTABLE_SECONDS=1\n" > /etc/default/homelab-portal-update
    printf "deployed\nold\n" > /var/lib/homelab-portal-update/deployed-commits
    mariadb -e "CREATE DATABASE homelab_portal; GRANT ALL ON homelab_portal.* TO homelab_portal@localhost IDENTIFIED BY \"test\";
        CREATE TABLE homelab_portal.recipe (name VARCHAR(20)); INSERT INTO homelab_portal.recipe VALUES (\"first\")"
    cp /srv/releases/v1.0.0/files/homelab-portal.jar /opt/homelab-portal/
    cp -r /srv/releases/v1.0.0/files/browser /var/www/portal
    cp -r /srv/releases/v1.0.0/files/start /var/www/start
    systemctl daemon-reload
    systemctl start homelab-portal'

failed=0
# expected exit code, command for homelab-portal-update
run() {
    local expected=$1 rc=0
    shift
    in_box "homelab-portal-update $*" > "$tmp/out" 2>&1 || rc=$?
    [[ $rc == "$expected" ]] || { echo "FAILED: exit code $rc instead of $expected"; cat "$tmp/out"; failed=1; }
}
# name, expected "version, page, start page, recipes, portal status, candidate port closed, no marker"
check() {
    local name=$1 expected=$2 actual
    actual=$(in_box '
        for _ in {1..20}; do code=$(/usr/bin/curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8081/); [[ $code == 401 ]] && break; sleep 1; done
        echo "$(unzip -p /opt/homelab-portal/homelab-portal.jar META-INF/MANIFEST.MF | tr -d "\r" | sed -n "s/^Implementation-Version: //p")" \
            "$(cat /var/www/portal/index.html)" "$(cat /var/www/start/index.html)" \
            "$(mariadb -N homelab_portal -e "SELECT GROUP_CONCAT(name) FROM recipe" 2>&1)" "$code" \
            "$(ls /run/systemd/system/homelab-portal.service.d /var/lib/homelab-portal-update/in-progress 2> /dev/null | grep -c "candidate\|in-progress")"')
    if [[ $actual == "$expected 401 0" ]]; then
        echo "ok: $name"
    else
        printf 'FAILED: %s\n  expected: %s\n  actual:   %s\n' "$name" "$expected 401 0" "$actual"
        cat "$tmp/out"
        failed=1
    fi
}
latest() { in_box "echo $1 > /srv/latest"; }
write() { in_box "mariadb homelab_portal -e \"INSERT INTO recipe (name) VALUES ('$1')\""; }
# waits until the candidate answers, then does something to the updater
interrupt() {
    # a child of an updater killed before may still hold the lock for a second
    in_box "flock /run/lock/homelab-portal-update.lock true
        homelab-portal-update retry > /dev/null 2>&1 & pid=\$!
        until /usr/bin/curl -s http://127.0.0.1:18081/; do sleep 0.1; done
        $1"
}

latest 1.0.0; run 0; check "same version, nothing to do" "1.0.0 1.0.0 1.0.0 first"
# through the unit once, with its sandbox
latest 1.1.0; in_box 'systemctl start homelab-portal-update' || failed=1; check "update with a migration" "1.1.0 1.1.0 1.1.0 first"
write second
run 0 rollback; check "rollback keeps entries made since the update" "1.0.0 1.0.0 1.0.0 first,second"
run 0; check "a rolled back version isn't installed again" "1.0.0 1.0.0 1.0.0 first,second"
run 0 retry; check "retry installs it again" "1.1.0 1.1.0 1.1.0 first,second"
latest 1.2.0; run 1; check "broken release that drops a table comes back" "1.1.0 1.1.0 1.1.0 first,second"
run 0; check "a failed version isn't tried again" "1.1.0 1.1.0 1.1.0 first,second"
latest 1.3.0; run 0; check "release with newer host files waits for deploy.ps1" "1.1.0 1.1.0 1.1.0 first,second"
latest 1.4.0; run 1; check "old build under a new tag is refused" "1.1.0 1.1.0 1.1.0 first,second"
latest 1.5.0
in_box 'touch /srv/bad-signature'; run 1; check "unknown origin is refused" "1.1.0 1.1.0 1.1.0 first,second"
in_box 'rm /srv/bad-signature'
run 0 test-rollback; check "test-rollback" "1.1.0 1.1.0 1.1.0 first,second"
# /run is empty after a power loss, the marker is still there
interrupt 'kill -9 $pid; systemctl kill -s KILL homelab-portal; rm -r /run/systemd/system/homelab-portal.service.d
    mariadb homelab_portal -e "DROP TABLE recipe"; systemctl daemon-reload; systemctl reset-failed; systemctl start homelab-portal'
check "power loss during an update" "1.1.0 1.1.0 1.1.0 first,second"
interrupt 'kill $pid; wait $pid || true'; check "updater stopped during an update" "1.1.0 1.1.0 1.1.0 first,second"
run 0 retry; check "update after all of this" "1.5.0 1.5.0 1.5.0 first,second"

exit "$failed"
