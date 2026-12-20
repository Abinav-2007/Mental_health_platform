#!/usr/bin/env sh
# Logical backup of the Docker demo database into ./backups (safe; read-only on the database).
set -eu
cd "$(dirname "$0")/.."
mkdir -p backups
f="backups/mindful-$(date +%Y%m%d-%H%M%S).sql"
docker compose exec -T db pg_dump -U mindful -d mindful --clean --if-exists --no-owner > "$f"
echo "Backup written to $f ($(wc -c < "$f") bytes)"
