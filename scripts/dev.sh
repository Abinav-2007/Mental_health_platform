#!/usr/bin/env bash
# Starts the local database, the API server, the Flutter patient web app with hot reload and, when `adb devices`
# lists a phone or emulator, the Flutter app on each one. The staff app is rebuilt when out of date.
# Ctrl+C stops everything this script started.
# Usage: scripts/dev.sh            (API on 3000 with the staff app at /staff/, patient web app on 5173)
#        PORT=3001 scripts/dev.sh  (when 3000 is taken)
set -euo pipefail
cd "$(dirname "$0")/.."

export PORT="${PORT:-3000}"
export DATABASE_URL="${DATABASE_URL:-postgres://mh:mh@127.0.0.1:5433/mh}"
APP_ID=com.mindful.mindful

if curl -sf "http://localhost:$PORT/api/health" > /dev/null; then
  echo "Port $PORT already serves an app. Stop it or run: PORT=3001 $0" >&2
  exit 1
fi

# Phones and emulators in the "device" state (not "unauthorized" or "offline").
devices=()
if command -v adb > /dev/null; then
  mapfile -t devices < <(adb devices | awk 'NR > 1 && $2 == "device" { print $1 }')
fi
if [ ${#devices[@]} -gt 0 ] && ! command -v flutter > /dev/null; then
  echo "adb sees ${devices[*]} but flutter is not on PATH." >&2
  devices=()
fi

# Postgres in Docker on 5433, the same container the README's DATABASE_URL points at.
# Stopped on exit only if this script started it.
started_db=false
if [ "$(docker inspect -f '{{.State.Running}}' mindful-pg 2> /dev/null)" != true ]; then
  docker start mindful-pg > /dev/null 2>&1 || docker run -d --name mindful-pg \
    -e POSTGRES_USER=mh -e POSTGRES_PASSWORD=mh -e POSTGRES_DB=mh \
    -v mindful-pgdata:/var/lib/postgresql/data -p 127.0.0.1:5433:5432 postgres:16-alpine > /dev/null
  started_db=true
fi

cleanup() {
  trap - EXIT
  trap '' INT TERM # keep this shell alive while it stops the children below
  echo "Stopping..." >&2
  for d in "${devices[@]}"; do
    adb -s "$d" shell am force-stop "$APP_ID" > /dev/null 2>&1 || true
    adb -s "$d" reverse --remove "tcp:$PORT" > /dev/null 2>&1 || true
  done
  kill -TERM 0 2> /dev/null || true # the whole process group: npm, tsx watch, flutter and their children
  wait 2> /dev/null || true
  if $started_db; then docker stop mindful-pg > /dev/null 2>&1 || true; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

until docker exec mindful-pg pg_isready -U mh -d mh > /dev/null 2>&1; do sleep 0.5; done

[ -d node_modules ] || npm ci

# The staff app is served as a release build from dist/staff, which the server only looks for when it starts:
# rebuild it first when it is missing or older than the Flutter code.
if command -v flutter > /dev/null; then
  if [ ! -f dist/staff/index.html ] || [ -n "$(find flutter_app/lib flutter_app/web flutter_app/pubspec.yaml flutter_app/pubspec.lock -newer dist/staff/index.html -print -quit)" ]; then
    echo "Building the staff app for /staff/ (about a minute)..." >&2
    scripts/build-web.sh staff > /dev/null
  fi
fi

# The server migrates and seeds on start.
npm run -s dev:server &

if ! command -v flutter > /dev/null; then
  echo "flutter is not on PATH: only the API is running, on http://localhost:$PORT/api." >&2
  wait
  exit
fi
if [ ${#devices[@]} -eq 0 ]; then
  npm run -s dev:web
  exit
fi

npm run -s dev:web < /dev/null &
for _ in $(seq 120); do curl -sf "http://localhost:$PORT/api/health" > /dev/null && break; sleep 0.5; done
for d in "${devices[@]}"; do adb -s "$d" reverse "tcp:$PORT" "tcp:$PORT" > /dev/null; done

# Extra devices run in the background; the first keeps the terminal so r / R hot reload works.
cd flutter_app
for d in "${devices[@]:1}"; do
  flutter run -d "$d" --dart-define=SERVER="http://localhost:$PORT" < /dev/null &
done
flutter run -d "${devices[0]}" --dart-define=SERVER="http://localhost:$PORT"
