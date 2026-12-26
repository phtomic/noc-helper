# 08 — Guia de Deploy em Produção

Este documento reúne o checklist operacional para publicar a plataforma **NOC Hub v1.0** em servidor Linux/VM com **HTTPS**, **PostgreSQL 16**, **SSE em tempo real** e suporte completo ao **PWA**.

---

## 1. Checklist de Variáveis de Ambiente (`backend/.env`)

```env
NODE_ENV=production
PORT=3001

# PostgreSQL 16 (VM dedicada)
DATABASE_URL="postgresql://noc_user:SENHA_FORTE@IP_DA_VM:5432/noc?schema=public"

# Segredos obrigatórios (gere novos valores exclusivos!)
JWT_ACCESS_SECRET="<48+ bytes aleatorios base64url>"
ENCRYPTION_MASTER_KEY="<exatamente 64 caracteres hex = 32 bytes>"

# Domínios públicos (HTTPS)
CORS_ORIGINS="https://noc.suaempresa.com.br"
APP_BASE_URL="https://noc.suaempresa.com.br"
PUBLIC_API_BASE_URL="https://noc.suaempresa.com.br"

# OBRIGATÓRIO true em produção com HTTPS
COOKIE_SECURE=true

# Segurança SSRF
# true se o servidor NOC estiver na rede interna e precisar acessar Ollama/Zabbix/Monsta locais
# false se for SaaS público multi-tenant
ALLOW_LOCAL_LLM_URLS=true
ALLOW_PRIVATE_NETWORK_TARGETS=true

# Schedulers embutidos
ENABLE_LOCAL_MONITOR_SCHEDULER=true
ENABLE_INTEGRATION_SYNC_SCHEDULER=true
METRIC_RETENTION_DAYS=30
```

> [!IMPORTANT]
> Faça backup seguro da `ENCRYPTION_MASTER_KEY`. Sem ela não é possível descriptografar API Keys de LLM e credenciais de integrações já salvas no banco.

Gerar segredos fortes:
```bash
node -e "console.log('JWT:', require('crypto').randomBytes(48).toString('base64url'))"
node -e "console.log('ENC:', require('crypto').randomBytes(32).toString('hex'))"
```

---

## 2. Banco de Dados PostgreSQL (VM)

1. Aplicar migrations em produção (**não** usar `migrate dev` em prod):
   ```bash
   cd /opt/noc/backend
   npx prisma migrate deploy
   ```
2. Backup diário via cron (`pg_dump`):
   ```bash
   0 3 * * * pg_dump -Fc "$DATABASE_URL" > /backups/noc_$(date +\%F).dump
   ```
3. Retenção: limpar dumps com mais de 14 ou 30 dias conforme política da empresa.

---

## 3. Subir em Container Único com Docker Compose

O repositório já inclui [`Dockerfile`](../Dockerfile) (multi-stage), [`.env.example`](../.env.example) e [`docker-compose.yml`](../docker-compose.yml) empacotando **API Express + Frontend React/PWA** em **um único container**, com portas independentes e personalizáveis:

```bash
# Na raiz do repositório
cp .env.example .env
# Ajuste DATABASE_URL, API_PORT, SPA_PORT, PUBLIC_API_BASE_URL, APP_BASE_URL e segredos

docker compose up -d --build

# Acompanhar logs / migrations aplicadas no boot
docker compose logs -f noc
```

- **Portas expostas:**
  - `SPA_PORT` (padrão `8080`) → Frontend React/PWA (com proxy interno sem buffering de `/api/*` → `127.0.0.1:3001`).
  - `API_PORT` (padrão `3001`) → API Express direta (ideal para webhooks de Zabbix, Monsta e The Dude).
- **Migrations automáticas:** executadas no `entrypoint.sh` via `prisma migrate deploy` (controle com `RUN_MIGRATIONS=false` se preferir rodar manualmente).
- **Persistência:** anexos de RFO salvos no volume Docker `noc_uploads` (`/app/uploads`).
- **Diagnósticos de rede:** inclui `iputils-ping`, `traceroute` e `cap_add: [NET_RAW]`.
- **LLMs locais no host:** inclui `host.docker.internal:host-gateway` (ex: Ollama em `http://host.docker.internal:11434`).
- **HTTPS:** se publicar atrás de Nginx/Caddy com TLS, altere `COOKIE_SECURE=true` e `PUBLIC_API_BASE_URL="https://noc.suaempresa.com.br"`. Se rodar somente em HTTP na LAN, mantenha `COOKIE_SECURE=false`.

---

## 4. Build e Execução Manual (sem Docker)

```bash
# Backend
cd /opt/noc/backend
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build

# Frontend
cd /opt/noc/frontend
npm ci
npm run build   # gera /opt/noc/frontend/dist
```

### Exemplo de unidade `systemd` (`/etc/systemd/system/noc-api.service`)

```ini
[Unit]
Description=NOC Hub Express API
After=network.target

[Service]
Type=simple
User=noc
WorkingDirectory=/opt/noc/backend
EnvironmentFile=/opt/noc/backend/.env
ExecStart=/usr/bin/node /opt/noc/backend/dist/server.js
Restart=always
RestartSec=5
# Necessário caso queira ping ICMP raw sem root em alguns kernels Linux:
AmbientCapabilities=CAP_NET_RAW

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now noc-api
sudo systemctl status noc-api
```

---

## 4. Proxy Reverso HTTPS + SSE

### Nginx (`/etc/nginx/sites-available/noc.conf`)

> [!WARNING]
> As diretivas **`proxy_buffering off`** e **`proxy_read_timeout 3600s`** são obrigatórias nos blocos de API/SSE para que o streaming de IA e as atualizações do mapa cheguem instantaneamente.

```nginx
server {
    listen 443 ssl http2;
    server_name noc.suaempresa.com.br;

    ssl_certificate     /etc/letsencrypt/live/noc.suaempresa.com.br/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/noc.suaempresa.com.br/privkey.pem;

    root /opt/noc/frontend/dist;
    index index.html;

    client_max_body_size 12m;

    # SSE (streaming IA + eventos em tempo real)
    location ~ ^/api/v1/(events/stream|ai/conversations/.+/messages)$ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
        add_header X-Accel-Buffering no;
    }

    # REST API e Webhooks
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Service Worker nunca deve ficar preso em cache HTTP agressivo
    location = /sw.js {
        add_header Cache-Control "no-cache";
        try_files $uri =404;
    }

    # Fallback SPA
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### Caddy (`Caddyfile` — alternativa simples com HTTPS automático)

```caddyfile
noc.suaempresa.com.br {
    encode gzip

    handle /api/* {
        reverse_proxy 127.0.0.1:3001 {
            flush_interval -1
        }
    }

    handle {
        root * /opt/noc/frontend/dist
        try_files {path} /index.html
        file_server
    }
}
```

---

## 5. Evoluções Pós-v1.0 Planejadas

- **Rede Virtual / Fluxo de Tráfego Real:** cadastro de `NetworkLink` entre POPs/Recursos, coleta de tráfego por interface (SNMP/Zabbix/Monsta/NetFlow/sFlow) e visualização dinâmica de rotas BGP/OSPF no mapa.
- **2FA (TOTP)** e **SSO (OIDC/SAML)** para operadoras maiores.
- **Web Push** nativo no celular para alertas críticos com o app fechado.
- **Storage S3 / MinIO** para anexos de RFO em ambientes com múltiplas réplicas da API.
- **Importação KML/KMZ/GeoJSON** para traçados físicos de fibra óptica.
