#!/bin/sh
# Runs backup.sh once a day, from BACKUP_AT (HH:MM, Brasília time) on; a server that was off at that time does it when it comes
# back. A failure is logged and tried again in 10 minutes; 26 hours without a good backup make the container unhealthy.
set -u
trap 'exit 0' TERM INT
case "$BACKUP_AT" in
  [0-2][0-9]:[0-5][0-9]) at="${BACKUP_AT%:*}${BACKUP_AT#*:}" ;;
  *) echo "BACKUP_AT must be HH:MM, got: $BACKUP_AT" >&2; exit 1 ;;
esac

# In the background and waited for, so a stop is answered at once.
pause() { sleep "$1" & wait $!; }
done_today() { ls -d "/backups/$(date +%F)"_* >/dev/null 2>&1; }

while :; do
  if [ "$(date +%H%M)" -ge "$at" ] && ! done_today; then
    backup.sh || { echo "backup FAILED, trying again in 10 minutes" >&2; pause 600; continue; }
  fi
  pause 30
done
