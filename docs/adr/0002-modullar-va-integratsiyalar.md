# ADR 0002 — Modullar, umumiy resurs qatlami va tashqi integratsiyalar

Sana: 2026-11-24. Holat: qabul qilingan.

2–9-qadamlarni qurishda qabul qilingan qarorlar. Qoidalarning o'zi — `CLAUDE.md`da.

## 1. Umumiy resurs qatlami (`platform_core/resources.py`)

80 dan ortiq biznes jadvali bir xil qoidalar bilan boshqariladi: tenant sharti, soft delete,
doira (`own`/`team`/`all`, mas'ul ustuni bo'yicha), maxfiy maydonlarni kesish
(`finance.view_margin`), sozlanadigan maydonlar tekshiruvi, audit va `outbox` hodisasi.
Har bir jadval `ResourceSpec` bilan ro'yxatga olinadi; API qobig'i (`platform_api/crud.py`)
shundan endpointlar yasaydi. Sohaga xos mantiq `before_save`/`after_save` ilgaklarida.

Sabab: qoidalar bir joyda — hech biri yangi jadvalda unutilmaydi. Route guard testi har bir
yaratilgan endpointni avtomatik tekshiradi.

Ma'lumotnomalar (manbalar, takliflar, birliklar, narx turlari...) `reference=True`: o'qish
ruxsati bo'lsa hammasi ko'rinadi, `own` doirasi faqat egasi bor yozuvlarga qo'llanadi.

## 2. Shablon — ma'lumot, bo'limlar modullardan

`template.yaml` dagi `seed:` bo'limlari (bosqichlar, birliklar, narx turlari, yo'qotish
sabablari, avtomatlashtirish qoidalari, playbooklar, to'siqlar, takliflar, xarajat
turkumlari, tender manbalari...) modullar `@template_data.section` bilan ro'yxatga olgan
ishlovchilar orqali idempotent qo'llanadi. Yangi modul yadroni o'zgartirmasdan o'z bo'limini
qo'shadi. Admin roli `all_permissions_except` bilan beriladi — katalogga yangi ruxsat
qo'shilsa shablon o'zgarmaydi.

## 3. Yadro tashqi tizimni bilmaydi

`packages/core` — faqat mantiq va baza. Tashqi so'rovlar `connectors/` (`platform_connectors`)
da: Telegram, Meta (Instagram/Messenger/Ads/CAPI), WhatsApp, Google Ads, CBU, SMTP, tender
portallari, LLM. Ular bir-biri bilan **worker obunachilarida** (`platform_workers/handlers.py`)
va webhook endpointlarida tutashadi. Ulagichlar bazaga tegmaydi; sirlar argument sifatida keladi.

CLAUDE.md'dagi "har biri alohida paket" o'rniga bitta `platform-connectors` paketi ichida
modullar: ulagichlar kichik, umumiy HTTP qatlami (qayta urinish, sirsiz xatolar) bilan.

## 4. Botlar — webhook, aiogram emas

Uchta bot (mijozlar, xodimlar, hamkorlar) Telegram webhook endpointlari sifatida API ichida
ishlaydi; mantiq yadroda (`staff_bot`, `partner_bot`, `inbox`). Webhook maxfiy tokeni bot
tokenidan HMAC bilan hosil qilinadi va bazada saqlanmaydi. Alohida aiogram jarayoni yo'q.

Sabab: bitta tranzaksiya modeli, bitta RLS konteksti, bitta deploy. Polling'ga ehtiyoj yo'q.

## 5. Xavfsizlik qarorlari

- Tokenlar so'rov manziliga qo'yilmaydi (Meta — `Authorization` sarlavhasi). Telegram bot
  tokeni URL yo'lida bo'lgani uchun `httpx`/`httpcore` loglari WARNING darajasida.
- Webhooklar: Telegram — maxfiy token; Meta/WhatsApp — `X-Hub-Signature-256`; Payme — Basic
  auth; Click — md5 imzo; telefoniya — HMAC. Idempotentlik — `webhook_events`.
- Sayt formasi: bot tuzog'i (javobi haqiqiysidan farq qilmaydi), IP limit, rozilik tarixi.
- Fayllar: tur sehrli baytlar bo'yicha, hajm chegarasi, ClamAV (sozlansa), vaqtli imzolangan
  havola; ommaviy mahsulot rasmlari `tenants/{id}/public/` ostida.
- Obunadan chiqish: token faqat xesh ko'rinishida, RLS policy aniq xesh bilan bitta yozuvni ochadi.

## 6. AI

- Model: `claude-opus-5-5` (rasmiy Anthropic SDK), javob JSON sxema bilan, effort vazifaga
  qarab (`low` — bot va tarjima, `medium` — tahlil). Klassifikator rad etsa server tomonida
  boshqa modelga o'tish (`fallbacks: "default"`) yoqilgan.
- Mijozlar boti faqat ommaviy katalog va tenant yozgan siyosatdan javob beradi; javobdagi har
  bir narx faktlarda bo'lishi tekshiriladi — bo'lmasa javob yuborilmaydi, suhbat odamga o'tadi.
- Mijoz matni `<customer_message>` ichida — ma'lumot; shaxsiy ma'lumot AI'ga maskalanib boradi;
  har bir so'rov `ai_requests` jurnalida (faqat qo'shiladi).
- Xodim savoli RBAC filtri bilan (`resources.list_items`) — menejer AI orqali ham faqat o'zinikini
  ko'radi, marja ruxsatsiz AI'ga yuborilmaydi.
- AI ulanmagan bo'lsa ham hammasi ishlaydi: haftalik xulosa qoidalarga asoslanadi, bot suhbatni
  odamga o'tkazadi.

## 7. Analitika

Ko'rsatkichlar ta'riflari bitta joyda: `platform_core/analytics/metrics.py` (CLAUDE.md'dagi
`apps/api/analytics` o'rniga — biznes mantiq yadroda bo'lishi kerak). Joriy davr jonli
so'rovlar bilan, trend — `agg_deals_daily` yig'ma jadvalidan (worker har soat yangilaydi).
Materialized view ishlatilmaydi.

## Hali qilinmagan (ongli ravishda)

- Server tomonda PDF (kirill/xitoy shriftlari bilan): hujjatlar hozir chop etiladigan HTML.
- Tender portallarining haqiqiy javob formati: yig'uvchi sozlamasi (`tender_sources.settings`)
  portal bilan tekshirilgach to'ldiriladi; standart manbalar o'chiq holda yaratiladi.
- Nutqni matnga (o'zbek tili STT): telefoniya provayderi transkript bersa ishlatiladi.
- Obuna to'lovi (Payme/Click orqali tarif to'lash), white-label — ikkinchi pilot bilan.
- Google Ads OAuth ulash ekrani (hozir refresh token qo'lda kiritiladi).
- Meta App Review va WhatsApp shablon xabarlari — tashqi jarayon.
