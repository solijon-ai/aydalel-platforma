# Tender portallari bilan integratsiya

Holat 2026-12-02 dagi tekshiruv bo'yicha (har bir portal haqiqiy so'rov bilan sinalgan).
Yig'uvchi: `connectors/src/platform_connectors/tenders.py`, sozlamalar `tender_sources.settings`da,
standartlari `templates/dealer_wholesale/template.yaml`da.

## Portallar

| Portal | Nima | Holat | Ma'lumot olish yo'li |
|---|---|---|---|
| etender.uzex.uz | UZEX tanlov/tenderlar | **Yoqilgan** | Ochiq JSON: `POST https://apietender.uzex.uz/api/common/TradeList` (lotlar), `/DealsList` (g'oliblar). robots.txt ruxsat beradi |
| tender.mc.uz | Qurilish vazirligi tenderlari | **Yoqilgan** | Ochiq JSON: `GET https://apisitender.mc.uz/api/tenders`. robots.txt ruxsat beradi. G'olib nomi ochiq emas (faqat ID) |
| xarid.uzex.uz | Davlat xaridlari (asosiy) | O'chiq | API brauzer bo'lmagan so'rovlarni bloklaydi (`Unknown User-Agent` + shifrlangan `Validation` sarlavhasi). Chetlab o'tilmaydi — **UZEX bilan rasmiy kelishuv kerak** |
| xt-xarid.uz | Kooperatsiya portali | O'chiq | robots.txt `/api/` ni taqiqlaydi — **operatordan API ruxsati kerak** |
| data.egov.uz | Ochiq ma'lumotlar | — | Jonli xaridlar to'plami yo'q (faqat yillik umumiy fayllar) |

Hech bir portal API foydalanish shartlarini e'lon qilmagan. Yig'uvchi yumshoq ishlaydi: har 90–120
daqiqada, 3 sahifadan oshmaydi, so'rovlar orasida 3 soniya, kirish/CAPTCHA chetlab o'tilmaydi.

## Ishga tushirish (server)

```bash
cd /srv/aydalel-platforma && git pull && make prod-up
make prod-reapply-template          # mavjud kompaniyaga yangi tender sozlamalarini yozadi
```

`reapply-template` faqat sozlanmagan (`settings` bo'sh) manbalarni to'ldiradi, qo'lda sozlanganlarga
tegmaydi. Shundan keyin worker o'zi yig'a boshlaydi; mos lotlar (kalit so'zlar: Sozlamalar → Tender
filtrlari) direktorga Telegram kartochkasi bilan keladi: "Qatnashamiz / O'tkazib yuboramiz".

Kompaniya INN'i (`own_inn`, Sozlamalar) kiritilsa, g'oliblar arxivida o'zimiz ajratiladi.

## xarid.uzex.uz va xt-xarid.uz uchun nima qilish kerak

1. **UZEX** (AJ «O'zbekiston respublika tovar-xomashyo birjasi», Toshkent, Bobur ko'ch. 77):
   rasmiy xat — "integrator sifatida e'lonlar va natijalarga API orqali kirish" so'rovi. So'raladigan
   narsalar: API hujjati, kalit (token), so'rovlar chegarasi, foydalanish shartlari. etender uchun
   ham shu kelishuvni rasmiylashtirish ma'qul.
2. **xt-xarid.uz** operatoriga xuddi shunday so'rov.
3. Kalit olingach: kalit `secrets` jadvaliga (shifrlangan), manba sozlamasiga `list_url`, maydonlar
   xaritasi; kerak bo'lsa yig'uvchiga avtorizatsiya sarlavhasi qo'shiladi.
4. Huquqshunos: avtomatik yig'ish va olingan ma'lumotdan foydalanish (CLAUDE.md 16).

Vaqtinchalik (CLAUDE.md 7.14): UzTender Pro sinovi — xarid.uzex.uz lotlarini qo'lda kuzatish uchun.

## Sozlama kalitlari

`list_url`, `method` (GET/POST), `params`, `body`, `page_mode` (`page` | `from_to`), `page_param`,
`page_size`, `max_pages`, `delay_seconds`, `items_path`, `fields` (external_id, title, lot_number,
customer_name, customer_inn, region, amount, currency, published_at, deadline_at, ikpu, quantity),
`date_format`, `timezone` (standart UTC; portallar uchun `Asia/Tashkent`), `url_template`,
`awards_url`, `awards_method`, `awards_params`, `awards_body`, `awards_items_path`, `award_fields`
(tender_external_id, title, lot_number, winner_name, winner_inn, amount, awarded_at, participants,
region), `timeout_seconds` (standart 30), `fix_latin` (standart `true`: "Yöl bordyurı" kabi turkcha
harflar o'zbek lotinga — "Yo'l bordyuri").

## Xatolar va saralash

- Yig'uvchi xatosi `last_error` da tarmoq xatosi turi bilan (`tenders: unavailable [ConnectTimeout]`).
  Keyingi sahifa olinmasa, oldingi sahifalardagi lotlar saqlanadi. Ketma-ket xatolar seriyasiga
  egaga bitta ogohlantirish (3-xatoda); muvaffaqiyatli yig'ishdan keyin hisob qaytadan boshlanadi.
- Yangi lot haqida xabar yakuniy baho (AI, bo'lmasa qoida) `tender_min_score` (standart 6) dan
  past bo'lmasa keladi. Direktor ekrani: `GET /tenders?status=new&deadline_at__gte=…&score__gte=<min>`.
- G'oliblar arxivida `matched` — lot tender filtrlariga mosmi. Raqobatchilar tahlili va
  "Potentsial mijozlar" faqat moslaridan. Filtr o'zgarsa arxiv qayta solishtiriladi.
