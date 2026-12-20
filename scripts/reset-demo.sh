#!/usr/bin/env sh
# DESTRUCTIVE: wipes the Docker demo database and re-creates the synthetic demo data.
set -eu
cd "$(dirname "$0")/.."
[ "${1:-}" = "--yes" ] || { echo "This deletes ALL data in the demo database. Re-run with --yes to confirm."; exit 1; }
docker compose exec -T app node dist/server/server/db/reset.js --yes
docker compose restart app >/dev/null
echo "Demo database reset."
