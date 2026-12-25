#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
PORT="${PORT:-3000}"
echo "Starting Quant Terminal on http://localhost:${PORT} ..."
if command -v open >/dev/null 2>&1; then
  (sleep 1 && open "http://localhost:${PORT}") &
elif command -v xdg-open >/dev/null 2>&1; then
  (sleep 1 && xdg-open "http://localhost:${PORT}") &
fi
exec node server.js
