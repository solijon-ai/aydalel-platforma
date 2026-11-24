# apps/web — veb-panel

Direktor, buxgalter, marketolog va administrator uchun boshqaruv paneli (CLAUDE.md 2–3-bo'lim).
Next.js (App Router) + TypeScript `strict` + Tailwind + shadcn uslubidagi komponentlar,
TanStack Query, `openapi-fetch` (turlar OpenAPI sxemasidan), recharts.

Panel to'liq mijoz tomonida ishlaydi (kirishdan keyin), SSR talab qilinmaydi.

## Ishga tushirish

Talablar: Node 22+ (24 sinovdan o'tgan), pnpm 12. Backend API ishlab turishi kerak (`make dev` yoki `make infra` + API, port 8010).

```bash
cd apps/web
cp .env.example .env.local   # kerak bo'lsa manzilni o'zgartiring
pnpm install
pnpm dev                     # http://localhost:3000
```

### Muhit o'zgaruvchilari

| O'zgaruvchi           | Standart                | Izoh                                                                         |
| --------------------- | ----------------------- | ---------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL` | `http://127.0.0.1:8010` | Brauzer so'rov yuboradigan API manzili. Bo'sh satr — shu domen orqali proksi |
| `API_PROXY_TARGET`    | `http://127.0.0.1:8010` | `NEXT_PUBLIC_API_URL=` bo'sh bo'lsa, `/api/v1/*` shu manzilga proksilanadi   |

**Muhim (cookie):** refresh token `httpOnly`, `SameSite=Strict` cookie'da. Brauzer uni faqat bir xil
"sayt"ga yuboradi: panel `http://localhost:3000` da bo'lsa, API ham `http://localhost:8010` bo'lishi kerak
(`127.0.0.1` boshqa sayt hisoblanadi — sahifa yangilanganda sessiya tiklanmaydi). Shu sababli
`.env.example` da `NEXT_PUBLIC_API_URL=http://localhost:8010`. API'ning `CORS_ORIGINS` ro'yxatida
panel manzili bo'lishi shart. Production'da panel va API bitta domenda (yoki proksi orqali) ishlaydi.

## Buyruqlar

```bash
pnpm dev          # ishlab chiqish serveri (port 3000)
pnpm build        # production build
pnpm start        # build'ni ishga tushirish (port 3000)
pnpm lint         # ESLint (next/core-web-vitals + typescript)
pnpm typecheck    # tsc --noEmit
pnpm test         # vitest (unit testlar)
pnpm format       # Prettier
pnpm gen:api      # ../../packages/shared-types/openapi.json → src/api/schema.d.ts
```

API o'zgarsa: backendda `uv run python -m platform_api.export_openapi`, keyin shu yerda `pnpm gen:api`
va `pnpm typecheck` — mos kelmagan joylar kompilyatsiyada chiqadi.

## Tuzilish

```
src/
  api/          http.ts (token, refresh, xatolar), client.ts (openapi-fetch + umumiy CRUD),
                hooks.ts (TanStack Query), types.ts, schema.d.ts (generatsiya)
  auth/         AuthProvider — sessiya, /me, ruxsatlar, 2FA holati
  i18n/         uz.ts (asosiy), ru.ts, en.ts — kalitlar tip bilan tekshiriladi
  nav/          config.ts — menyu (modul + ruxsat), filter.ts, icons.tsx
  components/   ui/ (tugma, forma, dialog, jadval...), data/ (CrudPage, forma generatori,
                bog'langan obyekt tanlash, vaqt chizig'i), shell/ (menyu, xabarnomalar, til)
  features/     bitimlar, pozitsiyalar, mijoz formalari, sozlanadigan maydonlar...
  lib/          decimal.ts (pul — float'siz), money.ts, format.ts, permissions.ts, enums.ts
  app/          login/ va (app)/ — sahifalar
```

## Qoidalar

- **Xavfsizlik.** Access token faqat xotirada (localStorage'da emas). 401 → bitta refresh → qayta so'rov;
  bo'lmasa kirish sahifasi. Sirlar (integratsiya kalitlari) faqat yoziladi, hech qachon ko'rsatilmaydi.
- **Ruxsatlar.** Menyu, sahifa va tugmalar `GET /me` dagi `permissions` va `tenant.enabled_modules`
  bo'yicha ko'rsatiladi (`nav/config.ts`, `RouteGuard`). Bu faqat qulaylik — tekshiruv backendda.
  Marja maydonlari (`cost_*`, `profit_*`, `margin`, `min_price`) kelmasa — ustun/qiymat ko'rsatilmaydi.
- **Pul.** Summalar satr ko'rinishida keladi va `lib/decimal.ts` (BigInt) bilan hisoblanadi; float yo'q.
  Grafiklarda son faqat chizish uchun o'giriladi.
- **Matnlar.** Komponentlarda matn yozilmaydi — `t("kalit")`. Yangi kalitni `uz.ts`, `ru.ts`, `en.ts` ga qo'shing
  (aks holda `pnpm typecheck` xato beradi). API xato matni `Accept-Language` bo'yicha serverdan keladi.

## Yangi bo'lim qo'shish (KPI, hamkorlar, tenderlar, eksport, AI)

1. `src/nav/config.ts` ga element: `href`, `module`, `anyOf: ["ruxsat.kodi"]`, ikonka.
2. `src/app/(app)/<yo'l>/page.tsx` — oddiy CRUD bo'lsa `CrudPage` (ustunlar + forma maydonlari) yetarli;
   resurs turini `src/api/types.ts` dagi `ResourceTypes` ga qo'shing.
3. Matn kalitlari — uchala tilda.
