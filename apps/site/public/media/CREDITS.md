# Media manbalari

## story/ — saytning doimiy vizuallari (AI bilan yaratilgan)

Saytning o'z vizual uslubi: fotorealistik AI kadrlar va real-vaqt 3D. Almashtirish rejalashtirilmagan —
kompaniyaning haqiqiy foto/videolari Instagram va Telegram uchun. Bu kadrlar Aydalel'ning aniq koni
yoki obyektini hujjat sifatida ko'rsatmaydi, shuning uchun ularga "bizning obyekt" kabi tasdiq yozilmaydi.

Canva AI (Magic Media) bilan yaratilgan, kompaniya Canva hisobida:

- hero-granite — sayqallangan granit makro
- quarry — granit koni (dron)
- cutting — blokni arra bilan kesish
- courtyard — granit plitka yotqizilgan hovli
- pedestal — arkadagi postamentda granit plita

## story/ — Google Gemini (Nano Banana) bilan yaratilgan

- pedestal-bd — arkada Black Diamond plita
- pedestal-paving — arkada bruschatka va bordyur
- pedestal-flamed, pedestal-b — termo ishlovli va B navli plita
- pedestal-strip, pedestal-curb, pedestal-block — polosa, bordyur, shlakoblok
- finishes — bir granitning uch ishlovi (sayqallangan, termo, matlangan)
- house — granit bloklardan modulli uy ("Lego uylar" bo'limi)
- export — portda granit paddonlari konteynerga yuklanmoqda
- craftsman — usta granit plitka yotqizmoqda (hamkorlar bo'limi)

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

## "Blokdan uygacha" filmi (`film/house/`)

Modulli uy qurilishi: suzuvchi yer bo'lagi ustida poydevor → bloklar uchib kelib devor bo'ladi →
armatura → beton belbog' → tom → suvoq, derazalar, chiroqlar va bog'. 6 ta kalit kadr Gemini'da
(bitta kamera burchagi, sof qora fon; `marketing/reels/keyframes/h*.jpg`), video Kling 4.0 bilan
(2026-11-25): 15 s asosiy klip + poydevordan devorlargacha 5 s kirish klipi, chokisiz ulangan.
Kadrlar sun'iy intellekt bilan yaratilgan; ular kompaniyaning haqiqiy uyi yoki qurilish
jarayonining surati emas.

## Oldingi film (`film/stone/`) — hozir faqat reel kompozitsiyasida

`marketing/reels/compositions/kondan-obyektgacha.html` shu kadrlardan foydalanadi.

Scroll bilan boshqariladigan film — 4 ta AI video klip, Google Flow (Veo 3.1 Lite) da yaratilgan
(2026-11-25). Har klip oldingisining oxirgi kadridan boshlangan, ffmpeg bilan bitta uzluksiz
kadrga ulanib, 10 kadr/s WebP ketma-ketlikka ajratilgan (960 va 1280 px kenglikda):
sayqallangan granit ustida suv → tosh zavodi va olmos arra → granit hovli → oqshomdagi uy.
Kadrlar sun'iy intellekt bilan yaratilgan; ular kompaniyaning haqiqiy zavodi yoki obyekti emas.
