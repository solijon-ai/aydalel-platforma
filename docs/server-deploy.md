# Serverga o'rnatish (aydalel.uz, aydalel.com)

Hamma xizmat bitta serverda Docker'da ishlaydi. Tashqariga faqat Caddy (80, 443) ochiq.
Caddy HTTPS sertifikatlarini Let's Encrypt'dan o'zi oladi va yangilaydi.

| Manzil | Nima | Xizmat |
|---|---|---|
| `aydalel.uz` | Kompaniya sayti (canonical: `SITE_URL`) | `site` |
| `www.aydalel.uz` | Asosiy domenga yo'naltiriladi (301) | Caddy |
| `aydalel.com`, `www.aydalel.com` | `SITE_URL` ga 301 (yo'l saqlanadi): `SITE_REDIRECT_DOMAINS` | Caddy |
| `panel.aydalel.uz` | Veb-panel (direktor, buxgalter, marketolog, admin) | `web` |
| `api.aydalel.uz` | API: webhooklar va sayt formalari | `api` |
| `tma.aydalel.uz` | Telegram Mini App (xodimlar) | Caddy (statik) |
| `media.aydalel.uz` | Mahsulot rasmlari (faqat `tenants/*/public/`) | `storage` (SeaweedFS) |

Rollar uchun subdomenlar keyin aniqlanadi. O'zgartirish uchun `.env.prod`dagi domenlar va
`CORS_ORIGINS` yangilanadi, keyin `make prod-deploy` ishga tushiriladi.

Ichki xizmatlar: PostgreSQL 18, Redis (parol bilan), SeaweedFS (S3-mos fayl ombori, SSE-S3 shifrlash), ClamAV,
migrate, worker, beat. Docker tarmoqlari ajratilgan: baza, Redis va fayl ombori `backend` ichki tarmog'ida;
sayt (`site`) va panel (`web`) u yerga yeta olmaydi — faqat API orqali (`infra/compose.prod.yaml` boshidagi izoh).
Demo ma'lumot serverga tushmaydi: `ENV=prod` da `seed-demo` ishlamaydi, kompaniya bo'sh ochiladi.

## 1. Server

- O'zbekistondagi server (CLAUDE.md 4.8). Kamida 4 vCPU, 8 GB RAM, 80 GB SSD (ClamAV ~1,5 GB RAM oladi).
- Ubuntu 24.04, Docker Engine + compose plugin, `git`, `make`.
- Faervol: faqat 22 (SSH), 80, 443 (TCP) va 443 (UDP).

### Server sozlamalari (bir marta)

```bash
make server-setup
```

Vaqt zonasi `Asia/Tashkent` va NTP, faervol (faqat 22/80/443), fail2ban (SSH), avtomatik xavfsizlik
yangilanishlari (qayta yuklashsiz), 4 GB swap, log hajmi cheklovi, `rclone` (offsite zaxira) va rejali ishlar
(`/etc/cron.d/aydalel`, Toshkent vaqti):

| Qachon | Nima |
|---|---|
| har 5 daqiqada | uptime monitoring: sayt, panel, API `/health`, Mini App, konteynerlar, disk, WAL arxivi (10-bo'lim) |
| har 5 daqiqada | WAL arxivini offsite'ga yuklash (offsite sozlangan bo'lsa) |
| har soatda | zaxiralar yangiligi: 26 soatdan beri yangi baza zaxirasi bo'lmasa — ogohlantirish |
| 02:30 | baza zaxirasi (shifrlangan, 30 kun) |
| 03:00 | fayllar ombori zaxirasi (shifrlangan, 14 kun) |
| 03:15 yakshanba | base backup (PITR uchun, offsite sozlangan bo'lsa) |
| 03:45 | offsite nusxa (boshqa joyga), offsite'da 30 kun saqlanadi |
| 04:00 yakshanba | osilib qolgan Docker obrazlarini tozalash (oldingi versiyalar saqlanadi) |
| 05:00, 1-sana | zaxiradan tiklash sinovi |

Har bir ish xato bilan tugasa egaga Telegram xabari keladi (`infra/server/notify.sh`, 7.4-bo'lim); muammo
davom etsa 6 soatda bir eslatadi, tuzalganda "TIKLANDI" deb yozadi. Loglar: `/var/log/aydalel-backup.log`,
`/var/log/aydalel-monitor.log`, `/var/log/aydalel-wal.log`.

`make server-setup` qayta ishga tushirish xavfsiz. Cron jadvalini alohida yangilash shart emas: har
`make prod-deploy` oxirida uni o'zi moslaydi (`infra/server/cron.sh`).
SSH parol bilan kirish **o'zgartirilmaydi** (pastga qarang).

### SSH: faqat kalit bilan kirish (ixtiyoriy, tavsiya etiladi)

Parol bilan kirish ochiq tursa, fail2ban parol tanlashni sekinlashtiradi, lekin to'liq to'xtatmaydi.
Kalitga o'tish tartibi (shu ketma-ketlikda, aks holda serverga kira olmay qolasiz):

1. O'z kompyuteringizda kalit yarating (bir marta): `ssh-keygen -t ed25519` (Windows PowerShell'da ham ishlaydi).
2. Ochiq kalitni ko'ring: Windows — `type $env:USERPROFILE\.ssh\id_ed25519.pub`, Linux/macOS — `cat ~/.ssh/id_ed25519.pub`.
3. Serverda (hozirgi parol bilan kirib): `mkdir -p /root/.ssh && nano /root/.ssh/authorized_keys` — kalit
   qatorini qo'shing, saqlang, `chmod 600 /root/.ssh/authorized_keys`.
4. **Yangi oynada** `ssh root@<server-IP>` — parol so'ramasdan kirishi kerak. Kirmasa, 3-qadamni tekshiring.
5. Shundan keyin: `make server-ssh-harden` — kalit bo'lmasa rad etadi; bo'lsa parolni o'chiradi
   (`/etc/ssh/sshd_config.d/10-aydalel-hardening.conf`). Hozirgi oynani yopmasdan yana yangi oynada tekshiring.

Qulflanib qolsangiz: Contabo panel → VNC konsol → `rm /etc/ssh/sshd_config.d/10-aydalel-hardening.conf && systemctl reload ssh`.

## 2. DNS

Domen panelida A-yozuvlar (server IP):

```
aydalel.uz        A   <IP>
www.aydalel.uz    A   <IP>
aydalel.com       A   <IP>
www.aydalel.com   A   <IP>
panel.aydalel.uz  A   <IP>
api.aydalel.uz    A   <IP>
tma.aydalel.uz    A   <IP>
media.aydalel.uz  A   <IP>
```

DNS tarqalmaguncha Caddy sertifikat ololmaydi (logda `acme` xatosi). `dig +short api.aydalel.uz`
server IP'sini qaytarishi kerak.

## 3. Sozlamalar

```bash
git clone <repo> /srv/aydalel-platforma && cd /srv/aydalel-platforma
cp .env.prod.example .env.prod && chmod 600 .env.prod
```

`.env.prod`dagi har bir bo'sh sirni to'ldiring (buyruqlar fayl boshida). `ACME_EMAIL` va `REDIS_PASSWORD` ham
shart. Bu faylni hech qayerga yubormang va repoga qo'shmang.

**Kalitlarni alohida saqlang.** `MASTER_KEY` (ulanish kalitlari), `STORAGE_SSE_KEK` (fayllar) va
`BACKUP_PASSPHRASE` (barcha zaxiralar) yo'qolsa — zaxira bo'lsa ham ma'lumotni ochib bo'lmaydi. Ular zaxiralar
bilan birga offsite'ga **yuborilmaydi** (ataylab). Butun `.env.prod` mazmunini egasining parol menejerida
(Bitwarden, 1Password, KeePass) saqlang va har o'zgartirishda yangilang.

## 4. Ishga tushirish

```bash
make prod-deploy
```

Birinchi build 10–15 daqiqa oladi. Migratsiyalar o'zi bajariladi. ClamAV imzo bazasini yuklab olguncha
(~5 daqiqa) fayl yuklash kutadi.

Tekshirish: `docker compose --env-file .env.prod -f infra/compose.prod.yaml ps` (hammasi `healthy`),
`curl -I https://api.aydalel.uz/health`, `https://aydalel.uz`, `https://panel.aydalel.uz`.

## 5. Kompaniyani ochish (bir marta)

```bash
make prod-create-tenant OWNER_EMAIL=direktor@aydalel.uz OWNER_NAME="Ism Familiya"
```

Natijada vaqtinchalik parol bir marta chiqadi. Direktor `panel.aydalel.uz`ga kiradi, parolni
almashtiradi va 2FA'ni yoqadi (owner uchun majburiy). Keyin xodimlarni panelning o'zidan taklif qiladi.

Platforma admini (AI kaliti, xodimlar boti), 2FA yoqilgandan keyin:

```bash
make prod-platform-admin EMAIL=direktor@aydalel.uz
```

## 6. Telegram

1. Panel → Platforma → "Platforma sozlamalari": xodimlar boti tokeni. Webhook, bot menyusidagi
   "Ilovani ochish" tugmasi (Mini App, `TMA_URL` — faqat `https://`) va buyruqlar ro'yxati
   (/start, /app, /tasks) o'zi o'rnatiladi. Menyu tugmasi yoki buyruqlar o'rnatilmasa ham
   webhook ishlayveradi. Qayta o'rnatish (masalan `TMA_URL` yoki `PUBLIC_API_URL` o'zgarganda,
   token `.env`da bo'lsa): `make prod-bot-setup`.
2. BotFather → `/newapp` (yoki bot sozlamalari → Mini App): URL = `https://tma.aydalel.uz`.

Qolgan ulanishlar (Meta, Payme, Click, 1C): `docs/ishga-tushirish.md`, 2-bo'lim.

## 6a. Qidiruv tizimlari (SEO)

Sayt sitemap (`/sitemap.xml`), robots, canonical, 5 tilda hreflang va JSON-LD (Organization,
LocalBusiness, WebSite, FAQPage, Product) ni o'zi beradi. Qidiruvda chiqishi uchun:

1. **Google Search Console** (search.google.com/search-console): "URL prefix" → `https://aydalel.uz`,
   tasdiqlash usuli "HTML tag" → `content="..."` qiymatini `.env.prod`dagi `GOOGLE_SITE_VERIFICATION` ga
   yozing, `docker compose --env-file .env.prod -f infra/compose.prod.yaml up -d site`, so'ng "Verify".
   Keyin Sitemaps → `https://aydalel.uz/sitemap.xml`.
2. **Yandex Webmaster** (webmaster.yandex.ru): xuddi shunday, `YANDEX_VERIFICATION`.
3. **Bing Webmaster** (ixtiyoriy): `BING_VERIFICATION`.
   **IndexNow** (akkauntsiz): `make indexnow` — sitemap'dagi barcha URL'larni Yandex va Bing'ga
   yuboradi. Kalit fayli `apps/site/public/<kalit>.txt` saytda ochiq turadi. Har deploy'dan yoki
   ko'p mahsulot qo'shilgandan keyin bir marta ishga tushiring.
4. **Baidu** (Xitoy bozori, ziyuan.baidu.com): hisob telefon raqami bilan ochiladi (+998 ro'yxatda bor). Sayt
   qo'shish → "html标签验证" → `content="codeva-..."` qiymati `BAIDU_VERIFICATION` ga. Kod tasdiqdan keyin ham
   qoladi: Baidu uni vaqti-vaqti bilan qayta tekshiradi.
5. **Google Business Profile** (business.google.com): kompaniya kartasi va xaritadagi joy — "granit plitka
   Navoiy" kabi mahalliy qidiruvlarda eng ko'p ta'sir qiladi. Yandex Biznes ham xuddi shunday.
6. **Panelda to'ldiring** (Sozlamalar → Kompaniya): telefonlar, manzil, ish vaqti, ijtimoiy
   tarmoqlar, logotip — bular JSON-LD ga tushadi. Katalogga mahsulotlarni rasm va tavsif bilan qo'shing:
   har biriga alohida sahifa va sitemap yozuvi yaratiladi.

## 7. Zaxira

Uch qatlam: (1) har kuni to'liq nusxa shu serverda, (2) **offsite** — boshqa joyda nusxa (server yoki disk
butunlay yo'qolsa ham), (3) **WAL arxivi** — oxirgi to'liq nusxadan keyingi har bir o'zgarish (point-in-time
recovery: masalan "bugun 14:30 dagi holatga qaytarish"). (2) va (3) `.env.prod`da `OFFSITE_*` to'ldirilgandagina
ishlaydi; to'ldirilmasa ham tizim ishlayveradi, faqat zaxiralar shu diskda qoladi (har kuni logda ogohlantirish).

| Fayl (`BACKUP_DIR`) | Nima | Mahalliy | Offsite |
|---|---|---|---|
| `platform_*.dump.enc` | baza (pg_dump, AES-256) | 30 kun | `db/`, 30 kun |
| `roles_*.sql` | rollar tuzilishi (parolsiz) | 30 kun | `db/`, 30 kun |
| `storage_*.tar.gz.enc` | fayllar ombori (AES-256) | 14 kun | `files/`, 30 kun |
| `base_*.tar.gz.enc` | haftalik base backup (PITR) | oxirgi 2 ta | `base/`, 30 kun |
| `wal/*.gz` | WAL segmentlari (PITR) | 3 kun | `wal/`, 30 kun |

Offsite'ga hammasi `rclone crypt` bilan `BACKUP_PASSPHRASE` asosida yana shifrlanib boradi (fayl nomlari ochiq,
mazmuni shifrlangan). `.env.prod` va kalitlar yuborilmaydi.

### 7.1. Offsite sozlash (bir marta)

Variant A — S3-mos ombor (Contabo Object Storage, Backblaze B2, Wasabi, Cloudflare R2...). Boshqa
hududdagi/provayderdagi bucket tanlang. Bucket'ni provayder panelida yarating va faqat shu bucket'ga
ruxsatli kalit oling. `.env.prod`:

```
OFFSITE_TYPE=s3
OFFSITE_PATH=aydalel-backup/prod
OFFSITE_S3_PROVIDER=Other
OFFSITE_S3_ENDPOINT=https://eu2.contabostorage.com
OFFSITE_S3_REGION=
OFFSITE_S3_ACCESS_KEY=...
OFFSITE_S3_SECRET_KEY=...
```

Variant B — SFTP (boshqa server, Hetzner Storage Box). Kalit bilan:

```bash
ssh-keygen -t ed25519 -N "" -f /root/.ssh/offsite_backup     # ochiq kalitni masofaviy serverga qo'shing
ssh-keyscan -p 22 backup.example.com >> /root/.ssh/known_hosts
```

```
OFFSITE_TYPE=sftp
OFFSITE_PATH=/home/backup/aydalel
OFFSITE_SFTP_HOST=backup.example.com
OFFSITE_SFTP_USER=backup
OFFSITE_SFTP_KEY_FILE=/root/.ssh/offsite_backup
```

Keyin:

```bash
make prod-deploy        # postgres yangi sozlama bilan qayta ishga tushadi (WAL arxivi yoqiladi)
make prod-backup && bash infra/backup/storage_backup.sh
make prod-basebackup    # PITR boshlang'ich nuqtasi
make prod-offsite       # birinchi nusxa
make prod-offsite MODE=ls   # offsite'da nima borligini ko'rish
```

### 7.2. WAL arxivi (PITR)

Postgres har to'lgan WAL segmentini (kam yozuvda ham kamida 15 daqiqada bir) siqib `BACKUP_DIR/wal` ga
yozadi (`infra/postgres/wal-archive.sh`), cron har 5 daqiqada offsite'ga yuklaydi. Yo'qotish ehtimoli:
~20 daqiqagacha (RPO). Offsite sozlanmagan bo'lsa arxivlash o'zi o'chadi (WAL odatdagidek qayta ishlatiladi,
disk to'lmaydi). Majburan o'chirish: `.env.prod`da `WAL_ARCHIVE=off`, keyin `make prod-deploy`.
Arxivlash xato bersa (masalan papkaga yozib bo'lmasa) monitor egaga xabar beradi — bu holda WAL postgres
diskida to'planadi, uzoq qoldirmang.

### 7.3. Tiklash

Barcha buyruqlar serverda `/srv/aydalel-platforma` ichida, `BACKUP_PASSPHRASE` `.env.prod`dagi bilan bir xil
bo'lishi shart. Avval `export BACKUP_PASSPHRASE='...'` (parol menejeridan).
`P="docker compose --env-file .env.prod -f infra/compose.prod.yaml"`.

**Offsite'dan yuklab olish** (server yangi bo'lsa — avval 3–4-bo'limlar va `make server-setup`):

```bash
bash infra/backup/offsite.sh ls
bash infra/backup/offsite.sh get db /root/restore --include 'platform_20261204*'
bash infra/backup/offsite.sh get files /root/restore --include 'storage_20261204*'
```

**Baza (kunlik nusxadan):**

```bash
$P stop api worker beat web site
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE \
  -in /root/restore/platform_XXXX.dump.enc > /root/restore/platform.dump
$P exec -T postgres psql -U postgres -c "DROP DATABASE platform WITH (FORCE)" \
  -c "CREATE DATABASE platform OWNER app_owner" \
  -c "REVOKE ALL ON DATABASE platform FROM PUBLIC" -c "GRANT CONNECT ON DATABASE platform TO app_user, app_worker"
$P exec -T postgres pg_restore -U postgres --no-owner --role=app_owner --exit-on-error -d platform < /root/restore/platform.dump
make prod-deploy   # yoki: $P up -d --wait
shred -u /root/restore/platform.dump
```

**Fayllar ombori** (`STORAGE_SSE_KEK` avvalgisi bilan bir xil bo'lishi shart):

```bash
$P stop storage
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in /root/restore/storage_XXXX.tar.gz.enc \
  | docker run --rm -i -v aydalel_storagedata:/data alpine:3.22 sh -c 'tar xzf - -C /data'
$P up -d --wait
```

**Aniq vaqtga qaytarish (PITR)** — avval sinov serverida mashq qiling:

```bash
bash infra/backup/offsite.sh get base /root/pitr --include 'base_20261129*'   # kerakli vaqtdan OLDINGI base
bash infra/backup/offsite.sh get wal /root/pitr/wal
mkdir -p /root/pitr/data
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in /root/pitr/base_*.tar.gz.enc \
  | gunzip | tar -x -C /root/pitr/data
$P stop
docker run --rm -it -v aydalel_pgdata:/var/lib/postgresql -v /root/pitr:/pitr alpine:3.22 sh
```

Ochilgan konteyner ichida (vaqtni o'zgartiring, `+05` — Toshkent):

```sh
cd /var/lib/postgresql/18
mv docker docker.old-$(date +%s)          # eski holat o'chirilmaydi, joyida qoladi
mkdir docker && cp -a /pitr/data/. docker/
mkdir -p /var/lib/postgresql/restore-wal && cp /pitr/wal/* /var/lib/postgresql/restore-wal/
cat >> docker/postgresql.auto.conf <<'EOF'
restore_command = 'gunzip -c /var/lib/postgresql/restore-wal/%f.gz > %p'
recovery_target_time = '2026-12-04 14:30:00+05'
recovery_target_action = 'promote'
EOF
touch docker/recovery.signal
chown -R 70:70 docker /var/lib/postgresql/restore-wal && chmod 700 docker
exit
```

Keyin `$P up -d postgres && $P logs -f postgres` — "recovery stopping before..." va "database system is ready"
chiqqach: `$P up -d --wait`, tekshiring, so'ng `postgresql.auto.conf` dagi uchta qatorni olib tashlang
(`$P exec postgres sh` orqali) va `/var/lib/postgresql/restore-wal` ni o'chiring. PITR'dan keyin darhol
`make prod-basebackup` (yangi timeline).

### 7.4. Ogohlantirishlar (Telegram)

Sozlash shart emas: panelda (Platforma → Platforma sozlamalari) xodimlar boti kiritilgan va platforma
adminining Telegram'i ulangan bo'lsa, xabar unga shu bot orqali boradi (`cli alert`). Baza ishlamay qolganda
ham xabar kelishi uchun quyidagilarni bering — shunda bazaga murojaat qilinmaydi.

`.env.prod`: `ALERT_TELEGRAM_CHAT_ID` — egasining Telegram ID'si (`@userinfobot`), `ALERT_TELEGRAM_BOT_TOKEN` —
bo'sh bo'lsa xodimlar boti (`STAFF_BOT_TOKEN`). Egasi shu botga avval `/start` yozishi kerak. Sinov:

```bash
bash infra/server/notify.sh "Sinov: ogohlantirishlar ishlayapti"
```

Xabar keladi: zaxira/offsite/tiklash sinovi xato bo'lsa, 26 soatda yangi zaxira bo'lmasa, sayt/panel/API/Mini App
10 daqiqa ishlamasa, konteyner nosog'lom bo'lsa, disk 85% dan oshsa, WAL arxivi xato bersa.

## 8. Yangilash

```bash
cd /srv/aydalel-platforma && git pull --ff-only && make prod-deploy && make indexnow
```

`make prod-deploy` (`infra/server/deploy.sh`):
1. git daraxti toza bo'lmasa rad etadi (serverda qo'lda o'zgartirilgan fayl bo'lsa: `git diff`, keraksiz bo'lsa `git stash`);
2. `.env.prod`da yetishmayotgan sir bo'lsa darhol to'xtaydi (hech narsa o'zgarmaydi);
3. deploy oldidan baza zaxirasi (`platform_*_predeploy.dump.enc`);
4. build, obrazlar `latest` va git SHA bilan belgilanadi (oxirgi 5 versiya saqlanadi);
5. ishga tushiradi (migratsiyalar o'zi) va HTTPS orqali sayt, panel, API, Mini App'ni tekshiradi.
   Xato bo'lsa — egaga Telegram xabari.

Eski `make prod-up` ham ishlaydi (zaxira va tekshiruvsiz) — faqat favqulodda.

**Sayt sahifalari suratsiz yoki katalogsiz ko'rinsa:** `make prod-site-refresh` barcha sahifalar va sitemap keshini
API ma'lumoti bilan qayta yaratadi. `make prod-deploy` va `make prod-up` buni o'zi bajaradi.

**Build Docker Hub'da to'xtasa** (`timeout awaiting response headers`, `node:24-alpine`/`python:3.12-slim`): serverdan
Docker Hub vaqtincha ochilmayapti. Obrazni Google nusxasidan olib, xuddi shu nom bilan belgilang va qayta yangilang
(sayt to'xtamaydi):
`docker pull mirror.gcr.io/library/node:24-alpine && docker tag mirror.gcr.io/library/node:24-alpine node:24-alpine && make prod-deploy`.
Takrorlanaversa — `/etc/docker/daemon.json`ga `{"registry-mirrors": ["https://mirror.gcr.io"]}` (fayl bor bo'lsa birlashtiring)
va `systemctl restart docker` (konteynerlar ~1 daqiqa qayta ishga tushadi).

**Yuklash qotib qolsa** (qator bor, lekin MB deyarli o'smaydi): ko'pincha server hostining IPv6 yo'li sekin
(2026-12-23 da 5–85 KB/s, IPv4 esa 6–19 MB/s edi). Ctrl+C bosish xavfsiz: build tugamaguncha ishlab turgan versiyaga
tegilmaydi. Solishtirish: `for v in 4 6; do curl -$v -s -m 10 -o /dev/null -w "v$v %{speed_download}\n" https://registry.npmjs.org/next/-/next-16.0.0.tgz; done`.
Build ichidagi `RUN` konteyner tarmog'ida (IPv4) yuklaydi, `FROM` va `COPY --from=<obraz>` esa host orqali — shuning
uchun yangi tashqi obraz o'rniga paketni `RUN` bilan o'rnating (`python.Dockerfile`dagi `uv` kabi).

**Orqaga qaytish:** `make prod-rollback` (oldingi muvaffaqiyatli versiya) yoki `make prod-rollback SHA=abc1234`.
Faqat obrazlar qaytadi, baza o'zgarmaydi. Agar yangi versiyada migratsiya bo'lgan va eski kod yangi sxema bilan
ishlamasa — deploy oldidan olingan `*_predeploy.dump.enc` dan tiklang (7.3) yoki tuzatishni yangi versiya
sifatida chiqaring. Versiyalar tarixi: `/var/lib/aydalel/deploy/history`.

Loglar: `make prod-logs S=api` (yoki `web`, `site`, `worker`, `caddy`).

## 9. Bu versiyaga o'tish (bir marta, serverda)

Joriy serverda (`/srv/aydalel-platforma`) quyidagi tartibda:

1. `.env.prod`ga yangi qatorlarni qo'shing (`.env.prod.example` bilan solishtiring: `diff <(cut -d= -f1 .env.prod.example | sort) <(cut -d= -f1 .env.prod | sort)`):
   - `REDIS_PASSWORD=` — **majburiy**, `openssl rand -hex 24`. Busiz deploy boshlanmaydi
     ("REDIS_PASSWORD kerak" xatosi; hech narsa o'zgarmaydi).
   - `SITE_REVALIDATE_TOKEN=` — qo'lda kiritish shart emas: bo'sh bo'lsa `make prod-deploy` o'zi yaratadi.
     Deploy oxirida sayt sahifalari keshi shu token bilan yangilanadi (sayt Docker build paytida API'siz
     quriladi; busiz deploy'dan keyin ~5 daqiqa sahifalar katalog va bo'limlarsiz ko'rinardi).
   - `ALERT_TELEGRAM_CHAT_ID=` (va kerak bo'lsa `ALERT_TELEGRAM_BOT_TOKEN=`) — 7.4.
   - `OFFSITE_*` — 7.1 (hozir tayyor bo'lmasa bo'sh qoldiring, keyin qo'shasiz).
2. Yangilash va deploy:
   ```bash
   cd /srv/aydalel-platforma && git pull --ff-only
   make server-setup     # rclone, yangi cron (monitoring, offsite, ogohlantirishlar). SSH'ga tegmaydi.
   make prod-deploy
   ```
   Bu deploy'da hamma konteynerlar yangi tarmoqlarga ko'chadi va postgres/redis qayta ishga tushadi
   (1–2 daqiqa uzilish) — ish vaqtidan tashqari qiling.
3. Tekshirish:
   ```bash
   make prod-monitor                                     # hammasi OK bo'lishi kerak
   bash infra/server/notify.sh "Sinov: ogohlantirishlar ishlayapti"
   make prod-backup && bash infra/backup/storage_backup.sh && ls -lh /var/backups/aydalel
   ```
4. Offsite sozlangan bo'lsa: 7.1 oxiridagi buyruqlar (`prod-basebackup`, `prod-offsite`).
5. Ixtiyoriy: SSH kalitga o'tish (1-bo'lim) va `make server-ssh-harden`.
6. `.env.prod` ning yangilangan nusxasini parol menejeriga saqlang.

## 10. Monitoring va xavfsizlik

- **Uptime:** `infra/server/monitor.sh` (cron, 5 daqiqa) — sayt, panel, API `/health`, Mini App (HTTPS orqali),
  nosog'lom konteynerlar, disk, WAL arxivi. Qo'lda: `make prod-monitor`. Holat: `/var/lib/aydalel/alerts/`.
  Bu server ichidan tekshiradi; server butunlay o'chsa xabar kelmaydi — buning uchun tashqi bepul xizmat
  (UptimeRobot, Better Stack) `https://api.aydalel.uz/health` ga qo'shilsin (keyingi qadam).
- **Sentry:** `SENTRY_DSN` api/worker/beat konteynerlariga uzatiladi, lekin backend'da `sentry-sdk` hali yo'q —
  keyingi qadam: `platform_core`ga sentry-sdk qo'shish va DSN bo'lsa ishga tushirish (o'z serverimizda, CLAUDE.md 16).
- **HTTP sarlavhalar (Caddy):** HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Server`/`Via`/
  `X-Powered-By`/`X-Nextjs-*` olib tashlangan. Mini App'ni faqat Telegram iframe'da ochadi
  (`frame-ancestors ... https://*.telegram.org`), panelni hech kim iframe'ga ololmaydi.
- **CSP (sayt va panel):** majburiy qism — `object-src 'none'; base-uri 'self'; frame-ancestors 'self';
  form-action 'self'`. To'liq ro'yxat (skriptlar: o'zimiz + Meta Pixel + Google Tag; API, media domeni,
  OpenStreetMap xaritasi) hozircha `Content-Security-Policy-Report-Only` — hech narsani to'smaydi, buzilishlar
  brauzer konsolida (DevTools → Console) ko'rinadi. Tekshirish: cookie roziligini berib saytni ochish,
  forma yuborish, kalkulyator, 3D ko'rgich, xarita; panelda — kirish, fayl yuklash/yuklab olish.
  Konsolda `Report-Only` ogohlantirishi bo'lmasa Caddyfile'da sarlavha nomidan `-Report-Only` olib
  tashlanadi. `script-src`dagi `'unsafe-inline'` qoladi: Next.js ISR sahifalaridagi ichki skriptlar uchun
  nonce sahifani har so'rovda qayta chizishni talab qiladi (ISR yo'qoladi).
- **Tarmoqlar:** baza, Redis (parol bilan) va fayl ombori faqat `backend` ichki tarmog'ida; internetga chiqish
  faqat worker, beat, ClamAV va API'da.
- **Celery beat:** holat fayli `beatdata` hajmida; kunlik vazifalar aniq soatda (Toshkent): KPI ogohlantirish
  09:00 (dushanba), retention 02:30, hamkorlar yillik o'yini 00:05.

## Eslatmalar

- Fayl ombori — SeaweedFS (`STORAGE_IMAGE` bilan versiya almashtiriladi). MinIO obrazlari Docker Hub'dan
  olib tashlangan, shuning uchun serverda ishlatilmaydi. `STORAGE_SSE_KEK` yo'qolsa fayllarni ochib
  bo'lmaydi — uni `MASTER_KEY` bilan birga xavfsiz joyda saqlang.
- `aydalel.com` (va `www.aydalel.com`) `SITE_URL` ga 301 bilan yo'naltiriladi — `.env.prod`da
  `SITE_REDIRECT_DOMAINS=aydalel.com, www.aydalel.com`, `SITE_DOMAINS=aydalel.uz`,
  `SITE_WWW_DOMAINS=www.aydalel.uz` (bir domen ikki ro'yxatda bo'lmasin). O'zgartirgach:
  `docker compose --env-file .env.prod -f infra/compose.prod.yaml up -d caddy`. `SITE_REDIRECT_DOMAINS`
  bo'sh qolsa — eski tartib (`.com` ham saytni ochadi, canonical `.uz`).
- Sentry, Prometheus/Grafana hali ulanmagan (CLAUDE.md 2-bo'lim); uptime monitoring va ogohlantirishlar — 10-bo'lim.
