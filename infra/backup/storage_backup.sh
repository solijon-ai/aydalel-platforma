#!/bin/bash
# Fayllar ombori (SeaweedFS hajmi) zaxirasi: tar.gz → openssl AES-256 (BACKUP_PASSPHRASE) → BACKUP_DIR.
# Ombordagi fayllar o'zi ham SSE bilan shifrlangan (kaliti STORAGE_SSE_KEK, zaxiraga kirmaydi).
# Serverda root sifatida ishlaydi (cron, 03:00). Mahalliy diskda 14 kun saqlanadi.
set -euo pipefail
. "$(dirname "$0")/../server/lib.sh"

BACKUP_DIR="$(backup_dir)"
KEEP_DAYS="$(env_get STORAGE_BACKUP_RETENTION_DAYS 14)"
BACKUP_PASSPHRASE="$(env_get BACKUP_PASSPHRASE)"
[ -n "$BACKUP_PASSPHRASE" ] || die "BACKUP_PASSPHRASE berilmagan"
export BACKUP_PASSPHRASE

mkdir -p "$BACKUP_DIR"
target="$BACKUP_DIR/storage_$(date +%Y%m%d).tar.gz.enc"

docker run --rm --network none -v aydalel_storagedata:/data:ro alpine:3.22 tar czf - -C /data . \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$target.partial"
mv "$target.partial" "$target"

# Eski zaxiralar (eski shifrlanmagan storage_*.tar.gz ham)
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'storage_*.tar.gz*' -mtime +"$KEEP_DAYS" -delete
log "Fayllar ombori zaxirasi: $target ($(du -h "$target" | cut -f1))"
