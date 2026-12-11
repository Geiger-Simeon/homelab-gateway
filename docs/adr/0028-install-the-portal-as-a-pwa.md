# 28. Install the portal as a PWA

Date: 2026-12-10

## Status

Accepted

## Context

On the phone the portal should start from the home screen like an app, without a separate app. A PWA needs a web app manifest, icons and, for the offline start, a service worker.

The portal sits behind oauth2-proxy (ADR 0019): every request goes through `auth_request`, an expired session ends in a `302` to the Microsoft login, API calls get `401`. A service worker sits in front of all of that:

- a cached `index.html` for every navigation would skip nginx, so an expired session never reaches the login and the `401` reload in the frontend loops into the error page
- cached `/api/*` answers would show stale or another user's data
- `/oauth2/*` and `/logout` must always hit nginx, otherwise login and logout break
- browsers fetch the manifest without cookies, behind `auth_request` it would get the login redirect

Rejected: no service worker at all. Chrome and Safari install without one, but every start then needs the network for the whole app; with the service worker the hashed JS, CSS and fonts come from the cache.

## Decision

- Angular service worker (`@angular/service-worker`), active only in the production build
- asset groups only: app shell prefetched, icons and fonts lazy; no data groups, so nothing from `/api/*` is cached
- `navigationRequestStrategy: freshness`: navigations go to the network first, the cached `index.html` only when the network fails
- `/api/**`, `/oauth2/**` and `/logout` excluded from `navigationUrls`
- nginx serves `manifest.webmanifest` and `icons/*.png` without `auth_request`; everything else, `ngsw-worker.js` and `ngsw.json` included, stays behind the login
- the static files behind the login are sent with `Cache-Control: no-cache`, so the network fetch of the service worker always reaches nginx and never takes an old `index.html` from the browser cache

## Consequences

- the portal can be added to the home screen and starts in its own window
- an expired session still ends at the Microsoft login, since navigations reach nginx
- offline the app shell starts, but without API data it only shows the error page
- manifest and icons are public; they contain only the name `homelab`, the colors and the logo
- a new build is picked up on the next start, the service worker compares `ngsw.json` and switches to the new version on the following navigation
- `ngsw-config.spec.ts` fails if someone adds a data group or drops one of the exclusions
