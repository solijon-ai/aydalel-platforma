#!/bin/bash
# .env.prod'da yangi versiyada qo'shilgan, avtomatik yaratsa bo'ladigan sirlar bo'lmasa — yaratadi.
# Mavjud qiymatga tegmaydi. Hozircha: REDIS_PASSWORD.
set -euo pipefail
ENV_FILE="${ENV_FILE:-$(cd "$(dirname "$0")/../.." && pwd)/.env.prod}"
[ -f "$ENV_FILE" ] || { echo "$ENV_FILE topilmadi" >&2; exit 1; }

ensure_secret() {
  local name="$1"
  if ! grep -Eq "^${name}=.+" "$ENV_FILE"; then
    local value
    value="$(openssl rand -hex 24)"
    if grep -Eq "^${name}=" "$ENV_FILE"; then
      sed -i "s|^${name}=.*|${name}=${value}|" "$ENV_FILE"
    else
      printf '\n%s=%s\n' "$name" "$value" >> "$ENV_FILE"
    fi
    echo "$name yaratildi va $ENV_FILE ga yozildi"
  fi
}

ensure_secret REDIS_PASSWORD
