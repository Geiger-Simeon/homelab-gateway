# shellcheck shell=bash
# shared helpers for setup-vps.sh and setup-pi.sh, sourced, not run

set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mWARN:\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }

require_root() {
    [[ $EUID -eq 0 ]] || die "run with sudo"
}

# values already in the environment win over .env (deploy.ps1 passes ips and keys that way)
load_env() {
    local env_file="${ENV_FILE:-$REPO_DIR/.env}" name
    local -A keep=()
    [[ -f $env_file ]] || die "$env_file missing, copy .env.example and fill it in"
    for name in $(tr -d '\r' < "$env_file" | grep -oE '^[A-Z_][A-Z0-9_]*='); do
        name=${name%=}
        [[ -n ${!name:-} ]] && keep[$name]=${!name}
    done
    set -a
    # strip CR, the file is usually edited on windows
    # shellcheck disable=SC1090
    . <(tr -d '\r' < "$env_file")
    set +a
    for name in "${!keep[@]}"; do
        printf -v "$name" '%s' "${keep[$name]}"
        export "${name?}"
    done
}

require_vars() {
    local v
    for v in "$@"; do
        [[ -n ${!v:-} ]] || die "$v is not set in .env"
    done
}

# asks for a secret only if it isn't in the environment already
# input is visible on purpose, pasting blind over ssh went wrong too often
ask_secret() {
    local var=$1 prompt=$2 value
    if [[ -z ${!var:-} ]]; then
        read -rp "$prompt: " value < /dev/tty
        # drop CR and surrounding spaces from pasting
        value=${value//$'\r'/}
        value=${value#"${value%%[![:space:]]*}"}
        value=${value%"${value##*[![:space:]]}"}
        [[ -n $value ]] || die "$var must not be empty"
        printf -v "$var" '%s' "$value"
    fi
}

# apt-get that waits up to 30 minutes while unattended-upgrades or apt-daily hold a lock
# (DPkg::Lock::Timeout doesn't cover the lock of apt-get update)
apt_run() {
    local err waiting=0 deadline=$((SECONDS + 1800))
    until err=$(apt-get "$@" 2>&1 > /dev/null); do
        if [[ $err != */lock* ]] || ((SECONDS >= deadline)); then
            printf '%s\n' "$err" >&2
            return 1
        fi
        [[ $waiting == 1 ]] || log "apt is locked, waiting for the automatic updates to finish"
        waiting=1
        sleep 5
    done
}

apt_install() {
    apt_run install -y -q "$@"
}

# copy a file only if it differs, returns 0 if something changed
put() {
    local src=$1 dst=$2 mode=${3:-0644}
    if [[ -f $dst ]] && cmp -s "$src" "$dst"; then
        return 1
    fi
    install -D -m "$mode" -o root -g root "$src" "$dst"
    log "updated $dst"
    return 0
}

# copy a repo config with the test values replaced, returns 0 if something changed
render() {
    local src=$1 dst=$2 mode=${3:-0644} tmp
    tmp=$(mktemp)
    sed -e "s/cloud\.homelab\.test/${NC_DOMAIN}/g" \
        -e "s/portal\.homelab\.test/${PORTAL_DOMAIN}/g" \
        -e "s/AllowUsers admin/AllowUsers ${ADMIN_USER}/" \
        "$src" > "$tmp"
    if put "$tmp" "$dst" "$mode"; then rm -f "$tmp"; return 0; fi
    rm -f "$tmp"
    return 1
}

setup_etckeeper() {
    if ! command -v etckeeper > /dev/null; then
        log "installing etckeeper"
        apt_install etckeeper
    fi
}

etckeeper_commit() {
    if etckeeper unclean; then
        etckeeper commit "$1" > /dev/null
        log "etckeeper: $1"
    fi
}

# version of a portal jar, maven writes it into the manifest
jar_version() { unzip -p "$1" META-INF/MANIFEST.MF | tr -d '\r' | sed -n 's/^Implementation-Version: //p'; }

# is version $1 newer than $2
newer() { [[ $1 != "$2" && $(printf '%s\n%s\n' "$1" "$2" | sort -V | tail -n 1) == "$1" ]]; }

# own key pair for wg-gw, the private key never leaves the host
wg_keys() {
    if [[ ! -f /etc/wireguard/wg-gw.key ]]; then
        log "generating wireguard keys"
        (umask 077 && wg genkey > /etc/wireguard/wg-gw.key)
        wg pubkey < /etc/wireguard/wg-gw.key > /etc/wireguard/wg-gw.pub
    fi
    # shellcheck disable=SC2034  # used by the setup scripts
    WG_OWN_PUBKEY=$(cat /etc/wireguard/wg-gw.pub)
    # /etc/wireguard is root only, deploy.ps1 reads the public key from here
    install -m 0644 /etc/wireguard/wg-gw.pub "$REPO_DIR/wg-gw.pub"
}

# preshared key for wg-gw, mixed into the handshake as a post-quantum layer (ADR 0023)
# created on the vps; the copy in ~/homelab-gateway is for deploy.ps1, which carries it to the pi
wg_psk_create() {
    local owner=${SUDO_USER:-root}
    if [[ ! -f /etc/wireguard/wg-gw.psk ]]; then
        log "generating wireguard preshared key"
        (umask 077 && wg genpsk > /etc/wireguard/wg-gw.psk)
    fi
    install -m 0600 -o "$owner" -g "$(id -gn "$owner")" /etc/wireguard/wg-gw.psk "$REPO_DIR/wg-gw.psk"
}

# pi side: the key from deploy.ps1 (~/homelab-gateway/wg-gw.psk), from WG_PSK or a prompt;
# an existing key stays when neither file nor WG_PSK is there
wg_psk_receive() {
    local src="$REPO_DIR/wg-gw.psk" psk tmp
    if [[ -f $src ]]; then
        psk=$(tr -d '\r\n' < "$src")
        rm -f "$src"
    elif [[ -f /etc/wireguard/wg-gw.psk && -z ${WG_PSK:-} ]]; then
        return
    else
        ask_secret WG_PSK "WireGuard preshared key (sudo cat /etc/wireguard/wg-gw.psk on the vps)"
        psk=$WG_PSK
    fi
    [[ $psk =~ ^[A-Za-z0-9+/]{43}=$ ]] || die "the preshared key is not a wireguard key (44 characters base64)"
    tmp=$(mktemp)
    printf '%s\n' "$psk" > "$tmp"
    put "$tmp" /etc/wireguard/wg-gw.psk 0600 || true
    rm -f "$tmp"
}

# writes wg-gw.conf from stdin (without the PrivateKey and PresharedKey values) and (re)starts the tunnel
wg_config() {
    local tmp
    tmp=$(mktemp)
    chmod 600 "$tmp"
    sed -e "s|^PrivateKey = .*|PrivateKey = $(cat /etc/wireguard/wg-gw.key)|" \
        -e "s|^PresharedKey = .*|PresharedKey = $(cat /etc/wireguard/wg-gw.psk)|" > "$tmp"
    if put "$tmp" /etc/wireguard/wg-gw.conf 0600; then
        systemctl enable -q wg-quick@wg-gw
        systemctl restart wg-quick@wg-gw
    else
        systemctl enable -q --now wg-quick@wg-gw
    fi
    rm -f "$tmp"
}

setup_nftables() {
    local src=$1
    nft -c -f "$src" || die "nftables syntax check failed for $src"
    if put "$src" /etc/nftables.conf; then
        nft -f /etc/nftables.conf
    fi
    systemctl enable -q --now nftables
}

setup_unattended_upgrades() {
    local host=$1
    apt_install unattended-upgrades
    put "$REPO_DIR/configs/$host/etc/apt/apt.conf.d/20auto-upgrades" /etc/apt/apt.conf.d/20auto-upgrades || true
    put "$REPO_DIR/configs/$host/etc/apt/apt.conf.d/52unattended-upgrades-local" /etc/apt/apt.conf.d/52unattended-upgrades-local || true
}

# key login has to work before password login goes away
setup_ssh() {
    local host=$1 home keys
    home=$(getent passwd "$ADMIN_USER" | cut -d: -f6)
    [[ -n $home ]] || die "user $ADMIN_USER doesn't exist"
    keys="$home/.ssh/authorized_keys"

    if [[ -n ${ADMIN_SSH_PUBKEY:-} ]] && ! grep -qF "$ADMIN_SSH_PUBKEY" "$keys" 2> /dev/null; then
        install -d -m 700 -o "$ADMIN_USER" -g "$ADMIN_USER" "$home/.ssh"
        echo "$ADMIN_SSH_PUBKEY" >> "$keys"
        chown "$ADMIN_USER:$ADMIN_USER" "$keys"
        chmod 600 "$keys"
        log "added ADMIN_SSH_PUBKEY to $keys"
    fi

    if ! grep -qE '^(ssh-|ecdsa-|sk-)' "$keys" 2> /dev/null; then
        warn "no key in $keys, sshd hardening skipped (password login stays on)"
        return
    fi

    if render "$REPO_DIR/configs/$host/etc/ssh/sshd_config.d/10-hardening.conf" /etc/ssh/sshd_config.d/10-hardening.conf; then
        sshd -t || die "sshd config invalid"
        systemctl reload ssh
    fi
}
