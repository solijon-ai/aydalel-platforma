#!/bin/bash
# Xavfsiz deploy va orqaga qaytarish.
#
#   make prod-deploy                 # yangi versiya
#   make prod-rollback               # oldingi muvaffaqiyatli versiya obrazlariga qaytish
#   make prod-rollback SHA=abc1234   # aniq versiyaga
#   make prod-site-refresh           # faqat sayt sahifalari keshini yangilash
#
# prod-deploy:
#   1. git daraxti toza bo'lmasa — rad etadi (serverda qo'lda o'zgartirilgan fayl deploy'ga tushmasin)
#   2. compose konfiguratsiyasini tekshiradi (.env.prod'da yetishmayotgan sir bo'lsa — darhol to'xtaydi)
#   3. baza zaxirasini oladi (make prod-backup) — migratsiya buzsa shu nusxadan tiklanadi
#   4. obrazlarni build qiladi va git qisqa SHA bilan ham belgilaydi (latest + <sha>)
#   5. ishga tushiradi (migratsiya o'zi bajariladi) va HTTPS orqali tekshiradi
#   6. muvaffaqiyatli bo'lsa SHA tarixga yoziladi; oxirgi 5 versiya obrazlari saqlanadi
#
# prod-rollback faqat obrazlarni qaytaradi (migratsiya ishlatilmaydi, baza o'zgarmaydi).
# Yangi versiyada migratsiya bo'lgan va eski kod yangi sxema bilan ishlamasa — deploy oldidan
# olingan zaxiradan tiklash kerak (docs/server-deploy.md, 9-bo'lim).
set -euo pipefail
. "$(dirname "$0")/lib.sh"

MODE="${1:-deploy}"
IMAGES=(aydalel/backend aydalel/web aydalel/site aydalel/caddy)
KEEP_VERSIONS=5
DEPLOY_DIR="$STATE_DIR/deploy"
HISTORY="$DEPLOY_DIR/history"
mkdir -p "$DEPLOY_DIR"
cd "$APP_DIR"

[ -f "$ENV_FILE" ] || die "$ENV_FILE topilmadi"
ENV_FILE="$ENV_FILE" bash "$APP_DIR/infra/server/ensure-env.sh"

health_check() {
  local site panel api tma url
  site="$(env_get SITE_URL)"; panel="$(env_get PANEL_DOMAIN)"
  api="$(env_get API_DOMAIN)"; tma="$(env_get TMA_DOMAIN)"
  for url in "https://$api/health" "${site%/}/" "https://$panel/" "https://$tma/"; do
    local ok=0 code=""
    for _ in $(seq 1 24); do  # 2 daqiqagacha (sayt/panel ishga tushishi, sertifikat)
      code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$url" || true)"
      if [[ "$code" =~ ^[23][0-9][0-9]$ ]]; then ok=1; break; fi
      sleep 5
    done
    if [ "$ok" -eq 1 ]; then log "OK  $url ($code)"; else log "XATO $url (HTTP $code)"; return 1; fi
  done
}

# Sayt Docker build paytida API'siz quriladi: sahifalar katalog va modul bo'limlarisiz chiqadi va ISR
# ularni faqat 5 daqiqadan keyin almashtirardi (shu vaqt sayt "bo'sh" ko'rinadi). Ishga tushgach
# kesh ichki manzil orqali yangilanadi va barcha sahifalar (`src/lib/warmPaths.ts`) hamda sitemap API
# ma'lumoti bilan qayta yaratiladi. 404 — xato emas (masalan, moduli o'chiq /mebel).
# Har sahifa ikki marta ochiladi: birinchisi qayta yaratishni boshlaydi, ikkinchisi tayyorini oladi.
# Xato deploy'ni to'xtatmaydi — eng yomon holatda sahifalar 5 daqiqada o'zi yangilanadi.
# (Quyidagi JS bash'ning bittalik qo'shtirnog'i ichida: unda apostrof bo'lmasin.)
refresh_site() {
  if "${PROD[@]}" exec -T site node -e '
    const base = "http://127.0.0.1:3000";
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      const res = await fetch(base + "/api/revalidate", {
        method: "POST",
        headers: { "x-revalidate-token": process.env.SITE_REVALIDATE_TOKEN || "" },
      });
      if (!res.ok) throw new Error("revalidate HTTP " + res.status);
      const { paths } = await res.json();
      for (let round = 0; round < 2; round += 1) {
        for (const path of paths) {
          const page = await fetch(base + path);
          if (!page.ok && page.status !== 404) throw new Error(path + " HTTP " + page.status);
          await page.arrayBuffer();
        }
        await sleep(3000);
      }
    })().catch((e) => { console.error(String(e)); process.exit(1); });
  '; then
    log "Sayt sahifalari yangi ma'lumot bilan yangilandi"
  else
    log "OGOHLANTIRISH: sayt keshi yangilanmadi — sahifalar 5 daqiqada o'zi yangilanadi"
  fi
}

prune_old_tags() {
  # Tarixdagi oxirgi KEEP_VERSIONS versiyadan eskilarining SHA belgilari olib tashlanadi
  local keep old img
  keep="$(tail -n "$KEEP_VERSIONS" "$HISTORY" 2>/dev/null | sort -u)"
  for img in "${IMAGES[@]}"; do
    { docker image ls "$img" --format '{{.Tag}}' | grep -Ev '^(latest|<none>)$' || true; } | while read -r old; do
      grep -qx "$old" <<<"$keep" || docker rmi "$img:$old" >/dev/null 2>&1 || true
    done
  done
}

