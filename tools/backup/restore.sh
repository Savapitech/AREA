#!/usr/bin/env bash
# Restores a database backup: the most recent one, or the file given.
#   make restore
#   make restore BACKUP=backups/area-20261213T150000Z.dump
# The server and the runners are stopped during the restore so that nothing
# writes to the database, then started again.
set -euo pipefail
cd "$(dirname "$0")/../.."

file=${1:-$(ls -1t backups/area-*.dump 2>/dev/null | head -n 1 || true)}
if [ -z "$file" ] || [ ! -f "$file" ]; then
  echo "no backup to restore: run make backup first, or give BACKUP=<file>" >&2
  exit 1
fi

echo "backups available, most recent first:"
ls -1t backups/area-*.dump 2>/dev/null | head -n 5 | sed 's/^/  /'
echo "restoring $file (another one: make restore BACKUP=<file>)"
docker compose stop backend runner

# One transaction: if anything fails, the database is left as it was.
if docker compose exec -T postgres \
  pg_restore --username=area --dbname=area --clean --if-exists \
  --no-owner --single-transaction < "$file"; then
  status=0
  echo "restored $file"
else
  status=1
  echo "restore failed, the database was not changed" >&2
fi

docker compose start backend runner
exit "$status"
