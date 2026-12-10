# Media manbalari

## story/ — saytning doimiy vizuallari (AI bilan yaratilgan)

Saytning o'z vizual uslubi: fotorealistik AI kadrlar va real-vaqt 3D. Almashtirish rejalashtirilmagan —
kompaniyaning haqiqiy foto/videolari Instagram va Telegram uchun. Bu kadrlar Aydalel'ning aniq koni
yoki obyektini hujjat sifatida ko'rsatmaydi, shuning uchun ularga "bizning obyekt" kabi tasdiq yozilmaydi.

Canva AI (Magic Media) bilan yaratilgan, kompaniya Canva hisobida:

- pedestal — arkadagi postamentda granit plita

## story/ — Google Gemini (Nano Banana) bilan yaratilgan

- pedestal-bd — arkada Black Diamond plita
- pedestal-paving — arkada bruschatka va bordyur
- pedestal-flamed, pedestal-b — termo ishlovli va B navli plita
- pedestal-strip, pedestal-curb, pedestal-block — polosa, bordyur, shlakoblok
- export — portda granit paddonlari konteynerga yuklanmoqda
- craftsman — usta granit plitka yotqizmoqda (hamkorlar bo'limi)

Olib tashlangan (2026-11-26, saytda ishlatilmagan; git tarixida qoladi): hero-granite, quarry,
cutting, courtyard (Canva AI), finishes, house (Gemini) — o'rnini bosh sahifa va "Blokdan
uygacha" filmlari egalladi.

## real/ — mahsulotning haqiqiy fotosuratlari (kompaniya)

Kompaniyaning o'z namunalari (sun'iy maysa ustida suratga olingan): kompaniya Telegram guruhidan
2026-12-10 da olingan (Telegram siqqan nusxa, uzun tomoni 1280 px), WebP 640 px va asl o'lchamda.
Egasi saytga qo'yishni tasdiqlagan. Kategoriya sahifalaridagi galereya, ulashish rasmi va sitemap
rasm yozuvlarida ishlatiladi (`src/lib/realPhotos.ts`).

- granite-01…16 — granit plitka: Black Diamond (qora yaltiroq), Ko'k saroy (kulrang), termo ishlov;
  kvadrat va to'rtburchak, ba'zilarida o'lchash ruletkasi
- paving-01…03 — chopilgan granit bruschatka (qalinligi yozilgan namunalar)
- curb-01…05 — granit bordyur (fasali bilan)

## tex/ — PBR teksturalar (CC0, Poly Haven, https://polyhaven.com)

CC0: mualliflik talab qilinmaydi, tijoriy foydalanish erkin.

- granite-ks, granite-bd, granite-nor, granite-rough — "Granite Tile 03" dan qirqilgan va
  ranglangan (Ko'k saroy / Black Diamond tusi)
- paving, paving-nor, paving-rough — "Floor Pattern 02" (bruschatka)

## tex/\*-sm — galereya va kichik bezaklar uchun kichraytirilgan nusxalar

`granite-ks-sm`, `granite-bd-sm` (360 px), `paving-sm` (512 px) — yuqoridagi teksturalardan
`sharp` bilan olingan (WebP).

## Bosh sahifa filmi (`film/float/`)

"Bitta tosh hikoyasi" — sof fonda bitta granit obyekt o'zgaradigan 15 soniyalik AI video:
kon bloki → kesilgan plitalar → sayqallangan plita va suv → plitkalar naqsh bo'lib teriladi →
hovli va uy. 5 ta kalit kadr Gemini'da (sof qora fonda), video Kling 4.0 (1080p, kalit kadrlar
orqali) bilan yaratilgan (2026-11-25), kompaniyaning Kling hisobida. Kalit kadrlar —
`marketing/reels/keyframes/`. `marketing/reels/film-frames.ps1` bilan fon sahifa rangiga
(#121417) keltirilib, WebP ketma-ketlikka ajratilgan (960 va 1280 px). Plitalar kameraga uchib
chiqadigan 3,6–5,4 s oralig'i Kling 4.0 "ko'prik" klipi (5 s, aynan o'sha ikki kadr orasida) bilan
almashtirilgan — plitalar kadr ichida sekin bitta plitaga yig'iladi.
Kadrlar sun'iy intellekt bilan yaratilgan; ular kompaniyaning haqiqiy mahsuloti, zavodi yoki
obyekti emas.

## Ulashish rasmi (`og-default.jpg`)

Ijtimoiy tarmoqlarda havola ulashilganda chiqadigan standart rasm (Open Graph / Twitter,
1200×630, JPEG). Bosh sahifa filmining yakuniy kadridan (`film/float/1280/291.webp` — granit hovli
va uy) kichraytirib, markazidan qirqib olingan; matnsiz, barcha tillar uchun bitta fayl.
Mahsulot sahifalari o'z suratini ishlatadi (surat bo'lmasa — shu rasm). Film yangilansa, rasm ham
shu kadrdan qayta olinadi.