# Rejali ishlar jadvali yangi versiyaga moslanadi (monitoring, zaxira tekshiruvi va h.k.). Xato
# deploy'ni to'xtatmaydi: xizmatlar allaqachon yangilangan.
install_cron() {
  if [ "$(id -u)" -ne 0 ]; then
    log "OGOHLANTIRISH: root emas — rejali ishlar yangilanmadi (sudo bash infra/server/cron.sh)"
    return 0
  fi
  bash "$APP_DIR/infra/server/cron.sh" | while read -r line; do log "$line"; done \
    || log "OGOHLANTIRISH: rejali ishlar yangilanmadi (bash infra/server/cron.sh)"
}

# Deploy oldidan zaxira: `make prod-backup` (backup.sh) bilan bir xil format va nom (*.dump.enc), lekin
# ishlab turgan postgres konteyneri ichida olinadi — compose tarmoqlari yoki postgres sozlamalari
# yangi versiyada o'zgargan bo'lsa ham ishlaydi (eski konteynerga tegmaydi).
predeploy_backup() {
  if [ -z "$("${PROD[@]}" ps -q --status running postgres 2>/dev/null)" ]; then
    log "postgres hali ishlamayapti (birinchi o'rnatish) — deploy oldidan zaxira o'tkazib yuborildi"
    return 0
  fi
  local dir target
  dir="$(backup_dir)"
  BACKUP_PASSPHRASE="$(env_get BACKUP_PASSPHRASE)"
  [ -n "$BACKUP_PASSPHRASE" ] || { log "BACKUP_PASSPHRASE berilmagan"; return 1; }
  export BACKUP_PASSPHRASE
  mkdir -p "$dir"
  target="$dir/platform_$(date -u +%Y%m%dT%H%M%SZ)_predeploy.dump.enc"
  log "Deploy oldidan zaxira: $target"
  "${PROD[@]}" exec -T postgres pg_dump -U postgres -d platform --format=custom --no-owner     | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$target.partial"     || { rm -f "$target.partial"; return 1; }
  mv "$target.partial" "$target"
  log "Zaxira tayyor ($(du -h "$target" | cut -f1))"
}

deploy() {
  if [ -n "$(git status --porcelain)" ]; then
    git status --short
    die "git daraxti toza emas — deploy rad etildi. O'zgarishlarni tekshiring (git diff), keraksiz bo'lsa: git stash"
  fi
  local sha
  sha="$(git rev-parse --short=7 HEAD)"
  log "Deploy: $sha ($(git log -1 --format=%s))"

  "${PROD[@]}" config -q || die "compose konfiguratsiyasi xato (.env.prod'ni .env.prod.example bilan solishtiring)"

  if [ "${SKIP_BACKUP:-0}" != "1" ]; then
    predeploy_backup || die "zaxira olinmadi — deploy to'xtatildi (SKIP_BACKUP=1 bilan o'tkazib yuborish mumkin)"
  fi

  log "Build..."
  "${PROD[@]}" build
  for img in "${IMAGES[@]}"; do docker tag "$img:latest" "$img:$sha"; done

  log "Ishga tushirish..."
  if ! "${PROD[@]}" up -d --no-build --wait --remove-orphans; then
    notify "Deploy $sha: xizmatlar ishga tushmadi. Loglar: make prod-logs S=api. Orqaga: make prod-rollback"
    die "xizmatlar ishga tushmadi (make prod-logs S=migrate / S=api). Orqaga qaytish: make prod-rollback"
  fi

  refresh_site

  log "Tekshiruv (HTTPS)..."
  if ! health_check; then
    notify "Deploy $sha: tekshiruvdan o'tmadi. Orqaga: make prod-rollback"
    die "deploy tekshiruvdan o'tmadi. Orqaga qaytish: make prod-rollback"
  fi

  echo "$sha" >> "$HISTORY"
  prune_old_tags
  install_cron
  log "Deploy tayyor: $sha"
}

rollback() {
  local target="${SHA:-}" current
  current="$(tail -n 1 "$HISTORY" 2>/dev/null || true)"
  if [ -z "$target" ]; then
    # Tarixdagi joriydan farqli oxirgi versiya
    target="$(grep -vx "${current:-none}" "$HISTORY" 2>/dev/null | tail -n 1 || true)"
  fi
  [ -n "$target" ] || die "qaytish uchun oldingi versiya yo'q (tarix: $HISTORY)"
  for img in "${IMAGES[@]}"; do
    docker image inspect "$img:$target" >/dev/null 2>&1 || die "$img:$target obrazi topilmadi"
  done
  log "Orqaga qaytish: ${current:-?} → $target (baza va migratsiyalar o'zgarmaydi)"
  for img in "${IMAGES[@]}"; do docker tag "$img:$target" "$img:latest"; done
  # --no-deps: migrate ishga tushmaydi (eski kod yangi sxemani "pastga" tushira olmaydi)
  "${PROD[@]}" up -d --no-build --no-deps --wait api worker beat web site caddy \
    || die "eski versiya ham ishga tushmadi — make prod-logs S=api"
  refresh_site
  health_check || die "eski versiya tekshiruvdan o'tmadi — make prod-logs S=api"
  echo "$target" >> "$HISTORY"
  notify "Orqaga qaytarildi: $target (kod papkasi hali ham $(git rev-parse --short=7 HEAD) da)"
  log "Tayyor: $target. Eslatma: serverdagi kod (git) yangi versiyada qoldi; keyingi 'make prod-deploy' yana yangisini o'rnatadi."
}

case "$MODE" in
  deploy) deploy ;;
  rollback) rollback ;;
  refresh) refresh_site ;;
  *) die "Noma'lum rejim: $MODE (deploy | rollback | refresh)" ;;
esac
