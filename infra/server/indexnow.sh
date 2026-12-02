#!/bin/bash
# Saytdagi barcha sahifalarni IndexNow orqali qidiruv tizimlariga yuboradi (Yandex, Bing va
# IndexNow'ni qo'llovchi boshqalar). Akkaunt kerak emas: kalit fayli saytning o'zida turadi
# (apps/site/public/<kalit>.txt), qidiruv tizimi shu fayl orqali sayt egasini tekshiradi.
#
#   make indexnow                       # sitemap.xml dagi barcha URL'lar
#   make indexnow SITE=https://aydalel.uz
#
# Har deploy'dan keyin yoki mahsulotlar qo'shilganda ishga tushiriladi. Bir xil URL'larni
# tez-tez qayta yuborish shart emas.
set -euo pipefail

SITE="${SITE:-https://aydalel.uz}"
SITE="${SITE%/}"
DIR="$(cd "$(dirname "$0")/../.." && pwd)"
KEY_FILE="$(ls "$DIR"/apps/site/public/*.txt 2>/dev/null | grep -E '/[0-9a-f]{32}\.txt$' | head -1 || true)"
[ -n "$KEY_FILE" ] || { echo "IndexNow kalit fayli topilmadi (apps/site/public/<32 hex>.txt)" >&2; exit 1; }
KEY="$(basename "$KEY_FILE" .txt)"

# Kalit fayli saytda ochiq bo'lishi shart, aks holda so'rov rad etiladi
if [ "$(curl -s "$SITE/$KEY.txt")" != "$KEY" ]; then
  echo "$SITE/$KEY.txt saytda topilmadi — avval deploy qiling" >&2
  exit 1
fi

# Deploy'dan so'ng sitemap bir necha daqiqa qisqa bo'ladi (build paytida API yo'q, mahsulotlar
# keyin qo'shiladi). Mahsulot sahifalari chiqquncha kutamiz (5 daqiqagacha), aks holda borini yuboramiz.
for _ in $(seq 1 20); do
  curl -fsS "$SITE/sitemap.xml" | grep '/products/[^<]' >/dev/null && break  # -q emas: pipefail'da curl SIGPIPE olmasin
  echo "sitemap hali to'liq emas, kutilmoqda..."
  sleep 15
done

PAYLOAD="$(curl -fsS "$SITE/sitemap.xml" | python3 -c '
import json, re, sys
from urllib.parse import urlparse
site, key = sys.argv[1], sys.argv[2]
urls = sorted(set(re.findall(r"<loc>([^<]+)</loc>", sys.stdin.read())))
print(json.dumps({"host": urlparse(site).hostname, "key": key,
                  "keyLocation": f"{site}/{key}.txt", "urlList": urls[:10000]}))
' "$SITE" "$KEY")"
COUNT="$(printf '%s' "$PAYLOAD" | python3 -c 'import json,sys;print(len(json.load(sys.stdin)["urlList"]))')"
echo "Yuboriladi: $COUNT ta URL"

for ENDPOINT in https://yandex.com/indexnow https://www.bing.com/indexnow; do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$ENDPOINT" \
    -H 'Content-Type: application/json; charset=utf-8' --data "$PAYLOAD")"
  # 200 — qabul qilindi, 202 — qabul qilindi (kalit tekshiruvi navbatda)
  echo "$ENDPOINT -> HTTP $CODE"
done
