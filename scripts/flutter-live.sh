#!/usr/bin/env bash
# Runs the Flutter client's own code against a real server and a freshly seeded test database. Needs `npm run build` first.
set -euo pipefail
cd "$(dirname "$0")/.."
export DATABASE_URL="${E2E_DATABASE_URL:-postgres://mh:mh@127.0.0.1:5433/mh_e2e}" PORT=3300
npm run -s db:reset -- --yes
AI_MODE=off SESSION_SECRET=live-only-secret-live-only-secret-live-only node dist/server/server/index.js > /tmp/flutter-live-server.log 2>&1 &
trap 'kill $!' EXIT
for _ in $(seq 60); do curl -sf "http://localhost:$PORT/api/health" > /dev/null && break; sleep 0.5; done
cd flutter_app
MH_SERVER="http://localhost:$PORT" flutter test test_live "$@"
