#!/bin/bash
# Haftalik "base backup" — point-in-time recovery (PITR) uchun boshlang'ich nuqta.
# PITR = base backup + undan keyingi WAL fayllari (postgres har segmentni BACKUP_DIR/wal ga yozadi,
# offsite.sh ularni har 5 daqiqada offsite'ga yuklaydi).
# Faqat offsite sozlangan bo'lsa ishlaydi: aks holda WAL arxivi o'chiq va base backup ma'nosiz.
#
#   make prod-basebackup     (cron: yakshanba 03:15)
set -euo pipefail
. "$(dirname "$0")/../server/lib.sh"

if ! offsite_configured; then
  echo "Offsite sozlanmagan — WAL arxivi o'chiq, base backup o'tkazib yuborildi." >&2
  exit 0
fi

BACKUP_DIR="$(backup_dir)"
BACKUP_PASSPHRASE="$(env_get BACKUP_PASSPHRASE)"
[ -n "$BACKUP_PASSPHRASE" ] || die "BACKUP_PASSPHRASE berilmagan"
export BACKUP_PASSPHRASE

mkdir -p "$BACKUP_DIR"
target="$BACKUP_DIR/base_$(date -u +%Y%m%dT%H%M%SZ).tar.gz.enc"

# Konteyner ichida unix socket orqali (local replication — trust). Natija bitta tar: ma'lumot + kerakli WAL.
"${PROD[@]}" exec -T postgres \
  pg_basebackup -U postgres -D - -Ft -X fetch --checkpoint=fast --label "aydalel-weekly" \
  | gzip -6 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$target.partial"
mv "$target.partial" "$target"

# Mahalliy diskda faqat oxirgi ikkitasi (to'liq tarix offsite'da, 30 kun)
ls -1t "$BACKUP_DIR"/base_*.tar.gz.enc 2>/dev/null | tail -n +3 | xargs -r rm -f
log "Base backup tayyor: $target ($(du -h "$target" | cut -f1))"
