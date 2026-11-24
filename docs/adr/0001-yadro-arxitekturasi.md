# ADR 0001 — Yadro arxitekturasi

Sana: 2026-11-24. Holat: qabul qilingan.

Yadroni qurishda qabul qilingan qarorlar va sabablari. Qoidalarning o'zi — `CLAUDE.md`da.

## 1. Modulli monolit, umumiy yadro paketi

`packages/core` (`platform_core`) barcha modellar, xavfsizlik va servislarni saqlaydi.
`apps/api`, `apps/workers` va keyin `apps/bots` — yupqa qobiqlar.

Sabab: API, botlar va fon vazifalari bir xil biznes mantiqni ishlatadi. Mantiq qobiqlarda
bo'lsa, u uch joyda takrorlanadi va ruxsat tekshiruvi bir joyda unutiladi. Mikroservislar
6–8 kishilik jamoa uchun ortiqcha yuk.

## 2. Tenant izolyatsiyasi bazada, ilova roli cheklangan

- Har bir biznes jadvalida `tenant_id` va `FORCE ROW LEVEL SECURITY`.
- Policy `app_tenant_id()` funksiyasiga tayanadi: kontekst yo'q bo'lsa NULL, qator ko'rinmaydi.
- Kontekst tranzaksiya ichida `set_config(..., true)` bilan o'rnatiladi, ulanishlar hovuzida
  keyingi so'rovga o'tmaydi.
- Uchta rol: `app_owner` (migratsiya), `app_user` (API), `app_worker` (fon vazifalari).
  Hech biri superuser emas, `BYPASSRLS` yo'q. `FORCE` tufayli jadval egasi ham RLS ostida.

Tenantdan tashqari zarur bo'lgan uchta holat `BYPASSRLS`siz hal qilingan:

| Holat | Yechim |
|---|---|
| Kirishda shaxsni topish (tenant hali noma'lum) | `app.login_lookup` aniq kalit (`email:...`, `tg:...`, `rt:<xesh>`); policy faqat shu kalitga teng qatorni ochadi |
| Foydalanuvchining kompaniyalari ro'yxati | `app.account_id` bo'yicha o'z a'zoliklari va o'sha tenantlar |
| Worker barcha tenantlarni aylanishi | faqat `app_worker` roliga `tenants` jadvalini o'qish policy'si; ma'lumot uchun har tenant konteksti alohida o'rnatiladi |

Chegarasi: RLS ilova xatosidan (unutilgan `WHERE`) himoya qiladi. Ilova roli nomidan ixtiyoriy
SQL bajara olgan hujumchi kontekstni o'zi o'rnata oladi — bunga qarshi himoya parametrli
so'rovlar va kirishni tekshirish (CLAUDE.md 4.5).

## 3. Shaxs umumiy, a'zolik tenantda

`accounts` (Telegram ID, email, telefon) tenantdan tashqarida; `memberships` shaxsni kompaniyaga
bog'laydi. Sessiya bitta tenantga tegishli.

Sabab: bitta usta ikki kompaniyaning hamkori, bitta marketolog ikki kompaniyaning xodimi bo'la
oladi. `users` tenant ichida bo'lsa, bitta Telegram akkaunt faqat bitta kompaniyada ishlaydi.

## 4. Ruxsatlar: kodda katalog, bazada rollar, doira bilan

- Ruxsatlar ro'yxati modul manifestlarida (`modules.py`): noto'g'ri yozilgan ruxsat ilova ishga
  tushishida xato beradi.
- Rollar va ularning ruxsatlari bazada, shablondan yaratiladi, tenant o'zgartira oladi.
- Har bir ruxsatda doira: `own` / `team` / `all`.
- Foydalanuvchi har so'rovda bazadan qayta o'qiladi: xodim o'chirilsa yoki roli o'zgarsa,
  amaldagi token ham darhol yangi holatga o'tadi.
- Hech kim o'zida yo'q ruxsatni bera olmaydi va o'zidan kengroq ruxsatli xodimni o'zgartira
  olmaydi.

## 5. Kirish

- Access token: JWT, 15 daqiqa. Refresh token: tasodifiy, bazada faqat SHA-256 xeshi,
  httpOnly + SameSite=Strict cookie, har yangilashda almashtiriladi.
- Eski refresh token qayta kelsa sessiya yopiladi. 10 soniyalik oraliq — ikki oynaning bir
  vaqtda yangilashi o'g'irlik deb hisoblanmasligi uchun.
- 2FA har bir yangi sessiyada so'raladi. `mfa_passed` faqat kod tekshirilganda `true`:
  xodimga keyinroq 2FA talab qiladigan rol berilsa, ochiq sessiyasi ham cheklanadi.
- TOTP siri envelope encryption bilan (har qiymatga alohida kalit, u master kalit bilan o'ralgan).
- Parol terishga qarshi: 15 daqiqada 5 xato → qulf; IP bo'yicha limit Redis'da.

## 6. Hodisalar: transactional outbox

O'zgarish va hodisa bitta tranzaksiyada yoziladi, worker obunachilarga yetkazadi (kamida bir
marta; obunachi idempotent bo'lishi kerak).

Sabab: audit, KPI, xabarnoma, avtomatlashtirish qoidalari va analitika bir xil hodisalarga
tayanadi. Modullar bir-birini to'g'ridan-to'g'ri chaqirsa, har yangi modul eskilarini
o'zgartirishga majbur qiladi. Brokerga to'g'ridan-to'g'ri yozish esa tranzaksiya bekor bo'lganda
"sodir bo'lmagan" hodisani yuboradi.

## 7. Celery, async servislar bilan

Vazifa ichida servis `asyncio.run` bilan, `NullPool` ulanish bilan chaqiriladi.

Sabab: Celery va Beat yetuk, monitoringi tayyor. Servislarni sinxron nusxada ikkinchi marta
yozishdan ko'ra har vazifaga yangi ulanish ochish arzon.

## 8. Shablon — ma'lumot

`templates/<kalit>/template.yaml`: rollar, modullar, tillar, valyuta. Yuklashda tekshiriladi.
CI'da ikkinchi, butunlay boshqa sohadagi shablon (`services`) doim sinovdan o'tadi.

## 9. Testlar haqiqiy PostgreSQL'da

RLS, policy va triggerlarni soxta baza bilan tekshirib bo'lmaydi. Qo'riqchi testlar baza
katalogini va OpenAPI'ni o'qiydi, shuning uchun yangi jadval va endpoint avtomatik qamraladi.

## Hali qilinmagan (ongli ravishda)

- WAL arxivi (point-in-time recovery): hozir faqat kunlik to'liq shifrlangan nusxa.
- Egaga Telegram ogohlantirishi: hodisa chiqadi, yetkazish `staff_bot` bilan birga (3-qadam).
- `audit_log` ni oy bo'yicha bo'laklash (partitioning): hajm oshganda.
- Platforma administratori paneli va break-glass kirish: tenant ochish hozircha CLI orqali.
- Maxfiy maydonlarni (`cost_price`, `margin`) serializer darajasida kesish: bitimlar bilan (2-qadam).
- TOTP kodini qayta ishlatishdan himoya (bir kod 30 soniya ichida ikki marta o'tadi).
- Fayl ombori (MinIO), ClamAV, Sentry, Prometheus: tegishli imkoniyat bilan birga.
