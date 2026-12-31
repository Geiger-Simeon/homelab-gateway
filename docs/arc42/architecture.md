# homelab-gateway: Architecture

Structure based on the [arc42](https://arc42.org) template (version 9.1-EN) by Dr. Peter Hruschka, Dr. Gernot Starke and contributors.

Related documents:

- [`docs/NOTES.md`](../NOTES.md): shell commands, source for the setup scripts
- [`scripts/`](../../scripts/): `setup-vps.sh`, `setup-pi.sh`, `deploy.ps1`, `backup-setup.ps1` and `backup-pi.ps1` (backup to the PC)
- [`docs/Manual_Setup.md`](../Manual_Setup.md): steps that can't be scripted, verification
- [`docs/adr/`](../adr/): architecture decision records

# 1. Introduction and Goals

## Requirements Overview

- browser access to the Nextcloud on the home Raspberry Pi from any device, including devices that aren't mine
- no VPN or client certificate needed on the client
- login through an external identity provider, no self-built authentication
- only explicitly allowed users get in

## Quality Goals

| Priority | Goal            | Meaning                                                                      |
|----------|-----------------|------------------------------------------------------------------------------|
| 1        | Confidentiality | nobody except the Pi can read content, including the VPS provider            |
| 2        | Isolation       | the public entry point must not reach anything in the home LAN except Nextcloud |
| 3        | Access control  | only assigned users can log in, with MFA                                     |
| 4        | Reproducibility | the whole setup can be rebuilt from the repo                                 |

## Stakeholders

| Role               | Expectations                                                              |
|--------------------|---------------------------------------------------------------------------|
| Owner / admin      | reliable access, low maintenance, setup is reproducible and documented    |
| Invited users      | simple browser login (planned, not yet)                                    |
| Flatmates          | their devices in the shared LAN are not exposed by the setup              |
| VPS provider       | not trusted with content                                                   |

# 2. Architecture Constraints

- the Pi sits behind CGNAT, it can't be reached from the internet directly
- the home LAN is shared with flatmates
- no credit or debit card for cloud accounts (rules out Azure free account, AWS paid plan)
- budget: one small VPS (netcup VPS pico, 12 months minimum term), free tiers otherwise
- no public website with an imprint, the home address must not be published
- Entra ID Free: no group-based app assignment, no Conditional Access
- everything is tested in local VMs before the VPS is bought and before the real Pi is touched

# 3. Context and Scope

## Business Context

```mermaid
flowchart LR
    user[User with browser] -->|files, calendar, contacts| nc[homelab-gateway + Nextcloud]
    nc -->|login| entra[Microsoft Entra ID]
    user -->|login + MFA| entra
```

| Partner            | Interface                                                  |
|--------------------|------------------------------------------------------------|
| User               | web browser; Nextcloud desktop/mobile apps via Login Flow v2 and app passwords |
| Microsoft Entra ID | OpenID Connect identity provider                           |

## Technical Context

```mermaid
flowchart LR
    browser[Browser] -->|HTTPS 443| vps[VPS]
    vps -->|WireGuard UDP 51820, initiated by the Pi| pi[Raspberry Pi]
    browser -->|HTTPS| entra[login.microsoftonline.com]
    pi -->|HTTPS, token request| entra
```

| Channel                      | Direction                    | Content                                      |
|------------------------------|------------------------------|----------------------------------------------|
| HTTPS 443 on the VPS         | browser to VPS               | TLS, passed through unchanged                 |
| WireGuard UDP 51820          | Pi connects to VPS           | tunnel `wg-gw`, `10.99.0.0/24`               |
| HTTPS to Entra               | browser to Entra             | login page, MFA                               |
| HTTPS to Entra               | Pi to Entra (via home router) | code-for-token exchange with client secret  |

# 4. Solution Strategy

| Goal                    | Approach                                                                                   |
|-------------------------|--------------------------------------------------------------------------------------------|
| Reachable despite CGNAT | small VPS as public entry point, Pi builds an outgoing WireGuard tunnel to it              |
| Confidentiality         | TLS passthrough on the VPS, TLS terminates on the Pi                                       |
| Isolation               | tunnel only allows the peer `/32`, no IP forwarding, nftables on both hosts: the Pi accepts only the proxy port from the VPS, the VPS accepts nothing new from the tunnel |
| Access control          | OIDC login via Entra ID handled by Nextcloud (`user_oidc`), assignment required, MFA       |
| Reproducibility         | manual exploration in VMs, commands logged in `NOTES.md`, then idempotent setup scripts per host |

# 5. Building Block View

## Whitebox Overall System

| Building block     | Host | Responsibility                                                   | Status       |
|--------------------|------|------------------------------------------------------------------|--------------|
| WireGuard server   | VPS  | endpoint of the tunnel, listens on UDP 51820                     | done (VM)    |
| Firewall           | VPS  | nftables, only SSH, 443 and WireGuard, nothing new from the tunnel, rate limits for new SSH and HTTPS connections per IP | done (VM)  |
| TCP/TLS proxy      | VPS  | nginx `stream` with `ssl_preread`, forwards 443 for known hostnames (`cloud`, `portal`, the bare domain) into the tunnel, adds the PROXY header, limits open connections per IP | done (VM) |
| WireGuard client   | Pi   | connects to the VPS, keepalive 25 s, preshared key ([ADR 0023](../adr/0023-add-a-preshared-key-to-the-wireguard-tunnel.md)) | done (VM)    |
| Firewall           | Pi   | nftables, from the tunnel only 443 from the VPS, SSH only from the LAN | done (VM) |
| Reverse proxy      | Pi   | nginx, reads the PROXY header, TLS termination, certificate, forwards to Nextcloud and the portal, serves the start page on the bare domain ([ADR 0021](../adr/0021-redirect-the-bare-domain-to-the-portal.md), [ADR 0024](../adr/0024-serve-a-public-start-page-on-the-bare-domain.md)) | done (VM) |
| Certificate        | Pi   | `*.<domain>` and `<domain>` in one certificate from Let's Encrypt, DNS-01 through a deSEC subzone (`_acme-challenge` is a CNAME into it), lego from Debian, daily timer with a hook that copies it for nginx; `.test` names keep a self-signed one ([ADR 0020](../adr/0020-get-the-certificate-with-dns-01-through-desec.md)) | done (VM, real domain) |
| Nextcloud          | Pi   | application, data on the separate data disk                      | done (VM), exists on the real Pi |
| `user_oidc`        | Pi   | OIDC login against Entra ID, maps app roles to groups, rejects users without an `nc-` role | done (VM) |
| Portal frontend    | Pi   | Angular start page, tiles per app role, system overview for `portal-admin`, served by nginx as static files | done (VM) |
| Start page         | Pi   | public Angular page on the bare domain, only a login button to the portal, served by nginx as static files ([ADR 0024](../adr/0024-serve-a-public-start-page-on-the-bare-domain.md)) | open |
| Portal API         | Pi   | Spring Boot on `127.0.0.1:8081`, Spring Security resource server that validates the Entra ID token forwarded by oauth2-proxy, service status, system status file | done (VM) |
| System status      | both | `homelab-status.timer` every 5 minutes as root: units, pending updates, load, memory, disks, uptime; on the Pi also tunnel handshake, certificate expiry, temperature. The VPS sends its values to the Pi with a `PUT` through the tunnel ([ADR 0026](../adr/0026-push-the-vps-status-to-the-pi-through-the-tunnel.md)), the Pi writes both into `/var/lib/homelab-portal/system-status.json`; the portal only reads it | done (code), not tested on the VMs |
| Security monitoring | Pi  | `homelab-security` as root: every minute logins and failed logins from the Nextcloud and nginx logs, every hour Dependabot alerts, Debian security updates and Nextcloud updates, as JSON files for the portal. The portal recognizes devices by a cookie, keeps the logins in its database and serves both at `/api/security` ([ADR 0032](../adr/0032-collect-logins-and-vulnerabilities-on-the-pi.md)) | done (code), not tested on the VMs |
| Recipe book        | Pi   | route `/rezepte` of the portal: list with search and filters, detail with servings scaling, create, edit, delete, photo per recipe, shopping list and kcal filters per user; free tags, fixed units, amounts in the steps scale with the servings, import from a Markdown file ([ADR 0025](../adr/0025-build-own-apps-into-the-portal-with-mariadb.md), [ADR 0031](../adr/0031-use-free-tags-in-the-recipe-book.md)) | done (local) |
| Portal database    | Pi   | MariaDB database `homelab_portal` next to `nextcloud`, schema through Flyway in the portal API | done (local) |
| Auth proxy         | Pi   | oauth2-proxy on `127.0.0.1:4180` in front of the portal (later own apps), login against the Entra app "portal", sessions in Redis, only users with a portal app role ([ADR 0019](../adr/0019-put-oauth2-proxy-in-front-of-the-portal.md)) | done (VM) |

# 6. Runtime View

## Login

```mermaid
sequenceDiagram
    participant B as Browser
    participant V as VPS
    participant P as Pi (proxy + Nextcloud)
    participant E as Entra ID
    B->>V: TLS to :443
    V->>P: forward through wg-gw, unchanged
    P-->>B: redirect to Entra
    B->>E: login + MFA
    E-->>B: redirect with authorization code
    B->>V: request with code
    V->>P: forward through wg-gw
    P->>E: exchange code for tokens (client secret)
    E-->>P: ID token
    P-->>B: Nextcloud session
```

Notable:

- the VPS only sees encrypted TLS, never the code, tokens or content
- the token exchange runs from the Pi directly to Entra, not through the VPS
- Entra rejects unassigned users before a code is issued (AADSTS50105), Global Admins excepted (see section 11)
- Nextcloud then rejects everyone without an `nc-` app role in the ID token, which covers the Global Admin ([ADR 0013](../adr/0013-restrict-the-nextcloud-login-to-users-with-an-app-role.md))
- `/login` redirects straight to Entra, the local admin uses `/login?direct=1`

## Desktop client and WebDAV

- the client starts Login Flow v2, the user logs in through the browser as above, Nextcloud issues an app password to the client
- the client then syncs over WebDAV with that app password, through the same path (VPS, tunnel, Pi), no VPN on the client
- the app password doesn't depend on Entra; it's revoked in Nextcloud (user settings or `occ user:auth-tokens:delete`)

# 7. Deployment View

## Infrastructure Level 1

| Node         | Production                            | Test                   | Tunnel IP  |
|--------------|---------------------------------------|------------------------|------------|
| VPS          | netcup VPS pico (not bought yet)      | VM `vps`, Debian 13    | 10.99.0.1  |
| Raspberry Pi | Pi, OS on SD card, data on 1 TB SSD   | VM `Pi-VM`, Debian 13, 20 GB system + 30 GB data disk | 10.99.0.2 |

Inbound rules (nftables, table `inet gateway`, files in `configs/<host>/etc/nftables.conf`, see [ADR 0009](../adr/0009-use-nftables-with-a-dedicated-table.md)):

| Host | From                     | Allowed                                  |
|------|--------------------------|------------------------------------------|
| VPS  | anywhere                 | 22/tcp, 443/tcp, 51820/udp, ICMP echo    |
| VPS  | `wg-gw`                  | nothing new, only replies                |
| Pi   | `wg-gw`, from `10.99.0.1` | 443/tcp                                 |
| Pi   | LAN `192.168.178.0/24`   | 22/tcp                                   |
| Pi   | anywhere                 | ICMP echo                                |

- forwarding is dropped on both hosts, in addition to `ip_forward = 0`
- outgoing traffic is not filtered
- new connections are rate limited per source IP: 22/tcp 5/min (burst 10), 443/tcp 20/s (burst 50), see [ADR 0014](../adr/0014-rate-limit-connections-on-the-vps-instead-of-fail2ban-on-the-pi.md)
- production: SSH on the VPS is reachable from the internet, key only (hardening configs from phase 6), the real Pi needs additional rules for its existing VPN

TLS passthrough on the VPS: nginx `stream`, config in `configs/vps/etc/nginx/stream.d/gateway.conf`. Known hostnames go to `10.99.0.2:443` with a PROXY protocol header, everything else is closed on the VPS ([ADR 0010](../adr/0010-pass-the-client-ip-with-the-proxy-protocol.md), [ADR 0011](../adr/0011-forward-only-known-hostnames-on-the-vps.md)). At most 30 open connections per client IP, the ClientHello has to arrive within 5 s. The VPS doesn't serve HTTP, the nginx default site is removed.

The Pi also runs an existing WireGuard VPN for my own devices, kept separate from `wg-gw`.

# 8. Cross-cutting Concepts

## Secrets

- private keys are generated on the machine that uses them and never leave it
- exception: the WireGuard preshared key is created on the VPS and copied to the Pi by `deploy.ps1` over SSH, both copies `/etc/wireguard/wg-gw.psk` (`0600 root`) ([ADR 0023](../adr/0023-add-a-preshared-key-to-the-wireguard-tunnel.md))
- client secret lives in the password manager, expiry date noted; it goes into `occ` through an environment variable (`--clientsecret-env`), never as a command line argument, because the shell history records every command
- client secret of the portal app: asked for on the terminal by `setup-pi.sh`, written to `/etc/oauth2-proxy/client-secret` (`0640 root:oauth2-proxy`), next to the generated cookie secret
- password of the MariaDB user `homelab_portal`: generated once by `setup-pi.sh` into `/etc/homelab-portal/db.env` (`0640 root:homelab-portal`), read by the systemd unit as `PORTAL_DB_PASSWORD`; nobody types it, losing it only means generating a new one
- deSEC token: asked for by `setup-pi.sh`, written to `/etc/lego/desec-token` (`0600 root`), copy in the password manager; its token policy only allows TXT on `_acme-challenge.acme.<domain>`
- `configs/<host>/` mirrors the paths on each machine; configs without secrets (nftables) are committed as they are, WireGuard only as templates (`*.conf.example`), the real files are git-ignored
- `/etc/.git` (etckeeper) contains private keys and is never pushed
- restic password of the backup repository: password manager, on the PC as a DPAPI file in `%LOCALAPPDATA%\homelab-backup`; the backup contains every secret of the Pi and is only stored encrypted
- SSH key on the PC with a passphrase, passphrase and fingerprint in the password manager; TOTP backup codes of the local admin there as well

## Authentication and authorization

- Entra ID is the only identity provider for regular users; "assignment required" plus MFA on the Entra side
- authorization in two steps: Entra decides who gets a token, Nextcloud only accepts tokens with an `nc-` app role ([ADR 0013](../adr/0013-restrict-the-nextcloud-login-to-users-with-an-app-role.md))
- app roles become Nextcloud groups at every OIDC login; data access inside Nextcloud is granted through shares to users or groups
- the Nextcloud user ID is the Entra object ID ([ADR 0012](../adr/0012-map-the-nextcloud-user-id-to-the-entra-object-id.md))
- the local admin is the break-glass account, only via `/login?direct=1`, with TOTP enforced through the group `local-2fa` ([ADR 0015](../adr/0015-enforce-2fa-only-for-the-local-admin.md))
- clients get app passwords that live on independently of Entra, revoking access means revoking them in Nextcloud too (tested: removed Entra assignment, existing app password still 207, 401 after `occ user:disable`)

## Hardening

| Layer | Measure |
|-------|---------|
| VPS network | nftables rate limits for new connections per IP, nginx `limit_conn` and short preread timeout ([ADR 0014](../adr/0014-rate-limit-connections-on-the-vps-instead-of-fail2ban-on-the-pi.md)) |
| SSH (both hosts) | key only, no root login, only the admin user from `ADMIN_USER` (Pi: plus `homelab-backup`, forced command), `MaxAuthTries 3` |
| Nextcloud login | brute force protection per real client IP (PROXY protocol), Entra MFA for users, TOTP for the local admin |
| Nextcloud sharing | public links need a password and expire after 7 days, no public upload |
| Packages | unattended-upgrades with nightly reboot ([ADR 0016](../adr/0016-install-updates-automatically-with-a-nightly-reboot.md)) |

- no fail2ban on the Pi: it only sees the tunnel IP, a ban would hit the VPS

## Reproducibility

- every step is tried in the VMs first, VMware snapshots before larger changes
- shell history with timestamps, etckeeper for `/etc`
- working commands go into `NOTES.md`, then into `scripts/setup-vps.sh` and `scripts/setup-pi.sh`, tested on fresh VMs
- the scripts are idempotent and only replace files that differ; settings come from a git-ignored `.env`, secrets are asked for on the terminal

## Updates and monitoring

- Debian packages: unattended-upgrades on both hosts, Debian default origins (security and point releases), on the Pi also the Raspberry Pi repository, reboot if needed at 04:00 (VPS) and 04:30 (Pi), [ADR 0016](../adr/0016-install-updates-automatically-with-a-nightly-reboot.md)
- network on the Pi: NetworkManager retries the connection without a limit (`90-homelab.conf`), so the Pi comes back when the router starts later than the Pi after a power cut
- Nextcloud background jobs: systemd timer `nextcloud-cron.timer`, every 5 minutes
- system status for `portal-admin`: `homelab-status.timer` on both hosts every 5 minutes, shown in the portal grouped by host; no alerts, only visible when the portal is open
- logins from unknown devices, failed logins and open vulnerabilities: collected on the Pi for `/api/security`, no notification yet ([ADR 0032](../adr/0032-collect-logins-and-vulnerabilities-on-the-pi.md))
- Nextcloud: not installed through apt, updated by hand with the built-in updater after a snapshot / backup; `occ update:check` and the update notification in the admin UI show new versions
- portal dependencies and the pinned oauth2-proxy and cosign: Dependabot and a weekly CI job, see Build and checks
- backup: the PC pulls it daily with restic into a local repository, a failed run shows a Windows notification ([ADR 0030](../adr/0030-pull-the-pi-backup-from-the-pc-with-restic.md))
- planned: uptime monitoring outside the Pi, alerts on available Nextcloud updates, client secret expiry, rate limit counters

## Build and checks

- GitHub Actions on every pull request and on `main` ([ADR 0022](../adr/0022-run-checks-in-github-actions-without-deploy-access.md)): backend `mvn verify`, frontend tests and build, end-to-end tests with Playwright against the `dev` profile and the production build with the CSP of the Pi ([ADR 0029](../adr/0029-run-end-to-end-tests-with-playwright-against-the-dev-profile.md)), shellcheck, tests for `homelab-status` (VPS values) and `homelab-security`, updates and rollbacks of `homelab-portal-update` in a container, PSScriptAnalyzer, gitleaks over the whole history, dependency review, CodeQL for Java, TypeScript and the workflows
- Dependabot: Maven, npm (frontend and e2e) and Actions weekly with 7 days cooldown, security updates right away; Angular majors and TypeScript by hand with `ng update`
- weekly job: pinned oauth2-proxy and cosign against the latest release, a failed run sends a mail
- actions pinned to commit SHAs, workflow token read-only (only the publish job of a release can write), no access to the hosts from CI
- a new version on `main` becomes a signed release, the Pi fetches and installs it with database dump and automatic rollback ([ADR 0033](../adr/0033-let-the-pi-install-signed-portal-releases.md)); everything besides the portal still needs `deploy.ps1`

# 9. Architecture Decisions

Each decision is recorded as an ADR in [`docs/adr/`](../adr/), with context, rejected alternatives and consequences.

| ADR | Decision | Status |
|-----|----------|--------|
| [0002](../adr/0002-vps-as-entry-point-pi-connects-out-via-wireguard.md) | VPS as entry point, Pi connects out via WireGuard | accepted |
| [0003](../adr/0003-use-tls-passthrough-on-the-vps.md) | TLS passthrough instead of termination on the VPS | accepted |
| [0004](../adr/0004-login-via-oidc-in-nextcloud.md) | Login via OIDC in Nextcloud (`user_oidc`) | accepted |
| [0005](../adr/0005-use-amazon-cognito-as-identity-provider.md) | Amazon Cognito as identity provider | superseded by 0006 |
| [0006](../adr/0006-use-microsoft-entra-id-via-azure-for-students.md) | Microsoft Entra ID via Azure for Students | accepted |
| [0007](../adr/0007-restrict-tunnel-to-32-without-ip-forwarding.md) | Tunnel restricted to `/32`, no IP forwarding | accepted |
| [0008](../adr/0008-use-a-separate-tunnel-wg-gw.md) | Separate tunnel `wg-gw` / `10.99.0.0/24` | accepted |
| [0009](../adr/0009-use-nftables-with-a-dedicated-table.md) | nftables with a dedicated table `inet gateway` | accepted |
| [0010](../adr/0010-pass-the-client-ip-with-the-proxy-protocol.md) | Client IP to the Pi via PROXY protocol | accepted |
| [0011](../adr/0011-forward-only-known-hostnames-on-the-vps.md) | Only known hostnames (SNI) are forwarded | accepted |
| [0012](../adr/0012-map-the-nextcloud-user-id-to-the-entra-object-id.md) | Nextcloud user ID = Entra object ID (`oid`) | accepted |
| [0013](../adr/0013-restrict-the-nextcloud-login-to-users-with-an-app-role.md) | Nextcloud login only with an app role | accepted |
| [0014](../adr/0014-rate-limit-connections-on-the-vps-instead-of-fail2ban-on-the-pi.md) | Rate limits on the VPS instead of fail2ban on the Pi | accepted |
| [0015](../adr/0015-enforce-2fa-only-for-the-local-admin.md) | 2FA enforced only for the local admin | accepted |
| [0016](../adr/0016-install-updates-automatically-with-a-nightly-reboot.md) | Automatic updates with a nightly reboot | accepted |
| [0017](../adr/0017-build-the-portal-with-angular-and-spring-boot.md) | Portal with Angular and Spring Boot | accepted, auth part amended by 0018 |
| [0018](../adr/0018-validate-the-entra-id-token-in-the-portal-api.md) | Validate the Entra ID token in the portal API | accepted, Nextcloud part corrected by 0019 |
| [0019](../adr/0019-put-oauth2-proxy-in-front-of-the-portal.md) | oauth2-proxy in front of the portal, not Nextcloud | accepted |
| [0020](../adr/0020-get-the-certificate-with-dns-01-through-desec.md) | Certificate with DNS-01 through deSEC | accepted, names amended by 0021 |
| [0021](../adr/0021-redirect-the-bare-domain-to-the-portal.md) | Bare domain redirects to the portal | accepted, redirect replaced by 0024 |
| [0022](../adr/0022-run-checks-in-github-actions-without-deploy-access.md) | Checks in GitHub Actions, no deployment from CI | accepted |
| [0023](../adr/0023-add-a-preshared-key-to-the-wireguard-tunnel.md) | Preshared key for the WireGuard tunnel | accepted |
| [0024](../adr/0024-serve-a-public-start-page-on-the-bare-domain.md) | Public start page on the bare domain | accepted |
| [0025](../adr/0025-build-own-apps-into-the-portal-with-mariadb.md) | Own apps as portal routes, data in MariaDB | accepted, tags replaced by 0031 |
| [0026](../adr/0026-push-the-vps-status-to-the-pi-through-the-tunnel.md) | VPS status pushed to the Pi through the tunnel | accepted |
| [0029](../adr/0029-run-end-to-end-tests-with-playwright-against-the-dev-profile.md) | End-to-end tests with Playwright against the dev profile | accepted |
| [0030](../adr/0030-pull-the-pi-backup-from-the-pc-with-restic.md) | Backup pulled by the PC with restic | accepted |
| [0031](../adr/0031-use-free-tags-in-the-recipe-book.md) | Free tags in the recipe book | accepted |
| [0032](../adr/0032-collect-logins-and-vulnerabilities-on-the-pi.md) | Logins and vulnerabilities collected on the Pi | accepted |
| [0033](../adr/0033-let-the-pi-install-signed-portal-releases.md) | The Pi installs signed portal releases | accepted |

# 10. Quality Requirements

## Quality Scenarios

| Goal            | Scenario                                                                 | Expected result                               |
|-----------------|--------------------------------------------------------------------------|-----------------------------------------------|
| Confidentiality | the VPS is compromised                                                   | attacker sees only encrypted TLS              |
| Isolation       | an attacker on the VPS scans the tunnel                                  | only the reverse proxy port on the Pi answers |
| Isolation       | something on the Pi opens a connection to the VPS through the tunnel     | dropped by the VPS firewall                   |
| Isolation       | a scanner connects to the VPS IP without or with an unknown hostname     | closed on the VPS, nothing reaches the Pi     |
| Access control  | an attacker tries passwords against the login                            | brute force protection on the Pi throttles by the real client IP (PROXY protocol) |
| Access control  | an unassigned Entra user tries to log in                                 | rejected by Entra (AADSTS50105)               |
| Access control  | the Global Admin tries to log in                                         | passes Entra, rejected by Nextcloud (no app role) |
| Access control  | an app password is revoked                                               | next WebDAV request gets 401                  |
| Access control  | a user is disabled in Nextcloud after the Entra assignment was removed   | existing app passwords get 401                |
| Access control  | the local admin password leaks                                           | login still needs the TOTP code               |
| Access control  | someone tries SSH passwords on the VPS                                   | no password login, new connections limited to 5/min after a burst of 10 |
| Availability    | a scanner opens many connections to 443                                  | from 50 new connections in a burst, SYNs are dropped; at most 30 open connections per IP |
| Availability    | the VPS reboots                                                          | tunnel is back within ~25 s without manual work |

# 11. Risks and Technical Debts

| Risk                                                                 | Mitigation                                                                  |
|----------------------------------------------------------------------|-----------------------------------------------------------------------------|
| pre-auth vulnerability in the reverse proxy or Nextcloud is reachable from the internet | updates, rate limits, brute force protection, monitoring |
| compromised VPS requests its own certificate for the domain           | CAA record limited to Let's Encrypt and `dns-01`, the VPS has no DNS access; certificate transparency monitoring (open) |
| Global Admins bypass "assignment required" in Entra                   | admin account only for management, 2-step verification; Nextcloud rejects users without an `nc-` app role ([ADR 0013](../adr/0013-restrict-the-nextcloud-login-to-users-with-an-app-role.md)) |
| access removed in Entra, but existing app passwords keep working (groups only update at an OIDC login), confirmed in a test | remove the Entra assignment and `occ user:disable` the user, or revoke the app passwords with `occ user:auth-tokens:delete` |
| local admin login stays reachable via `/login?direct=1`              | strong password, brute force protection, TOTP enforced ([ADR 0015](../adr/0015-enforce-2fa-only-for-the-local-admin.md)) |
| Azure for Students ends after studying; tenant without subscription isn't officially guaranteed | no Azure resources in the subscription; fallback Auth0, migration only affects the login layer |
| client secrets of the Nextcloud and the portal app expire, login breaks | expiry dates in the password manager, calendar reminder 4 weeks ahead; later monitoring |
| oauth2-proxy is a pinned binary, not updated by unattended-upgrades   | weekly CI job fails when a newer release is out, then bump version and hash in `setup-pi.sh`; listens on loopback only |
| certificate renewal fails unnoticed, Let's Encrypt sends no expiry mails anymore | daily timer, renewal 30 days ahead, `journalctl -u homelab-cert`, days left in the portal system panel (`WARN` below 21); later monitoring |
| deSEC, or the NS/CNAME records for it at netcup, break                | renewal fails as above; records in `Manual_Setup.md` phase 9 |
| the backup key on the PC reads all data of the Pi | key can only start the backup stream (forced command, `restrict`, sudo for one script), only from the LAN (`from=` in the key and nftables), revoked by emptying `BACKUP_SSH_PUBKEY` ([ADR 0030](../adr/0030-pull-the-pi-backup-from-the-pc-with-restic.md)) |
| backup only while the PC is on, Pi and backup in the same flat | missed runs are made up at the next start; offsite copy (open) |
| restic password lost | copy in the password manager, the DPAPI file only opens for the Windows account |
| Nextcloud isn't updated by unattended-upgrades                         | `occ update:check`, update notification in the admin UI, documented update path; later monitoring |
| a nightly automatic reboot leaves a host down                          | snapshots in testing; uptime monitoring outside the Pi (open) |
| several users behind one IP (CGNAT, office) share the rate limits     | limits far above browser and desktop client needs, counters show drops |
| only one Global Admin, lockout if the account is lost                 | recovery code stored safely                                                |
| public share links in Nextcloud work without login                    | password and expiry date (7 days) enforced, no public upload               |
| VM IPs come from DHCP, a changed IP breaks the tunnel endpoint in testing | fixed leases in the router (open)                                      |
| Docker on the Pi turns on forwarding and routes published ports through the forward chain, past the input rules | not relevant, Nextcloud runs natively without Docker (phase 5) |
| SSH on the real VPS is reachable from the internet                    | key only, no root, `AllowUsers`, rate limit (applied) |
| whoever reaches port 443 on the Pi can fake the client IP in the PROXY header | firewall allows 443 only from `10.99.0.1`; reverse proxy trusts the header only from there |
| SNI filter is no access control, the domain becomes public via certificate transparency | only meant to cut scanner noise, login and updates on the Pi remain the real protection |
| portal API, reachable directly on the Pi, could be called by another process without the auth proxy | API validates the Entra ID token forwarded by oauth2-proxy (issuer, `aud`, signature) in Spring Security, loopback bind stays as a second layer ([ADR 0018](../adr/0018-validate-the-entra-id-token-in-the-portal-api.md)) |
| Entra ID tokens expire after about one hour, the portal API would start returning 401 | oauth2-proxy `cookie_refresh` is shorter than the token lifetime so a new token is fetched in the background ([ADR 0018](../adr/0018-validate-the-entra-id-token-in-the-portal-api.md)) |
| a compromised GitHub Action or dependency runs in the CI | actions pinned to commit SHAs, read-only token, no secrets or host access in the CI, Dependabot cooldown of 7 days |
| whoever takes over the GitHub account can bring code to the Pi through a release | MFA, required checks on `main`; the portal runs as its own user without root, nginx and the setup files don't change this way |
| cosign on the Pi is a pinned binary | weekly CI job like for oauth2-proxy |
| an update passes the CI but breaks something the tests don't cover | Dependabot pull requests merged by hand, deploy to the test VMs first |

# 12. Glossary

| Term             | Definition                                                                         |
|------------------|------------------------------------------------------------------------------------|
| CGNAT            | carrier-grade NAT, the provider shares one public IPv4 between customers           |
| TLS passthrough  | proxy forwards TLS without decrypting it, routing based on the SNI                 |
| OIDC             | OpenID Connect, login protocol on top of OAuth 2.0                                 |
| Assignment required | Entra setting: only users assigned to the app can sign in                       |
| ADR              | architecture decision record                                                       |
| SNI              | server name indication, hostname sent unencrypted in the TLS ClientHello           |
| PROXY protocol   | header in front of a forwarded TCP connection that carries the original client and server address |
| App role         | role defined in an Entra app registration, assigned per user, sent in the `roles` claim |
| Login Flow v2    | Nextcloud login for clients: the browser handles the login, the client receives an app password |
| App password     | Nextcloud token for clients and WebDAV, independent of the identity provider       |
