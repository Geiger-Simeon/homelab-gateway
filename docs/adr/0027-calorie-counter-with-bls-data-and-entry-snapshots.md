# 27. Calorie counter with BLS data and entry snapshots

Date: 2026-12-10

## Status

Accepted

## Context

The calorie counter is the second own app in the portal ([ADR 0025](0025-build-own-apps-into-the-portal-with-mariadb.md)). It needs a food table with nutrition values, a way to log what was eaten per day and meal, and recipes from the recipe book as entries. A browser prototype used a small hand-written food list and kept everything in `localStorage`.

Food data options:

- Open Food Facts: packaged products with barcodes, ODbL (share-alike for the database), quality varies by product, online lookups would send every barcode to a third party
- BLS 4.0 (Bundeslebensmittelschlüssel, Max Rubner-Institut): about 7,100 generic foods with German names and checked values, CC BY 4.0, one Excel file, no barcodes
- hand-written list: no license questions, but small and every value typed by hand

Recipes and foods can change after something was logged: a recipe gets edited, a BLS update corrects a value, an own food is deleted.

## Decision

- food table: BLS 4.0, imported from the Excel file (`/var/lib/homelab-portal/bls.xlsx`, copied by `deploy.ps1` from the git-ignored `bls/` folder); the portal imports it on start when its SHA-256 differs from the last import, updates rows by BLS code and soft-deletes codes that disappeared; a broken file keeps the old data
- the BLS file stays out of the repo, the source and license are named in the docs (CC BY 4.0, Max Rubner-Institut)
- own foods per user for packaged products, with an optional barcode; barcodes are read in the browser with the `BarcodeDetector` API, no library
- a barcode without an own food is looked up in Open Food Facts through the portal API (`GET /api/calories/foods/lookup/{barcode}`), so the CSP stays at `'self'`; a hit only fills the form for a new own food, saved it is found by its barcode next time; no hit opens the same form with the barcode filled in (amended 2026-12-10, #54)
- entries store a snapshot: name, amount, unit (`GRAM` or `PORTION`) and the nutrition values per unit at the time of logging; foods are referenced by id, recipes by their recipe id, only for "recently used"
- for recipes the client sends name and values per portion from `GET /api/recipes`, the server takes them as they are; missing values stay `null` and the day shows how many entries have no kcal
- everything belongs to the Entra object id (`oid`) of the user, other users' entries answer `404`
- saved meals (templates) copy their items as snapshots too, goals are per user and optional
- the food search runs in memory (BLS rows plus own foods), with a small synonym list for common German words (Magerquark, Eier, Nudeln)
- the photo button is only a placeholder, analysis of meal photos is a separate decision later

## Consequences

- past days never change when a recipe or a BLS value changes, which is what a log should do; a wrong entry has to be fixed or logged again by hand
- no barcodes for BLS foods, packaged products need an own food once; after that the barcode finds it
- every barcode without an own food goes to Open Food Facts, only the code, no user data; the Pi needs outgoing HTTPS for it, `portal.calories.off-url` empty switches it off (dev profile and tests)
- values from Open Food Facts are what the community entered (ODbL); the form shows them before saving, the saved own food is a private copy
- the BLS file has to be downloaded by hand (blsdb.de) and placed in `bls/` before the deploy; without it the search only shows own foods
- the import reads the whole sheet on start, which costs a few seconds and some memory once per changed file (heap limit of the unit is 256 MB)
- CC BY 4.0 needs the attribution wherever the data is shown publicly; the portal is private, the README names the source
- `BarcodeDetector` exists in Chrome and Edge on Android and on the desktop, not in Firefox and not reliably in Safari (behind a flag, as far as known, untested); without it the barcode button is hidden and the barcode can be typed into the search
