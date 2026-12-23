# 25. Build own apps into the portal, data in MariaDB

Date: 2026-12-10

## Status

Accepted; fixed categories and tags replaced by [31. Use free tags in the recipe book](0031-use-free-tags-in-the-recipe-book.md)

## Context

The recipe book is the first own app with data that users edit (create, change, delete recipes); the calorie counter follows and takes recipes over. The portal config had planned both as separate hostnames (`rezepte.<domain>`, `kalorien.<domain>`). A first prototype kept everything in the browser, with free text tags and free text fields that collected unrelated notes.

Per hostname the setup needs: a DNS record, a name in the VPS SNI map, a certificate name, an nginx site, a redirect URI in Entra and either its own oauth2-proxy config or a shared cookie domain.

For the data:

- MariaDB already runs on the Pi for Nextcloud, with its own config and update path
- PostgreSQL would be a second database server on a Pi with limited RAM
- SQLite or H2 as a file: no extra server, but a second kind of database to back up and no concurrent access from other tools

## Decision

- own apps are routes of the portal (`/rezepte`, later `/kalorien`): lazy loaded Angular routes in the same frontend, packages in the same Spring Boot API (`homelab.recipes`), behind the same oauth2-proxy and token check
- data in an own MariaDB database `homelab_portal` with an own user, next to `nextcloud`; `setup-pi.sh` creates both and generates the password once into `/etc/homelab-portal/db.env`
- Flyway owns the schema (`db/migration`, one version sequence for all apps: recipes started with `V1_x`, the calorie counter goes on with `V2_x`, a later script takes the next higher number whatever app it belongs to, because Flyway refuses a version below one already applied), Hibernate only validates it (`ddl-auto: validate`)
- the starting recipes come in through a Flyway Java migration from `recipes/seed.json`, so they are inserted exactly once and later edits stay in the database
- categories, tags and units are fixed enums in the backend; the API rejects anything else, the form only offers these values (`GET /api/recipes/schema`)
- one shared recipe book for everyone with `app-rezepte`, no owner per recipe; reading is also allowed for `app-kalorien`, writing only for `app-rezepte`
- shopping list and kcal filters belong to one user, keyed by the Entra object id (`oid`); nobody sees another user's list
- one photo per recipe as a blob in the same database, so one dump covers it; the browser scales it to 1600 px JPEG (drops EXIF location), the API checks the magic bytes and 3 MiB
- concurrent edits use optimistic locking (`version`), the second save gets `409`
- dev profile and tests use H2 in memory in MariaDB mode; H2 is left out of the packaged jar

## Consequences

- no DNS, certificate, VPS or Entra changes for new apps; the tile links to `/rezepte`
- the app roles `app-rezepte` and `app-kalorien` now guard the API instead of a hostname in nginx; access to the page itself is any portal role, the API answers `403` without the app role
- all own apps share one JVM and one deployment: a bug in one can take the others down, a release always ships all of them
- the backup concept now has to cover the `homelab_portal` database, not only Nextcloud; with photos it grows by a few hundred KB per recipe
- nginx allows 4 MB request bodies on `/api/` for the photo upload
- H2 in MariaDB mode is close but not identical; migrations were checked against a real MariaDB once and should be on every schema change
- new categories or tags need a code change and a release, which is intended (no ad-hoc tags)
