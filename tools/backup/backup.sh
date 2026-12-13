#!/bin/sh
# Runs in the backup container. Dumps the database every
# BACKUP_INTERVAL_SECONDS and keeps the BACKUP_KEEP most recent dumps.
# With --once, dumps at once and stops: that is `make backup`.
#
# The first scheduled dump waits one interval: dumping when the container
# starts would save an empty database after a reset, and that empty dump
# would be the most recent one, the one `make restore` takes.
set -eu
umask 077

interval=${BACKUP_INTERVAL_SECONDS:-3600}
keep=${BACKUP_KEEP:-48}
# The dumps belong to the owner of the folder on the host, not to root.
owner=$(stat -c '%u:%g' /backups)

once=false
if [ "${1:-}" = "--once" ]; then
  once=true
fi

while true; do
  if [ "$once" = false ]; then
    sleep "$interval"
  fi
  name="area-$(date -u +%Y%m%dT%H%M%SZ).dump"

  # Written under another name first, so a restore never takes a dump that
  # is still being written.
  if pg_dump --format=custom --file="/backups/$name.part"; then
    mv "/backups/$name.part" "/backups/$name"
    chown "$owner" "/backups/$name"
    echo "backup written: $name"
  else
    rm -f "/backups/$name.part"
    echo "backup failed: $name" >&2
  fi

  ls -1t /backups/area-*.dump 2>/dev/null | tail -n +"$((keep + 1))" |
    while read -r old; do
      rm -f "$old"
      echo "backup removed: ${old#/backups/}"
    done

  if [ "$once" = true ]; then
    exit 0
  fi
done
