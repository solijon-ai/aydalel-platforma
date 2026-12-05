# Server skriptlari uchun umumiy funksiyalar. Ishlatish: . "$(dirname "$0")/../server/lib.sh"
# .env.prod `source` qilinmaydi (qiymatlarda bo'sh joy bor: SITE_DOMAINS=a, b) — kalitlar
# alohida o'qiladi. Muhitda berilgan qiymat fayldagidan ustun.

APP_DIR="${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
ENV_FILE="${ENV_FILE:-$APP_DIR/.env.prod}"
STATE_DIR="${AYDALEL_STATE_DIR:-/var/lib/aydalel}"
PROD=(docker compose --env-file "$ENV_FILE" -f "$APP_DIR/infra/compose.prod.yaml")
# Takroriy ogohlantirish oralig'i (muammo davom etsa), daqiqa
ALERT_REPEAT_MIN="${ALERT_REPEAT_MIN:-360}"

# env_get KALIT [standart]
env_get() {
  local key="$1" default="${2:-}" value=""
  if [ -n "${!key:-}" ]; then
    value="${!key}"
  elif [ -f "$ENV_FILE" ]; then
    value="$(grep -E "^${key}=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '\r' || true)"
    # Qo'shtirnoqlarni olib tashlash: KEY="qiymat" yoki KEY='qiymat'
    case "$value" in
      \"*\") value="${value:1:${#value}-2}" ;;
      \'*\') value="${value:1:${#value}-2}" ;;
    esac
  fi
  printf '%s' "${value:-$default}"
}

backup_dir() {
  local dir
  dir="$(env_get BACKUP_DIR)"
  # compose.prod.yaml'dagi standart (../backups infra/ ga nisbatan) bilan bir xil
  printf '%s' "${dir:-$APP_DIR/backups}"
}

offsite_configured() { [ -n "$(env_get OFFSITE_TYPE)" ]; }

log() { printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die() { log "XATO: $*" >&2; exit 1; }

notify() { bash "$APP_DIR/infra/server/notify.sh" "$@" || true; }

_state_file() { mkdir -p "$STATE_DIR/alerts" && printf '%s/alerts/%s' "$STATE_DIR" "$1"; }

# alert_fail KALIT XABAR [chegara]: ketma-ket `chegara` marta xato bo'lganda bir marta ogohlantiradi,
# muammo davom etsa har ALERT_REPEAT_MIN daqiqada eslatadi (spam yo'q).
alert_fail() {
  local key="$1" msg="$2" threshold="${3:-1}" f count
  f="$(_state_file "$key")"
  count=$(( $(cat "$f.count" 2>/dev/null || echo 0) + 1 ))
  echo "$count" > "$f.count"
  [ "$count" -ge "$threshold" ] || return 0
  if [ ! -f "$f.alerted" ]; then
    date +%s > "$f.since"
    touch "$f.alerted"
    notify "XATO: $msg"
  elif [ -n "$(find "$f.alerted" -mmin +"$ALERT_REPEAT_MIN" 2>/dev/null)" ]; then
    touch "$f.alerted"
    notify "HALI HAM XATO: $msg"
  fi
}

# alert_ok KALIT XABAR: avval ogohlantirilgan bo'lsa — tiklangani haqida xabar.
alert_ok() {
  local key="$1" msg="$2" f since mins
  f="$(_state_file "$key")"
  if [ -f "$f.alerted" ]; then
    since="$(cat "$f.since" 2>/dev/null || date +%s)"
    mins=$(( ($(date +%s) - since) / 60 ))
    notify "TIKLANDI: $msg (taxminan $mins daqiqa)"
  fi
  rm -f "$f.count" "$f.alerted" "$f.since"
}
