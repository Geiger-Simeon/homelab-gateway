# 26. Push the VPS status to the Pi through the tunnel

Date: 2026-12-10

## Status

Accepted

## Context

The system panel in the portal shows values from the Pi (services, tunnel, certificate, updates, load, memory, disks, uptime), written by `homelab-status.timer` into a file the portal reads. The same values from the VPS belong next to them. The portal runs on the Pi, so the VPS values have to get there.

The tunnel rules so far: the Pi never opens connections to the VPS (`iifname "wg-gw" drop` on the VPS, ADR 0007), the VPS only reaches the Pi on 443 (nftables on the Pi).

- Pi pulls from the VPS (HTTP or SSH over the tunnel): needs a new open port or an SSH key with a forced command on the VPS, and breaks the rule that the Pi never connects to the VPS
- separate monitoring agent (e.g. node exporter) on the VPS: one more daemon and port for a few values; full monitoring is postponed
- VPS pushes to the Pi over the existing 443 path: no new port, no new daemon, no key

## Decision

- the same script `homelab-status` runs on both hosts (`HOST` in `/etc/default/homelab-status`), every 5 minutes
- the VPS sends its values as JSON with `curl --haproxy-protocol` and an HTTP `PUT` to `https://vps-status.internal/vps.json` on `10.99.0.2:443`
- on the Pi, nginx has its own server for that name (`vps-status.conf`): only `PUT` on `/vps.json`, `allow 10.99.0.1; deny all;` on the address from the PROXY header, at most 16 KB, written by the `dav` module into `/var/lib/homelab-status/`
- the name is not in the VPS SNI map, so traffic from the internet never reaches it; a request with another SNI but this `Host` header carries the client's address in the PROXY header and gets `403`
- the certificate for the name is self-signed and the VPS doesn't check it: WireGuard already authenticates both ends
- the Pi's `homelab-status` takes only known fields, short strings and at most 12 checks from the file; older than 15 minutes or missing, the panel shows one `FAIL` check for the VPS instead

## Consequences

- VPS values in the portal without a new port, daemon or key; the Pi still never connects to the VPS
- a compromised VPS can write wrong status values; it already sees all traffic metadata, and the values are only displayed
- a VPS that is down shows up twice: tunnel `Getrennt` and the VPS values marked as outdated
- the Pi's nginx needs the `dav` module (part of the Debian `nginx` package, check with `nginx -V`)
