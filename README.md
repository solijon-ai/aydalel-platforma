# Biznes boshqaruv platformasi

Ko'p kompaniyali (multi-tenant) platforma: savdo, marketing, reklama analitikasi, xodimlar, pul,
ombor, eksport va tenderlar bitta tizimda. To'liq texnik topshiriq va majburiy qoidalar —
[CLAUDE.md](CLAUDE.md). Arxitektura qarorlari — [docs/adr](docs/adr). Koddan tashqari ishga
tushirish qadamlari — [docs/ishga-tushirish.md](docs/ishga-tushirish.md).

**Holat:** qurish tartibining (CLAUDE.md 7.19) barcha 9 qadami qurilgan:

| Qadam | Nima |
|---|---|
| 1 | Yadro: tenantlar, foydalanuvchilar, rollar, RLS, kirish va 2FA, audit, hodisalar, zaxira, CI |
| 2 | Mijozlar, bitimlar, katalog, narxlar (tarix, tasdiq), Excel/CSV import, avtomatlashtirish |
| 3 | Yagona xabarlar oynasi (Telegram, Instagram, Facebook, WhatsApp), staff_bot, Telegram Mini App |
| 4 | Reklama kuzatuvi (UTM, click ID, QR), atributsiya, Meta/Google Ads xarajati, CAPI, 5 tilli sayt |
| 5 | Pul (kurs bilan), qarz va limitlar, ombor va bron, hujjatlar, Payme/Click, direktor ekrani |
| 6 | Sotuv metodikasi (CLOSER, to'siqlar, voronka), KPI va mukofot, telefoniya, dala savdosi |
| 7 | Video → sotuv, kalit so'z avtojavobi, hamkorlar (ball, keshbek, bot), mijozni ushlab qolish |
| 8 | Tender radari (filtr, smeta, zanjir, g'oliblar, raqobatchilar), ko'rgazmalar, eksport |
| 9 | AI yordamchi (faktlarga asoslangan), tarjima, haftalik AI xulosa, obuna, fayl ombori |

## Ishga tushirish

Kerak: Docker, [uv](https://docs.astral.sh/uv/), Node 24 + pnpm (frontend). Windows'da `make`
o'rniga `./make.ps1`.

```bash
cp .env.example .env      # keyin JWT_SECRET va MASTER_KEY ni almashtiring (fayl ichida buyruqlar bor)
make seed-demo            # baza + migratsiya + ikkita demo kompaniya
make dev                  # API: http://127.0.0.1:8010/docs, worker + beat
make test                 # backend testlari (haqiqiy PostgreSQL'da)
make lint                 # ruff + mypy --strict
```

Frontend (har biri alohida pnpm loyiha, `README.md` si ichida):

| Ilova | Papka | Port |
|---|---|---|
| Veb-panel (direktor, buxgalter, marketolog, admin) | `apps/web` | 3000 |
| Kompaniya sayti (uz, ru, en, tr, zh) | `apps/site` | 3001 |
| Xodimlar uchun Telegram Mini App | `apps/tma` | 5173 |

```bash
cd apps/web && pnpm install && pnpm dev
```

API sxemasi o'zgarsa: `uv run python -m platform_api.export_openapi`, keyin har bir ilovada
`pnpm gen:api`.

Demo foydalanuvchilar `packages/core/src/platform_core/seed.py` da, parol — `.env` dagi
`SEED_DEMO_PASSWORD`. Egasi (`owner`) birinchi kirishda 2FA sozlashi shart.

`make seed-demo` har bir demo kompaniyaga shablon papkasidagi `demo.yaml` dan o'ylab topilgan
biznes ma'lumot yuklaydi (mahsulot, narx, qoldiq, mijoz, bitim, to'lov, reklama xarajati) — ekranlar
bo'sh bo'lmaydi. Ma'lumot odatdagi servislar orqali yaratiladi (audit, hodisalar, hisob-kitob).

Mini App'ni brauzerda sinash: demo menejerning o'ylab topilgan Telegram ID si `990000002`
(`seed.py`). `.env` ga lokal `STAFF_BOT_TOKEN` qo'ying, keyin `apps/tma` da
`STAFF_BOT_TOKEN=... TG_USER_ID=990000002 pnpm dev:init-data` → `.env.local`.

## Tuzilishi

| Papka | Nima |
|---|---|
| `packages/core` | Yadro (`platform_core`): modellar, RLS, xavfsizlik, `services/`, analitika, migratsiyalar. Biznes mantiq faqat shu yerda |
| `connectors` | Tashqi tizimlar (`platform_connectors`): Telegram, Meta, WhatsApp, Google Ads, CBU, SMTP, tenderlar, LLM. Bazaga tegmaydi |
| `apps/api` | FastAPI qobig'i: endpointlar yupqa, webhooklar (imzo bilan) |
| `apps/workers` | Celery: hodisa obunachilari (yadro + ulagichlar shu yerda tutashadi), rejali vazifalar |
| `apps/web`, `apps/site`, `apps/tma` | Frontend ilovalar |
| `templates` | Soha shablonlari (YAML): rollar, modullar, sozlamalar, boshlang'ich ma'lumot |
| `tests` | Izolyatsiya, ruxsat, audit, qo'riqchi va modul testlari |
| `infra` | Docker Compose, baza rollari, zaxira skriptlari |

## Yangi narsa qo'shganda

- **Jadval:** migratsiyada `business_table("jadval", ...)` (`platform_core.db.ddl`) — RLS, kompozit
  tashqi kalitlar, huquqlar avtomatik. Model `platform_core/models`, izolyatsiya testi.
  RLS'siz jadvalni `tests/test_rls_guard.py` o'tkazmaydi.
- **Oddiy CRUD:** `resources.register(ResourceSpec(...))` — endpointlar o'zi yaratiladi.
- **Endpoint:** `require_permission("modul.amal")`. Ruxsatsiz endpointni `tests/test_route_guard.py`
  o'tkazmaydi.
- **Ruxsat yoki modul:** `platform_core/modules.py` dagi manifestga.
- **O'zgartiruvchi amal:** `audit.record(...)` va kerak bo'lsa `outbox.emit(...)` — shu tranzaksiyada.
- **Tashqi tizim:** ulagich `connectors/`, chaqiruv — worker obunachisida.
- **Matn:** `platform_core/locales/{uz,ru,en}.json` (uchala tilda; test tekshiradi).
- **Sohaga xos narsa:** yadroga emas, shablonga (`seed:` bo'limi) yoki alohida modulga.

## Zaxira

```bash
make backup        # shifrlangan to'liq nusxa → backups/
make backup-test   # oxirgi nusxani vaqtinchalik bazaga tiklab tekshiradi
```
