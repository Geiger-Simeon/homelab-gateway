# 30. Pull the Pi backup from the PC with restic

Date: 2026-12-10

## Status

Accepted

## Context

The Pi had no backup: the databases `nextcloud` and `homelab_portal` (recipes, photos as blobs, calorie entries), the Nextcloud config and data, and `/etc` with the keys and secrets. Nextcloud files are synced to the PC, but that is no backup: a deletion or a broken file syncs as well, and the databases are not in it.

Target is an empty 2 TB HDD in the PC. Requirements:

- no software on that disk, only the backup itself
- the Pi stays encapsulated: it gets no credentials for other machines and never connects to the PC (its only outgoing connection stays the tunnel, [ADR 0002](0002-vps-as-entry-point-pi-connects-out-via-wireguard.md))
- automatic, although the PC is not always on
- encrypted and versioned, a deletion on the Pi must not wipe the backup

Options:

- the Pi pushes to an SMB share on the PC: the Pi would need credentials for the PC and connect out, the PC would run a file share; both break the encapsulation
- Wake-on-LAN from the Pi plus a push: the same problems, and the PC would have to stay in standby on power
- the Pi encrypts a full archive with `age` (public key only on the Pi), the PC only stores the files: the PC never sees plaintext, but every run is a full copy, 30 versions need 30 times the data
- the PC pulls with restic: a scheduled task reads a tar stream from the Pi over SSH, restic stores it encrypted and deduplicated

## Decision

The PC pulls with restic.

- Pi: `homelab-backup-stream` writes one uncompressed tar stream to stdout: a `mariadb-dump --single-transaction` of every non-system database (Nextcloud in maintenance mode only while the dump runs), a manifest with the versions, the Nextcloud config and data without previews and upload caches, `/etc`, `/var/lib/lego`, `/var/lib/homelab-portal`. The dump is staged on the data disk, not on the SD card
- Pi: system user `homelab-backup` without password; its only key has `restrict,from="<LAN_CIDR>",command="sudo -n /usr/local/sbin/homelab-backup-stream"` in a root-owned `authorized_keys`, sudo allows exactly that script without arguments. The key comes from `BACKUP_SSH_PUBKEY` in `.env`, `setup-pi.sh` installs it; the user is in `AllowUsers`
- PC: `backup-setup.ps1` installs restic (pinned version and SHA-256) to `%LOCALAPPDATA%\homelab-backup`, creates the key, the repository on the HDD and the scheduled task `\homelab\homelab-backup`, which runs a copy of `backup-pi.ps1` from there, so it doesn't depend on the checkout of the repo. The restic password is stored with DPAPI (only this Windows user can decrypt it) and belongs into the password manager as well
- PC: `backup-pi.ps1` runs `restic backup --stdin-from-command -- ssh ...`, so a failed stream on the Pi leaves no snapshot; then `forget --prune` (7 daily, 4 weekly, 12 monthly) and `check --read-data-subset 5%`. A failed run shows a Windows notification, everything goes into `backup.log`
- schedule: daily and 10 minutes after logon, a missed run starts once the PC is on (`StartWhenAvailable`); the script skips when the last good backup is younger than 20 hours. The task only runs while the user is logged on, so no Windows password is stored

## Consequences

- nothing installed on the HDD, the restic repository is plain files; restic itself is one exe on the system disk
- deduplication: after the first run only changed chunks are written; the tar is uncompressed on purpose, compressed streams don't deduplicate. Every run still reads and sends all data, the run time grows with it (roughly 3 hours per TB at 100 MB/s); the 20 hours count from the start of the last good run
- the Pi opens no connection; the PC reaches it on port 22 from the LAN like `deploy.ps1`
- whoever steals the backup key from the PC can read the full stream, i.e. all data and secrets of the Pi, from the LAN. That is the price of pulling; the key can't do anything else (no shell, no forwarding, no other command), and removing `BACKUP_SSH_PUBKEY` and running `setup-pi.sh` revokes it
- the backup contains every secret of the Pi; the repository is encrypted, the password in the password manager is the only way back if the PC is lost
- the Nextcloud files are read while Nextcloud runs again; a file changed between dump and tar is newer than the database knows, `occ files:scan --all` after a restore fixes that
- no backup while the PC stays off; the log and the notification only show failed runs, not missing ones, and not a run that the task stops after 8 hours
- the backup lies in the same flat as the Pi, it doesn't protect against fire or theft of both (an offsite copy would be a second repository, e.g. `restic copy` to an external disk)
