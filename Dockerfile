# ==============================================================================
# Stage 1: Build do Frontend (React + Vite + PWA)
# ==============================================================================
FROM node:24-bookworm-slim AS frontend-builder

WORKDIR /build/frontend

COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund

COPY frontend/ ./
# URL vazia => chamadas /api/v1/* usam a mesma origem do servidor Express
ENV VITE_API_BASE_URL=""
RUN npm run build

# ==============================================================================
# Stage 2: Build do Backend (Express + TypeScript + Prisma Client)
# ==============================================================================
FROM node:24-bookworm-slim AS backend-builder

WORKDIR /build/backend

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY backend/package*.json ./
RUN npm ci --no-audit --no-fund

COPY backend/prisma ./prisma
RUN npx prisma generate

COPY backend/tsconfig*.json ./
COPY backend/src ./src
RUN npm run build

# ==============================================================================
# Stage 3: Runtime Único (API Express servindo Frontend SPA na mesma porta)
# ==============================================================================
FROM node:24-bookworm-slim AS runner

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
  openssl \
  ca-certificates \
  iputils-ping \
  traceroute \
  tini \
  && rm -rf /var/lib/apt/lists/*

COPY backend/package*.json ./
COPY backend/prisma ./prisma

# Instala apenas dependências de produção + CLI Prisma 6 (mesma versão do client) para migrate deploy
RUN npm ci --omit=dev --no-audit --no-fund \
  && npm install --no-save --no-audit --no-fund prisma@6.19.3 \
  && npx prisma generate

COPY --from=backend-builder /build/backend/dist ./dist
COPY --from=frontend-builder /build/frontend/dist ./public
COPY docker/entrypoint.sh /app/entrypoint.sh

RUN sed -i 's/\r$//' /app/entrypoint.sh \
  && chmod +x /app/entrypoint.sh \
  && mkdir -p /app/uploads

ENV NODE_ENV=production
ENV PORT=3001
ENV SPA_PORT=8080
ENV SERVE_FRONTEND_DIR=/app/public
ENV RUN_MIGRATIONS=true

EXPOSE 3001 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/v1/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--", "/app/entrypoint.sh"]
