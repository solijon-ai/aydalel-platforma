/**
 * Ekran tavsiyalari matnlari (`/advice/*`): har bir kod uchun nima bo'lyapti → nega → nima qilish.
 * Umumiy lug'atdan alohida — tavsiya qoidalari bilan birga o'zgaradi. Barcha tillarda kalitlar bir
 * xil bo'lishi shart (`adviceMessages.test.ts` tekshiradi).
 */
import type { UiLang } from "@/lib/money";

type Parts = { what: string; why: string; action: string };
type Dict = Record<string, Parts>;

export const ADVICE_UI: Record<
  UiLang,
  Record<"title" | "why" | "action" | "empty" | "go", string>
> = {
  uz: {
    title: "Nima bo'lyapti → Nega → Nima qilish",
    why: "Nega",
    action: "Nima qilish",
    empty: "Hozircha muammo yo'q — ko'rsatkichlar me'yorda.",
    go: "O'tish",
  },
  ru: {
    title: "Что происходит → Почему → Что делать",
    why: "Почему",
    action: "Что делать",
    empty: "Проблем не найдено — показатели в норме.",
    go: "Перейти",
  },
  en: {
    title: "What's happening → Why → What to do",
    why: "Why",
    action: "What to do",
    empty: "No issues found — metrics look healthy.",
    go: "Open",
  },
  zh: {
    title: "现状 → 原因 → 建议",
    why: "原因",
    action: "建议",
    empty: "暂无问题 — 各项指标正常。",
    go: "前往",
  },
};

