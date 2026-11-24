#!/bin/bash
# To'liq mantiqiy zaxira: pg_dump -> AES-256 bilan shifrlash -> /backups.
# Superuser nomidan ishlaydi: FORCE RLS yoqilgan jadvallarni faqat u to'liq o'qiy oladi.
# Eslatma: bu kunlik to'liq nusxa. WAL arxivi (point-in-time recovery) alohida sozlanadi.
set -euo pipefail

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE berilmagan}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

mkdir -p "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
target="$BACKUP_DIR/${PGDATABASE}_${stamp}.dump.enc"

pg_dump --format=custom --no-owner \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$target.partial"
mv "$target.partial" "$target"

# Rollar pg_dump'ga kirmaydi: tuzilishini (parolsiz) yonida saqlaymiz.
pg_dumpall --roles-only --no-role-passwords > "$BACKUP_DIR/roles_${stamp}.sql"

find "$BACKUP_DIR" -maxdepth 1 -type f \( -name '*.dump.enc' -o -name 'roles_*.sql' \) \
  -mtime "+${RETENTION_DAYS}" -delete

echo "Zaxira tayyor: $target ($(du -h "$target" | cut -f1))"
