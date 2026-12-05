#!/bin/bash
# Zaxiralar yangiligini tekshirish (cron: har soatda). Rejali ish umuman ishga tushmay qolsa ham
# (cron o'chgan, server o'chib yongan) egaga xabar boradi.
#   - oxirgi baza zaxirasi (*.dump.enc) 26 soatdan eski bo'lmasin
#   - offsite sozlangan bo'lsa — oxirgi muvaffaqiyatli offsite nusxa ham 26 soatdan eski bo'lmasin
set -uo pipefail
. "$(dirname "$0")/lib.sh"

MAX_AGE_MIN="${BACKUP_MAX_AGE_MIN:-1560}"  # 26 soat
BACKUP_DIR="$(backup_dir)"
rc=0

fresh="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name '*.dump.enc' -mmin -"$MAX_AGE_MIN" 2>/dev/null | head -n 1)"
if [ -z "$fresh" ]; then
  latest="$(ls -1t "$BACKUP_DIR"/*.dump.enc 2>/dev/null | head -n 1 || true)"
  alert_fail "fresh-db" "so'nggi 26 soatda baza zaxirasi yo'q ($BACKUP_DIR). Oxirgisi: ${latest:-hech biri}. /var/log/aydalel-backup.log ni ko'ring."
  log "XATO: yangi baza zaxirasi yo'q"
  rc=1
else
  alert_ok "fresh-db" "baza zaxirasi yangilandi: $(basename "$fresh")"
fi

if offsite_configured; then
  if [ -n "$(find "$STATE_DIR/offsite_ok" -mmin -"$MAX_AGE_MIN" 2>/dev/null)" ]; then
    alert_ok "fresh-offsite" "offsite nusxa yangilandi"
  else
    alert_fail "fresh-offsite" "so'nggi 26 soatda offsite nusxa muvaffaqiyatli bo'lmagan. make prod-offsite ni qo'lda ishga tushirib ko'ring."
    log "XATO: offsite nusxa eskirgan"
    rc=1
  fi
fi

exit "$rc"