const uz: Dict = {
  // --- KPI ---
  kpi_no_plan: {
    what: "Oy uchun reja kiritilmagan ({members} xodim)",
    why: "Rejasiz bajarilish va oy oxiri prognozini baholab bo'lmaydi.",
    action: "Har bir menejerga so'rovlar, shartnomalar va summa bo'yicha oylik reja kiriting.",
  },
  kpi_behind_sales: {
    what: "{name}: {metric} rejadan orqada — prognoz {forecast} / reja {plan} ({progress})",
    why: "Joriy sur'atda oy oxirigacha reja bajarilmaydi; so'rovlar ham yetarli emas.",
    action:
      "Ochiq bitimlarni ko'rib chiqing: narx taklifi berilmaganlariga bugun taklif yuboring, rahbar 1:1 suhbat o'tkazsin.",
  },
  kpi_low_conversion: {
    what: "{name}: so'rovlar yetarli, lekin {metric} orqada — prognoz {forecast} / reja {plan} ({progress})",
    why: "Muammo so'rov oqimida emas, yopishda: so'rovlar shartnomaga aylanmayapti.",
    action:
      "Uning suhbatlarini CLOSER bo'yicha tekshiring, \"o'ylab ko'raman\" bitimlariga aniq sana bilan keyingi qadam qo'ying.",
  },
  kpi_behind_leads: {
    what: "{name}: so'rovlar rejadan kam — prognoz {forecast} / reja {plan} ({progress})",
    why: "Yangi so'rovlar kam bo'lsa, keyingi oyda sotuv ham tushadi.",
    action:
      "Unga ko'proq so'rov taqsimlang, dala tashriflari va takroriy mijozlarga qo'ng'iroqlarni rejalashtiring.",
  },
  kpi_behind_activity: {
    what: "{name}: {metric} rejadan orqada — prognoz {forecast} / reja {plan} ({progress})",
    why: "Faollik (tashrif, qo'ng'iroq) kam bo'lsa, so'rov va sotuv ham kamayadi.",
    action: "Kunlik marshrut va qo'ng'iroqlar ro'yxatini tuzing, natijani har kuni tekshiring.",
  },
  kpi_team_behind: {
    what: "Jamoa summa rejasi: prognoz {forecast} / reja {plan} ({progress}), farq {gap}",
    why: "Joriy sur'atda oy oxiriga {gap} yetishmaydi.",
    action:
      "Eng katta ochiq bitimlarni yopishga e'tibor qarating, orqada qolgan menejerlarga yordam bering.",
  },
  kpi_team_on_track: {
    what: "Jamoa summa rejasini bajaryapti: prognoz {progress}",
    why: "Joriy sur'at saqlansa, reja bajariladi.",
    action:
      "Sur'atni ushlab turing; ortiqcha natija uchun keyingi oyga rejani oshirishni ko'rib chiqing.",
  },
  kpi_leader: {
    what: "Yetakchi: {name} — summa rejasining {progress}",
    why: "Uning usuli boshqalarga ham ishlashi mumkin.",
    action: "Haftalik yig'ilishda uning 1–2 suhbatini namuna sifatida ko'rib chiqing.",
  },
  // --- Hisobotlar: voronka ---
  funnel_too_few: {
    what: "Davrda so'rovlar juda kam: {leads}",
    why: "{min} tadan kam so'rovda voronka xulosasi ishonchsiz.",
    action: "Davrni uzaytiring yoki reklama va dala savdosi orqali so'rov oqimini oshiring.",
  },
  funnel_scheduled: {
    what: "Tor joy — uchrashuv belgilash: {entered} so'rovdan {passed} tasi ({rate})",
    why: "So'rovlar bilan bog'lanish yoki uchrashuvga chaqirish zaif.",
    action:
      "Yangi so'rovga 5 daqiqada javob bering, har suhbat oxirida aniq vaqt bilan uchrashuv/namuna taklif qiling.",
  },
  funnel_held: {
    what: "Tor joy — uchrashuvga kelish (show rate): {entered} tadan {passed} tasi ({rate})",
    why: "Belgilangan uchrashuvlar bo'lib o'tmayapti.",
    action: "Uchrashuvdan bir kun va 2 soat oldin eslatma yuboring, manzil va vaqtni tasdiqlating.",
  },
  funnel_offered: {
    what: "Tor joy — narx taklifi (offer rate): {entered} tadan {passed} tasi ({rate})",
    why: "Uchrashuvdan keyin mijozga taklif berilmayapti.",
    action:
      "Har uchrashuvdan keyin 24 soat ichida narx taklifi (smeta) yuboring; taklif konstruktoridan foydalaning.",
  },
  funnel_won: {
    what: "Tor joy — yopish (close rate): {entered} taklifdan {passed} tasi ({rate})",
    why: "Taklif berilgan mijozlar sotib olmayapti — e'tirozlar hal qilinmayapti.",
    action:
      "Yo'qotish sabablarini ko'ring, to'siqlar kutubxonasidagi javoblarni qo'llang, kafolat yoki to'plam taklif qiling.",
  },
  funnel_low_cash: {
    what: "Oldindan yig'ilgan pul past: shartnoma summasining {rate}",
    why: "Shartnomalar oldindan to'lovsiz yopilyapti — qarz xavfi oshadi.",
    action: "Shartnomada oldindan to'lov ulushini belgilang, to'lov eslatmalarini yoqing.",
  },
  funnel_slow_lead: {
    what: "So'rovga javob sekin: o'rtacha {minutes} (me'yor {limit})",
    why: "Javob kechiksa mijoz raqobatchiga ketadi.",
    action: "Ish vaqtida navbatchi menejer belgilang, avtomatik javob va ogohlantirishni yoqing.",
  },
  funnel_top_objection: {
    what: "Eng ko'p yo'qotish sababi: {category} ({count} bitim)",
    why: "Bitta to'siq ko'p pul yo'qotyapti.",
    action: "Shu to'siq uchun tayyor javobni yangilang va menejerlar bilan mashq qiling.",
  },
  funnel_low_margin: {
    what: "Marja past: {rate}",
    why: "Chegirma, tannarx yoki yetkazish foydani yeb qo'ymoqda.",
    action: "Chegirma tasdiqlarini qattiqlashtiring, tannarx va yetkazish narxini qayta ko'ring.",
  },
  deals_no_owner: {
    what: "{count} ta ochiq bitimga mas'ul biriktirilmagan",
    why: "Mas'ulsiz bitim bilan hech kim shug'ullanmaydi — mijoz javobsiz qoladi.",
    action: "Bitimlarni menejerlarga taqsimlang yoki avtomatik taqsimlash qoidasini yoqing.",
  },
  // --- Reklama kampaniyalari ---
  campaign_no_spend: {
    what: "Davrda reklama xarajati yo'q",
    why: "Xarajat bo'lmasa so'rov narxi va ROAS hisoblanmaydi.",
    action: "Reklama akkauntlarini ulang yoki xarajatni qo'lda kiriting.",
  },
  campaign_no_leads: {
    what: "\"{name}\": {spend} sarflandi, birorta so'rov yo'q",
    why: "Pul ketyapti, lekin natija yo'q — auditoriya, kreativ yoki kuzatuv noto'g'ri.",
    action: "Kampaniyani to'xtating yoki UTM/forma kuzatuvini tekshiring.",
  },
  campaign_low_roas: {
    what: '"{name}": ROAS {roas} (o\'rtacha {avg_roas})',
    why: "Sarflangan har $1 ga $1 dan kam foyda qaytyapti.",
    action: "Byudjetni kamaytiring yoki to'xtating; pulni samaraliroq kampaniyaga o'tkazing.",
  },
  campaign_scale: {
    what: '"{name}": ROAS {roas} (o\'rtacha {avg_roas})',
    why: "Kampaniya o'rtachadan ancha ko'p foyda keltiryapti.",
    action: "Byudjetni bosqichma-bosqich (20–30%) oshiring va so'rov narxini kuzating.",
  },
  campaign_high_cpl: {
    what: "\"{name}\": so'rov narxi {cpl} (o'rtacha {avg_cpl})",
    why: "So'rov o'rtachadan 1,5 baravardan ko'proq qimmat.",
    action:
      "Kreativ va auditoriyani yangilang; yaxshilanmasa byudjetni arzonroq kanalga o'tkazing.",
  },
  campaign_cheap_leads: {
    what: "\"{name}\": so'rov narxi {cpl} (o'rtacha {avg_cpl}), sotuvlar bor",
    why: "Arzon so'rov va sotuv bor — kanal samarali.",
    action: "Byudjetni oshirishni ko'rib chiqing.",
  },
  // --- Qarzdorlar ---
  debts_60_plus: {
    what: "60 kundan ortiq muddati o'tgan qarz: {amount} ({count} mijoz)",
    why: "Qarz qancha eskirsa, qaytish ehtimoli shuncha kamayadi.",
    action:
      "Bu mijozlarga yangi yukni to'xtating, rahbar qo'ng'iroq qilsin va yozma talabnoma yuboring.",
  },
  debts_31_60: {
    what: "31–60 kun muddati o'tgan qarz: {amount} ({count} mijoz)",
    why: "Bu qarzlar tez orada 60+ guruhiga o'tadi.",
    action: "Har biri bilan to'lov jadvalini kelishing va sanasini tizimga yozing.",
  },
  debts_0_30: {
    what: "30 kungacha muddati o'tgan qarz: {amount} ({count} mijoz)",
    why: "Erta eslatma to'lovni tezlashtiradi.",
    action: "Avtomatik to'lov eslatmalari yoqilganini tekshiring, menejer qo'ng'iroq qilsin.",
  },
  debts_concentration: {
    what: "Bitta mijoz — {name}: {amount}, muddati o'tgan qarzning {share} ({days} kun)",
    why: "Qarz bir mijozda to'plangan — u to'lamasa kassaga katta zarba.",
    action:
      "Shu mijoz bilan bugun gaplashing, qarz limitini kamaytiring yoki yuk berishni to'xtating.",
  },
  debts_call_list: {
    what: "Bugungi qo'ng'iroqlar: {names} — jami {amount}",
    why: "Eng katta muddati o'tgan qarzlar shu {count} mijozda.",
    action: "Har biriga qo'ng'iroq qilib, to'lov sanasini belgilang.",
  },
  debts_all_current: {
    what: "Muddati o'tgan qarz yo'q: joriy qarz {amount} ({count} mijoz)",
    why: "To'lovlar o'z vaqtida kelmoqda.",
    action: "Muddatdan 3 kun oldin eslatmalarni davom ettiring.",
  },
};

