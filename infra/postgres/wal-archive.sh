#!/bin/sh
# PostgreSQL archive_command: wal-archive.sh %p %f  (compose.prod.yaml, postgres xizmati)
# WAL segmentini siqib /wal-archive ga yozadi (host'da: BACKUP_DIR/wal). U yerdan offsite.sh
# har 5 daqiqada shifrlab offsite'ga yuklaydi.
#
# Offsite sozlanmagan (OFFSITE_TYPE bo'sh) yoki WAL_ARCHIVE=off bo'lsa — segment arxivlanmaydi va
# muvaffaqiyat qaytariladi: postgres WAL'ni odatdagidek qayta ishlatadi, disk to'lmaydi.
# Yozib bo'lmasa xato qaytadi: postgres segmentni saqlab, keyinroq qayta urinadi
# (monitor.sh pg_stat_archiver orqali buni sezib, egaga xabar beradi).
set -eu

if [ -z "${OFFSITE_TYPE:-}" ] || [ "${WAL_ARCHIVE:-on}" = "off" ]; then
  exit 0
fi

src="$1"
dst="/wal-archive/$2.gz"

# Allaqachon arxivlangan (masalan, postgres qayta ishga tushgandan keyin takroriy urinish)
[ -f "$dst" ] && exit 0

gzip -c "$src" > "$dst.tmp"
sync "$dst.tmp" 2>/dev/null || sync
mv "$dst.tmp" "$dst"
