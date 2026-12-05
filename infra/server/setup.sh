#!/bin/bash
# Serverni bir marta sozlash (Ubuntu 24.04, root). Qayta ishga tushirish xavfsiz.
#   sudo bash infra/server/setup.sh
#
# Nima qiladi:
#   1. Vaqt zonasi Asia/Tashkent + aniq vaqt (NTP)
#   2. Faervol (ufw): faqat 22, 80, 443 ochiq
#   3. Parol tanlashga qarshi himoya (fail2ban, SSH)
#   4. Xavfsizlik yangilanishlari avtomatik (unattended-upgrades, qayta yuklashsiz)
#   5. Swap 4 GB (xotira yetmay qolsa xizmatlar yiqilmasin)
#   6. Docker va tizim loglari hajmini cheklash
#   7. Rejali ishlar (Toshkent vaqti bilan; xato bo'lsa egaga Telegram xabari — notify.sh):
#        har 5 daqiqada   — uptime monitoring (sayt, panel, API, Mini App, konteynerlar, disk)
#        har 5 daqiqada   — WAL arxivini offsite'ga yuklash (offsite sozlangan bo'lsa)
#        har soatda       — zaxiralar yangiligini tekshirish (26 soat)
#        02:30 har kuni   — baza zaxirasi (shifrlangan)
#        03:00 har kuni   — fayllar ombori zaxirasi (shifrlangan)
#        03:15 yakshanba  — base backup (PITR uchun, offsite sozlangan bo'lsa)
#        03:45 har kuni   — offsite nusxa (offsite sozlangan bo'lsa), 30 kun saqlash
#        04:00 yakshanba  — osilib qolgan Docker obrazlarini tozalash
#        05:00 1-sana     — zaxiradan tiklash sinovi
#
# SSH paroli bilan kirish O'ZGARTIRILMAYDI. Faqat kalit bilan kirish — alohida: make server-ssh-harden
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "root sifatida ishga tushiring: sudo bash infra/server/setup.sh" >&2
  exit 1
fi

APP_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="$APP_DIR/.env.prod"
[ -f "$ENV_FILE" ] || { echo "$ENV_FILE topilmadi" >&2; exit 1; }
. "$APP_DIR/infra/server/lib.sh"
# compose.prod.yaml bilan bir xil papka (BACKUP_DIR bo'sh bo'lsa: <repo>/backups)
BACKUP_DIR="$(backup_dir)"
export DEBIAN_FRONTEND=noninteractive

step() { printf '\n== %s\n' "$1"; }

step "1. Vaqt zonasi va NTP"
timedatectl set-timezone Asia/Tashkent
apt-get update -qq
apt-get install -y -qq chrony fail2ban unattended-upgrades ufw curl openssl rclone >/dev/null
systemctl enable --now chrony >/dev/null 2>&1 || true
timedatectl set-ntp true 2>/dev/null || true
date

step "2. Faervol"
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 443/udp >/dev/null
ufw --force enable >/dev/null
ufw status | head -12
# Eslatma: Docker o'z portlarini ufw'dan o'tkazib ochadi. Shuning uchun compose.prod.yaml'da
# faqat caddy (80/443) tashqariga chiqarilgan, baza va boshqa xizmatlar ichki tarmoqda.

step "3. fail2ban (SSH)"
cat > /etc/fail2ban/jail.d/aydalel.local <<'EOF'
[sshd]
enabled = true
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban >/dev/null 2>&1
systemctl restart fail2ban
# Qayta ishga tushgach socket bir necha soniyada paydo bo'ladi
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -S /var/run/fail2ban/fail2ban.sock ] && break; sleep 1; done
fail2ban-client status sshd | tail -3 || true

step "4. Avtomatik xavfsizlik yangilanishlari"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
cat > /etc/apt/apt.conf.d/52aydalel-upgrades <<'EOF'
// Server o'zi qayta yuklanmaydi (yadro yangilansa — qo'lda, ish vaqtidan tashqari).
Unattended-Upgrade::Automatic-Reboot "false";
EOF
echo "yoqildi (faqat xavfsizlik tuzatishlari, qayta yuklashsiz)"

step "5. Swap"
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
sysctl -q -w vm.swappiness=10
echo 'vm.swappiness=10' > /etc/sysctl.d/99-aydalel.conf
swapon --show

step "6. Loglar hajmi"
mkdir -p /etc/docker
if [ ! -f /etc/docker/daemon.json ]; then
  cat > /etc/docker/daemon.json <<'EOF'
{ "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "5" } }
EOF
  echo "Docker log cheklovi qo'yildi (keyingi Docker qayta ishga tushishida kuchga kiradi)"
fi
mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=500M\n' > /etc/systemd/journald.conf.d/aydalel.conf
systemctl restart systemd-journald

step "7. Rejali ishlar (cron)"
mkdir -p "$BACKUP_DIR" "$BACKUP_DIR/wal" /var/lib/aydalel
chmod 700 "$BACKUP_DIR" /var/lib/aydalel
RUN="bash $APP_DIR/infra/server/cron-run.sh"
cat > /etc/cron.d/aydalel <<EOF
# Aydalel platformasi — rejali ishlar (vaqt: Asia/Tashkent). Yaratuvchi: infra/server/setup.sh
# Xato bo'lsa egaga Telegram xabari (ALERT_TELEGRAM_* .env.prod'da).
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
chmod 644 /etc/cron.d/aydalel
# cron yangi vaqt zonasini faqat qayta ishga tushganda oladi
systemctl restart cron
cat > /etc/logrotate.d/aydalel <<'EOF'
/var/log/aydalel-backup.log /var/log/aydalel-monitor.log /var/log/aydalel-wal.log {
  weekly
  rotate 8
  compress
  missingok
  notifempty
}
EOF
echo "cron: /etc/cron.d/aydalel"
grep -qE '^OFFSITE_TYPE=.+' "$ENV_FILE" \
  || echo "DIQQAT: offsite zaxira sozlanmagan (OFFSITE_* .env.prod'da) — zaxiralar faqat shu diskda."
grep -qE '^ALERT_TELEGRAM_CHAT_ID=.+' "$ENV_FILE" \
  || echo "DIQQAT: ALERT_TELEGRAM_CHAT_ID bo'sh — xatolar haqida Telegram xabari kelmaydi."

step "Tayyor"
echo "Vaqt:      $(date '+%Y-%m-%d %H:%M %Z')"
echo "Zaxiralar: $BACKUP_DIR"
echo "Tekshirish: make prod-backup && make prod-offsite && bash infra/server/monitor.sh -v"
echo "Telegram sinovi: bash infra/server/notify.sh \"Sinov: ogohlantirishlar ishlayapti\""
