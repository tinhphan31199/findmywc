#!/bin/bash
set -euo pipefail

API_PORT="${API_PORT:-5080}"
WEB_PORT="${WEB_PORT:-8080}"

export ASPNETCORE_URLS="http://127.0.0.1:${API_PORT}"
export ADMIN_API_URL="${ADMIN_API_URL:-http://127.0.0.1:${API_PORT}}"
export NEXT_TELEMETRY_DISABLED=1

dotnet /app/api/WcFinderAdmin.Api.dll &
api_pid=$!

(
  cd /app/web
  exec env HOSTNAME="0.0.0.0" PORT="${WEB_PORT}" node server.js
) &
web_pid=$!

shutdown() {
  trap - TERM INT
  kill -TERM "$api_pid" "$web_pid" 2>/dev/null || true
  wait "$api_pid" "$web_pid" 2>/dev/null || true
}
trap shutdown TERM INT

set +e
wait -n "$api_pid" "$web_pid"
rc=$?
set -e

shutdown
exit "$rc"