const ru: Dict = {
  kpi_no_plan: {
    what: "План на месяц не задан ({members} сотр.)",
    why: "Без плана нельзя оценить выполнение и прогноз на конец месяца.",
    action: "Задайте каждому менеджеру месячный план по заявкам, договорам и сумме.",
  },
  kpi_behind_sales: {
    what: "{name}: {metric} отстаёт от плана — прогноз {forecast} / план {plan} ({progress})",
    why: "При текущем темпе план к концу месяца не будет выполнен; заявок тоже мало.",
    action:
      "Разберите открытые сделки: по тем, где нет КП, отправьте его сегодня; руководителю — встреча 1:1.",
  },
  kpi_low_conversion: {
    what: "{name}: заявок достаточно, но {metric} отстаёт — прогноз {forecast} / план {plan} ({progress})",
    why: "Проблема не в потоке заявок, а в закрытии: заявки не превращаются в договоры.",
    action:
      "Проверьте его разговоры по CLOSER, для сделок «подумаю» поставьте следующий шаг с точной датой.",
  },
  kpi_behind_leads: {
    what: "{name}: заявок меньше плана — прогноз {forecast} / план {plan} ({progress})",
    why: "Мало новых заявок — в следующем месяце упадут и продажи.",
    action: "Распределите ему больше заявок, запланируйте выезды и звонки постоянным клиентам.",
  },
  kpi_behind_activity: {
    what: "{name}: {metric} отстаёт от плана — прогноз {forecast} / план {plan} ({progress})",
    why: "Мало активности (визиты, звонки) — меньше заявок и продаж.",
    action: "Составьте дневной маршрут и список звонков, проверяйте результат каждый день.",
  },
  kpi_team_behind: {
    what: "План команды по сумме: прогноз {forecast} / план {plan} ({progress}), разрыв {gap}",
    why: "При текущем темпе к концу месяца не хватит {gap}.",
    action: "Сосредоточьтесь на закрытии крупных открытых сделок, помогите отстающим менеджерам.",
  },
  kpi_team_on_track: {
    what: "Команда выполняет план по сумме: прогноз {progress}",
    why: "Если темп сохранится, план будет выполнен.",
    action: "Держите темп; рассмотрите повышение плана на следующий месяц.",
  },
  kpi_leader: {
    what: "Лидер: {name} — {progress} плана по сумме",
    why: "Его подход может сработать и у других.",
    action: "На еженедельной встрече разберите 1–2 его разговора как пример.",
  },
  funnel_too_few: {
    what: "За период очень мало заявок: {leads}",
    why: "При менее чем {min} заявках выводы по воронке ненадёжны.",
    action: "Увеличьте период или поток заявок через рекламу и полевые продажи.",
  },
  funnel_scheduled: {
    what: "Узкое место — назначение встречи: {passed} из {entered} заявок ({rate})",
    why: "Слабый контакт с заявками или приглашение на встречу.",
    action:
      "Отвечайте на заявку за 5 минут, в конце каждого разговора предлагайте встречу/образец с точным временем.",
  },
  funnel_held: {
    what: "Узкое место — явка (show rate): {passed} из {entered} ({rate})",
    why: "Назначенные встречи не проходят.",
    action: "Отправляйте напоминание за день и за 2 часа, подтверждайте адрес и время.",
  },
  funnel_offered: {
    what: "Узкое место — КП (offer rate): {passed} из {entered} ({rate})",
    why: "После встречи клиент не получает предложение.",
    action:
      "Отправляйте КП (смету) в течение 24 часов после встречи; используйте конструктор предложений.",
  },
  funnel_won: {
    what: "Узкое место — закрытие (close rate): {passed} из {entered} КП ({rate})",
    why: "Клиенты с КП не покупают — возражения не отработаны.",
    action:
      "Изучите причины потерь, применяйте ответы из библиотеки возражений, предложите гарантию или пакет.",
  },
  funnel_low_cash: {
    what: "Мало собрано предоплаты: {rate} суммы договоров",
    why: "Договоры закрываются без предоплаты — растёт риск долгов.",
    action: "Зафиксируйте долю предоплаты в договоре, включите напоминания об оплате.",
  },
  funnel_slow_lead: {
    what: "Медленный ответ на заявку: в среднем {minutes} (норма {limit})",
    why: "При задержке клиент уходит к конкуренту.",
    action: "Назначьте дежурного менеджера, включите автоответ и оповещения.",
  },
  funnel_top_objection: {
    what: "Главная причина потерь: {category} ({count} сделок)",
    why: "Одно возражение стоит больше всего денег.",
    action: "Обновите готовый ответ на это возражение и отработайте его с менеджерами.",
  },
  funnel_low_margin: {
    what: "Низкая маржа: {rate}",
    why: "Скидки, себестоимость или доставка съедают прибыль.",
    action: "Ужесточите согласование скидок, пересмотрите себестоимость и стоимость доставки.",
  },
  deals_no_owner: {
    what: "У {count} открытых сделок нет ответственного",
    why: "Сделкой без ответственного никто не занимается — клиент остаётся без ответа.",
    action: "Распределите сделки между менеджерами или включите правило автораспределения.",
  },
  campaign_no_spend: {
    what: "За период нет расходов на рекламу",
    why: "Без расходов нельзя посчитать цену заявки и ROAS.",
    action: "Подключите рекламные кабинеты или внесите расходы вручную.",
  },
  campaign_no_leads: {
    what: "«{name}»: потрачено {spend}, заявок нет",
    why: "Деньги уходят без результата — аудитория, креатив или трекинг настроены неверно.",
    action: "Остановите кампанию или проверьте UTM/трекинг форм.",
  },
  campaign_low_roas: {
    what: "«{name}»: ROAS {roas} (в среднем {avg_roas})",
    why: "Каждый вложенный $1 приносит меньше $1 прибыли.",
    action: "Сократите бюджет или остановите; перенесите деньги в более эффективную кампанию.",
  },
  campaign_scale: {
    what: "«{name}»: ROAS {roas} (в среднем {avg_roas})",
    why: "Кампания приносит заметно больше прибыли, чем в среднем.",
    action: "Увеличивайте бюджет постепенно (на 20–30%) и следите за ценой заявки.",
  },
  campaign_high_cpl: {
    what: "«{name}»: цена заявки {cpl} (в среднем {avg_cpl})",
    why: "Заявка дороже средней более чем в 1,5 раза.",
    action:
      "Обновите креатив и аудиторию; если не поможет — переложите бюджет в более дешёвый канал.",
  },
  campaign_cheap_leads: {
    what: "«{name}»: цена заявки {cpl} (в среднем {avg_cpl}), есть продажи",
    why: "Дешёвые заявки и продажи — канал эффективен.",
    action: "Рассмотрите увеличение бюджета.",
  },
  debts_60_plus: {
    what: "Просрочка более 60 дней: {amount} ({count} клиентов)",
    why: "Чем старше долг, тем ниже шанс его вернуть.",
    action:
      "Остановите отгрузки этим клиентам, руководитель звонит лично, направьте письменную претензию.",
  },
  debts_31_60: {
    what: "Просрочка 31–60 дней: {amount} ({count} клиентов)",
    why: "Скоро эти долги перейдут в группу 60+.",
    action: "Согласуйте с каждым график платежей и внесите даты в систему.",
  },
  debts_0_30: {
    what: "Просрочка до 30 дней: {amount} ({count} клиентов)",
    why: "Раннее напоминание ускоряет оплату.",
    action: "Проверьте, что автонапоминания включены, пусть менеджер позвонит.",
  },
  debts_concentration: {
    what: "Один клиент — {name}: {amount}, {share} всей просрочки ({days} дн.)",
    why: "Долг сосредоточен у одного клиента — его неуплата сильно ударит по кассе.",
    action: "Свяжитесь с ним сегодня, снизьте лимит долга или остановите отгрузки.",
  },
  debts_call_list: {
    what: "Звонки на сегодня: {names} — всего {amount}",
    why: "Крупнейшая просрочка у этих {count} клиентов.",
    action: "Позвоните каждому и зафиксируйте дату оплаты.",
  },
  debts_all_current: {
    what: "Просроченных долгов нет: текущий долг {amount} ({count} клиентов)",
    why: "Оплаты поступают вовремя.",
    action: "Продолжайте напоминания за 3 дня до срока.",
  },
};

