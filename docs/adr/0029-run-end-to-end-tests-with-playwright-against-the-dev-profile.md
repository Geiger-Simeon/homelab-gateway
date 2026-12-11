# 29. Run end-to-end tests with Playwright against the dev profile

Date: 2026-12-10

## Status

Accepted

## Context

The CI ([ADR 0022](0022-run-checks-in-github-actions-without-deploy-access.md)) runs unit tests for the backend and for single Angular components, nothing checks that the built pages work together with the API. The portal grows with the recipe book, the calorie counter and the start page, and some bugs only show up in the production build: the critical CSS inlining once broke the styles under the CSP of the Pi.

- the real login can't run in CI: oauth2-proxy and Entra need a tenant, a client secret and a test user with MFA
- the `dev` profile already replaces the token validation with a fixed user (all app roles, `portal-admin`) and MariaDB with H2
- Playwright or Cypress: Playwright runs headless Chromium with mobile emulation, needs no extra service and has a test runner that starts the servers itself
- nginx in CI would be closest to the Pi, but doesn't run on the Windows PC and needs certificates and oauth2-proxy for the same config

## Decision

- Playwright in its own npm project `portal/e2e`, so the frontend's dependencies stay as they are
- the backend runs in the `dev` profile, the frontend as production build; a small Node server (`serve.mjs`) stands in for nginx: it serves the portal and the start page, proxies `/api` and sends the headers from `portal-headers.conf`, so the CSP of the Pi is part of the test
- every test fails on console errors and uncaught exceptions, which includes CSP violations
- service workers are blocked in every test, a cached answer would hide what `serve.mjs` sends; a test for the service worker has to allow it itself
- tests run on a desktop and a mobile viewport (Chromium), one worker, because all tests share the dev user's shopping list and diary; data a test needs it creates itself or cleans up before
- an `e2e` job in `ci.yml`, the HTML report with traces as artifact when it fails

## Consequences

- each pull request shows whether the start page, the portal, the recipe book and the calorie counter still work in the production build
- the login, the roles from Entra, oauth2-proxy and nginx itself stay untested in CI; they are checked on the test VMs
- the dev user has every role, missing roles (empty portal, `403` on an app) are only covered by the backend tests
- only Chromium: Firefox and Safari differences (e.g. the barcode scanner) aren't covered
- the CI run takes a few minutes longer, mostly for the Maven start and the Chromium download
