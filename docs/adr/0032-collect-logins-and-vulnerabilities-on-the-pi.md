# 32. Collect logins and vulnerabilities on the Pi

Date: 2026-12-27

## Status

Accepted

## Context

A phone notification and a small display at home should show logins from unknown devices, failed logins and open vulnerabilities. Both need the same data, so it is collected once. The checks in CI run before a deployment, a vulnerability found later in a package that is already running doesn't show up there.

- the display could ask GitHub and the server itself: tokens on a microcontroller, and nothing for the phone
- fail2ban, CrowdSec or a log stack (Loki, Grafana): more services on the Pi, and none of them knows which device belongs to the user
- known addresses instead of known devices: the address of a phone changes all the time

## Decision

- `homelab-security` runs as root on the Pi and writes two files the portal reads, like the system status: logins every minute, vulnerabilities every hour
- Nextcloud logins come from its `admin_audit` app (account, address, browser), denied logins of the portal and of `user_oidc` from the nginx access log
- the portal recognizes a browser by its own cookie (`__Host-hl_device`, random, only the hash is stored). A signed-in request without it is a new device, checked before the role
- a Nextcloud login is known if browser and network (`/24`, `/48`) are, or if a confirmed portal device uses the same ones; for the sync apps the app alone counts, a phone changes networks all the time
- the first portal device of a user is trusted, every other one stays open until it is confirmed from a trusted one, so an intruder can't confirm the own login
- vulnerabilities: Dependabot alerts with a fine-grained token (this repository, alerts read-only), pending Debian security updates, Nextcloud updates
- a source that couldn't be checked is reported, it must not look like "nothing found"

## Consequences

- wrong passwords at Microsoft are not visible, only Entra sees them, and reading its sign-in logs through the API needs Entra ID P1
- a copied device cookie or a sync app with the same name and a stolen app password isn't noticed
- a cleared cookie or a private window counts as a new device
- Dependabot looks at `main`, not at the version that is deployed
- `audit.log` on the data disk also logs file access, Nextcloud rotates it at 100 MB
- addresses and browsers of logins are stored, failed ones for 30 days
- the GitHub token expires after a year at the latest, then `dependabot` is reported as failed
