#!/bin/bash
# Egaga Telegram orqali ogohlantirish yuboradi.
#   bash infra/server/notify.sh "Xabar matni"
#
# .env.prod: ALERT_TELEGRAM_BOT_TOKEN (bo'sh bo'lsa STAFF_BOT_TOKEN) va ALERT_TELEGRAM_CHAT_ID
# (egasining Telegram ID'si; botga avval /start yozilgan bo'lishi shart).
# Ular berilmagan bo'lsa — panelda kiritilgan xodimlar boti orqali Telegram'i ulangan platforma
# adminlariga (`python -m platform_core.cli alert`).
# Sozlanmagan bo'lsa xabar faqat stderr/logga chiqadi va skript xatosiz tugaydi —
# ogohlantirish yo'qligi asosiy ishni to'xtatmasligi kerak.
set -uo pipefail
. "$(dirname "$0")/lib.sh"

msg="${*:-}"
[ -n "$msg" ] || { echo "Foydalanish: notify.sh \"xabar\"" >&2; exit 2; }

token="$(env_get ALERT_TELEGRAM_BOT_TOKEN)"
[ -n "$token" ] || token="$(env_get STAFF_BOT_TOKEN)"
chat="$(env_get ALERT_TELEGRAM_CHAT_ID)"
text="[$(hostname -s 2>/dev/null || hostname) $(date '+%Y-%m-%d %H:%M')] $msg"
text="${text:0:3800}"  # Telegram chegarasi 4096 belgi

if [ -z "$token" ] || [ -z "$chat" ]; then
  # Zaxira yo'l: xodimlar boti tokeni panelda (bazada, shifrlangan) — xabar platforma adminlarining
  # tasdiqlangan Telegram'iga `cli alert` orqali boradi (.env.prod'ga token yozish shart emas).
  # Baza ishlamasa bu ham yuborilmaydi — xabar logda qoladi.
  if command -v docker >/dev/null 2>&1 \
    && timeout 120 "${PROD[@]}" --profile tools run --rm --no-deps -T cli \
      python -m platform_core.cli alert "$text" >/dev/null 2>&1; then
    exit 0
  fi
  echo "OGOHLANTIRISH: Telegram ogohlantirish yuborilmadi (ALERT_TELEGRAM_* yo'q, panel orqali ham bo'lmadi). Xabar: $text" >&2
  exit 0
fi

# Token buyruq qatoriga (ps) chiqmasin: URL curl'ga stdin'dagi konfiguratsiya orqali beriladi.
if ! printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$token" \
  | curl -sS -o /dev/null -w '%{http_code}' --max-time 20 --retry 2 -K - \
      --data-urlencode "chat_id=$chat" --data-urlencode "text=$text" \
      --data-urlencode "disable_web_page_preview=true" | grep -q '^200$'; then
  echo "OGOHLANTIRISH: Telegram xabari yuborilmadi. Xabar: $text" >&2
fi
exit 0
