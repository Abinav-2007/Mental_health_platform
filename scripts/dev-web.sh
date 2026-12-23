#!/usr/bin/env bash
# The Flutter patient web app with hot reload on http://localhost:${WEB_PORT:-5173}, sending /api to the API on
# ${PORT:-3000} so the browser sees one origin. Press r to hot reload, R to restart. Needs the API running.
set -euo pipefail
cd "$(dirname "$0")/../flutter_app"
# Flutter reads its dev-server proxy only from this file; written each time so it follows PORT. Not committed.
cat > web_dev_config.yaml <<YAML
server:
  proxy:
    - prefix: /api/
      target: http://localhost:${PORT:-3000}
YAML
exec flutter run -d web-server --web-port "${WEB_PORT:-5173}" -t lib/main.dart
