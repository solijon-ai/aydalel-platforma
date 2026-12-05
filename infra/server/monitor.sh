#!/bin/bash
# Uptime va holat monitoringi (cron: har 5 daqiqada). Muammo 2 marta ketma-ket takrorlansa egaga
# Telegram xabari (notify.sh), muammo davom etsa 6 soatda bir eslatma, tiklanganda — "TIKLANDI".
#   bash infra/server/monitor.sh          # cron rejimi: faqat holat o'zgarishlari logga
#   bash infra/server/monitor.sh -v       # har bir tekshiruv natijasini chiqaradi
#
# Tekshiruvlar: sayt, panel, API /health, Mini App (HTTPS orqali, tashqaridan ko'rinishi kabi);
# nosog'lom/qayta ishga tushayotgan konteynerlar; disk band qilinishi; WAL arxivi xatolari.
set -uo pipefail
. "$(dirname "$0")/lib.sh"

VERBOSE=0
[ "${1:-}" = "-v" ] && VERBOSE=1
FAIL_THRESHOLD="${MONITOR_FAIL_THRESHOLD:-2}"
DISK_MAX_PCT="${MONITOR_DISK_MAX_PCT:-85}"
failed=0

ok()   { [ "$VERBOSE" -eq 1 ] && log "OK    $1"; alert_ok "mon-$1" "$2"; }
fail() { log "XATO  $1: $2"; failed=1; alert_fail "mon-$1" "$2" "$FAIL_THRESHOLD"; }

check_url() {  # check_url <nom> <url>
  local name="$1" url="$2" code
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 --retry 1 --retry-delay 3 "$url" 2>&1)"
  # 2xx/3xx — ishlayapti (panel /login ga yo'naltirishi mumkin)
  if [[ "$code" =~ ^[23][0-9][0-9]$ ]]; then
    ok "$name" "$name ($url) yana ishlayapti"
  else
    fail "$name" "$name ishlamayapti: $url → ${code:0:150}"
  fi
}

site_url="$(env_get SITE_URL)"
for pair in "sayt|${site_url%/}/" \
            "panel|https://$(env_get PANEL_DOMAIN)/" \
            "api|https://$(env_get API_DOMAIN)/health" \
            "tma|https://$(env_get TMA_DOMAIN)/"; do
  name="${pair%%|*}"; url="${pair#*|}"
  case "$url" in https:///*|/) continue ;; esac  # domen sozlanmagan
  check_url "$name" "$url"
done

# Konteynerlar: healthcheck yiqilgan yoki to'xtovsiz qayta ishga tushayotganlar
if ! ps_out="$(docker ps --filter label=com.docker.compose.project=aydalel --format '{{.Names}} {{.Status}}' 2>&1)"; then
  fail "konteynerlar" "Docker javob bermayapti: ${ps_out:0:200}"
elif bad="$(grep -Ei 'unhealthy|restarting' <<<"$ps_out")"; [ -n "$bad" ]; then
  fail "konteynerlar" "nosog'lom konteynerlar: $(echo "$bad" | tr '\n' ';')"
else
  ok "konteynerlar" "barcha konteynerlar sog'lom"
fi

# Disk: tizim va zaxira papkasi
for path in / "$(backup_dir)"; do
  [ -d "$path" ] || continue
  pct="$(df -P "$path" | awk 'NR==2 {gsub("%","",$5); print $5}')"
  key="disk$(echo "$path" | tr '/' '_')"
  if [ -n "$pct" ] && [ "$pct" -ge "$DISK_MAX_PCT" ]; then
    fail "$key" "disk to'lmoqda: $path — ${pct}% band (chegara ${DISK_MAX_PCT}%)"
  else
    ok "$key" "disk joyi yetarli: $path — ${pct:-?}%"
  fi
done

# WAL arxivi (faqat offsite sozlangan bo'lsa yoqiq): oxirgi urinish xato bo'lsa — WAL diskda to'planadi
if offsite_configured && [ "$(env_get WAL_ARCHIVE on)" != "off" ]; then
  archiver="$("${PROD[@]}" exec -T postgres psql -U postgres -d postgres -Atc \
    "SELECT coalesce(last_failed_time > coalesce(last_archived_time, 'epoch'), false), coalesce(last_failed_wal, '') FROM pg_stat_archiver" 2>/dev/null || true)"
  if [ "${archiver%%|*}" = "t" ]; then
    fail "wal-arxiv" "WAL arxivi ishlamayapti (oxirgi xato: ${archiver#*|}). BACKUP_DIR/wal papkasini tekshiring."
  elif [ -n "$archiver" ]; then
    ok "wal-arxiv" "WAL arxivi ishlayapti"
  fi
fi

exit "$failed"
