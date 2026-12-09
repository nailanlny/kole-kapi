#!/usr/bin/env sh
# Back up the Kole-Kapi database from the Docker Compose install (MVP-19).
#
#   ./scripts/backup.sh                 writes backups/kole-kapi-YYYY-MM-DD-HHMMSS.sql.gz
#   ./scripts/backup.sh /mnt/backups    writes to another folder
#
# Run it from the folder with docker-compose.yml, for example every night from cron:
#   0 2 * * * cd /opt/kole-kapi && ./scripts/backup.sh >> backups/backup.log 2>&1
set -eu

target="${1:-backups}"
mkdir -p "$target"
file="$target/kole-kapi-$(date +%Y-%m-%d-%H%M%S).sql.gz"

# --clean --if-exists lets the same file restore into a database that already has tables.
docker compose exec -T db pg_dump -U kole_kapi --clean --if-exists --no-owner kole_kapi | gzip > "$file.partial"
# Only keep files that are complete and not empty.
if [ ! -s "$file.partial" ] || ! gzip -t "$file.partial"; then
  rm -f "$file.partial"
  echo "Backup failed: the dump is empty or damaged." >&2
  exit 1
fi
mv "$file.partial" "$file"
echo "Backup written: $file"
