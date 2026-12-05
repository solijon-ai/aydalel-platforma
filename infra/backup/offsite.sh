#!/bin/bash
# Zaxiralarni boshqa joyga (offsite) nusxalash: rclone (Ubuntu paketi) orqali S3-mos omborga yoki SFTP'ga.
# Serverda (host'da) root sifatida ishlaydi; cron va `make prod-offsite` chaqiradi.
#
#   offsite.sh            # kunlik: baza zaxirasi, fayllar ombori, base backup, WAL; 30 kun saqlash
#   offsite.sh wal        # faqat WAL arxivi (har 5 daqiqada, cron)
#   offsite.sh ls         # offsite'dagi fayllar ro'yxati
#   offsite.sh get <papka> <mahalliy_papka> [--include naqsh]   # tiklash uchun yuklab olish
#                         # papka: db | files | base | wal
#
# Sozlamalar .env.prod'da (OFFSITE_*; .env.prod.example'ga qarang). OFFSITE_TYPE bo'sh bo'lsa —
# hech narsa qilmaydi, faqat ogohlantiradi.
#
# Shifrlash: hamma narsa rclone "crypt" orqali BACKUP_PASSPHRASE bilan ikkinchi marta shifrlanadi
# (baza va fayl zaxiralari mahalliy diskda allaqachon openssl bilan shifrlangan; WAL esa faqat shu yerda).
# Fayl nomlari ochiq qoladi (sana bilan qidirish oson), mazmuni shifrlangan.
#
# Kalitlar (MASTER_KEY, STORAGE_SSE_KEK, BACKUP_PASSPHRASE, .env.prod) offsite'ga YUBORILMAYDI:
# faqat aniq naqshli zaxira fayllari yuboriladi. Ularni egasi parol menejerida alohida saqlaydi.
set -euo pipefail
. "$(dirname "$0")/../server/lib.sh"

MODE="${1:-daily}"
BACKUP_DIR="$(backup_dir)"
WAL_DIR="$BACKUP_DIR/wal"
RETENTION_DAYS="$(env_get OFFSITE_RETENTION_DAYS 30)"
# WAL mahalliy diskda shuncha kun turadi (offsite'ga yuklangandan keyin o'chiriladi)
WAL_LOCAL_KEEP_DAYS="$(env_get WAL_LOCAL_KEEP_DAYS 3)"
REMOTE="offsitecrypt"

if ! offsite_configured; then
  if [ "$MODE" = "wal" ]; then exit 0; fi  # har 5 daqiqada log to'ldirmasin
  echo "OGOHLANTIRISH: offsite zaxira sozlanmagan (.env.prod: OFFSITE_TYPE bo'sh)." >&2
  echo "Zaxiralar faqat shu serverning diskida turibdi: disk buzilsa hammasi yo'qoladi." >&2
  echo "Sozlash: docs/server-deploy.md, 7-bo'lim." >&2
  exit 0
fi

command -v rclone >/dev/null || die "rclone o'rnatilmagan: apt-get install -y rclone (yoki make server-setup)"

obscure() { printf '%s' "$1" | rclone obscure -; }

configure_rclone() {
  local type path passphrase
  type="$(env_get OFFSITE_TYPE)"
  path="$(env_get OFFSITE_PATH)"
  passphrase="$(env_get BACKUP_PASSPHRASE)"
  [ -n "$path" ] || die "OFFSITE_PATH berilmagan (S3: bucket/papka, SFTP: /yo'l/papka)"
  [ -n "$passphrase" ] || die "BACKUP_PASSPHRASE berilmagan"

  case "$type" in
    s3)
      export RCLONE_CONFIG_OFFSITE_TYPE=s3
      export RCLONE_CONFIG_OFFSITE_PROVIDER="$(env_get OFFSITE_S3_PROVIDER Other)"
      export RCLONE_CONFIG_OFFSITE_ENDPOINT="$(env_get OFFSITE_S3_ENDPOINT)"
      export RCLONE_CONFIG_OFFSITE_REGION="$(env_get OFFSITE_S3_REGION)"
      export RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID="$(env_get OFFSITE_S3_ACCESS_KEY)"
      export RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY="$(env_get OFFSITE_S3_SECRET_KEY)"
      # Bucket oldindan yaratiladi; kalitga bucket yaratish huquqi kerak emas
      export RCLONE_CONFIG_OFFSITE_NO_CHECK_BUCKET=true
      [ -n "$RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID" ] && [ -n "$RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY" ] \
        || die "OFFSITE_S3_ACCESS_KEY / OFFSITE_S3_SECRET_KEY berilmagan"
      ;;
    sftp)
      export RCLONE_CONFIG_OFFSITE_TYPE=sftp
      export RCLONE_CONFIG_OFFSITE_HOST="$(env_get OFFSITE_SFTP_HOST)"
      export RCLONE_CONFIG_OFFSITE_PORT="$(env_get OFFSITE_SFTP_PORT 22)"
      export RCLONE_CONFIG_OFFSITE_USER="$(env_get OFFSITE_SFTP_USER)"
      [ -n "$RCLONE_CONFIG_OFFSITE_HOST" ] && [ -n "$RCLONE_CONFIG_OFFSITE_USER" ] \
        || die "OFFSITE_SFTP_HOST / OFFSITE_SFTP_USER berilmagan"
      local key_file password
      key_file="$(env_get OFFSITE_SFTP_KEY_FILE)"
      password="$(env_get OFFSITE_SFTP_PASSWORD)"
      if [ -n "$key_file" ]; then
        export RCLONE_CONFIG_OFFSITE_KEY_FILE="$key_file"
      elif [ -n "$password" ]; then
        RCLONE_CONFIG_OFFSITE_PASS="$(obscure "$password")"
        export RCLONE_CONFIG_OFFSITE_PASS
      else
        die "OFFSITE_SFTP_KEY_FILE yoki OFFSITE_SFTP_PASSWORD kerak"
      fi
      # Server kaliti tekshiriladi (MITM'ga qarshi): bir marta ssh-keyscan bilan qo'shiladi
      export RCLONE_CONFIG_OFFSITE_KNOWN_HOSTS_FILE="${OFFSITE_SFTP_KNOWN_HOSTS:-/root/.ssh/known_hosts}"
      ;;
    *) die "OFFSITE_TYPE noto'g'ri: '$type' (s3 yoki sftp)" ;;
  esac

  export RCLONE_CONFIG_OFFSITECRYPT_TYPE=crypt
  export RCLONE_CONFIG_OFFSITECRYPT_REMOTE="offsite:${path%/}"
  export RCLONE_CONFIG_OFFSITECRYPT_FILENAME_ENCRYPTION=off
  export RCLONE_CONFIG_OFFSITECRYPT_DIRECTORY_NAME_ENCRYPTION=false
  RCLONE_CONFIG_OFFSITECRYPT_PASSWORD="$(obscure "$passphrase")"
  export RCLONE_CONFIG_OFFSITECRYPT_PASSWORD
}