## "Poydevordan uygacha" filmi (`film/house/`)

Monolit (quyma beton) modulli uy qurilishi suzuvchi yer bo'lagi ustida, texnika va ustalar bilan:
beton mikser poydevor quyadi → kran armatura karkaslarini tushiradi → beton nasosi qolipga beton
haydaydi → kran qolip panellarini olib ketadi, beton tom → kechki chiroqlar, oila uyga kiradi.
Kalit kadrlar Gemini'da (bitta kamera burchagi, sof qora fon; 2026-12-08,
`marketing/reels/keyframes/`): `m2-mixer.jpg`, `m3-crane.jpg`, `m4-pump.jpg`, `m5-strip.jpg`,
`m6-family.jpg` hamda asos kadrlar `h1-foundation.jpg`, `c2-rebar.jpg`, `c3-pour.jpg`,
`c5-shell.jpg`, `h6-house.jpg`. Harakatli qismlar Kling 2.5 (1080p, boshi/oxiri kadrli 5 s
kliplar, kompaniyaning Kling hisobida, 2026-12-08): poydevor → armatura va beton quyish → monolit
qobiq; qolgan o'tishlar kalit kadrlar orasida silliq almashinuv, butun film davomida kamera sekin
yaqinlashadi
(`marketing/reels/house-monolit.ps1`). Kadrlar sun'iy intellekt bilan yaratilgan; ular
kompaniyaning haqiqiy uyi, texnikasi yoki qurilish jarayonining surati emas.

## Oldingi film (`film/stone/1280/`) — sayt ishlatmaydi, faqat reel kompozitsiyasida

`marketing/reels/compositions/kondan-obyektgacha.html` shu papkadagi 1280 px kadrlardan
foydalanadi, shuning uchun u qoldirilgan (≈15 MB). Saytning o'zi bu kadrlarga murojaat qilmaydi —
reel kompozitsiyasi boshqa manbaga ko'chirilsa, papkani `public/` dan olib tashlash mumkin.
960 px nusxasi, `hero.mp4` va `hero.webp` hech qayerda ishlatilmagani uchun olib tashlangan
(2026-11-26; git tarixida qoladi).

Scroll bilan boshqariladigan film — 4 ta AI video klip, Google Flow (Veo 3.1 Lite) da yaratilgan
(2026-11-25). Har klip oldingisining oxirgi kadridan boshlangan, ffmpeg bilan bitta uzluksiz
kadrga ulanib, 10 kadr/s WebP ketma-ketlikka ajratilgan (1280 px kenglikda):
sayqallangan granit ustida suv → tosh zavodi va olmos arra → granit hovli → oqshomdagi uy.
Kadrlar sun'iy intellekt bilan yaratilgan; ular kompaniyaning haqiqiy zavodi yoki obyekti emas.

## "Uy quriladi" filmi (`film/scene-house/`) — sinov sahifasi `/{til}/rooms/house`

Bo'sh uchastka va beton poydevor → shlakoblok devorlar qator-qator ko'tariladi → suvoq va tom,
qora granit sokol, granit zinapoya va ayvon plitkasi, chopilgan granit bruschatka hovli, granit
bordyurlar va qizil vibropress yo'lka. 3 ta kalit kadr Gemini'da (bitta kamera burchagi, 16:9;
`marketing/reels/keyframes/stone-*.jpg`), video Google Flow (Veo 3.1 Lite, 2 × 8 s, 720p,
birinchi va oxirgi kadr orqali) bilan (2026-12-06), ffmpeg bilan chokisiz ulanib, xira o'tish
va "arvoh" kadrlari kesilgan, `film-frames.ps1 -NoGrade -Quality 58 -NoSharpen` bilan 8 kadr/s
WebP ketma-ketlikka ajratilgan (960 va 1280 px, 121 kadr; telefon uchun markaziy 600×720 bo'lak —
`film/scene-house-tall/`). Kadrlar sun'iy intellekt bilan yaratilgan; ular kompaniyaning haqiqiy
uyi, mahsuloti yoki obyekti emas. Nuqtalardagi nom va narxlar — jonli katalogdan.
