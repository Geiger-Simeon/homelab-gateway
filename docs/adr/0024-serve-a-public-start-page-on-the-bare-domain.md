# 24. Serve a public start page on the bare domain

Date: 2026-12-10

## Status

Accepted, replaces the redirect of [ADR 0021](0021-redirect-the-bare-domain-to-the-portal.md)

## Context

`<domain>` redirected straight to the portal, so every visit of the bare domain ended at the Microsoft login. The bare domain should show a small page of its own with a login button that leads to the portal. It's public, so it must not show anything about the services or the user.

- plain HTML and CSS in `configs/`: smallest output, but the Material theme, the icons and the Roboto font would have to be copied and kept in sync with the portal by hand
- a route inside the portal app: the portal sits behind oauth2-proxy on `portal.<domain>`, a public route there would need an exception in nginx, and the app calls `/api/me` on start
- a second application `start` in the portal's Angular workspace: same theme, fonts, icons and theme toggle as the portal, built with it in one `npm run build`

## Decision

- second Angular application `start` in `portal/frontend/projects/start`, it reuses `src/styles.scss`, `icons.ts` and `ThemeService` of the portal
- content: logo, name, `Anmelden` button, theme toggle; no list of services, no text
- nginx serves the build from `/var/www/start` with the security headers of the portal (`portal-headers.conf`); every path without a file redirects with `302` to `https://<PORTAL_DOMAIN>/`, also while `/var/www/start` doesn't exist
- `index.html` gets `Cache-Control: no-cache`, the browser revalidates it, so it never points to hashed files an earlier deploy removed
- the button links to `/login`, a path without a file, so the page needs no config of its own
- `deploy.ps1` puts the build into `portal-dist/start`, `setup-pi.sh` copies it like the portal

## Consequences

- the page looks like the portal and changes with it, a theme change in `styles.scss` hits both
- about 60 kB (compressed) of JavaScript for a page with one link; acceptable for a page that is only opened before the login
- the theme choice is stored per origin, the start page and the portal each keep their own
- the bare domain now sends HSTS with `includeSubDomains` like the portal; all names under the domain are HTTPS only anyway
- still no login on the bare domain itself, the page only links to the portal
