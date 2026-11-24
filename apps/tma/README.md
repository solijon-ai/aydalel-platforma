# Xodimlar ilovasi — Telegram Mini App (`apps/tma`)

Menejer kundalik ishining hammasi shu yerda: bugungi vazifalar, bitimlar, mijozlar, yagona
xabarlar oynasi, narx/qoldiq, og'irlik kalkulyatori, dala tashriflari (oflayn), KPI va mukofot.
Qoida: har bir amal ≤ 3 bosish, arzon Android telefonda ham yengil (JS gzip ≈ 130 KB).

Stek: React 19 + Vite + TypeScript (strict), TanStack Query, wouter (hash marshrutlash),
Telegram WebApp SDK (`telegram-web-app.js`, tiplangan qobiq `src/telegram/webapp.ts`).

## Ishga tushirish

```bash
cd apps/tma
pnpm install
cp .env.example .env.local      # kerak bo'lsa qiymatlarni o'zgartiring
pnpm gen:api                    # ../../packages/shared-types/openapi.json → src/api/schema.d.ts
pnpm dev                        # http://localhost:5173
```

Boshqa buyruqlar:

| Buyruq | Nima qiladi |
|---|---|
| `pnpm lint` | ESLint + Prettier tekshiruvi (`pnpm format` — tuzatish) |
| `pnpm typecheck` | `tsc` (strict) |
| `pnpm test` | Vitest: oflayn tashrif navbati, kirish oqimi, pul formatlash |
| `pnpm build` | Ishlab chiqarish to'plami `dist/` ga (statik fayllar) |
| `pnpm dev:init-data` | Brauzerda sinash uchun imzolangan initData yaratish |

API sxemasi o'zgarsa: backendda `export_openapi` bilan `packages/shared-types/openapi.json`
yangilanadi, keyin shu yerda `pnpm gen:api`.

## Muhit o'zgaruvchilari (`.env.example`)

| O'zgaruvchi | Ma'nosi |
|---|---|
| `VITE_API_URL` | API manzili. Standart `http://127.0.0.1:8010`. `/` bo'lsa — so'rovlar Vite proksi orqali (dev'da CORS'siz) |
| `API_PROXY_TARGET` | Faqat dev proksi uchun API manzili (standart `http://127.0.0.1:8010`) |
| `VITE_DEV_INIT_DATA` | Faqat Telegram'dan tashqarida: imzolangan initData satri. Ekran tepasida "Dev rejim" belgisi chiqadi |

API tomonida: `STAFF_BOT_TOKEN` (initData imzosi shu token bilan tekshiriladi) va
`CORS_ORIGINS` ga Mini App manzili qo'shilgan bo'lishi kerak.

## Brauzerda sinash (Telegram'siz)

1. API ishlayotgan va `.env` da `STAFF_BOT_TOKEN` to'ldirilgan bo'lsin; xodim Telegram ID bilan
   kompaniyaga qo'shilgan bo'lsin (`members` → `telegram_id`).
2. initData yarating (1 soat amal qiladi):
   ```bash
   STAFF_BOT_TOKEN=123:abc TG_USER_ID=111111 TG_NAME="Ali" pnpm dev:init-data
   ```
3. Natijani `.env.local` ga `VITE_DEV_INIT_DATA=...` qilib yozing va `pnpm dev` ni qayta ishga tushiring.

Windows Git Bash'da `VITE_API_URL=/` ni buyruq satrida berganda MSYS uni yo'lga aylantiradi —
`.env.local` faylidan foydalaning.

## BotFather'da Mini App manzilini ro'yxatdan o'tkazish

Mini App faqat HTTPS orqali ochiladi.

1. `pnpm build` → `dist/` ni HTTPS domenga joylang (masalan `https://app.example.uz/tma/`).
   Yo'llar nisbiy (`base: "./"`), istalgan papkadan ishlaydi; marshrutlash hash orqali — serverda
   qo'shimcha sozlama kerak emas.
2. Shu domenni API'ning `CORS_ORIGINS` ro'yxatiga qo'shing.
3. BotFather'da xodimlar boti uchun:
   - `/mybots` → bot → **Bot Settings → Menu Button → Configure menu button** → URL va tugma nomi
     ("Ish joyi"); yoki
   - `/newapp` → bot → nom, tavsif, rasm → **Web App URL** — shunda `t.me/<bot>/<app>` havolasi
     paydo bo'ladi.
4. Lokal sinov uchun HTTPS tunnel (masalan `cloudflared tunnel --url http://localhost:5173`)
   manzilini vaqtincha shu yerga qo'yish mumkin.

Chuqur havolalar (`startapp` parametri): `deal_<id>`, `contact_<id>`, `conv_<id>`, `visit` —
masalan `https://t.me/<bot>/<app>?startapp=deal_<uuid>` bitim kartasini ochadi.

## Tuzilish

```
src/
  api/        client.ts (Bearer, Accept-Language, 401 → qayta kirish), queries.ts, types.ts, schema.d.ts (generatsiya)
  auth/       login.ts (kompaniya tanlash / 2FA / eslab qolish), session.ts (token faqat xotirada), AuthProvider.tsx
  telegram/   webapp.ts — initData, MainButton/BackButton, haptic, LocationManager
  i18n/       uz (asosiy) / ru / en — matnlar kodga yozilmaydi
  offline/    visitQueue.ts (IndexedDB navbat, client_ref bilan idempotent), photos.ts
  components/ ui, nav (Screen, TabBar), catalog, QuickDeal, ...
  screens/    Today, Deals, DealDetail, Contacts, ContactDetail, Inbox, Thread, More, PriceLookup,
              Calculator, Visits, VisitForm, Kpi, Notifications, Approvals, QuoteView
```

## Xavfsizlik va qoidalar

- Access token faqat xotirada; 401 bo'lsa initData bilan jim qayta kirish (bir vaqtdagi so'rovlar
  bitta kirishni kutadi). initData 1 soatdan keyin eskiradi — ilovani qayta ochish so'raladi.
- Ruxsat va modullar `/me` dan: ekranlar/tugmalar faqat ruxsat bo'lsa ko'rsatiladi (asosiy
  tekshiruv baribir backendda). Marja maydonlari (`cost_*`, `profit_*`, `margin`, `min_price`)
  menejerga kelmaydi va ilovada ishlatilmaydi.
- Pul — o'nlik satr; formatlash va qo'shish float'siz (`src/lib/money.ts`).
- Tashriflar oflayn: IndexedDB'da `client_ref` bilan saqlanadi, internet paydo bo'lganda, ilova
  ochilganda va har 30 s da qayta yuboriladi (eksponensial kutish, server takrorni tashlaydi).
