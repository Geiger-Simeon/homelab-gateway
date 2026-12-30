#!/usr/bin/env bash
# prints the CHANGELOG.md section of the current version, the text of its github release
# fails if the version isn't the same everywhere or has no section; runs in ci and in release.yml
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(python3 -c 'import xml.etree.ElementTree as e; print(e.parse("portal/backend/pom.xml").getroot().findtext("{*}version"))')
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "pom.xml: version $version isn't x.y.z" >&2; exit 1; }
for other in "$(jq -r .version portal/frontend/package.json)" "$(jq -r .version portal/frontend/package-lock.json)"; do
    [[ $other == "$version" ]] || { echo "package.json or package-lock.json: $other, pom.xml: $version" >&2; exit 1; }
done
notes=$(awk -v head="## $version" '/^## / { on = ($0 == head); next } on' CHANGELOG.md | sed '/./,$!d')
[[ -n $notes ]] || { echo "CHANGELOG.md has no section for $version" >&2; exit 1; }
printf '%s\n' "$notes"
