# Ishga tushirish: koddan tashqari qadamlar

Kod tayyor. Quyidagilar tashqi tizimlar, hujjatlar yoki mijoz qarorini talab qiladi — ularsiz
tegishli funksiya o'chiq turadi (qolgan tizim ishlayveradi).

## 1. Server va qonunchilik

- [ ] O'zbekistondagi server (PostgreSQL 18, Redis, MinIO, ClamAV) — `infra/compose.prod.yaml`, qadamlar: `docs/server-deploy.md`.
- [ ] Baza shaxsga doir ma'lumotlar davlat reyestrida ro'yxatdan o'tkaziladi (CLAUDE.md 4.8).
- [ ] HTTPS (TLS 1.2+), `COOKIE_SECURE=true`, `ENV=prod`, yangi `JWT_SECRET` va `MASTER_KEY`.
- [ ] Fayl ombori: `FILE_STORAGE=s3`, `S3_ENDPOINT`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`; `platform` bucket oldindan yaratiladi.
      **MinIO'da `MINIO_KMS_SECRET_KEY` shart** (`nom:base64(32 bayt)`): platforma har faylni server tomonda
      shifrlab yozadi (SSE-S3), kalit sozlanmasa yuklash "KMS is not configured" xatosi bilan to'xtaydi.
      Lokalda MinIO 2025.7 bilan sinalgan: kalitsiz — xato, kalit bilan — yozish/o'qish ishlaydi (AES256).
- [ ] Antivirus: `CLAMAV_HOST` (clamd, 3310-port). Bo'sh bo'lsa fayllar tekshirilmaydi — prod'da majburiy.
      Haqiqiy ClamAV bilan lokalda sinalmagan (imzo bazasini yuklab olish kerak).
- [ ] Zaxira: `make server-setup` cron'i (kunlik zaxira, oylik tiklash sinovi) + **offsite** (`OFFSITE_*` .env.prod'da,
      WAL arxivi/PITR shu bilan yoqiladi) + Telegram ogohlantirishlar (`ALERT_TELEGRAM_CHAT_ID`).
      `MASTER_KEY`, `STORAGE_SSE_KEK`, `BACKUP_PASSPHRASE` — parol menejerida alohida. Batafsil: `docs/server-deploy.md`, 7–9.
- [ ] Mustaqil xavfsizlik tekshiruvi (pentest).
- [ ] Huquqshunos: Meta CAPI va LLM'ga ma'lumot yuborish, maxfiylik siyosati matni.

## 2. Tashqi ulanishlar (veb-panel → Sozlamalar → Ulanishlar)

Avval platforma admini tayinlanadi (faqat serverda, bir marta): `make platform-admin EMAIL=ism@kompaniya.uz`
(Windows: `./make.ps1 platform-admin ism@kompaniya.uz`). Shaxs avval biror kompaniyada xodim bo'lishi va 2FA'ni
yoqishi kerak. Shundan keyin panelda "Platforma" bo'limi ko'rinadi — umumiy AI kaliti va xodimlar boti
tokeni shu yerda kiritiladi (`.env`ni tahrirlash shart emas). Huquqni olish: `uv run python -m platform_core.cli
platform-admin --email ... --revoke`.

| Ulanish | Kerak | Eslatma |
|---|---|---|
| Xodimlar boti | Panel → Platforma → "Platforma sozlamalari"da token kiritiladi (platforma admini): Telegram'da tekshiriladi, bot nomi va webhook o'zi o'rnatiladi. Muqobil: `STAFF_BOT_TOKEN`, `STAFF_BOT_USERNAME` (.env) + webhook qo'lda: `PUBLIC_API_URL/api/v1/webhooks/staff-bot` | Maxfiy token: `telegram.webhook_secret(token, "staff")`. Xodim Telegram'ni o'zi ulaydi: **telefon raqami bilan qo'shilgan bo'lsa** — botda /start → "📱 Raqamni yuborish" (Telegram tasdiqlagan o'z raqami xodim kartasidagi raqamga mos kelsa ulanadi, birovning kontakti qabul qilinmaydi, hisobdagi boshqa Telegram almashtirilmaydi); yoki panel → Profil → "Telegram'ni ulash" (bir martalik havola, 15 daqiqa) |
| Mini App | BotFather → `/newapp`, URL = `TMA_URL` | `apps/tma/README.md` |
| Mijozlar boti | `telegram_bot` ulanishi + kanal → "Ulash" tugmasi | Webhook avtomatik o'rnatiladi |
| Hamkorlar boti | `telegram_bot` ulanishi, `settings.role=partner` | Webhook: `/api/v1/webhooks/partner-bot/{tenant}/{integration}` |
| Instagram / Facebook / WhatsApp | Meta App Review (ariza erta topshiriladi), sir: `{"access_token", "app_secret"}` | Webhook manzili va tasdiqlash tokeni: `GET /integrations/{id}/webhook` |
| Meta Ads + CAPI | `meta_ads` ulanishi, `settings.pixel_id`, `send_pii` (huquqshunos tasdig'idan keyin) | Reklama akkauntlari `ad-accounts` da |
| Google Ads | developer token, OAuth refresh token (JSON sir) | |
| Payme / Click | merchant kalitlari; Payme: `/api/v1/webhooks/payme/{tenant}`, Click: `/api/v1/webhooks/click/{tenant}/{prepare,complete}` | Invoys raqami — hisob maydoni |
| Telefoniya | provayder tanlanadi (CLAUDE.md 16); umumiy webhook + HMAC | `extensions` sozlamasi: ichki raqam → xodim |
| SMTP | eksport xatlari uchun | Faqat rozilik bergan kontaktlarga |
| LLM | Panel → Platforma → "Platforma sozlamalari" (umumiy kalit), tenant `llm` ulanishi yoki `LLM_API_KEY` (.env) | Yo'q bo'lsa: bot suhbatni odamga beradi, xulosa qoidalardan |
| Tender portallari | etender.uzex.uz, tender.mc.uz va cooperation.uz yoqilgan; mavjud kompaniyaga `make prod-reapply-template`. xarid.uzex.uz va xt-xarid.uz — operator ruxsati kerak | `docs/tenderlar.md` |
| 1C | kunlik eksport fayli → Import (mahsulotlar, narxlar) | HTTP-servis keyinroq |

## 3. Aydalel ma'lumotlari

- [ ] Mijozlar bazasi va narx ro'yxati — Import (Excel/CSV), anonimlashtirilgan nusxada sinov.
- [ ] Tannarx manbasi (mahsulot yoki partiya bo'yicha) — bitim foydasi shunga bog'liq.
- [ ] Haqiqat manbai: 1C yoki platforma (qoldiq, narx, to'lov).
- [ ] Sayt matnlari, ishonch raqamlari (mijoz tasdig'i), rasmlar (`MEDIA_PUBLIC_URL`).
- [ ] Mukofot sxemasi, KPI rejalari, chegirma va qarz chegaralari (Sozlamalar).
- [ ] Bot siyosati matnlari: yetkazish, chegirma, qarz (`ai_assistant` sozlamasi).
- [ ] Kompaniya INN (`own_inn`) — tender g'oliblari arxivida o'zimizni ajratish.

## 4. Pilot (2 hafta)

- [ ] Xodimlarni qo'shish (telefon raqami — xodim botda raqamini yuborib o'zi ulanadi), rollar, rahbar ierarxiyasi.
- [ ] Menejerlar o'qishi: Mini App, "o'ylab ko'raman", CLOSER skripti, tashrif.
- [ ] O'lchanadigan maqsad: so'rovlarning 100% manbasi bilan, javob ≤ 15 daqiqa.
