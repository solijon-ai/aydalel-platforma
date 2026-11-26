# Reels — motion videolar (kod → MP4)

Instagram va Telegram uchun qisqa motion videolar. Animatsiya oddiy HTML + GSAP sahifasi sifatida
yoziladi (`compositions/*.html`), keyin shu kompyuterdagi Chrome uni kadrma-kadr suratga oladi va
ffmpeg MP4'ga yig'adi. Video model ham, kredit ham kerak emas — bepul va takrorlanadigan.

Tosh suratlari saytdan olinadi (`apps/site/public/media/...`), faqat reel ishlatadigan film kadrlari — `assets/film/` da, shuning uchun video
sayt bilan bir xil uslubda (ranglar, shriftlar, film).

## Ishga tushirish

```powershell
cd marketing/reels
pnpm install
$env:FFMPEG_PATH = "C:\...\ffmpeg.exe"   # PATH'da bo'lsa shart emas
node render.mjs kondan-obyektgacha       # → out/kondan-obyektgacha.mp4 (1080×1920, 30 kadr/s)
```

Chrome avtomatik topiladi (yoki `CHROME_PATH`). `FPS` — kadr tezligi (standart 30).

## Yangi video qo'shish

1. `compositions/<nom>.html` yarating (1080×1920 sahifa).
2. GSAP vaqt chizig'ini `paused: true` bilan quring.
3. Sahifa tayyor bo'lgach `window.__duration` (soniya), `window.__seek(t)` (shu vaqtga o'tkazish) va
   `window.__ready = true` ni belgilang.
4. `node render.mjs <nom>`.

## Videolar

| Nom | Davomiyligi | Mazmuni |
|---|---|---|
| `kondan-obyektgacha` | 15 s | "Tosh — abadiy" → kesish, yotqizish, obyekt (film) → tosh navlari kolleksiyasi → "Zavod narxida" + profildagi havolaga chaqiriq |

Ovoz yo'q — musiqa Instagram/Telegram'ning o'zida qo'shiladi. Matndagi da'volar faqat saytdagi
tasdiqlangan matnlardan olingan (raqam va narx qo'shilmagan).

Kadrlar sun'iy intellekt bilan yaratilgan (qarang: `apps/site/public/media/CREDITS.md`).
