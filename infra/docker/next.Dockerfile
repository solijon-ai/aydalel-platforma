# Next.js ilovalari (veb-panel va sayt) uchun bitta obraz: APP=web yoki APP=site.
# NEXT_PUBLIC_* qiymatlari build paytida kodga yoziladi, shuning uchun ular build argumenti.
FROM node:24-alpine AS build
ARG APP
RUN corepack enable
WORKDIR /src
COPY apps/${APP}/package.json apps/${APP}/pnpm-lock.yaml apps/${APP}/pnpm-workspace.yaml* ./
RUN corepack pnpm install --frozen-lockfile
COPY apps/${APP}/ ./

# Veb-panel: API shu domen orqali proksilanadi (/api/v1 -> API_PROXY_TARGET).
ARG NEXT_PUBLIC_API_URL=""
ARG API_PROXY_TARGET="http://api:8000"
# Sayt
ARG API_URL="http://api:8000"
ARG NEXT_PUBLIC_SITE_URL=""
ARG NEXT_PUBLIC_SITE_TENANT_SLUG="aydalel"
ARG NEXT_PUBLIC_SITE_NAME="Aydalel Group"
ARG NEXT_PUBLIC_MEDIA_URL=""
ARG NEXT_PUBLIC_META_PIXEL_ID=""
ARG NEXT_PUBLIC_GTAG_ID=""
ARG SITE_IMAGE_HOSTS=""
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    API_PROXY_TARGET=${API_PROXY_TARGET} \
    API_URL=${API_URL} \
    NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    SITE_TENANT_SLUG=${NEXT_PUBLIC_SITE_TENANT_SLUG} \
    NEXT_PUBLIC_SITE_TENANT_SLUG=${NEXT_PUBLIC_SITE_TENANT_SLUG} \
    NEXT_PUBLIC_SITE_NAME=${NEXT_PUBLIC_SITE_NAME} \
    NEXT_PUBLIC_MEDIA_URL=${NEXT_PUBLIC_MEDIA_URL} \
    NEXT_PUBLIC_META_PIXEL_ID=${NEXT_PUBLIC_META_PIXEL_ID} \
    NEXT_PUBLIC_GTAG_ID=${NEXT_PUBLIC_GTAG_ID} \
    SITE_IMAGE_HOSTS=${SITE_IMAGE_HOSTS} \
    NEXT_TELEMETRY_DISABLED=1
# public/ bo'sh bo'lsa git uni saqlamaydi — keyingi bosqichdagi COPY uchun papka bo'lishi shart.
RUN mkdir -p public && corepack pnpm build

FROM node:24-alpine
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
WORKDIR /app
COPY --from=build --chown=node:node /src/.next/standalone ./
COPY --from=build --chown=node:node /src/.next/static ./.next/static
COPY --from=build --chown=node:node /src/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
