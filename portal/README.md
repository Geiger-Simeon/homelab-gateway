# Portal

Start page on the Pi: shows the services a user has an Entra app role for, plus a short system overview for the admin.
Decision and trade-offs: [ADR 0017](../docs/adr/0017-build-the-portal-with-angular-and-spring-boot.md).

The frontend workspace holds a second application `start` (`frontend/projects/start`): the public page on the bare domain with the login button ([ADR 0024](../docs/adr/0024-serve-a-public-start-page-on-the-bare-domain.md)). It reuses the theme, icons and `ThemeService` of the portal.

| Part       | Stack                                   | Runs as                                      |
|------------|-----------------------------------------|----------------------------------------------|
| `frontend` | Angular 22, Angular Material (M3)       | static files, served by nginx                |
| `backend`  | Spring Boot 4.1, Java 21                | systemd service on `127.0.0.1:8081`          |

## Local development

Backend with a fake user and an in-memory database (profile `dev`, outside this profile the app requires a real Entra ID token and MariaDB):

```bash
cd portal/backend
mvn spring-boot:run -Dspring-boot.run.profiles=dev
```

Frontend, proxies `/api` to the backend:

```bash
cd portal/frontend
npm ci
npm start
```

Then open http://localhost:4200. The start page: `npx ng serve start`, the button links to `/login`, which only nginx on the Pi answers.

## Tests and build

```bash
cd portal/backend && mvn test
cd portal/frontend && npm test    # portal and start page
```

```bash
cd portal/frontend && npm run build    # -> dist/portal/browser and dist/start/browser
cd portal/backend && mvn package       # -> target/homelab-portal-<version>.jar
```

### End-to-end tests

Playwright in `e2e` ([ADR 0029](../docs/adr/0029-run-end-to-end-tests-with-playwright-against-the-dev-profile.md)): the backend in the `dev` profile, the production build behind `e2e/serve.mjs`, which stands in for nginx (portal on port 4300, start page on 4301, `/api` to 8081, headers from [`portal-headers.conf`](../configs/pi/etc/nginx/snippets/portal-headers.conf)). Every test fails on console errors, CSP violations included. Desktop and mobile viewport, one worker, since all tests are the same dev user.

```bash
cd portal/frontend && npm ci
cd ../e2e && npm ci && npx playwright install chromium
npm test                 # builds the frontend, starts backend and serve.mjs, runs all tests
npm test -- --ui         # interactive, with time travel through each step
npm run report           # html report of the last run
```

A backend or `serve.mjs` that is already running is reused outside CI, after a frontend change rebuild with `npm run build` in `frontend` and restart `serve.mjs`. New tests go into `e2e/tests`, import `test` and `expect` from `./fixtures` and bring their own data (the recipe book is shared, the shopping list and the diary belong to the dev user).

The production build doesn't inline critical CSS (`inlineCritical: false` in `angular.json`). With inlining Angular needs an inline script to switch the full stylesheet on, and the CSP on the Pi ([`portal-headers.conf`](../configs/pi/etc/nginx/snippets/portal-headers.conf)) blocks inline scripts, so the page would only get the critical part of the styles.

## API

