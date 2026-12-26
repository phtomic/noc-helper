#!/bin/sh
set -e

mkdir -p /app/uploads

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[noc-hub] Aplicando migrations Prisma..."
  ./node_modules/.bin/prisma migrate deploy
fi

echo "[noc-hub] Iniciando API (porta ${PORT:-3001}) + Frontend SPA (porta ${SPA_PORT:-8080})..."
exec node dist/server.js
