#!/bin/sh
# One backup: /backups/<date>/{plannu.dump,keycloak.dump,files.tar.gz,SHA256SUMS}. Written aside and renamed at the end, so a
# folder with a date for a name is always complete. Then drops the ones older than BACKUP_KEEP_DAYS.
set -eu
umask 077
name="$(date +%Y-%m-%d_%H%M%S)"
work="/backups/.partial-$name"
rm -rf /backups/.partial-*
mkdir "$work"
# Every backup carries all the attachments again. Never fill the disk the database writes to: keep 3 GB free.
free_kb="$(df -Pk /backups | awk 'NR == 2 { print $4 }')"
need_kb="$((3 * 1024 * 1024 + $(du -sk /data/files | cut -f1)))"
if [ "$free_kb" -lt "$need_kb" ]; then
  echo "backup refused: only $((free_kb / 1024)) MB free on the disk. Lower BACKUP_KEEP_DAYS or get a bigger disk." >&2
  rm -rf "$work"
  exit 1
fi
trap 'rm -rf "$work"' EXIT

for db in plannu keycloak; do
  pg_dump --format=custom --file="$work/$db.dump" "$db"
  pg_restore --list "$work/$db.dump" >/dev/null # readable, not just written
done
tar -C /data/files -czf "$work/files.tar.gz" .
(cd "$work" && sha256sum plannu.dump keycloak.dump files.tar.gz >SHA256SUMS)
mv "$work" "/backups/$name"
touch /backups/last-success

find /backups -mindepth 1 -maxdepth 1 -type d -name '20*' -mmin "+$((BACKUP_KEEP_DAYS * 1440))" -exec rm -rf {} +
echo "backup ok: $name ($(du -sh "/backups/$name" | cut -f1))"
