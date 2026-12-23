# Serverni O'zbekistonga ko'chirish: solishtirma va reja

Holat: 2026-12-23. **Qaror: hozircha ko'chirilmaydi.** cooperation.uz kichik oraliq server orqali ulanadi
(`docs/tenderlar.md`). Quyidagi solishtirma va reja kelajak uchun saqlanadi.

## 1. Nega ko'chirish kerak (yoki kerak emas)

**Qonun majburlamaydi.** 27-1-modda 2026-yil 27-martdan yangi tahrirda
([O'RQ-1125](https://lex.uz/ru/docs/8104580)). O'zbekistonda saqlash faqat uch turdagi ma'lumot uchun shart:
biometrik, genetik va aloqa operatorlari abonentlarining ma'lumotlari. Davlat reyestrida ham faqat shunday
bazalar ro'yxatdan o'tkaziladi. Qolgan ma'lumotni Vazirlar Mahkamasi ro'yxatidagi davlatlarda saqlash mumkin,
Germaniya shu ro'yxatda (29.07.2026 dagi 415-son qaror; manba — [Gazeta.uz](https://www.gazeta.uz/ru/2026/08/04/personal-data/),
qarorning o'zi lex.uz'da o'qilmagan). Yakuniy xulosa — huquqshunosdan. Qo'ng'iroq yozuvi va ovoz bo'yicha
biometriya masalasini ham undan so'rash kerak.

**Amaliy sabablar:**

| Sabab | Hozir (Germaniya) | O'zbekistonda |
|---|---|---|
| Serverga ulanish vaqti (shu kompyuterdan) | 147–159 ms | 14–19 ms (provayderlarning o'z saytlari) |
| cooperation.uz tenderlari | ulanmaydi | ochilishi kerak, sinovda tekshiriladi |

Hozirgi serverda boshqa loyiha ham ishlaydi, shuning uchun ko'chirish uning to'lovini to'xtatmaydi: yangi server
qo'shimcha xarajat. Eski serverdagi joy zaxiraning ikkinchi nusxasi uchun ishlatilishi mumkin.

## 2. Qancha quvvat kerak

O'lchandi (2026-12-23): platformaning hamma konteynerlari ~2 GB RAM, baza 25 MB, fayllar 2 MB, CPU deyarli bo'sh.
Yangi versiyani yig'ish (build) uchun zaxira bilan: **4 vCPU, 8 GB RAM, 80 GB SSD**.

## 3. Provayderlar (4 vCPU / 8 GB RAM, oyiga)

Narxlar provayderlarning o'z saytidan, 2026-12-23.

| Provayder | Narx, so'm | Disk | Chet el interneti | Izoh |
|---|---|---|---|---|
| [Eskiz](https://eskiz.uz/vps), VPS 4 | 380 000 | 120 GB NVMe | 30 Mbit/s | TAS-IX 200 Mbit/s |
| [AirNet](https://airnet.uz/vds), Nano | 400 000 | 100 GB SSD | 250 Mbit/s | Tier III, TAS-IX 1 Gbit/s |
| [MyCloud](https://mycloud.uz/vps-servers), Biznes | 540 000 (kuniga 18 000) | 100 GB SSD | 100 Mbit/s | shartnomada 99,5%; kunlik to'lov; QQS to'lovchisi emas |
| [UniCON](https://cloud.unicon.uz/vps), VPS-4 | 549 000 | 160 GB NVMe | 10 Mbit/s | disk uch nusxada; QQS so'rov bo'yicha |
| [ServerPlus](https://serverplus.uz/en/products/cloud-vds-vps-servers), Universal Standard | 550 000 | 150 GB SSD | 100 Mbit/s | bir tugmali snapshot |
| [UzCloud](https://uzcloud.uz/ru/solutions/vps-vds), kalkulyator | 646 000 (QQS bilan) | 80 GB SSD | tarif bo'yicha | 4×85 000 + 8×12 000 + 80×2 000 + IP 50 000; Tier III |
| [SmartCloud](https://smartcloud.uz/cloud-services/vds/), 4-8-160 | 680 000 | 160 GB SSD | 10 Mbit/s | — |

- [AfzalCloud](https://afzal.cloud/) shu quvvatni 105 000 so'mga beradi: boshqalardan 3,5–6 baravar arzon, sababi
  noma'lum. Ish serveri uchun tavsiya etilmaydi.
- Ishonchlilik bo'yicha mustaqil ma'lumot topilmadi: "99,98%", "Tier III" — provayderlarning o'z so'zi.

**Tavsiya: MyCloud.** 99,5% ishlash shartnomada yozilgan, to'lovi kunlik: yoqmasa serverni o'chirib, to'lov
to'xtatiladi. (Pro-Data ham shartnomada SLA borligini yozadi, lekin qimmatroq.) Zaxira variant — AirNet (arzonroq, chet el interneti tezroq).
10 Mbit/s li tariflar tushirildi: Telegram, AI, Meta va yangilanishlar chet el kanalidan o'tadi.

## 4. Ko'chirish rejasi

**A. Sinov (2–3 kun, ~36 000–54 000 so'm).** Egasi: hisob ochadi, to'laydi, SSH kalitni qo'yadi (Ubuntu 24.04).
Serverdan tekshiriladi:

```bash
for u in https://cabinet.cooperation.uz https://etender.uzex.uz https://api.telegram.org https://api.anthropic.com \
  https://graph.facebook.com https://github.com https://registry-1.docker.io/v2/ https://acme-v02.api.letsencrypt.org/directory; do
  curl -s -o /dev/null --max-time 15 -w "%{http_code} %{time_total}s $u\n" "$u"; done
```

`000` chiqsa — ulanmagan. cooperation.uz yoki Telegram ochilmasa, boshqa provayder sinaladi.

**B. Tayyorlash (eski server ishlab turadi).**
1. Domen panelida (Ahost) hamma A-yozuvlarning TTL qiymati 14400 dan 300 ga tushiriladi — kamida 4 soat oldin.
2. Yangi serverda `docs/server-deploy.md` 1- va 3-bo'limlari. `.env.prod` eski serverdan **to'g'ridan-to'g'ri** (`scp`)
   ko'chiriladi: `MASTER_KEY`, `STORAGE_SSE_KEK`, `BACKUP_PASSPHRASE` bir xil bo'lmasa ma'lumot ochilmaydi.
3. `make prod-deploy`, keyin zaxiradan sinov tariqasida tiklash (7.3-bo'lim). Worker va beat **to'xtatib qo'yiladi**:
   ikki server bir vaqtda xabar yubormasin va tender yig'masin.

**C. O'tish (taxminan 15–30 daqiqa to'xtash, kechqurun).**
1. Eskisida `api`, `worker`, `beat`, `web`, `site` to'xtatiladi, oxirgi zaxira olinadi (baza va fayllar).
2. Yangisida tiklanadi, hamma xizmat yoqiladi.
3. A-yozuvlar yangi IP'ga o'zgartiriladi (8 ta, ro'yxat: `docs/server-deploy.md`, 2-bo'lim). Caddy sertifikatni o'zi oladi.
4. Tekshiruv: sayt 5 tilda, panelga kirish, bot va Mini App, bitimlar soni eski baza bilan bir xil, tender yig'ish.

**D. Keyin.** `make server-setup` (zaxira, monitoring), TTL qaytariladi. Eski nusxa 7 kun to'xtatilgan holda turadi,
faqat egasi ruxsati bilan o'chiriladi.

**Orqaga qaytish:** A-yozuvlar eski IP'ga qaytariladi va eski xizmatlar yoqiladi. Yangi serverda yozilgan
ma'lumot bo'lsa, avval u ko'chiriladi.

## 5. Ko'chirilmasa

- Saytdagi maxfiylik matni 5 tilda haqiqatga moslandi (Germaniya). Server ko'chsa, matn yana yangilanadi.
- cooperation.uz uchun O'zbekistonda kichik oraliq server: `infra/relay/setup.sh`, tartibi `docs/tenderlar.md`da.
