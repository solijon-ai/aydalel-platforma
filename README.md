# Biznes boshqaruv platformasi

Ko'p kompaniyali (multi-tenant) platforma: savdo, marketing, reklama analitikasi, xodimlar, pul,
ombor, eksport va tenderlar bitta tizimda. To'liq texnik topshiriq va majburiy qoidalar —
[CLAUDE.md](CLAUDE.md). Arxitektura qarorlari — [docs/adr](docs/adr).

**Holat:** qurish tartibining 1-qadami (yadro) tayyor: tenantlar, foydalanuvchilar, rollar,
RLS, kirish va 2FA, audit, hodisalar, zaxira, CI. Keyingi qadam — mijozlar, bitimlar,
mahsulotlar va narxlar (CLAUDE.md 7.19).

## Ishga tushirish

Kerak: Docker, [uv](https://docs.astral.sh/uv/). Windows'da `make` o'rniga `./make.ps1`.

```bash
cp .env.example .env      # keyin JWT_SECRET va MASTER_KEY ni almashtiring (fayl ichida buyruqlar bor)
make seed-demo            # baza + migratsiya + ikkita demo kompaniya
make dev                  # API: http://127.0.0.1:8010/docs
make test                 # testlar (haqiqiy PostgreSQL'da)
make lint                 # ruff + mypy --strict
```

Demo foydalanuvchilar `packages/core/src/platform_core/seed.py` da, parol — `.env` dagi
`SEED_DEMO_PASSWORD`. Egasi (`owner`) birinchi kirishda 2FA sozlashi shart.

## Tuzilishi

| Papka | Nima |
|---|---|
| `packages/core` | Yadro (`platform_core`): modellar, RLS, xavfsizlik, `services/`, migratsiyalar. Biznes mantiq faqat shu yerda |
| `apps/api` | FastAPI qobig'i: endpointlar yupqa, servislarni chaqiradi |
| `apps/workers` | Celery: domen hodisalarini tarqatish, keyin sinxronlash va hisobotlar |
| `templates` | Soha shablonlari (YAML): rollar, modullar, sozlamalar |
| `tests` | Izolyatsiya, ruxsat, audit va qo'riqchi testlar |
| `infra` | Docker Compose, baza rollari, zaxira skriptlari |

## Yangi narsa qo'shganda

- **Jadval:** `tenant_id UUID NOT NULL`, migratsiyada `tenant_table_sql("jadval")`
  (`platform_core.db.rls`), model `platform_core/models`, izolyatsiya testi. RLS'siz jadvalni
  `tests/test_rls_guard.py` o'tkazmaydi.
- **Endpoint:** `require_permission("modul.amal")`. Ruxsatsiz endpointni
  `tests/test_route_guard.py` o'tkazmaydi.
- **Ruxsat yoki modul:** `platform_core/modules.py` dagi manifestga.
- **O'zgartiruvchi amal:** `audit.record(...)` va kerak bo'lsa `outbox.emit(...)` — shu
  tranzaksiya ichida.
- **Matn:** `platform_core/locales/{uz,ru,en}.json` (uchala tilda).
- **Sohaga xos narsa:** yadroga emas, shablonga yoki alohida yoqiladigan modulga.

## Zaxira

```bash
make backup        # shifrlangan to'liq nusxa → backups/
make backup-test   # oxirgi nusxani vaqtinchalik bazaga tiklab tekshiradi
```