RCLONE_OPTS=(--retries 5 --low-level-retries 10 -v)
RCLONE_QUIET=(--retries 5 --low-level-retries 10 -q)

upload() {  # upload <manba_papka> <offsite_papka> <maks_yosh> <naqsh>...
  local src="$1" dst="$2" max_age="$3"; shift 3
  local args=()
  for pattern in "$@"; do args+=(--include "$pattern"); done
  [ -d "$src" ] || { log "$src yo'q — o'tkazib yuborildi"; return 0; }
  rclone copy "${RCLONE_OPTS[@]}" --max-depth 1 --max-age "$max_age" "${args[@]}" "$src" "$REMOTE:$dst"
}

prune_remote() {  # 30 kundan eski fayllar offsite'dan o'chiriladi
  rclone delete "${RCLONE_OPTS[@]}" --min-age "${RETENTION_DAYS}d" "$REMOTE:$1" || true
}

sync_wal() {
  [ -d "$WAL_DIR" ] || return 0
  rclone copy "${RCLONE_QUIET[@]}" --max-depth 1 --exclude '*.tmp' "$WAL_DIR" "$REMOTE:wal"
  # Faqat muvaffaqiyatli yuklashdan keyin: mahalliy diskda eski WAL'larni tozalash
  find "$WAL_DIR" -maxdepth 1 -type f ! -name '*.tmp' -mtime +"$WAL_LOCAL_KEEP_DAYS" -delete
}

configure_rclone

case "$MODE" in
  daily)
    log "Offsite: $(env_get OFFSITE_TYPE) → $(env_get OFFSITE_PATH) (saqlash: $RETENTION_DAYS kun)"
    latest="$(ls -1t "$BACKUP_DIR"/*.dump.enc 2>/dev/null | head -n 1 || true)"
    [ -n "$latest" ] || die "$BACKUP_DIR ichida baza zaxirasi (*.dump.enc) yo'q"
    # Oxirgi 3 kun (o'tkazib yuborilgan kunlar ham yetib boradi); bor fayllar qayta yuklanmaydi
    upload "$BACKUP_DIR" db 3d '*.dump.enc' 'roles_*.sql'
    upload "$BACKUP_DIR" files 3d 'storage_*.tar.gz.enc'
    upload "$BACKUP_DIR" base 8d 'base_*.tar.gz.enc'
    sync_wal
    for d in db files base wal; do prune_remote "$d"; done
    mkdir -p "$STATE_DIR" && date +%s > "$STATE_DIR/offsite_ok"
    log "Offsite nusxa tayyor. Oxirgi baza zaxirasi: $(basename "$latest")"
    ;;
  wal)
    sync_wal
    ;;
  ls)
    for d in db files base; do echo "== $d"; rclone lsl "${RCLONE_QUIET[@]}" "$REMOTE:$d" | sort -k2,3 | tail -n 10 || true; done
    echo "== wal: $(rclone size "${RCLONE_QUIET[@]}" "$REMOTE:wal" 2>/dev/null | tr '\n' ' ')"
    ;;
  get)
    [ $# -ge 3 ] || die "Foydalanish: offsite.sh get <db|files|base|wal> <mahalliy_papka> [rclone filtrlari]"
    sub="$2"; dest="$3"; shift 3
    mkdir -p "$dest"
    rclone copy "${RCLONE_OPTS[@]}" "$@" "$REMOTE:$sub" "$dest"
    log "Yuklab olindi: $REMOTE:$sub → $dest"
    ;;
  *) die "Noma'lum rejim: $MODE (daily | wal | ls | get)" ;;
esac
