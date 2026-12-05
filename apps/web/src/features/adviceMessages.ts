/**
 * Ekran tavsiyalari matnlari (`/advice/*`): har bir kod uchun nima bo'lyapti → nega → nima qilish.
 * Umumiy lug'atdan alohida — tavsiya qoidalari bilan birga o'zgaradi. Uchala tilda kalitlar bir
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
    what: "So'rovga javob sekin: o'rtacha {minutes} daqiqa (me'yor {limit})",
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
    what: "Медленный ответ на заявку: в среднем {minutes} мин (норма {limit})",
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
    what: "Slow lead response: {minutes} min on average (target {limit})",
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

export const ADVICE_MESSAGES: Record<UiLang, Dict> = { uz, ru, en };
