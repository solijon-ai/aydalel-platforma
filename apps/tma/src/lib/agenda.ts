// Menejerning kunlik ish rejasi: mavjud ma'lumotdan (yozishmalar, bitimlar, mijozlar, KPI)
// "hozir nima qilish kerak" ro'yxati. Faqat hisob — ko'rsatish `screens/Today.tsx` da.
import type { Contact, Conversation, Deal, KpiMe } from "../api/types";

export type AgendaKind = "reply" | "new_lead" | "late_step" | "no_step" | "at_risk";

export interface AgendaItem {
  key: string;
  kind: AgendaKind;
  /** Bosilganda ochiladigan sahifa */
  to: string;
  /** Qachondan beri (kutyapti / keldi / muddat edi) — ISO */
  since: string | null;
  conversation?: Conversation;
  deal?: Deal;
  contact?: Contact;
}

export interface Agenda {
  /** Mijoz kutyapti: javobsiz yozishma va hali bog'lanilmagan yangi so'rov */
  urgent: AgendaItem[];
  /** Keyingi qadam sanasi o'tgan bitimlar */
  lateSteps: AgendaItem[];
  /** Bog'lanilgan, lekin keyingi qadami yo'q bitimlar */
  noStep: AgendaItem[];
  /** Odatdagi xarid vaqti o'tgan mijozlar */
  atRisk: AgendaItem[];
}

const time = (iso: string | null | undefined): number => (iso ? new Date(iso).getTime() : 0);
const oldestFirst = (a: AgendaItem, b: AgendaItem) => time(a.since) - time(b.since);

export function buildAgenda(input: {
  conversations: Conversation[];
  deals: Deal[];
  atRisk: Contact[];
  now: number;
}): Agenda {
  const replies: AgendaItem[] = input.conversations
    .filter((c) => c.status !== "closed" && c.awaiting_since)
    .map((c) => ({
      key: `c:${c.id}`,
      kind: "reply" as const,
      to: `/inbox/${c.id}`,
      since: c.awaiting_since ?? null,
      conversation: c,
    }));
  // Yozishmasi javob kutayotgan bitim ikki marta chiqmasin
  const waitingDeals = new Set(
    replies.map((r) => r.conversation?.deal_id).filter((id): id is string => Boolean(id)),
  );

  const newLeads: AgendaItem[] = [];
  const lateSteps: AgendaItem[] = [];
  const noStep: AgendaItem[] = [];
  for (const deal of input.deals) {
    const base = { deal, to: `/deals/${deal.id}` };
    if (!deal.first_contact_at) {
      if (!waitingDeals.has(deal.id))
        newLeads.push({ ...base, key: `n:${deal.id}`, kind: "new_lead", since: deal.created_at });
    } else if (!deal.next_step_at) {
      noStep.push({ ...base, key: `s:${deal.id}`, kind: "no_step", since: deal.first_contact_at });
    } else if (time(deal.next_step_at) < input.now) {
      lateSteps.push({ ...base, key: `l:${deal.id}`, kind: "late_step", since: deal.next_step_at });
    }
  }

  const atRisk: AgendaItem[] = input.atRisk.map((contact) => ({
    key: `r:${contact.id}`,
    kind: "at_risk",
    to: `/contacts/${contact.id}`,
    since: contact.last_purchase_at ?? null,
    contact,
  }));

  return {
    urgent: [...replies.sort(oldestFirst), ...newLeads.sort(oldestFirst)],
    lateSteps: lateSteps.sort(oldestFirst),
    noStep: noStep.sort(oldestFirst),
    atRisk: atRisk.sort(oldestFirst),
  };
}

export type ElapsedUnit = "min" | "hour" | "day";

/** "5 daqiqa", "3 soat", "2 kun" uchun: o'tgan vaqt eng mos birlikda (kamida 1). */
export function elapsed(
  sinceIso: string | null | undefined,
  now: number,
): { n: number; unit: ElapsedUnit } | null {
  if (!sinceIso) return null;
  const minutes = Math.max(1, Math.floor((now - new Date(sinceIso).getTime()) / 60_000));
  if (minutes < 60) return { n: minutes, unit: "min" };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { n: hours, unit: "hour" };
  return { n: Math.floor(hours / 24), unit: "day" };
}

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export interface PlanPace {
  fact: number;
  plan: number;
  /** 0–100+ */
  percent: number;
  /** Rejaga yetish uchun qolgan summa (bajarilgan bo'lsa 0) */
  remaining: number;
  /** Qolgan kunlarga bo'lganda kuniga kerak, butunga yaxlitlangan (bugun ham hisobda) */
  perDay: number;
  daysLeft: number;
  forecast: number | null;
  done: boolean;
}

/** Oylik reja (summa bo'yicha) va rejaga yetish sur'ati. Reja qo'yilmagan bo'lsa — null. */
export function planPace(kpi: KpiMe, now: Date): PlanPace | null {
  const plan = num(kpi.plan.revenue);
  if (!plan || plan <= 0) return null;
  const fact = num(kpi.fact.revenue) ?? 0;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);
  const remaining = Math.max(0, plan - fact);
  return {
    fact,
    plan,
    percent: Math.round((fact / plan) * 100),
    remaining,
    perDay: Math.ceil(remaining / daysLeft),
    daysLeft,
    // Hali savdo bo'lmasa "oy oxiriga 0" prognozi foydasiz — ko'rsatilmaydi
    forecast: fact > 0 ? num(kpi.forecast.revenue) : null,
    done: remaining === 0,
  };
}
