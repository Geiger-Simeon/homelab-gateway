# 33. Let the Pi install signed portal releases

Date: 2026-12-30

## Status

Accepted; replaces "deploying stays `deploy.ps1`" from [22. Run checks in GitHub Actions without deploy access](0022-run-checks-in-github-actions-without-deploy-access.md) for the portal, the rest of it stays

## Context

Every new portal function needed a build on the PC, a run of `deploy.ps1` and a check by hand, about an hour each time. The portal changes often, the rest of the setup rarely. Limits that stay from ADR 0022: GitHub gets no access to the hosts, no self-hosted runner on the Pi.

- deploying from GitHub Actions over SSH: keys to the Pi in GitHub secrets, and the Pi would have to be reachable
- the Pi builds `main` itself: Node and Maven on the Pi, foreign build code as part of the production host
- checksums in the release only: whoever can edit the release can edit the checksum
- an own signing key as GitHub secret: can leak, has to be rotated
- GitHub artifact attestations: signed through Sigstore with the identity of the workflow run, no key to keep; checked with `gh` (needs a login) or `cosign` (doesn't)

The database makes the way back harder: after a migration the old version may not fit the schema, and restoring a dump loses what was entered since.

## Decision

Release (`.github/workflows/release.yml`):

- a version in `portal/backend/pom.xml` on `main` without a tag becomes a release: all CI jobs again, build, attestation, GitHub release with `homelab-portal.tar.gz`
- the build job runs npm and Maven code and has a read-only token, only the publish job can sign and publish

Pi (`homelab-portal-update`, timer every 30 minutes from 5 to 24 h):

- asks the public GitHub API for the latest release, only a higher version counts
- `cosign` (pinned by checksum) has to confirm that `release.yml` on `main` of this repo built the file; the version inside has to match the tag, so an old build can't come back under a new one
- only the portal: jar and static files. The release names the last commit that changed `configs/pi`, `configs/shared`, `setup-pi.sh` or `lib.sh`, `deploy.ps1` leaves the list of its commits on the Pi; if that one is missing there, the release waits until `deploy.ps1` ran. Host files on the Pi may be newer than the release
- before each update a dump of `homelab_portal`, the 5 newest stay in `/var/backups/homelab-portal`
- the new version first runs on port 18081, which nginx doesn't know. It has to answer for 15 seconds, then the files are swapped and it starts on 8081. If not, dump and files go back. Nobody could write in between, so nothing gets lost
- a power loss in the middle is undone by `ExecStartPre` of `homelab-portal.service`, before the portal accepts requests
- a failed version isn't tried again, the next higher one is
- `homelab-portal-update rollback` later goes back to the previous version and keeps the data. This works while the migrations since then only added things (Flyway ignores newer versions, Hibernate ignores extra columns); if the old version doesn't start with the schema, the current one stays
- migrations therefore only add; dropping or renaming comes one release after the code stopped using it

`deploy.ps1` still installs everything including the portal, but no longer replaces a newer portal with an older build.

## Consequences

- merging a pull request that raises the version puts it live within about 35 minutes; without a new version nothing is deployed
- who can merge to `main` can run code on the Pi as user `homelab-portal`, and `deploy.ps1` no longer stands in between; the GitHub account needs MFA, `main` keeps its required checks
- a malicious dependency that passes the CI gets signed as well, the signature only proves where the build comes from
- the portal is down for one to two minutes per update
- the start is checked, not whether a function works; that is the job of the tests in the CI
- the result is a line in the system panel (`Portal-Version`), nobody gets a message
- changes to nginx, systemd units or the setup scripts still need `deploy.ps1`, and hold back portal releases until then
- the dumps are on the same disk as the database, no replacement for a backup