| Endpoint           | Who             | Returns                                                       |
|--------------------|-----------------|---------------------------------------------------------------|
| `GET /api/me`      | signed-in users | name, email, `admin` flag                                     |
| `GET /api/services`| signed-in users | services the user has the role for, with status               |
| `GET /api/system`  | `portal-admin`  | parsed system status file plus `stale` flag, `403` for everyone else, `404` if the file is missing or invalid |
| `GET /api/security` | `portal-admin` | logins (unconfirmed first), open vulnerabilities, `problems` with the sources that couldn't be checked |
| `POST /api/security/logins/{id}/confirm` | `portal-admin` on a confirmed device | "that was me", `204`; `403` from an unconfirmed device, `404` if it doesn't exist |
| `GET /api/recipes` | `app-rezepte`, `app-kalorien` | all recipes, sorted by title, nutrition per serving |
| `GET /api/recipes/{id}` | `app-rezepte`, `app-kalorien` | one recipe with ingredient groups, steps, notes, `version` |
| `GET /api/recipes/schema` | `app-rezepte`, `app-kalorien` | the fixed units and aisles with their labels |
| `PUT /api/recipes/tags`, `DELETE /api/recipes/tags?name=` | `app-rezepte` | renames (or merges) a tag on all recipes, removes it from all recipes |
| `POST /api/recipes` | `app-rezepte` | creates, `201` with `Location` |
| `PUT /api/recipes/{id}` | `app-rezepte` | replaces, body needs the `version` it was loaded with, `409` if someone saved in between |
| `DELETE /api/recipes/{id}` | `app-rezepte` | `204`, `404` if it doesn't exist |
| `GET /api/recipes/{id}/photo` | `app-rezepte`, `app-kalorien` | the photo, cached for a year (the URL carries `?v=<photoVersion>`) |
| `PUT /api/recipes/{id}/photo` | `app-rezepte` | raw JPEG, PNG or WebP body up to 3 MiB, returns the new `photoVersion` |
| `DELETE /api/recipes/{id}/photo` | `app-rezepte` | removes the photo |
| `GET`, `PUT /api/recipes/filters` | `GET` both roles, `PUT` `app-rezepte` | the user's kcal filters, defaults Mittagessen 500 to 700 and Abendessen 700 to 1000 until saved |
| `GET /api/shopping` | `app-rezepte` | the user's shopping list with the recipes it came from |
| `POST /api/shopping` | `app-rezepte` | adds scaled lines of one recipe, same name and unit add up |
| `PATCH`, `DELETE /api/shopping/items/{id}` | `app-rezepte` | tick or remove one item |
| `DELETE /api/shopping[?done=true]` | `app-rezepte` | empties the list, or only the ticked items |
| `GET /api/calories/days/{date}` | `app-kalorien` | entries of one day with totals, goals and the number of entries without kcal |
| `GET /api/calories/days?from&to` | `app-kalorien` | one row per day of the range, also for days without entries (kcal, protein, entries), at most 92 days |
| `POST /api/calories/entries` | `app-kalorien` | logs a food (`kind: FOOD`, server takes the values) or a recipe (`kind: RECIPE`, name and values per portion in the body), `201` |
| `PATCH /api/calories/entries/{id}` / `DELETE` | `app-kalorien` | changes amount and meal / deletes, `404` for entries of other users |
| `GET /api/calories/foods?q` | `app-kalorien` | search in BLS and own foods, 8 to 14 digits search the barcode |
| `GET /api/calories/foods/lookup/{barcode}` | `app-kalorien` | draft of an own food from Open Food Facts, `204` if unknown or the lookup is off |
| `GET /api/calories/foods/recent` / `own` | `app-kalorien` | recently logged foods and recipes / own foods |
| `POST`, `PUT /api/calories/foods/{id}`, `DELETE` | `app-kalorien` | own foods, values per 100 g, `409` if the barcode is taken |
| `GET`, `POST /api/calories/templates`, `POST .../{id}/apply`, `DELETE` | `app-kalorien` | saved meals: save a meal of a day, add it to another day |
| `GET`, `PUT /api/calories/goals` | `app-kalorien` | daily goals (kcal, protein, fat, carbs), empty means no goal |

Without a valid token every endpoint answers `401`. Spring Security guards all of `/api/**`, so new endpoints are covered automatically.

The frontend reloads the page once on a `401` (expired oauth2-proxy session). A second `401` within 30 s shows the error page instead, since that means the API didn't get a valid token (nginx/proxy config or expired token from oauth2-proxy), not just an expired session.

## Database

MariaDB database `homelab_portal` on the Pi ([ADR 0025](../docs/adr/0025-build-own-apps-into-the-portal-with-mariadb.md)). Flyway creates and migrates the schema on start (`backend/src/main/resources/db/migration`, one version sequence for all apps: a new script always gets the next higher version, Flyway refuses one below an applied version), Hibernate only validates it. The starting recipes come from `recipes/seed.json` (migration 2.3): an empty database gets all of them, a database with recipes only gets the steps and notes refreshed on seed recipes nobody has edited (same title, version 0). Recipe import format: [docs/recipe-import-format.md](../docs/recipe-import-format.md).

