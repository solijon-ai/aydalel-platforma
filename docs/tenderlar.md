# Tender portallari bilan integratsiya

Holat 2026-12-02 dagi tekshiruv bo'yicha, cooperation.uz va e-auksion.uz — 2026-12-23 (har bir
portal haqiqiy so'rov bilan sinalgan).
Yig'uvchi: `connectors/src/platform_connectors/tenders.py`, sozlamalar `tender_sources.settings`da,
standartlari `templates/dealer_wholesale/template.yaml`da.

## Portallar

| Portal | Nima | Holat | Ma'lumot olish yo'li |
|---|---|---|---|
| etender.uzex.uz | UZEX tanlov/tenderlar | **Yoqilgan** | Ochiq JSON: `POST https://apietender.uzex.uz/api/common/TradeList` (lotlar), `/DealsList` (g'oliblar). robots.txt ruxsat beradi |
| tender.mc.uz | Qurilish vazirligi tenderlari | **Yoqilgan** | Ochiq JSON: `GET https://apisitender.mc.uz/api/tenders`. robots.txt ruxsat beradi. G'olib nomi ochiq emas (faqat ID). **2026-12-24 dan chet eldagi serverdan ochilmaydi** — cooperation.uz bilan bir xil oraliq server orqali (`via_proxy: true`) |
| cooperation.uz | Kooperatsiya portali: davlat tashkilotlari va yirik korxonalar mahalliy ishlab chiqaruvchidan oladi | **Yoqilgan** | Ochiq JSON: `https://cabinet.cooperation.uz/api/...` (yangi versiya — new.cooperation.uz). robots.txt ruxsat beradi, kirish shart emas. **Chet eldagi serverdan ochilmaydi** — oraliq server kerak. Tafsiloti pastda |
| e-auksion.uz | Davlat mulki, yer, kon huquqi **sotiladigan** auksion | Ulanmagan | Xarid emas, sotuv portali; ro'yxat filtri sayt imzosini (`zz_md5`) talab qiladi. Tafsiloti pastda |
| xarid.uzex.uz | Davlat xaridlari (asosiy) | O'chiq | API brauzer bo'lmagan so'rovlarni bloklaydi (`Unknown User-Agent` + shifrlangan `Validation` sarlavhasi). Chetlab o'tilmaydi — **UZEX bilan rasmiy kelishuv kerak** |
| xt-xarid.uz | Davlat xaridlari (XT-Xarid) | O'chiq | robots.txt `/api/` ni taqiqlaydi — **operatordan API ruxsati kerak** |
| data.egov.uz | Ochiq ma'lumotlar | — | Jonli xaridlar to'plami yo'q (faqat yillik umumiy fayllar) |

Hech bir portal API foydalanish shartlarini e'lon qilmagan. Yig'uvchi yumshoq ishlaydi: har 90–120
daqiqada (cooperation.uz — har 4 soatda), 3 sahifadan oshmaydi, so'rovlar orasida 3 soniya,
kirish/CAPTCHA chetlab o'tilmaydi.

### cooperation.uz

Bitta manbada (`cooperation`) oltita ro'yxat (`lists`): tender, tanlash, taklif so'rovi, auksion,
mahalliy auksion va **xarid rejasi**. Lot nomi oldida turi yoziladi ("Xarid rejasi: ...").

- **Xarid rejasi (reja-jadval)** — eng qimmatlisi: tashkilot nimani, qancha va qaysi oyda olmoqchi
  ekani savdo e'lon qilinishidan oldin ko'rinadi. 190 mingga yaqin yozuv, shuning uchun hammasi
  tortilmaydi: tender filtrlari kalit so'zlari portalning o'z qidiruviga beriladi (`search_param`).
  "Muddat" — reja oyining oxiri; summa — miqdor × narx. Tashkilot miqdorni yozmagan bo'lsa summa
  bo'sh (taxmin qilinmaydi), 100 mlrd so'mdan kattasi xato kiritilgan deb olinmaydi.
- Portal IKPU emas, **ENKT kodini** beradi; u `ikpu_codes`ga yoziladi va filtrda ham shunday
  ishlatiladi (granit `08.11.12.151`, granit bordyur `23.99.19.190-00020`, bruschatka `23.69.19.000-00001`).
- O'tgan oylar rejasi olinmaydi. Yil oxirida tender va tanlash e'lonlari yopiladi, yangi yil rejalari
  yanvardan kiritiladi — dekabrda ro'yxat bo'sh bo'lishi nosozlik emas.
- "Faol savdolar" (`GetLotsInTrade`, elektron do'kon) ulanmagan: buyurtmachi ham, narx ham
  ko'rsatilmaydi va qatnashish uchun o'z taklifimiz katalogda turishi kerak. Buning yo'li —
  kompaniya portalda ro'yxatdan o'tib, granit/bordyur/bruschatkani katalogga joylashi.

#### Chet eldagi serverdan ulash (oraliq server)

2026-12-23 da tekshirildi: Germaniyadagi serverdan so'rov portal tarmog'ining chegarasigacha boradi va
javobsiz qoladi (`ConnectTimeout`), O'zbekistondan esa darhol ochiladi. Asosiy serverni ko'chirish shart
emas: O'zbekistondagi eng kichik server (1 vCPU, 1 GB RAM, **o'z IP manzili bilan**) faqat shu portal
so'rovlarini uzatadi. U yerda ma'lumot, parol yoki kalit turmaydi, TLS portalgacha uzilmaydi.

1. Oraliq serverda (Ubuntu 24.04): `infra/relay/setup.sh` faylini ko'chirib,
   `sudo bash setup.sh <asosiy-server-IP>`. Skript avval portal shu serverdan ochilishini tekshiradi;
   ochilmasa hech narsa o'rnatmaydi.
2. Skript chiqargan `TENDER_PROXY_URL=...` qatori asosiy serverdagi `.env.prod`ga yoziladi.
3. `git pull --ff-only && make prod-deploy && make prod-reapply-template` (oxirgisi mavjud manbaga
   `via_proxy` ni qo'shadi). Keyingi yig'ishda lotlar keladi (Radar → Manbalar).

Asosiy server O'zbekistonda bo'lsa hech narsa kerak emas: `TENDER_PROXY_URL` bo'sh qoladi.
Boshqa portal ham yopilsa: manbaga `via_proxy: true`, skriptga `ALLOW_HOSTS="portal1 portal2"`.

2026-12-25: tender.mc.uz ham yopildi (oxirgi muvaffaqiyatli yig'ish 2026-12-24 06:26, keyin
`ConnectTimeout`; O'zbekistondan `200`). Shablonda unga ham `via_proxy: true`, skriptning
standart `ALLOW_HOSTS` — `cabinet.cooperation.uz apisitender.mc.uz`. Bitta oraliq server ikkalasiga
yetadi. `TENDER_PROXY_URL` bo'sh turganda `via_proxy` manbalar avvalgidek to'g'ridan-to'g'ri boradi.

### e-auksion.uz — nega ulanmagan

- Bu yerda davlat **sotadi** (yer, mulk, yer qa'ri uchastkasi — kon huquqi), granit sotib olmaydi.
- Umumiy ro'yxat 155 mingdan ortiq lot; guruh/hudud filtri faqat sayt JavaScript'i hisoblaydigan
  imzo bilan ishlaydi. Imzo soxtalashtirilmaydi. Avtomatik ulash uchun operator bilan rasmiy
  kelishuv kerak («Elektron onlayn-auksionlarni tashkil etish» AJ).
- Aydalel uchun foydali bo'lim: "Yer qa'ri uchastkasidan foydalanish huquqi" (yangi kon). Eng oson
  yo'l — saytda ro'yxatdan o'tib, shu bo'limga obuna bo'lish:
  `https://e-auksion.uz/lots?group=10&index=1&page=1`.

## Ishga tushirish (server)

```bash
cd /srv/aydalel-platforma && git pull --ff-only && make prod-deploy
make prod-reapply-template          # mavjud kompaniyaga yangi tender sozlamalarini yozadi
```

`reapply-template` yo'q manbalarni qo'shadi, sozlanmaganlarini (`settings` bo'sh) to'ldiradi, qo'lda
sozlanganlarga tegmaydi. Tender filtri ham faqat hech kim tahrirlamagan bo'lsa yangilanadi. Shundan keyin worker o'zi yig'a boshlaydi; mos lotlar (kalit so'zlar: Sozlamalar → Tender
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
harflar o'zbek lotinga — "Yo'l bordyuri"; lotin so'z ichidagi kirill "Е" ham), `via_proxy` (`true` —
so'rovlar `TENDER_PROXY_URL` orqali).

Maydon yo'li: `a.b.0.c`; `products.*.enktCode` — hamma elementdan; `name.uz|name.ru` — birinchi to'lgani.

Bir portalda bir nechta ro'yxat: `lists: [...]` — har biri umumiy sozlama ustiga o'zinikini yozadi:

- `key` — lot ID'siga qo'shiladi (`plan:...`), ro'yxatlar ID'lari aralashmasin; `title_prefix`;
- `search_param` — ro'yxat tender filtrlari kalit so'zlari bilan qidiriladi (`max_terms`, ko'pi 20;
  4 harfdan qisqa so'z qidirilmaydi);
- `line_items` — mahsulotlar: `path`, `name`, `quantity`, `price`, `unit` (`path`, `key`, `equals`,
  `value`), `max_total`, `currency`;
- `deadline_period` — aniq sana o'rniga `year` va `month` maydonlari (muddat — oy oxiri).

## Xatolar va saralash

- Muddati o'tib bo'lgan lot yig'ilmaydi (hamma portal uchun).
- Bitta ro'yxat olinmasa qolganlari olinadi, xato manbada ko'rinadi; portal umuman javob bermasa
  o'sha yig'ishda boshqa so'rov yuborilmaydi. Qatorlar kelib, birortasi ham o'qilmasa —
  `unexpected_format` (portal formati o'zgargan).
- Yig'uvchi xatosi `last_error` da tarmoq xatosi turi bilan (`tenders: unavailable [ConnectTimeout]`).
  Keyingi sahifa olinmasa, oldingi sahifalardagi lotlar saqlanadi. Ketma-ket xatolar seriyasiga
  egaga bitta ogohlantirish (3-xatoda); muvaffaqiyatli yig'ishdan keyin hisob qaytadan boshlanadi.
- Yangi lot haqida xabar yakuniy baho (AI, bo'lmasa qoida) `tender_min_score` (standart 6) dan
  past bo'lmasa keladi. Direktor ekrani: `GET /tenders?status=new&deadline_at__gte=…&score__gte=<min>`.
- G'oliblar arxivida `matched` — lot tender filtrlariga mosmi. Raqobatchilar tahlili va
  "Potentsial mijozlar" faqat moslaridan. Filtr o'zgarsa arxiv qayta solishtiriladi.
