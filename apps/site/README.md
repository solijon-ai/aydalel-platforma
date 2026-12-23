# apps/site — kompaniya sayti (landing)

Platformaning ommaviy sayti (CLAUDE.md, 9-bo'lim). Hamma ma'lumot platformaning ochiq API'sidan
keladi (`/api/v1/public/{slug}`); qaysi kompaniya — `SITE_TENANT_SLUG` bilan tanlanadi. Kodda
kompaniyaga xos narsa yo'q: lug'atdagi standart matnlarni paneldagi sayt kontenti almashtiradi.

Stek: Next.js 16 (App Router, ISR), TypeScript strict, Tailwind 4, React Three Fiber (3D),
Vitest. Alohida pnpm loyiha (o'z `pnpm-lock.yaml`).

## Ishga tushirish

```bash
cd apps/site
cp .env.example .env.local      # kerak bo'lsa qiymatlarni o'zgartiring
pnpm install
pnpm dev                        # http://localhost:3001
```

API lokal ishlayotgan bo'lishi kerak (`make dev` yoki `make infra` + API, port 8010), bazada
migratsiyalar (`make migrate`) va demo tenant (`make seed-demo`, slug `aydalel-demo`) bo'lsin.
API ishlamasa ham sayt ochiladi va build o'tadi: katalog bo'sh, matnlar standart.

| Buyruq                      | Nima qiladi                                                         |
| --------------------------- | ------------------------------------------------------------------- |
| `pnpm dev`                  | ishlab chiqish serveri, port 3001                                   |
| `pnpm build` / `pnpm start` | production build va server (port 3001)                              |
| `pnpm lint`                 | ESLint (`--max-warnings=0`) + Prettier tekshiruvi                   |
| `pnpm format`               | Prettier bilan formatlash                                           |
| `pnpm typecheck`            | `next typegen` + `tsc --noEmit`                                     |
| `pnpm test`                 | Vitest: kuzatuv (UTM/cookie), til tanlash, forma payload'i, kontent |

## Muhit o'zgaruvchilari (`.env.example`)

| O'zgaruvchi                                        | Standart                | Izoh                                                                                                       |
| -------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `API_URL`                                          | `http://127.0.0.1:8010` | serverdan (SSR/ISR, sitemap) API manzili                                                                   |
| `NEXT_PUBLIC_API_URL`                              | `http://127.0.0.1:8010` | brauzerdan (formalar, kalkulyator, tashrif). Sayt domeni API'ning `CORS_ORIGINS` ro'yxatida bo'lishi shart |
| `SITE_TENANT_SLUG`, `NEXT_PUBLIC_SITE_TENANT_SLUG` | `aydalel`               | kompaniya (tenant) slug'i (lokal demo: `aydalel-demo`)                                                     |
| `NEXT_PUBLIC_SITE_URL`                             | `http://localhost:3001` | canonical, hreflang, sitemap, JSON-LD uchun ommaviy manzil; `https://` bo'lsa HSTS yoqiladi                |
| `NEXT_PUBLIC_MEDIA_URL`                            | —                       | mahsulot rasmlari kalitlari shu manzilga qo'shiladi (S3/MinIO ommaviy bucket yoki CDN)                     |
| `SITE_IMAGE_HOSTS`                                 | —                       | next/image optimallashtiradigan qo'shimcha hostlar (vergul bilan)                                          |
| `NEXT_PUBLIC_META_PIXEL_ID`                        | —                       | Meta Pixel; bo'sh bo'lsa yuklanmaydi                                                                       |
| `NEXT_PUBLIC_GTAG_ID`                              | —                       | Google Tag (`G-...`/`AW-...`); bo'sh bo'lsa yuklanmaydi                                                    |
| `NEXT_PUBLIC_SITE_NAME`                            | `Aydalel Group`         | API ishlamaganda ko'rsatiladigan nom                                                                       |

`NEXT_PUBLIC_*` qiymatlari build paytida kodga yoziladi — o'zgartirilsa qayta build kerak.

## Tuzilma

```
src/proxy.ts                  tilsiz yo'l → Accept-Language / NEXT_LOCALE cookie bo'yicha /uz, /ru... (query saqlanadi)
src/app/[lang]/               layout (header, footer, cookie banneri, pixel/gtag, JSON-LD Organization+LocalBusiness)
  page.tsx                    bosh sahifa (bo'limlar tartibi — CLAUDE.md 9)
  products/page.tsx           katalog
  products/[sku]/page.tsx     mahsulot sahifasi + JSON-LD Product (AggregateOffer.lowPrice)
  privacy/page.tsx            maxfiylik siyosati + rozilikni o'zgartirish
  [...rest]/page.tsx          noma'lum manzil → 404 (sayt qobig'i ichida, tashrifchi tilida)
  not-found.tsx, error.tsx    404 va render xatosi (matnlar — lug'atning `errors` bo'limi)
src/app/global-error.tsx      ildiz layout yiqilganda (mustaqil hujjat)
src/app/sitemap.ts, robots.ts barcha tillar × sahifalar (hreflang bilan)
src/lib/attribution.ts        UTM / click ID / ?src= → cookie (sof funksiyalar)
src/lib/leads.ts              forma → LeadIn payload, xatolarni tasniflash
src/lib/content.ts            `site` sozlamalari va kontent bloklarini turlarga keltirish
src/lib/i18n/                 tillar (uz, ru, en, tr, zh), lug'atlar, til tanlash
src/components/               bo'limlar; client komponentlar: LeadForm, Calculator, TileViewer/TileScene,
                              ConsentBanner, Analytics, AttributionCapture, LanguageSwitcher, HeroVideo
tests/                        Vitest
```

## Modullar bo'yicha bo'limlar

`GET /public/{slug}` javobidagi `modules`:

| Modul            | Bo'lim                                                        |
| ---------------- | ------------------------------------------------------------- |
| `stone_tools`    | narx kalkulyatori (`POST /calculate`; 404 bo'lsa yashiriladi) |
| `modular_houses` | Lego modulli uylar + `house_request` formasi                  |
| `partners`       | ustalar/dizaynerlar uchun keshbek + `partner_request` formasi |
| `export`         | eksport bloki + `sample_request` / `export_inquiry` formasi   |

Mahsulotlar, 3D ko'rgich, "Kondan obyektgacha", obyektlar xaritasi (ma'lumot bo'lsa), savollar va
aloqa doim ko'rsatiladi.

## Reklama kuzatuvi va rozilik

- Kirishda `utm_source|medium|campaign|content|term`, `gclid`, `fbclid`, `ttclid` va `?src=` (QR /
  oflayn manba kodi → `source_code`) birinchi tomon cookie'siga (`_att`, 90 kun, `SameSite=Lax`)
  yoziladi, tasodifiy `visitor_id` yaratiladi. Qoida — "oxirgi to'g'ridan-to'g'ri bo'lmagan tegish":
  yangi kampaniya parametri eski tegishni almashtiradi, parametrsiz qaytish o'zgartirmaydi.
- URL'da kampaniya parametri bo'lsa, sessiyada bir marta `POST /visits` yuboriladi.
- Har bir forma `attribution` (cookie'dan), `lang` va `consent` bilan yuboriladi;
  `consent.marketing` = cookie bannerida "Roziman" bosilganmi; `consent.processing` = formadagi
  majburiy "ma'lumotlarimni qayta ishlashga roziman" belgisi (belgilanmasa so'rov yuborilmaydi);
  `website` — bot tuzog'i (doim bo'sh).
- Forma tekshiruvi (`validateLeadForm`): ism shart; telefon yoki email — kamida bittasi; noto'g'ri
  telefon/email jim tashlab yuborilmaydi — o'z maydoni ostida xato. Telefon E.164 ga keltiriladi
  (`+998901234567`); mamlakat kodi taxmin qilinmaydi — qisqa raqamda to'liq raqam so'raladi.
  Eksport formasida davlat — ISO 3166-1 ro'yxatidan tanlov (nomlar sahifa tilida, `Intl`).
- Meta Pixel va Google Tag faqat rozilikdan keyin yuklanadi. Forma muvaffaqiyatli yuborilganda
  `fbq('track','Lead', …, {eventID: reference})` va `gtag('event','generate_lead',{event_id: reference})`
  — server tomondagi Conversions API bilan dublikatni olib tashlash uchun.
- Rozilik cookie'si `_consent` (`granted|denied`, 180 kun). Maxfiylik sahifasida qayta tanlash
  tugmasi: cookie o'chiriladi va sahifa qayta yuklanadi (yuklangan reklama skriptlari to'xtaydi).

## Sayt sozlamalari (`site`) — tenant sozlamasi `settings.site`

Hammasi ixtiyoriy. Matn maydonlari oddiy satr yoki tarjimalar obyekti `{"uz": "...", "ru": "..."}`
bo'lishi mumkin (joriy til → `uz` → `en` → `ru`).

```json
{
  "phones": ["+998 90 123 45 67"],
  "email": "info@example.uz",
  "address": { "uz": "Navoiy viloyati, Karmana", "ru": "Навоийская обл., Кармана" },
  "hours": { "uz": "Har kuni 08:00–20:00" },
  "whatsapp": "+998901234567",
  "telegram": "@kompaniya",
  "instagram": "kompaniya",
  "facebook": "https://facebook.com/kompaniya",
  "youtube": "https://youtube.com/@kompaniya",
  "map": { "lat": 40.13, "lng": 65.36, "zoom": 13 },
  "trust": [{ "value": "10+", "label": { "uz": "yil tajriba", "ru": "лет опыта" } }],
  "catalog_url": "https://cdn.example.uz/catalog.pdf",
  "logo_url": "https://cdn.example.uz/logo.png",
  "legal_name": "\"KOMPANIYA\" MChJ",
  "projects": [{ "name": "Bog'", "city": "Navoiy", "lat": 40.1, "lng": 65.37 }]
}
```

- `hours` bo'lmasa "24/7" ko'rsatiladi. `trust` faqat mijoz tasdiqlagan raqamlar bilan to'ldiriladi
  (bo'sh bo'lsa ko'rsatilmaydi).
- URL'lar faqat `http(s)`; telegram/instagram/facebook/youtube uchun foydalanuvchi nomi ham bo'ladi.

## Kontent bloklari (`content`) — `site_content` jadvali (kalit + til, `published: true`)

Har bir blok — JSON obyekt; berilmagan maydon lug'atdagi standart matn bilan to'ldiriladi.
Blok tilga xos (har til uchun alohida yozuv), lekin maydon ichida tarjimalar obyekti ham ishlaydi.

| Kalit             | Tuzilma                                                                                                                                                                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `home.hero`       | `{ "title", "subtitle", "cta_price", "cta_whatsapp", "video_url", "poster_url" }` — video sahifa yuklangandan keyin, `prefers-reduced-motion`/Save-Data'da yuklanmaydi                                                                        |
| `home.products`   | `{ "title", "subtitle" }`                                                                                                                                                                                                                     |
| `home.calculator` | `{ "title", "subtitle", "thicknesses": [1.8, 2, 3], "finishes": [{ "code": "polished", "label": "Silliqlangan" }] }`                                                                                                                          |
| `home.viewer`     | `{ "title", "subtitle", "variants": [{ "name": "Ko'k saroy", "code": "kok_saroy", "color": "#7d8a96", "speckle": "#2f3740" }] }` — `code` = mahsulotning `stone_type` kodi (galereya namunasi rangi); birinchi variant — hero va hikoya toshi |
| `home.story`      | `{ "eyebrow", "title", "subtitle", "items": [{ "title", "text" }] }` — "Bitta tosh hikoyasi" (5 bosqich: kon, kesish, ishlov, yotqizish, obyekt; sahna kadrlari shu tartibga bog'langan, faqat matn almashtiriladi)                           |
| `home.projects`   | `{ "title", "subtitle", "items": [{ "name", "city", "lat", "lng", "status" }] }` — bo'lmasa `site.projects`; ikkalasi ham bo'sh bo'lsa bo'lim yashiriladi                                                                                     |
| `home.houses`     | `{ "title", "subtitle", "items": [{ "name", "text", "area_m2", "price_from", "installment", "image_url" }] }`                                                                                                                                 |
| `home.partners`   | `{ "title", "text", "perks": ["..."], "cta" }`                                                                                                                                                                                                |
| `home.export`     | `{ "title", "text", "min_order", "container_m2": 500, "container_t": 25, "markets": ["Türkiye", "EU", "China"] }`                                                                                                                             |
| `home.faq`        | `{ "title", "items": [{ "q", "a" }] }`                                                                                                                                                                                                        |
| `privacy`         | `{ "title", "sections": [{ "title", "text" }] }` — huquqshunos tasdiqlagan matn shu yerga                                                                                                                                                     |

`finishes[].code` 3D ko'rgichda yuzaning g'adir-budurligini belgilaydi: `polished`, `honed`, `sawn`,
`flamed`, `bush_hammered`.

## Unumdorlik

- Sahifalar ISR (300 s), API so'rovlari keshlanadi; build paytida katalog bir marta olinadi
  (mahsulot sahifalari katalogdan — API rate limit'iga tushmaslik uchun).
- Hero matni LCP elementi: rasm/video kutilmaydi, video lazy.
- Shriftlar (Inter — matn, Manrope — sarlavhalar) loyihaning o'zida: `next/font/local` + npm paketlari
  (`@fontsource-variable/*`, OFL), `src/lib/fonts.ts`. Build Google Fonts'ga ulanmaydi. Til
  to'plamlari `unicode-range` bilan bo'lingan (latin, latin-ext, cyrillic, cyrillic-ext); xitoycha —
  tizim shrifti.
- Rasmlar: ruxsat etilgan hostlar `next/image` (AVIF/WebP) orqali, boshqalari lazy `<img>`.
- Hero: protsedurali granit (WebGL sheyder, gidratsiyadan keyin, ekrandan chiqsa to'xtaydi); ostida CSS
  gradient. `home.hero.video_url` berilsa — video. Hikoya sahnasi — CSS 3D (WebGL'siz), tekstura canvas'da
  barqaror seed bilan. `prefers-reduced-motion` — statik kadrlar.
- 3D (three.js) alohida chunk. Kuchli qurilmada bo'lim yaqinlashganda o'zi yuklanadi; kuchsiz
  qurilmada (tor ekran va ≤ 4 yadro, ≤ 4 GB xotira, 3G/2G, Save-Data — `viewerAutoLoad`) statik
  namuna va "3D ko'rinishni ochish" tugmasi; WebGL yo'q yoki `prefers-reduced-motion` — faqat
  statik ko'rinish. Barmoq bilan tik surish sahifani aylantiradi (`touch-action: pan-y`).
- Ulashish rasmi (`og:image`, Twitter): `public/media/og-default.jpg` (1200×630) — barcha
  sahifalarda standart; mahsulot sahifasi o'z suratini ishlatadi (`lib/seo.ts` → `social`).
