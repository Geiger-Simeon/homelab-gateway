# 23. Add a preshared key to the WireGuard tunnel

Date: 2026-12-05

## Status

Accepted

## Context

In December 2026 the NSA pushed for an immediate move to post-quantum cryptography. What is known so far doesn't break anything in this setup, but the key exchanges were checked:

- TLS browser to Pi: the Pi already negotiates the hybrid group `X25519MLKEM768` (checked from the VPS with OpenSSL 3.5: `Negotiated TLS1.3 group: X25519MLKEM768`)
- SSH: current OpenSSH uses a hybrid key exchange by default
- WireGuard `wg-gw`: the handshake only uses X25519, nothing post-quantum. The tunnel carries TLS, so content stays protected either way; open would be the PROXY protocol header (client IP) and the metadata

WireGuard itself has no post-quantum key exchange. Its optional preshared key is a symmetric 256-bit value mixed into the handshake; without it, breaking X25519 is not enough to decrypt recorded tunnel traffic.

- a separate post-quantum VPN (e.g. Rosenpass) next to WireGuard: one more daemon on both hosts for a tunnel that only carries TLS
- leave it as it is: the risk is small, but the change is cheap

## Decision

- `wg-gw` gets a preshared key, created once on the VPS with `wg genpsk` (`/etc/wireguard/wg-gw.psk`, `0600 root`)
- `deploy.ps1` carries it to the Pi over SSH, in memory only, and deletes the copies in `~/homelab-gateway` on both hosts at the end
- without `deploy.ps1`, `setup-pi.sh` asks for it on the terminal (or takes `WG_PSK`)

## Consequences

- recorded tunnel traffic can't be decrypted by breaking X25519 alone
- the preshared key is the only key that leaves the machine it was created on; it is a shared secret, so both hosts need the same value
- changing the key means: delete `/etc/wireguard/wg-gw.psk` on the VPS and run `deploy.ps1` again
- an existing tunnel needs one `deploy.ps1` run on both hosts; until the Pi has the key, the handshake fails
