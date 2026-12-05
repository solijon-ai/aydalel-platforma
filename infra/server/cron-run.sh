#!/bin/bash
# Rejali ish uchun o'ram: buyruqni bajaradi, natijani logga yozadi, xato bo'lsa egaga Telegram
# xabari yuboradi (takroriy xatoda spam yo'q), keyin ishlab ketsa "tiklandi" deb xabar beradi.
#   bash infra/server/cron-run.sh <ish-nomi> <buyruq> [argumentlar...]
set -uo pipefail
. "$(dirname "$0")/lib.sh"

[ $# -ge 2 ] || { echo "Foydalanish: cron-run.sh <nom> <buyruq...>" >&2; exit 2; }
name="$1"; shift

out="$(mktemp)"
trap 'rm -f "$out"' EXIT

log "$name: boshlandi"
cd "$APP_DIR" || exit 1
"$@" >"$out" 2>&1
rc=$?
cat "$out"

if [ "$rc" -ne 0 ]; then
  log "$name: XATO (kod $rc)"
  alert_fail "job-$name" "rejali ish \"$name\" muvaffaqiyatsiz (kod $rc). Oxirgi qatorlar:
$(tail -n 12 "$out" | cut -c1-200)"
else
  log "$name: tayyor"
  alert_ok "job-$name" "rejali ish \"$name\" yana ishlayapti"
fi
exit "$rc"
