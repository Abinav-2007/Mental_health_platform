#!/usr/bin/env sh
# DESTRUCTIVE: replaces the Docker demo database with a backup file. Usage: scripts/restore.sh backups/<file>.sql --yes
set -eu
cd "$(dirname "$0")/.."
[ "${1:-}" ] && [ -f "$1" ] || { echo "Usage: scripts/restore.sh <backup.sql> --yes"; exit 1; }
[ "${2:-}" = "--yes" ] || { echo "This replaces ALL current data with $1. Re-run with --yes to confirm."; exit 1; }
docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U mindful -d mindful < "$1"
docker compose restart app >/dev/null
echo "Restored from $1"
