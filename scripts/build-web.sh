#!/usr/bin/env bash
# Builds the Flutter web apps: the patient app for / into $OUT/web and the staff app for /staff/ into $OUT/staff.
# Usage: scripts/build-web.sh            (both; OUT defaults to dist/ in the repository)
#        scripts/build-web.sh staff      (only the staff app, as scripts/dev.sh does)
set -euo pipefail
cd "$(dirname "$0")/../flutter_app"
OUT="$(mkdir -p "${OUT:-../dist}" && cd "${OUT:-../dist}" && pwd)"
case "${1:-all}" in all | staff) ;; *) echo "Usage: $0 [staff]" >&2; exit 2 ;; esac

rm -rf "$OUT/staff"
flutter build web -t lib/main_staff.dart --base-href /staff/ --no-web-resources-cdn --no-wasm-dry-run -o "$OUT/staff"
# Every build copies all of web/; the offline worker and SQLite belong to the patient app only.
rm -f "$OUT/staff/"{mindful_sw.js,sw.js,sqflite_sw.js,sqlite3.wasm}
if [ "${1:-all}" = staff ]; then
  echo "Built $OUT/staff"
  exit
fi

rm -rf "$OUT/web"
flutter build web -t lib/main.dart --base-href / --no-web-resources-cdn --no-wasm-dry-run -o "$OUT/web"

# What mindful_sw.js caches at install. Left out: debug symbols, source maps, and the engine variants a
# JavaScript build never loads (skwasm and wimp are for --wasm builds); anything used later is cached on first use.
cd "$OUT/web"
files=$(find . -type f ! -name mindful_sw.js ! -name sw.js ! -name precache.json ! -name flutter_service_worker.js ! -name .last_build_id ! -name '*.symbols' ! -name '*.map' \
  ! -path './canvaskit/skwasm*' ! -path './canvaskit/wimp*' ! -path './canvaskit/webparagraph/*' \
  | sed 's|^\./||' | sort | sed 's/.*/"&"/' | paste -sd, -)
printf '[%s]\n' "$files" > precache.json
echo "Built $OUT/web ($(echo "$files" | tr ',' '\n' | wc -l) files cached for offline) and $OUT/staff"
