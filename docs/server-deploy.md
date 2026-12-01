# Serverga o'rnatish (aydalel.uz, aydalel.com)

Hamma xizmat bitta serverda Docker'da ishlaydi. Tashqariga faqat Caddy (80, 443) ochiq.
Caddy HTTPS sertifikatlarini Let's Encrypt'dan o'zi oladi va yangilaydi.

| Manzil | Nima | Xizmat |
|---|---|---|
| `aydalel.uz`, `aydalel.com` | Kompaniya sayti (canonical: `SITE_URL`) | `site` |
| `www.aydalel.uz`, `www.aydalel.com` | Asosiy domenga yo'naltiriladi | Caddy |
| `panel.aydalel.uz` | Veb-panel (direktor, buxgalter, marketolog, admin) | `web` |
| `api.aydalel.uz` | API: webhooklar va sayt formalari | `api` |
| `tma.aydalel.uz` | Telegram Mini App (xodimlar) | Caddy (statik) |
| `media.aydalel.uz` | Mahsulot rasmlari (faqat `tenants/*/public/`) | `storage` (SeaweedFS) |

Rollar uchun subdomenlar keyin aniqlanadi. O'zgartirish uchun `.env.prod`dagi domenlar va
`CORS_ORIGINS` yangilanadi, keyin `make prod-up` ishga tushiriladi.

Ichki xizmatlar: PostgreSQL 18, Redis, SeaweedFS (S3-mos fayl ombori, SSE-S3 shifrlash), ClamAV, migrate, worker, beat.
Demo ma'lumot serverga tushmaydi: `ENV=prod` da `seed-demo` ishlamaydi, kompaniya bo'sh ochiladi.

## 1. Server

- O'zbekistondagi server (CLAUDE.md 4.8). Kamida 4 vCPU, 8 GB RAM, 80 GB SSD (ClamAV ~1,5 GB RAM oladi).
- Ubuntu 24.04, Docker Engine + compose plugin, `git`, `make`.
- Faervol: faqat 22 (SSH, kalit bilan), 80, 443 (TCP) va 443 (UDP).

### Server sozlamalari (bir marta)

```bash
make server-setup
```

Vaqt zonasi `Asia/Tashkent` va NTP, faervol (faqat 22/80/443), fail2ban (SSH), avtomatik xavfsizlik
yangilanishlari (qayta yuklashsiz), 4 GB swap, log hajmi cheklovi va rejali ishlar (`/etc/cron.d/aydalel`,
Toshkent vaqti): 02:30 baza zaxirasi, 03:00 fayllar ombori zaxirasi, yakshanba 04:00 eski obrazlarni
tozalash, har oyning 1-sanasi 05:00 tiklash sinovi. Log: `/var/log/aydalel-backup.log`.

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
git clone <repo> /opt/aydalel && cd /opt/aydalel
cp .env.prod.example .env.prod && chmod 600 .env.prod
```

`.env.prod`dagi har bir bo'sh sirni to'ldiring (buyruqlar fayl boshida). `ACME_EMAIL` ham shart.
Bu faylni hech qayerga yubormang va repoga qo'shmang. MASTER_KEY yo'qolsa shifrlangan ulanish
kalitlarini ochib bo'lmaydi, shuning uchun uni alohida xavfsiz joyda saqlang.

## 4. Ishga tushirish

```bash
make prod-up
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

1. Panel → Platforma → "Platforma sozlamalari": xodimlar boti tokeni. Webhook o'zi o'rnatiladi.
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
4. **Google Business Profile** (business.google.com): kompaniya kartasi va xaritadagi joy — "granit plitka
   Navoiy" kabi mahalliy qidiruvlarda eng ko'p ta'sir qiladi. Yandex Biznes ham xuddi shunday.
5. **Panelda to'ldiring** (Marketing → Sayt kontenti): telefonlar, manzil, xarita nuqtasi, ijtimoiy
   tarmoqlar, logotip — bular JSON-LD ga tushadi. Katalogga mahsulotlarni rasm va tavsif bilan qo'shing:
   har biriga alohida sahifa va sitemap yozuvi yaratiladi.

## 7. Zaxira

`make server-setup` zaxira jadvalini o'zi qo'yadi (1-bo'lim). Qo'lda: `make prod-backup`.
`BACKUP_DIR` dagi fayllarni boshqa joyga (boshqa server yoki ombor) muntazam nusxalang — bir disk buzilsa
zaxira ham yo'qoladi.

## 8. Yangilash

```bash
cd /srv/aydalel-platforma && git pull && make prod-up && make indexnow
```

Loglar: `make prod-logs S=api` (yoki `web`, `site`, `worker`, `caddy`).

## Eslatmalar

- Fayl ombori — SeaweedFS (`STORAGE_IMAGE` bilan versiya almashtiriladi). MinIO obrazlari Docker Hub'dan
  olib tashlangan, shuning uchun serverda ishlatilmaydi. `STORAGE_SSE_KEK` yo'qolsa fayllarni ochib
  bo'lmaydi — uni `MASTER_KEY` bilan birga xavfsiz joyda saqlang.
- Sayt `aydalel.com`da ham ochiladi, lekin canonical/hreflang `SITE_URL` (aydalel.uz) ga ishora qiladi.
  `.com` ni `.uz` ga yo'naltirish kerak bo'lsa, Caddyfile'dagi `www` bloki kabi `redir` qo'shiladi.
- Sentry, Prometheus/Grafana va uptime monitoring hali ulanmagan (CLAUDE.md 2-bo'lim).
