# Mahsulot kliplari (galereya arkalari uchun)

Har bir postament surati (`apps/site/public/media/story/pedestal-*.webp`) Google Flow'da
(Veo 3.1 Lite, bepul: kuniga 50 bonus = 5 video, har kuni ~12:46 da yangilanadi) jonli klipga
aylantiriladi. Saytdagi kod tayyor: klip qo'shilishi bilan arka o'zi jonlanadi.

## Asosiy qoida — choksiz halqa

Flow agentiga **bitta surat ikki marta** beriladi: ham birinchi, ham oxirgi kadr. Video suratdan
boshlanib, yana suratga qaytadi → arkada surat va video orasida ham, takrorlanishda ham chok yo'q.

## Tartib

1. Flow loyihasi → "Добавить ингредиенты" → **Загрузить** → postament suratini yuklash.
2. Shu suratni ingredient sifatida qo'shish va quyidagi promptni yuborish (16:9 yoki 9:16 —
   klip baribir markazdan 3:4 kesiladi; tik 9:16 yaxshiroq).
3. 720p yuklab olish → `./pedestal-clip.ps1 -Source <fayl> -Key <kalit>`.
4. `apps/site/src/lib/media.ts` → `PEDESTAL_CLIPS` ga skript chiqargan qatorni qo'shish.

## Umumiy prompt (har klipga)

> Use the attached image as BOTH the first frame and the last frame of an 8-second vertical 9:16
> video (Veo 3.1 Lite). The stone sample on the travertine pedestal inside the arch slowly lifts a
> few centimetres, rotates gently about 20 degrees and back, catching a soft moving highlight, then
> settles exactly into the original position so the video loops seamlessly. Locked-off camera, the
> arch, pedestal, background and lighting stay perfectly still. Photorealistic, calm premium
> product shot, no text, no people, no cuts.

## Kalitlar va qo'shimcha

| Kalit | Surat | Promptga qo'shimcha | Navbat |
|---|---|---|---|
| `ks` | pedestal-1200 | polished blue-grey granite: a slow glossy light streak glides across the mirror surface | 1-kun |
| `bd` | pedestal-bd-896 | polished black granite: deep mirror reflections, a thin warm light streak | 1-kun |
| `grade` | pedestal-b-896 | lighter grey granite with natural veining, soft matte sheen | 1-kun |
| `ksFlamed` | pedestal-flamed-896 | flamed textured surface: light grazes across, revealing the crystalline relief | 1-kun |
| `paving` | pedestal-paving-896 | the paving stones stay still; only the soft light slowly moves across them | 1-kun |
| `strip` | pedestal-strip-896 | the granite strip turns slightly to show its sawn edge | 2-kun |
| `curb` | pedestal-curb-896 | the curb stone turns slightly to show its profile | 2-kun |
| `block` | pedestal-block-896 | the block turns slightly, light reveals the split face texture | 2-kun |

Natijani yuklashdan oldin tekshiring: plita shakli o'zgarmasin (AI ba'zan qirralarni "eritadi"),
oxirgi kadr birinchisiga mos kelsin. Yoqmasa — o'sha kalit uchun qayta yarating.