| Setting              | Comes from                                                 |
|----------------------|------------------------------------------------------------|
| `PORTAL_DB_PASSWORD` | `/etc/homelab-portal/db.env`, generated once by `setup-pi.sh` |

The `dev` profile and the tests use H2 in memory in MariaDB mode (tests through `src/test/resources/config/application.yml`), so local development needs no database; every start begins with the seed recipes again. Against a local MariaDB instead:

```bash
mvn spring-boot:run -Dspring-boot.run.profiles=dev -Dspring-boot.run.arguments="--spring.datasource.url=jdbc:mariadb://localhost:3306/homelab_portal --spring.datasource.username=homelab_portal --spring.datasource.password=<PASSWORD>"
```

## Calorie counter

Route `/kalorien` (day and week view), API under `/api/calories`, decision in [ADR 0027](../docs/adr/0027-calorie-counter-with-bls-data-and-entry-snapshots.md). Entries keep the name and values they had when logged, all data belongs to the Entra object id (`oid`).

Food table: BLS 4.0, Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 – Deutsche Nährstoffdatenbank, Karlsruhe, license CC BY 4.0 ([blsdb.de](https://blsdb.de)). The file is not in the repo:

1. download `BLS_4_0_Daten_2025_DE.xlsx` from blsdb.de
2. put it into `bls/` at the repo root (git-ignored), `deploy.ps1` copies it as `portal-dist/bls.xlsx`, `setup-pi.sh` installs it as `/var/lib/homelab-portal/bls.xlsx`
3. the portal imports it on start when the file changed (`journalctl -u homelab-portal | grep BLS`)

| Setting | Default | Meaning |
|---------|---------|---------|
| `portal.calories.bls-file` | `/var/lib/homelab-portal/bls.xlsx` | BLS export as xlsx or csv; missing file means no import, own foods still work |
| `portal.calories.off-url` | `https://world.openfoodfacts.org` | Open Food Facts for barcodes without an own food, only the barcode is sent; empty switches it off (dev profile, tests) |

The `dev` profile and the tests use `backend/dev/bls-sample.csv`, 37 BLS rows in the same columns.

## Auth

The backend has no login of its own. It validates the Entra ID token that oauth2-proxy forwards. Decision and trade-offs: [ADR 0018](../docs/adr/0018-validate-the-entra-id-token-in-the-portal-api.md), oauth2-proxy itself: [ADR 0019](../docs/adr/0019-put-oauth2-proxy-in-front-of-the-portal.md).

Flow:

1. the browser hits nginx, oauth2-proxy sends it to Entra and sets a session cookie
2. `set_authorization_header = true` in oauth2-proxy makes the auth_request response carry the Entra ID token as `Authorization`
3. nginx reads it with `auth_request_set` and forwards it as the `Authorization: Bearer <token>` header to the API
4. Spring verifies the signature against the Microsoft JWKS, checks issuer, `aud` (the client id), expiry; the `roles` claim becomes Spring `ROLE_*` authorities

Configuration:

| Setting                   | Comes from                                       |
|---------------------------|--------------------------------------------------|
| `ENTRA_TENANT_ID`         | tenant id (GUID) of the Entra directory           |
| `ENTRA_CLIENT_ID`         | application (client) id of the Entra app "portal"; on the Pi from `PORTAL_CLIENT_ID` in `.env` |

Both are required outside the `dev` profile, the app refuses to start without them.

oauth2-proxy, full config in [`configs/pi/etc/oauth2-proxy/oauth2-proxy.cfg`](../configs/pi/etc/oauth2-proxy/oauth2-proxy.cfg):

```toml
set_authorization_header = true
# refresh token for cookie_refresh
scope = "openid profile email offline_access"
# token lifetime is about 1 h, refresh in the background so the API never sees an expired one
cookie_refresh = "30m"
# app roles ride in the `roles` claim, not `groups`
oidc_groups_claim = "roles"
```

nginx: [`configs/pi/etc/nginx/sites-available/portal.conf`](../configs/pi/etc/nginx/sites-available/portal.conf). `/api/` gets the token from `auth_request_set` and answers `401` without a session (the frontend reloads), every other path redirects to `/oauth2/start`. The Abmelden button goes to `/logout`, nginx chains the oauth2-proxy sign out and the Entra logout ([ADR 0019](../docs/adr/0019-put-oauth2-proxy-in-front-of-the-portal.md)); `/oauth2/sign_out` alone would log straight back in through the Entra session.

Loopback bind (`server.address = 127.0.0.1`) stays as a second layer, but the real check is the signature.

## Deployment

- `scripts/deploy.ps1` builds frontend and backend on the PC (`-SkipPortalBuild` takes the existing output), puts both into `portal-dist/` (git-ignored) and copies that to the Pi only
- `scripts/setup-pi.sh` installs the jar to `/opt/homelab-portal/homelab-portal.jar` and the static files to `/var/www/portal` and `/var/www/start`, systemd unit `homelab-portal` as user `homelab-portal`
- later versions come in without the PC: raise the version in `backend/pom.xml` and `frontend/package.json` (+ lock file) and add a short section to `CHANGELOG.md`, after the merge `release.yml` builds a signed release and `homelab-portal-update.timer` on the Pi installs it, with rollback ([ADR 0033](../docs/adr/0033-let-the-pi-install-signed-portal-releases.md))
- migrations only add tables and columns, otherwise there is no way back without losing entries; drop or rename one release later
- overrides for the packaged `application.yml` in `/etc/homelab-portal/application.yml`, tenant and client id in `/etc/homelab-portal/portal.env`; the system status file lives in `/var/lib/homelab-portal/`
- logs: `journalctl -u homelab-portal`
- setup and checks: phase 8 in [`docs/Manual_Setup.md`](../docs/Manual_Setup.md)

## Services

Configured in `backend/src/main/resources/application.yml` under `portal.services`, keyed by service id (the order is the tile order). A profile only lists what it changes, e.g. `application-dev.yml` just sets `status-override` for nextcloud.

- `role`: Entra app role needed to see the tile, no role means hidden for everyone
- `planned: true`: shown as "In Planung", no link
- `health-url`: checked by the backend on demand, any 2xx counts as online. The first check per URL blocks, after that the cached value is served and refreshed in the background once it's older than `health-cache-ttl` (30 s)
- `status-override`: fixed status, wins over `health-url`
- neither: shown as "Status unbekannt"

The health URL must not go through oauth2-proxy (a redirect or `401` counts as offline), and the JVM has to trust its certificate (Let's Encrypt works out of the box, `setup-pi.sh` adds the self-signed test certificate to the truststore). Status changes and their reason are logged as `WARN`, e.g. `journalctl -u homelab-portal | grep "health check"`.

`icon` is one of the icons in `frontend/src/app/core/icons.ts`, `color` one of `blue`, `purple`, `orange`, `teal`.

## System status file

Written every 5 minutes by `homelab-status.timer` on the Pi (script `configs/shared/usr/local/sbin/homelab-status`, runs as root), read by the backend from `portal.system-status-file`. The same script on the VPS sends its values to the Pi through the tunnel, the Pi adds them with `group` `VPS` ([ADR 0026](../docs/adr/0026-push-the-vps-status-to-the-pi-through-the-tunnel.md)):

```json
{
  "generatedAt": "2026-11-15T13:55:00Z",
  "checks": [
    { "id": "tunnel", "label": "WireGuard-Tunnel", "value": "Verbunden", "state": "OK", "group": "Pi" }
  ]
}
```

- `group` is optional, the panel shows one heading per group in the order they appear; all other fields are required, `state` is `OK`, `WARN`, `FAIL` or `INFO`; anything else and the backend ignores the file (logged as `WARN`)
- older than `portal.system-status-max-age` (15 min) and the panel marks the values as outdated
- the script writes a temp file in the same directory and `mv`s it into place, so the backend never reads a half-written file
- `id` picks the icon, the part before a `-` counts (`disk-system` and `disk-data` get `disk`), unknown ids get `server`

Checks the script writes:

| id | Label | Value | State |
|----|-------|-------|-------|
| `services` | Dienste | `Alle aktiv` or the units that are down or failed | `FAIL` if nginx, mariadb, redis, php-fpm, wg-gw, nftables, oauth2-proxy or the portal isn't active, or any unit is in `failed` (e.g. a certificate renewal) |
| `tunnel` | WireGuard-Tunnel | `Verbunden` / `Getrennt` | `FAIL` without a handshake in the last 3 minutes |
| `certificate` | Zertifikat | days until the first certificate in `/etc/ssl/nginx` expires, not the self-signed one for the VPS status | `WARN` below 21 days (renewal starts at 30), `FAIL` below 7 |
| `portal` | Portal-Version | installed version and how the last update went | `FAIL` after a failed update, `WARN` if a release waits for `deploy.ps1` or GitHub wasn't reachable for a day, `INFO` after a rollback |
| `updates` | Updates | pending packages, `Neustart nachts` if a reboot is pending | `INFO`, unattended-upgrades installs them at night |
| `cpu` | CPU-Last | 5 min load per core | `WARN` from 80 %, `FAIL` from 100 % |
| `temperature` | CPU-Temperatur | only where `/sys/class/thermal/thermal_zone0` exists (Pi, not the VM) | `WARN` from 70 °C, `FAIL` from 80 °C |
| `memory` | Arbeitsspeicher | used in % of the total | `WARN` from 85 %, `FAIL` from 95 % |
| `disk-system`, `disk-data` | Systemlaufwerk, Datenlaufwerk | `/` and `DATA_DIR` in % of the size | `WARN` from 80 %, `FAIL` from 90 %, `FAIL` if `DATA_DIR` isn't mounted |
| `uptime` | Laufzeit | since the last boot | `INFO` |

The VPS sends `services` (nginx, nftables, wg-gw and failed units), `updates`, `cpu`, `memory`, `disk-system` and `uptime` with the same thresholds. On the Pi only known fields with short strings and at most 12 checks are taken over; the age is that of the file the VPS wrote (Pi clock), without a file from the last 15 minutes the VPS group has a single `vps` check (`Keine Daten seit …`, `FAIL`).

A check that fails itself is left out and logged, the rest is still written (`journalctl -u homelab-status`). Example file: `backend/dev/system-status.json`.

## Security files

Written by `homelab-security` on the Pi (`configs/pi/usr/local/sbin/homelab-security`, runs as root) into `portal.security-dir`, decision and limits: [ADR 0032](../docs/adr/0032-collect-logins-and-vulnerabilities-on-the-pi.md).

| File | Written | Content |
|------|---------|---------|
| `logins.json` | every minute | logins of yesterday and today, one entry per day, account, address and browser: `service` `PORTAL` or `NEXTCLOUD`, `result` `SUCCESS`, `FAILED` (wrong password) or `DENIED` (no app role, broken login) |
| `vulnerabilities.json` | every hour | open Dependabot alerts, pending Debian security updates, Nextcloud updates; `severity` only for Dependabot |

Both have `generatedAt` and `sources` with a `state` each: `OK`, `FAIL` (couldn't be checked) or `OFF` (not set up). A failed source, a missing or broken file, or one older than 10 minutes (logins) or 3 hours (vulnerabilities) shows up in `problems`.

The backend takes the logins over into the table `security_login`. Successful portal logins don't come from a file: `DeviceFilter` sets the cookie `__Host-hl_device` and registers a signed-in browser without it as a new device. Failed logins are deleted after 30 days, devices stay. Example files: `backend/dev/logins.json`, `backend/dev/vulnerabilities.json`.
