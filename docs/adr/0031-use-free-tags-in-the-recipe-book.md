# 31. Use free tags in the recipe book

Date: 2026-12-23

## Status

Accepted, replaces the fixed categories and tags of [25. Build own apps into the portal, data in MariaDB](0025-build-own-apps-into-the-portal-with-mariadb.md)

## Context

ADR 0025 made categories (Frühstück, Hauptgericht, Snack, Dessert) and tags (Einfrierbar, Kalt, Vegetarisch) fixed enums, so a recipe couldn't get an ad-hoc tag like "Backen" next to Dessert. In use the fixed lists didn't fit: no recipe was a breakfast, "Hauptgericht" applied to almost every recipe and filtered nothing, and a new useful tag needed a code change and a release. The list should only offer filters that match at least one recipe.

## Decision

- one list of free text tags per recipe, no categories; Snack and Dessert became tags, Frühstück and Hauptgericht were dropped (`V1_4`)
- no tag table: a tag exists while a recipe uses it, the filter chips are built from the loaded recipes
- new tags are typed in the recipe form; renaming and removing works on all recipes at once (`PUT`, `DELETE /api/recipes/tags`), renaming onto an existing tag merges both
- spelling is unified case-insensitively on save, "vegetarisch" joins an existing "Vegetarisch"
- units and aisles stay fixed enums, the scaling and the shopping list depend on them

## Consequences

- the original problem of ad-hoc tags is back in principle; the rename and merge dialog is the way to clean them up
- a tag can't exist without a recipe, a prepared but unused tag isn't possible
- tags are at most 30 characters and 20 per recipe