const en: Dict = {
  kpi_no_plan: {
    what: "No monthly plan set ({members} staff)",
    why: "Without a plan, progress and the month-end forecast can't be judged.",
    action: "Set each manager a monthly plan for leads, contracts and revenue.",
  },
  kpi_behind_sales: {
    what: "{name}: {metric} is behind plan — forecast {forecast} / plan {plan} ({progress})",
    why: "At the current pace the plan won't be met by month end; leads are short too.",
    action:
      "Review open deals: send a quote today where none was sent; the head should hold a 1:1.",
  },
  kpi_low_conversion: {
    what: "{name}: enough leads, but {metric} is behind — forecast {forecast} / plan {plan} ({progress})",
    why: "The problem is closing, not lead flow: leads aren't turning into contracts.",
    action:
      'Review their conversations against CLOSER; give "I\'ll think about it" deals a next step with a date.',
  },
  kpi_behind_leads: {
    what: "{name}: fewer leads than planned — forecast {forecast} / plan {plan} ({progress})",
    why: "Few new leads now means fewer sales next month.",
    action: "Route more leads to them; plan field visits and calls to repeat customers.",
  },
  kpi_behind_activity: {
    what: "{name}: {metric} is behind plan — forecast {forecast} / plan {plan} ({progress})",
    why: "Low activity (visits, calls) leads to fewer leads and sales.",
    action: "Build a daily route and call list and check the results every day.",
  },
  kpi_team_behind: {
    what: "Team revenue plan: forecast {forecast} / plan {plan} ({progress}), gap {gap}",
    why: "At the current pace the month will end {gap} short.",
    action: "Focus on closing the largest open deals and support managers who are behind.",
  },
  kpi_team_on_track: {
    what: "The team is on track for the revenue plan: forecast {progress}",
    why: "If the pace holds, the plan will be met.",
    action: "Keep the pace; consider raising next month's plan.",
  },
  kpi_leader: {
    what: "Leader: {name} — {progress} of the revenue plan",
    why: "Their approach may work for others too.",
    action: "Review 1–2 of their conversations as an example at the weekly meeting.",
  },
  funnel_too_few: {
    what: "Very few leads in the period: {leads}",
    why: "With fewer than {min} leads, funnel conclusions are unreliable.",
    action: "Widen the period or grow lead flow through ads and field sales.",
  },
  funnel_scheduled: {
    what: "Bottleneck — booking a meeting: {passed} of {entered} leads ({rate})",
    why: "Contacting leads or inviting them to a meeting is weak.",
    action:
      "Reply to new leads within 5 minutes and end every conversation with a meeting/sample at a set time.",
  },
  funnel_held: {
    what: "Bottleneck — show rate: {passed} of {entered} ({rate})",
    why: "Booked meetings aren't happening.",
    action: "Send reminders a day and 2 hours before; confirm the address and time.",
  },
  funnel_offered: {
    what: "Bottleneck — offer rate: {passed} of {entered} ({rate})",
    why: "Customers don't get an offer after the meeting.",
    action: "Send a quote within 24 hours of every meeting; use the offer builder.",
  },
  funnel_won: {
    what: "Bottleneck — close rate: {passed} of {entered} quotes ({rate})",
    why: "Quoted customers aren't buying — objections aren't handled.",
    action:
      "Review lost reasons, use the objection library answers, offer a guarantee or a bundle.",
  },
  funnel_low_cash: {
    what: "Low cash collected upfront: {rate} of contract value",
    why: "Contracts close without prepayment — debt risk grows.",
    action: "Set a prepayment share in contracts and turn on payment reminders.",
  },
  funnel_slow_lead: {
    what: "Slow lead response: {minutes} on average (target {limit})",
    why: "When replies are late, customers go to competitors.",
    action: "Assign an on-duty manager and enable auto-replies and alerts.",
  },
  funnel_top_objection: {
    what: "Top lost reason: {category} ({count} deals)",
    why: "One objection is costing the most money.",
    action: "Refresh the prepared answer to this objection and practise it with managers.",
  },
  funnel_low_margin: {
    what: "Low margin: {rate}",
    why: "Discounts, cost of goods or delivery are eating the profit.",
    action: "Tighten discount approvals and review costs and delivery pricing.",
  },
  deals_no_owner: {
    what: "{count} open deals have no owner",
    why: "Nobody works a deal without an owner — the customer is left waiting.",
    action: "Assign the deals to managers or turn on an automatic assignment rule.",
  },
  campaign_no_spend: {
    what: "No ad spend in this period",
    why: "Without spend, cost per lead and ROAS can't be calculated.",
    action: "Connect ad accounts or enter spend manually.",
  },
  campaign_no_leads: {
    what: '"{name}": {spend} spent, no leads',
    why: "Money is going out with no result — audience, creative or tracking is wrong.",
    action: "Pause the campaign or check UTM/form tracking.",
  },
  campaign_low_roas: {
    what: '"{name}": ROAS {roas} (average {avg_roas})',
    why: "Each $1 of ad spend returns less than $1 of profit.",
    action: "Cut or pause the budget and move it to a more effective campaign.",
  },
  campaign_scale: {
    what: '"{name}": ROAS {roas} (average {avg_roas})',
    why: "This campaign earns well above the average.",
    action: "Raise the budget gradually (20–30%) and watch the cost per lead.",
  },
  campaign_high_cpl: {
    what: '"{name}": cost per lead {cpl} (average {avg_cpl})',
    why: "Leads cost more than 1.5× the average.",
    action:
      "Refresh creative and audience; if it doesn't improve, move budget to a cheaper channel.",
  },
  campaign_cheap_leads: {
    what: '"{name}": cost per lead {cpl} (average {avg_cpl}), with sales',
    why: "Cheap leads that convert — the channel works.",
    action: "Consider increasing the budget.",
  },
  debts_60_plus: {
    what: "Overdue more than 60 days: {amount} ({count} customers)",
    why: "The older a debt, the less likely it is to be paid.",
    action:
      "Stop shipments to these customers; a head should call and send a formal demand letter.",
  },
  debts_31_60: {
    what: "Overdue 31–60 days: {amount} ({count} customers)",
    why: "These debts will soon move into the 60+ group.",
    action: "Agree a payment schedule with each and record the dates in the system.",
  },
  debts_0_30: {
    what: "Overdue up to 30 days: {amount} ({count} customers)",
    why: "Early reminders speed up payment.",
    action: "Make sure automatic reminders are on and have the manager call.",
  },
  debts_concentration: {
    what: "One customer — {name}: {amount}, {share} of all overdue debt ({days} days)",
    why: "Debt is concentrated in one customer — non-payment would hit cash hard.",
    action: "Talk to them today; lower the credit limit or stop shipments.",
  },
  debts_call_list: {
    what: "Calls for today: {names} — {amount} in total",
    why: "The largest overdue debts sit with these {count} customers.",
    action: "Call each one and record a payment date.",
  },
  debts_all_current: {
    what: "Nothing overdue: current debt {amount} ({count} customers)",
    why: "Payments are arriving on time.",
    action: "Keep sending reminders 3 days before due dates.",
  },
};

