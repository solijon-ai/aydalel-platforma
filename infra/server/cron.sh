#!/bin/bash
# Rejali ishlar (cron) va ularning loglari — /etc/cron.d/aydalel, /etc/logrotate.d/aydalel.
# Qayta ishga tushirish xavfsiz: fayl o'zgarmagan bo'lsa hech narsa qilmaydi.
#   sudo bash infra/server/cron.sh
#
# Chaqiruvchilar: infra/server/setup.sh (birinchi sozlash) va infra/server/deploy.sh (har deploy'da) —
# yangi versiyada rejali ish qo'shilsa yoki o'zgarsa, serverda qo'lda `make server-setup` kerak emas
# (aks holda server eski jadval bilan qolib ketadi: monitoring va zaxira tekshiruvi ishlamaydi).
#
# Ishlar (Toshkent vaqti bilan; xato bo'lsa egaga Telegram xabari — notify.sh):
#   har 5 daqiqada   — uptime monitoring (sayt, panel, API, Mini App, konteynerlar, disk)
#   har 5 daqiqada   — WAL arxivini offsite'ga yuklash (offsite sozlangan bo'lsa)
#   har soatda       — zaxiralar yangiligini tekshirish (26 soat)
#   02:30 har kuni   — baza zaxirasi (shifrlangan)
#   03:00 har kuni   — fayllar ombori zaxirasi (shifrlangan)
#   03:15 yakshanba  — base backup (PITR uchun, offsite sozlangan bo'lsa)
#   03:45 har kuni   — offsite nusxa (offsite sozlangan bo'lsa), 30 kun saqlash
#   04:00 yakshanba  — osilib qolgan Docker obrazlarini tozalash
#   05:00 1-sana     — zaxiradan tiklash sinovi
# Natija (oxirgi qator): "cron: o'zgarmadi" yoki "cron: yangilandi".
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "root sifatida ishga tushiring: sudo bash infra/server/cron.sh" >&2
  exit 1
fi

. "$(dirname "$0")/lib.sh"
BACKUP_DIR="$(backup_dir)"
CRON_FILE="${CRON_FILE:-/etc/cron.d/aydalel}"
LOGROTATE_FILE="${LOGROTATE_FILE:-/etc/logrotate.d/aydalel}"

mkdir -p "$BACKUP_DIR" "$BACKUP_DIR/wal" "$STATE_DIR"
chmod 700 "$BACKUP_DIR" "$STATE_DIR"
RUN="bash $APP_DIR/infra/server/cron-run.sh"

new="$(mktemp)"
trap 'rm -f "$new"' EXIT
cat > "$new" <<EOF
# Aydalel platformasi — rejali ishlar (vaqt: Asia/Tashkent). Yaratuvchi: infra/server/cron.sh
# Qo'lda o'zgartirmang: har deploy'da qayta yoziladi.
# Xato bo'lsa egaga Telegram xabari (ALERT_TELEGRAM_* .env.prod'da yoki panel orqali xodimlar boti).
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

# Uptime monitoring (sayt, panel, API, Mini App, konteynerlar, disk, WAL arxivi)
*/5 * * * * root bash $APP_DIR/infra/server/monitor.sh >> /var/log/aydalel-monitor.log 2>&1

# WAL arxivini offsite'ga yuklash (offsite sozlanmagan bo'lsa — hech narsa qilmaydi)
*/5 * * * * root $RUN wal bash $APP_DIR/infra/backup/offsite.sh wal >> /var/log/aydalel-wal.log 2>&1

# Zaxiralar yangiligi (26 soatdan eski bo'lsa — ogohlantirish)
17 * * * * root bash $APP_DIR/infra/server/check-backups.sh >> /var/log/aydalel-monitor.log 2>&1

# Baza zaxirasi (shifrlangan, 30 kun saqlanadi)
30 2 * * * root $RUN db-backup make -C $APP_DIR prod-backup >> /var/log/aydalel-backup.log 2>&1

# Fayllar ombori zaxirasi (shifrlangan, 14 kun saqlanadi)
0 3 * * * root $RUN storage-backup bash $APP_DIR/infra/backup/storage_backup.sh >> /var/log/aydalel-backup.log 2>&1

# Base backup (PITR uchun, haftada bir; offsite sozlanmagan bo'lsa o'tkazib yuboriladi)
15 3 * * 0 root $RUN basebackup bash $APP_DIR/infra/backup/basebackup.sh >> /var/log/aydalel-backup.log 2>&1

# Offsite nusxa (boshqa joyga; sozlanmagan bo'lsa logga ogohlantirish yoziladi)
45 3 * * * root $RUN offsite bash $APP_DIR/infra/backup/offsite.sh >> /var/log/aydalel-backup.log 2>&1

# Osilib qolgan Docker obrazlari va build keshini tozalash.
# "-a" ishlatilmaydi: SHA bilan belgilangan oldingi versiyalar (make prod-rollback) saqlanib qolsin.
0 4 * * 0 root docker image prune -f --filter "until=168h" >/dev/null 2>&1; docker builder prune -af --filter "until=168h" >/dev/null 2>&1

# Zaxiradan tiklash sinovi (oyiga bir marta)
0 5 1 * * root $RUN restore-test make -C $APP_DIR prod-backup-test >> /var/log/aydalel-backup.log 2>&1
EOF

cat > "$LOGROTATE_FILE" <<'EOF'
/var/log/aydalel-backup.log /var/log/aydalel-monitor.log /var/log/aydalel-wal.log {
  weekly
  rotate 8
  compress
  missingok
  notifempty
}
EOF

if [ -f "$CRON_FILE" ] && cmp -s "$new" "$CRON_FILE"; then
  echo "cron: o'zgarmadi ($CRON_FILE)"
  exit 0
fi
# cron /etc/cron.d dagi o'zgarishni har daqiqada o'zi sezadi — qayta ishga tushirish shart emas
install -m 644 "$new" "$CRON_FILE"
echo "cron: yangilandi ($CRON_FILE)"
