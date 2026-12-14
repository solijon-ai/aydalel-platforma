#!/bin/sh
# SeaweedFS (S3-mos ombor). Kalitlar muhit o'zgaruvchilaridan olinadi, konfiguratsiya fayli
# konteyner ichida yaratiladi (sirlar repoga yoki diskka ochiq yozilmaydi).
# Anonim foydalanuvchi faqat tenants/*/public/ ostidagi fayllarni o'qiy oladi (ro'yxat ham yopiq) —
# omborning o'zida ham, Caddy'da ham (infra/caddy/Caddyfile, media domeni). Ikki qavat: biri
# xato sozlansa ham maxfiy fayllar (shartnoma, hujjat) ochilib qolmaydi.
set -eu
: "${S3_ACCESS_KEY:?S3_ACCESS_KEY kerak}"
: "${S3_SECRET_KEY:?S3_SECRET_KEY kerak}"
: "${S3_BUCKET:=platform}"

umask 077
cat > /tmp/s3.json <<EOF
{
  "identities": [
    {
      "name": "platform",
      "credentials": [{"accessKey": "${S3_ACCESS_KEY}", "secretKey": "${S3_SECRET_KEY}"}],
      "actions": ["Admin", "Read", "Write", "List", "Tagging"]
    },
    {
      "name": "anonymous",
      "actions": ["Read:${S3_BUCKET}/tenants/*/public/*"]
    }
  ]
}
EOF

# -ip.bind=0.0.0.0: konteyner bir nechta tarmoqda (backend — API, media — Caddy). Bo'lmasa weed
# bitta aniqlangan manzilda tinglaydi va ikkinchi tarmoqdan ulanish rad etiladi (Connection refused).
exec weed server -dir=/data -ip.bind=0.0.0.0 -s3 -s3.port=8333 -s3.config=/tmp/s3.json \
  -master.volumeSizeLimitMB=1024 -volume.max=0
