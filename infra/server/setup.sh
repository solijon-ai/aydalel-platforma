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
#   7. Rejali ishlar (Toshkent vaqti bilan):
#        02:30 har kuni   — baza zaxirasi (shifrlangan)
#        03:00 har kuni   — fayllar ombori zaxirasi
#        04:00 yakshanba  — eski Docker obrazlarini tozalash
#        05:00 1-sana     — zaxiradan tiklash sinovi
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "root sifatida ishga tushiring: sudo bash infra/server/setup.sh" >&2
  exit 1
fi

APP_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="$APP_DIR/.env.prod"
[ -f "$ENV_FILE" ] || { echo "$ENV_FILE topilmadi" >&2; exit 1; }
BACKUP_DIR="$(grep -E '^BACKUP_DIR=' "$ENV_FILE" | cut -d= -f2- || true)"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/aydalel}"
export DEBIAN_FRONTEND=noninteractive

step() { printf '\n== %s\n' "$1"; }

step "1. Vaqt zonasi va NTP"
timedatectl set-timezone Asia/Tashkent
apt-get update -qq
apt-get install -y -qq chrony fail2ban unattended-upgrades ufw >/dev/null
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
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
cat > /etc/cron.d/aydalel <<EOF
# Aydalel platformasi — rejali ishlar (vaqt: Asia/Tashkent)
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

# Baza zaxirasi (shifrlangan, 30 kun saqlanadi)
30 2 * * * root cd $APP_DIR && make prod-backup >> /var/log/aydalel-backup.log 2>&1

# Fayllar ombori zaxirasi (14 kun saqlanadi)
0 3 * * * root docker run --rm -v aydalel_storagedata:/data:ro -v $BACKUP_DIR:/backup alpine:3.22 sh -c 'tar czf /backup/storage_\$(date +\%Y\%m\%d).tar.gz -C /data . && find /backup -name "storage_*.tar.gz" -mtime +14 -delete' >> /var/log/aydalel-backup.log 2>&1

# Eski Docker obrazlari va build keshini tozalash
0 4 * * 0 root docker image prune -af --filter "until=168h" >/dev/null 2>&1; docker builder prune -af --filter "until=168h" >/dev/null 2>&1

# Zaxiradan tiklash sinovi (oyiga bir marta)
0 5 1 * * root cd $APP_DIR && make prod-backup-test >> /var/log/aydalel-backup.log 2>&1
EOF
chmod 644 /etc/cron.d/aydalel
# cron yangi vaqt zonasini faqat qayta ishga tushganda oladi
systemctl restart cron
cat > /etc/logrotate.d/aydalel <<'EOF'
/var/log/aydalel-backup.log {
  weekly
  rotate 8
  compress
  missingok
  notifempty
}
EOF
echo "cron: /etc/cron.d/aydalel"

step "Tayyor"
echo "Vaqt:      $(date '+%Y-%m-%d %H:%M %Z')"
echo "Zaxiralar: $BACKUP_DIR (boshqa joyga ham nusxalang!)"
echo "Tekshirish: make prod-backup && ls -lh $BACKUP_DIR"
