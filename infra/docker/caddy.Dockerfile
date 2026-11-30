# Kirish nuqtasi: Caddy (avtomatik HTTPS) + Telegram Mini App'ning statik fayllari.
FROM node:24-alpine AS tma
RUN corepack enable
WORKDIR /src
COPY apps/tma/package.json apps/tma/pnpm-lock.yaml apps/tma/pnpm-workspace.yaml ./
RUN corepack pnpm install --frozen-lockfile
COPY apps/tma/ ./
# Mini App API'ga o'z domeni orqali murojaat qiladi (Caddy /api/* ni API'ga uzatadi) — CORS kerak emas.
ENV VITE_API_URL=/
RUN corepack pnpm build

FROM caddy:2.10-alpine
COPY infra/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=tma /src/dist /srv/tma
