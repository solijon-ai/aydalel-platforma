# "Mening hovlim" — mijozlar botida uy loyihasi (taklif)

Holat: **1-bosqich (MVP) qurilgan** (2026-12-24): saytda `/<til>/hovli`, botda «🏡 Mening hovlim»
tugmasi (Mini App), `/project` buyrug'i va `/start` salomi; saytdan botga havola (taklif 1).
Ishlashi uchun mijozlar boti (@aydalelgroupbot) tokeni panelda ulanishi kerak (11–12-bo'limlar).

Texnik qismlar: `services/yard.py` (hisob, bitim, vazifa, PDF), `routers/yard.py`
(`/public/{slug}/yard`, `/estimate`, `/submit`), zonalar va qoidalar — shablondagi `yard_planner`
(`stone_tools` moduli). Narx faqat ommaviy narx ro'yxatidan, isrof % sukut bo'yicha 0.

## 1. G'oya bir gapda

Mijoz botda o'z uyi uchun **qayerga** (hovli, zinapoya, fasad...), **qancha** (m², metr) va
**qanday dizaynda** (tosh, rang, naqsh) tosh kerakligini 2–3 daqiqada tanlaydi. Bot darhol
mahsulotlar ro'yxati, miqdor, taxminiy narx, og'irlik va mashinani chiqaradi. Loyiha CRM'da
bitim bo'lib menejerga tushadi.

Mijoz uchun foydasi — "nima kerakligini bilmayman" muammosi yo'qoladi. Aydalel uchun foydasi —
so'rov tayyor smeta bilan keladi: menejer "necha metr, qaysi tosh" deb so'rab vaqt yo'qotmaydi.

## 2. Asosiy yechim: chat emas, bot ichidagi Mini App

Dizayn tanlashni chat yozishmasida qilish noqulay. Shuning uchun:

- **Bot** — kirish eshigi: salom, "Loyihamni boshlash" tugmasi, savollar, eslatmalar, hujjatlar
  (hozirgi kabinet: buyurtmalar, hujjatlar, qarz, takroriy buyurtma, menejer).
- **"Mening hovlim" Mini App** — bot ichida ochiladigan oyna: rasmli kartalar, o'lcham kiritish,
  3D ko'rinish, natija. Xodimlar Mini App'i qanday ochilsa, xuddi shunday (`web_app` tugmasi).
- Saytdagi tayyor qismlar qayta ishlatiladi: kalkulyator (narx, og'irlik, mashina),
  3D plita ko'rgich (`TileViewer`), lead formasi. Mebel konstruktori ham shu andazada qurilgan.

## 3. Mijoz yo'li (5 qadam, har birida ≤ 3 bosish)

1. **Qayer?** Zonalarni rasmli kartalardan belgilaydi (bir nechtasini birdan):
   hovli yo'lagi · mashina turadigan joy · ayvon/terrasa · zinapoya · fasad/sokol ·
   gulzor va yo'lak chegarasi (bordyur) · uy ichi pol.
2. **Qancha?** Har bir zona uchun: m², yoki bo'yi × eni, zinapoya uchun pog'ona soni va eni,
   bordyur uchun metr. Bilmasa — **"Bepul o'lchab berish"** tugmasi: menejerga dala tashrifi
   vazifasi (7.10, 7.17 "bepul xizmat").
3. **Qanday dizayn?**
   - uslub: zamonaviy · klassik · sharqona (Aydalel'ning haqiqiy obyekt rasmlari bilan);
   - tosh va rang: Ko'k saroy A/B, Black Diamond yoki ikkalasi (ramka + o'rta);
   - naqsh: bruschatka uchun to'g'ri qator, archa, yelpig'ich; plitka uchun shaxmat, ramkali;
   - ishlov: sayqallangan yoki termo.
4. **Ko'rinish.** Tanlangan tosh va naqsh 3D ko'rgichda ko'rinadi. Har bir zona uchun
   "Aydalel shunday qilgan" — 2–3 ta haqiqiy obyekt rasmi.
5. **Natija.** Har bir zona bo'yicha mahsulot, miqdor (zaxira foizi bilan), bordyur metri,
   taxminiy narx (faqat narx bazasidagi narx bilan), og'irlik, mashina va paddonlar soni.
   Tugmalar: **Smetani PDF olish** · **Menejer bilan gaplashish** · **O'lchovchi chaqirish**.

## 4. Tizimni "aqlli" qiladigan qismlar

- **Maslahat qoidalari** (ma'lumot, kod emas; tenant sozlaydi). Masalan: mashina yuradigan joyga
  qalinroq tosh, zinapoyaga sirpanmaydigan ishlov, bordyursiz yo'lakka ogohlantirish. Har bir
  qoidani **Aydalel texnologi tasdiqlaydi** — biz o'zimizdan raqam yozmaymiz.
- **Narx faqat bazadan.** Narxi kiritilmagan mahsulotda "narxni menejer aytadi" yoziladi, AI ham
  narx o'ylab topmaydi (7.3 qoidasi).
- **Erkin matn ham ishlaydi.** Mijoz "hovlim 12×8, mashina turadi, zamonaviy bo'lsin" deb yozsa,
  AI loyiha qoralamasini to'ldiradi (zonalar, o'lchamlar), mijoz tasdiqlaydi. Rasmdan o'lcham
  chiqarilmaydi, chunki bu ishonchsiz. Rasm faqat menejerga va uslub tanlashga yordam beradi.
- **Hovli rasmi.** Mijoz hovlisini suratga olib yuboradi. Rasm loyiha kartasida menejer va
  o'lchovchi uchun turadi (S3, `tenants/{id}/...`, faqat vaqtli havola).

## 5. CRM bilan bog'lanish (asosiy tamoyil 2)

- Loyiha → **mijoz kartasi + bitim**: manba (bot start parametri, post, QR, usta kodi) yoziladi,
  bitim pozitsiyalari loyihadan to'ladi.
- Menejerga **5 daqiqalik vazifa** (javob tezligi). Menejer Mini App'ida loyiha kartasini ko'radi:
  zonalar, o'lchamlar, dizayn, rasm.
- Smeta — mavjud narx taklifi (`quotes`) va PDF orqali. Chegirma kerak bo'lsa — tasdiqlash oqimi.
- **Retention (7.16):** loyiha saqlanadi. Hovli bitgach bot keyingi zonani taklif qiladi
  (zinapoya → fasad → obodonlashtirish). Mijoz loyihasiga istalgan vaqtda qaytadi.
- **Hamkorlar (7.12):** mijoz loyihani o'z ustasi yoki dizayneri bilan ulashadi. Usta kodi
  kiritilsa, sotuv ustaga bog'lanadi va ball yoziladi. Dizayner mijoz uchun loyihani o'zi ochadi.
- **Tayyor obyekt:** yetkazilgandan keyin bot "Tayyor hovli rasmini yuboring" deb so'raydi.
  Mijoz **roziligi bilan** rasm portfolio va reelsga ishlatiladi. Reklama tahlilida mijoz
  hikoyasi videosi 1 mln ko'rilgan edi (`marketing/reels/ishlab-chiqaruvchilar-tahlili.md`).

## 6. Ko'rsatkichlar (analitikaga qo'shiladi)

- loyiha boshladi → yakunladi → smeta oldi → menejer bilan gaplashdi → shartnoma;
- qaysi zona va uslub eng ko'p tanlanadi, qaysi qadamda mijoz chiqib ketadi;
- loyihadan kelgan bitimlar summasi va foydasi (manba bo'yicha, ROAS'ga qo'shiladi).

## 7. Universal (boshqa kompaniyalar uchun)

Zonalar, uslublar, naqshlar, maslahat qoidalari va mahsulot moslamalari — **shablon ma'lumoti**
(`templates/dealer_wholesale`), kodda Aydalel qiymati yo'q. Xuddi shu "loyiha konstruktori"
andazasi boshqa sohaga ham mos keladi (mebel moduli allaqachon shunga yaqin).

## 8. Bosqichlar

| Bosqich | Nima kiradi |
|---|---|
| 1 (MVP) | Mini App: zonalar → o'lcham → tosh va qalinlik → natija (miqdor, narx, og'irlik, mashina) → bitim + menejer vazifasi + PDF smeta. "Bepul o'lchab berish" |
| 2 | Uslub va naqsh tanlash, haqiqiy obyekt rasmlari, 3D ko'rinish, loyihani saqlash va ustaga ulashish, maslahat qoidalari |
| 3 | AI erkin matndan loyiha, keyingi zonani taklif qilish, tayyor obyekt rasmi (rozilik bilan), analitika ekrani |

## 9. Terilish naqshlari va taxminiy ko'rinish

- Naqshlar: to'g'ri qator, yelpig'ich (bruschatka 10×10), archa, shaxmat (ikki tosh), ramkali
  (chetida boshqa tosh + bordyur), tasodifiy o'lcham. Ro'yxat shablonda, tenant to'ldiradi.
- 1-qadam — **tepadan ko'rinish (2D)**: haqiqiy tosh teksturasi bilan kanvasda chiziladi; kuchsiz
  telefonda ham tez ishlaydi (3D shart emas). Naqsh miqdorga ta'sir qiladi (archa va yelpig'ichda
  kesish ko'p) — zaxira foizi texnolog qoidasidan.
- 2-qadam — **perspektiva**: tayyor hovli suratiga (Aydalel obyektlari) naqsh qo'yiladi.
- 3-qadam — **mijozning o'z hovlisi**: mijoz rasmda maydonning 4 burchagini belgilaydi, naqsh shu
  yuzaga perspektiva bilan qo'yiladi (brauzerda, server shart emas). AI bilan "haqiqiydek" rasm —
  faqat sifat sinovidan keyin, natija "taxminiy" deb belgilanadi.
- Bitta komponent ikki joyda: saytda va bot Mini App'ida (kod bitta).

## 10. Sayt → bot va sayt tezligi (o'lchov: 2026-12-24)

**Tezlik — o'lchangan holat.** Bosh sahifa ochilgach hech narsa bosilmasa ham 30 soniyada film
uchun 218 ta kadr (6,3 MB) yuklandi; film yuklanishi sahifa ochilgandan 0,5 s keyin boshlanadi.
Diskda filmlar: `float` 9 MB, `house` 18 MB, `scene-house` 9,4 MB (1280 px). Tarmoq turi "4g"
ko'rsatilgani uchun sekin aloqada ham to'liq zichlik tanlanadi (o'lchovda 0,45 Mbit/s).
Yechim: kadrlar faqat foydalanuvchi scroll qila boshlaganda; ungacha poster. Telefon va sekin
aloqada — har 4-kadr yoki qisqa MP4. Haqiqiy tezlikni o'lchab zichlikni tanlash (`densityStep`)
birinchi eskizdan oldin ham ishlashi kerak.

**Nega xaridorga aylanmayapti — ko'rilgan holat:**
- mahsulotlarda narx yo'q ("Katalog tez orada to'ldiriladi"), kalkulyatorda narx "—";
- birinchi ekranda haqiqiy obyekt rasmi yoki videosi yo'q (3D kub), messenjer tugmasi yo'q;
- Telegram havolasi kanalga (1 obunachi), botga emas; WhatsApp havolasi yo'q;
- katalog formasi 4 maydon + belgi;
- tashrifchi hisobi yo'q: Google Analytics, Yandex Metrika, Meta Pixel o'rnatilmagan.
  Bazada atigi 5 ta tegish va saytdan 2 ta so'rov (dekabr) — qayerda tashlab ketilayotgani ko'rinmaydi.

**Takliflar:**
1. ✅ **Qurilgan.** Sarlavhada «Telegram bot» tugmasi va `/hovli` sahifasida «Telegram botda
   ochish». Havola: `t.me/<bot>?start=site-<sahifa>-<visitor_id>` (kuzatuv rad etilgan bo'lsa
   visitor_idsiz). Botda manba = `site`, UTM `site / telegram_bot / <sahifa>`, saytdagi oldingi
   anonim tashriflar mijozga bog'lanadi. Bot nomi ulashda `getMe`dan saqlanadi
   (`channels.settings.bot_username`) — tugma faqat bot ulangan bo'lsa chiqadi.
2. Telefonda pastda doimiy panel: Telegram · WhatsApp · Qo'ng'iroq.
3. Kalkulyator natijasi → "Natijani Telegram'ga olish": hisob botda loyiha bo'lib ochiladi.
4. Formada faqat telefon (yoki bir bosishda Telegram).
5. Birinchi ekran: haqiqiy hovli videosi/rasmi + aniq taklif + "...dan" narx (aniq narxlar
   kelgach). Ishonch raqamlari faqat mijoz tasdig'i bilan.
6. "Aydalel qilgan hovlilar" — oldin/keyin rasmlari, mijoz videolari (rozilik bilan).
7. Analitika: Yandex Metrika + GA4 + Meta Pixel (hisoblarni egasi ochadi, ID'larni beradi).
8. Namuna, paddon va stenddagi QR kodlar → bot (manba bilan).

## 11. Ikki bot — har birining vazifasi

| Bot | Kim uchun | Qayerda ulanadi |
|---|---|---|
| Xodimlar boti (Aydalel'da @aydalelbot) | Faqat xodimlar: vazifalar, Mini App, kunlik hisobot. Hamma kompaniyalar uchun bitta | Platforma sozlamalari → Xodimlar boti (`make prod-bot-setup`) |
| Mijozlar boti (Aydalel'da @aydalelgroupbot) | Mijozlar: savol, buyurtma holati, hujjat, «Mening hovlim». Har kompaniyaning o'zi | Panel → Xabarlar → Kanallar → Telegram → token → Ulash |

Bittaga birlashtirilmaydi: Telegram'da bitta botda bitta webhook bo'ladi, xodimlar boti umumiy,
mijozlar boti kompaniyaniki; mijoz xodim funksiyalariga yetib bormasligi kerak (ADR 0002).
Chalkashmasligi uchun profil tavsifi avtomatik qo'yiladi: xodimlar botida «xodimlar uchun,
mijozlar uchun emas», mijozlar botida kompaniya nomi va buyruqlar ro'yxati. Xodimlar botiga
adashib kirgan mijozga mijozlar botiga yozish aytiladi.

## 12. Aydalel tomonidan kerak bo'ladigan narsalar

1. BotFather'da mijozlar boti (nomi, rasmi). Tokenni paneldagi sozlamaga egasi o'zi kiritadi.
2. Mahsulotlarning aniq narxlari: narxsiz natija "menejer aytadi" bo'lib qoladi.
3. Har bir zona va uslub uchun 10–20 ta haqiqiy obyekt rasmi.
4. Texnolog tasdiqlagan qoidalar: qaysi joyga qaysi qalinlik va ishlov, zaxira foizi.
5. Loyihalar qaysi menejerlarga taqsimlanishi.
