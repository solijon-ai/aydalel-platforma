#!/bin/bash
# Tender portali uchun O'zbekistondagi oraliq server (Ubuntu 24.04, root). Qayta ishga tushirish xavfsiz.
#   sudo bash setup.sh <asosiy-server-IP>
#
# Nega: cooperation.uz va tender.mc.uz (2026-12-24 dan) chet el IP'laridan ochilmaydi, asosiy server
# esa chet elda. Shu kichik server
# faqat BITTA ishni qiladi: asosiy serverdan kelgan so'rovni ruxsat etilgan portalga uzatadi.
#   - faqat asosiy server IP'sidan ulanish qabul qilinadi (faervol + tinyproxy)
#   - faqat ALLOW_HOSTS dagi portallarga, faqat 443-port
#   - TLS portalgacha uzilmaydi: bu server so'rov mazmunini ko'rmaydi. Bu yerda ma'lumot, parol, kalit yo'q.
set -euo pipefail

SERVER_IP="${1:-}"
PORT="${RELAY_PORT:-3128}"
ALLOW_HOSTS="${ALLOW_HOSTS:-cabinet.cooperation.uz apisitender.mc.uz}"
CHECK_URL="${CHECK_URL:-https://cabinet.cooperation.uz/api/tender/public?pageIndex=1&pageSize=1}"
CHECK_TEXT="${CHECK_TEXT:-\"data\"}"

[ "$(id -u)" -eq 0 ] || { echo "root sifatida ishga tushiring" >&2; exit 1; }
[[ "$SERVER_IP" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || { echo "Ishlatish: sudo bash setup.sh <asosiy-server-IP>" >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive

echo "== 1. Portal shu serverdan ochiladimi"
command -v curl >/dev/null || { apt-get update -qq; apt-get install -y -qq curl ca-certificates >/dev/null; }
# Kod emas, mazmun tekshiriladi: portal noto'g'ri sahifaga ham 200 qaytaradi
if ! curl -s --max-time 20 "$CHECK_URL" | grep -q "$CHECK_TEXT"; then
  echo "Portal bu serverdan ham ochilmadi. Hech narsa o'rnatilmadi — boshqa provayder kerak." >&2
  exit 2
fi
echo "ochildi"

echo "== 2. O'rnatish"
apt-get update -qq
apt-get install -y -qq tinyproxy ufw unattended-upgrades >/dev/null

echo "== 3. Sozlash"
: > /etc/tinyproxy/allow-hosts
for host in $ALLOW_HOSTS; do
  printf '^%s$\n' "${host//./\\.}" >> /etc/tinyproxy/allow-hosts
done
cat > /etc/tinyproxy/tinyproxy.conf <<CONF
User tinyproxy
Group tinyproxy
Port $PORT
Timeout 120
MaxClients 20
LogLevel Notice
Allow $SERVER_IP
ConnectPort 443
Filter "/etc/tinyproxy/allow-hosts"
FilterExtended On
FilterDefaultDeny Yes
DisableViaHeader Yes
CONF

ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow 22/tcp >/dev/null
ufw allow from "$SERVER_IP" to any port "$PORT" proto tcp >/dev/null
ufw --force enable >/dev/null
systemctl enable tinyproxy >/dev/null 2>&1
systemctl restart tinyproxy

ip="$(curl -4 -s --max-time 10 https://api.ipify.org || true)"
echo
echo "Tayyor. Asosiy serverdagi .env.prod ga yozing:"
echo "TENDER_PROXY_URL=http://${ip:-<shu-server-IP>}:$PORT"