const zh: Dict = {
  kpi_no_plan: {
    what: "未设置月度计划（{members} 名员工）",
    why: "没有计划，就无法评估进度和月末预测。",
    action: "为每位销售经理设定月度询盘、合同和销售额计划。",
  },
  kpi_behind_sales: {
    what: "{name}：{metric}落后于计划——预测 {forecast} / 计划 {plan}（{progress}）",
    why: "按当前进度，月底无法完成计划；询盘也不足。",
    action: "梳理在跟进的商机：未报价的今天就发报价；主管安排一次 1:1 沟通。",
  },
  kpi_low_conversion: {
    what: "{name}：询盘充足，但{metric}落后——预测 {forecast} / 计划 {plan}（{progress}）",
    why: "问题在成交，而不在询盘量：询盘没有转化为合同。",
    action: "按 CLOSER 复盘其沟通记录；对“我再考虑一下”的商机明确下一步及日期。",
  },
  kpi_behind_leads: {
    what: "{name}：询盘少于计划——预测 {forecast} / 计划 {plan}（{progress}）",
    why: "现在新询盘少，下个月销售就会减少。",
    action: "给其分配更多询盘；安排实地拜访和老客户回访电话。",
  },
  kpi_behind_activity: {
    what: "{name}：{metric}落后于计划——预测 {forecast} / 计划 {plan}（{progress}）",
    why: "活动量（拜访、电话）低，会导致询盘和销售减少。",
    action: "制定每日拜访路线和通话清单，每天检查结果。",
  },
  kpi_team_behind: {
    what: "团队销售额计划：预测 {forecast} / 计划 {plan}（{progress}），缺口 {gap}",
    why: "按当前进度，本月将差 {gap} 完成计划。",
    action: "集中力量拿下金额最大的在跟进商机，并支持落后的销售经理。",
  },
  kpi_team_on_track: {
    what: "团队有望完成销售额计划：预测 {progress}",
    why: "保持当前进度即可完成计划。",
    action: "保持节奏；可考虑提高下月计划。",
  },
  kpi_leader: {
    what: "领先者：{name}——已完成销售额计划的 {progress}",
    why: "其做法可能也适用于其他人。",
    action: "在周会上拿其 1–2 次沟通作为范例复盘。",
  },
  funnel_too_few: {
    what: "本期询盘很少：{leads}",
    why: "询盘少于 {min} 条时，漏斗结论不可靠。",
    action: "扩大统计周期，或通过广告和地推增加询盘。",
  },
  funnel_scheduled: {
    what: "瓶颈——预约见面：{entered} 条询盘中 {passed} 条（{rate}）",
    why: "联系询盘或邀约见面的环节薄弱。",
    action: "5 分钟内回复新询盘，每次沟通都以约定具体时间的见面/看样收尾。",
  },
  funnel_held: {
    what: "瓶颈——到场率：{entered} 中 {passed}（{rate}）",
    why: "已预约的见面没有实际发生。",
    action: "提前一天和提前 2 小时发送提醒；确认地址和时间。",
  },
  funnel_offered: {
    what: "瓶颈——报价率：{entered} 中 {passed}（{rate}）",
    why: "客户见面后没有收到报价。",
    action: "每次见面后 24 小时内发送报价；使用报价方案生成器。",
  },
  funnel_won: {
    what: "瓶颈——成交率：{entered} 份报价中 {passed} 份（{rate}）",
    why: "已报价的客户不购买——异议没有处理好。",
    action: "复盘丢单原因，使用异议库中的应答话术，提供保障承诺或组合套餐。",
  },
  funnel_low_cash: {
    what: "预收款比例低：占合同金额的 {rate}",
    why: "合同在无预付款的情况下签订——欠款风险上升。",
    action: "在合同中规定预付款比例，并开启付款提醒。",
  },
  funnel_slow_lead: {
    what: "询盘响应慢：平均 {minutes}（目标 {limit}）",
    why: "回复不及时，客户就会转向竞争对手。",
    action: "安排值班销售经理，并开启自动回复和提醒。",
  },
  funnel_top_objection: {
    what: "首要丢单原因：{category}（{count} 个商机）",
    why: "这一项异议造成的损失最大。",
    action: "更新针对该异议的标准应答，并与销售经理一起演练。",
  },
  funnel_low_margin: {
    what: "毛利率低：{rate}",
    why: "折扣、商品成本或运费正在侵蚀利润。",
    action: "收紧折扣审批，复核成本和运费定价。",
  },
  deals_no_owner: {
    what: "{count} 个进行中的商机没有负责人",
    why: "没有负责人的商机无人跟进——客户得不到回复。",
    action: "将商机分配给销售经理，或开启自动分配规则。",
  },
  campaign_no_spend: {
    what: "本期无广告支出",
    why: "没有支出数据，就无法计算单条询盘成本和 ROAS。",
    action: "接入广告账户，或手动录入支出。",
  },
  campaign_no_leads: {
    what: "“{name}”：已花费 {spend}，无询盘",
    why: "钱花出去却没有效果——受众、素材或追踪有问题。",
    action: "暂停该广告活动，或检查 UTM/表单追踪。",
  },
  campaign_low_roas: {
    what: "“{name}”：ROAS {roas}（平均 {avg_roas}）",
    why: "每投入 $1 广告费，带来的利润不足 $1。",
    action: "削减或暂停预算，转投更有效的广告活动。",
  },
  campaign_scale: {
    what: "“{name}”：ROAS {roas}（平均 {avg_roas}）",
    why: "该广告活动的收益远高于平均水平。",
    action: "逐步提高预算（20–30%），并关注单条询盘成本。",
  },
  campaign_high_cpl: {
    what: "“{name}”：单条询盘成本 {cpl}（平均 {avg_cpl}）",
    why: "询盘成本超过平均值的 1.5 倍。",
    action: "更新素材和受众；若无改善，将预算转到更便宜的渠道。",
  },
  campaign_cheap_leads: {
    what: "“{name}”：单条询盘成本 {cpl}（平均 {avg_cpl}），且有成交",
    why: "询盘便宜且能转化——该渠道有效。",
    action: "可考虑增加预算。",
  },
  debts_60_plus: {
    what: "逾期超过 60 天：{amount}（{count} 位客户）",
    why: "欠款越久，收回的可能性越低。",
    action: "暂停向这些客户发货；由主管致电并发出正式催款函。",
  },
  debts_31_60: {
    what: "逾期 31–60 天：{amount}（{count} 位客户）",
    why: "这些欠款很快会进入 60 天以上组。",
    action: "与每位客户约定还款计划，并在系统中记录日期。",
  },
  debts_0_30: {
    what: "逾期 30 天以内：{amount}（{count} 位客户）",
    why: "尽早提醒能加快回款。",
    action: "确认自动提醒已开启，并让销售经理致电。",
  },
  debts_concentration: {
    what: "单一客户——{name}：{amount}，占全部逾期欠款的 {share}（{days} 天）",
    why: "欠款集中在一个客户身上——一旦不付款，将严重冲击现金流。",
    action: "今天就与其沟通；降低信用额度或暂停发货。",
  },
  debts_call_list: {
    what: "今日待打电话：{names}——合计 {amount}",
    why: "金额最大的逾期欠款集中在这 {count} 位客户。",
    action: "逐一致电，并记录还款日期。",
  },
  debts_all_current: {
    what: "无逾期：当前欠款 {amount}（{count} 位客户）",
    why: "回款按时到账。",
    action: "继续在到期前 3 天发送提醒。",
  },
};

export const ADVICE_MESSAGES: Record<UiLang, Dict> = { uz, ru, en, zh };
