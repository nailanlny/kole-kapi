#!/usr/bin/env sh
# Restore a Kole-Kapi backup made by scripts/backup.sh into the Docker Compose install (MVP-19).
#
#   ./scripts/restore.sh backups/kole-kapi-2027-01-31-020000.sql.gz
#
# This replaces everything in the database with the backup. The app is stopped during the restore
# so nobody publishes in the middle of it. Try it on a test install before you need it.
set -eu

file="${1:?Usage: ./scripts/restore.sh <backup file .sql.gz>}"
[ -s "$file" ] || { echo "Backup file not found or empty: $file" >&2; exit 1; }
gzip -t "$file" || { echo "Backup file is damaged: $file" >&2; exit 1; }

printf 'This replaces ALL Kole-Kapi data with %s. Type "restore" to continue: ' "$file"
read -r answer
[ "$answer" = "restore" ] || { echo "Cancelled."; exit 1; }

docker compose stop app
# Start the app again however the restore ends. A failed restore changes nothing (one transaction).
trap 'docker compose start app' EXIT
gunzip -c "$file" | docker compose exec -T db psql -U kole_kapi -d kole_kapi -v ON_ERROR_STOP=1 --single-transaction --quiet
echo "Restored from $file. Sign in and check that your projects and latest revisions are there."
