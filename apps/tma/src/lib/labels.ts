// Ichki kodlarni (rol, mijoz turi, mashina, mukofot kalitlari, navbat xatosi) foydalanuvchiga
// ko'rsatiladigan ko'rinishga keltirish. Bu yerda faqat sof funksiyalar — tarjima kaliti yoki
// tuzilgan qator qaytadi, matnni ekran `t()` orqali chiqaradi.

/** Lug'atda tarjimasi yo'q kod uchun zaxira: "sales_head" → "Sales head". */
export function humanizeCode(code: string | null | undefined): string {
  const text = (code ?? "").replace(/[_.-]+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

export type QueueErrorKey =
  | "error.network"
  | "visits.error.server"
  | "visits.error.denied"
  | "visits.error.rejected"
  | "visits.error.session";

/**
 * Oflayn navbatdagi `last_error` kodi ("network", "http.500", "permission.denied",
 * "validation.failed") → tushunarli xabar kaliti.
 */
export function queueErrorKey(code: string | null | undefined): QueueErrorKey | null {
  if (!code) return null;
  if (code === "network") return "error.network";
  // Navbat egasi joriy sessiyaga mos kelmadi (kompaniya/sessiya almashmoqda) — keyin yuboriladi.
  if (code === "session.changed") return "visits.error.session";
  const http = /^http\.(\d{3})$/.exec(code);
  const status = http ? Number(http[1]) : null;
  if (status !== null && (status >= 500 || status === 408 || status === 429)) {
    return "visits.error.server";
  }
  if (code === "error.not_found" || status === 404) return "visits.error.server";
  if (status === 401 || status === 403 || /^(auth|permission)\./.test(code)) {
    return "visits.error.denied";
  }
  return "visits.error.rejected";
}

export type BonusRow =
  | { key: string; label: "kpi.bonus.base"; kind: "base"; value: "profit" | "revenue" }
  | { key: string; label: "kpi.bonus.percent"; kind: "percent"; value: string }
  | { key: string; label: "kpi.bonus.contracts"; kind: "count"; value: number }
  | { key: string; label: "kpi.bonus.salary"; kind: "money"; value: string }
  | { key: string; label: "kpi.bonus.fixed_period"; kind: "flag" }
  | { key: string; label: null; kind: "text"; title: string; value: string };

function decimalText(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) return value.trim();
  return null;
}

/** "5.00" → "5", "7.50" → "7.5" (foiz ko'rsatish uchun; float ishlatilmaydi). */
export function trimZeros(value: string): string {
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}

/**
 * Mukofot tafsilotlari (`bonus.details`: base, percent, fixed_period, contracts, salary)
 * → yorliqli qatorlar. Noma'lum oddiy qiymatlar kalit nomi o'qiladigan qilib ko'rsatiladi,
 * ichma-ich obyektlar tashlab yuboriladi.
 */
export function bonusRows(details: Record<string, unknown> | null | undefined): BonusRow[] {
  const rows: BonusRow[] = [];
  for (const [key, raw] of Object.entries(details ?? {})) {
    if (raw === null || raw === undefined || raw === "") continue;
    if (key === "base") {
      const value = raw === "revenue" ? "revenue" : "profit";
      rows.push({ key, label: "kpi.bonus.base", kind: "base", value });
    } else if (key === "percent") {
      const n = decimalText(raw);
      if (n !== null)
        rows.push({ key, label: "kpi.bonus.percent", kind: "percent", value: trimZeros(n) });
    } else if (key === "contracts") {
      const n = decimalText(raw);
      if (n !== null)
        rows.push({ key, label: "kpi.bonus.contracts", kind: "count", value: Number(n) });
    } else if (key === "salary") {
      const n = decimalText(raw);
      if (n !== null) rows.push({ key, label: "kpi.bonus.salary", kind: "money", value: n });
    } else if (key === "fixed_period") {
      if (raw === true) rows.push({ key, label: "kpi.bonus.fixed_period", kind: "flag" });
    } else if (typeof raw !== "object" && typeof raw !== "boolean") {
      rows.push({ key, label: null, kind: "text", title: humanizeCode(key), value: String(raw) });
    }
  }
  return rows;
}

export interface MemoryView {
  lastOrder: {
    date: string | null;
    amount: string | null;
    currency: string | null;
    items: { description: string; quantity: string | null; unit: string | null }[];
  } | null;
  usualProducts: string[];
  /** "pays_in_full" | "partial" | boshqa kod. */
  paymentHabit: string | null;
  objectStage: string | null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Mijoz xotirasi (`contacts.memory` JSON) → ekran uchun tuzilgan ko'rinish. */
export function memoryView(memory: Record<string, unknown> | null | undefined): MemoryView | null {
  if (!memory) return null;
  const order = memory.last_order;
  let lastOrder: MemoryView["lastOrder"] = null;
  if (order && typeof order === "object") {
    const o = order as Record<string, unknown>;
    const items = Array.isArray(o.items) ? o.items : [];
    lastOrder = {
      date: str(o.date),
      amount: decimalText(o.amount),
      currency: str(o.currency),
      items: items.flatMap((it) => {
        if (!it || typeof it !== "object") return [];
        const i = it as Record<string, unknown>;
        const description = str(i.description);
        if (!description) return [];
        return [{ description, quantity: decimalText(i.quantity), unit: str(i.unit) }];
      }),
    };
    if (!lastOrder.date && !lastOrder.amount && !lastOrder.items.length) lastOrder = null;
  }
  const usual = Array.isArray(memory.usual_products) ? memory.usual_products : [];
  const view: MemoryView = {
    lastOrder,
    usualProducts: usual.flatMap((p) => str(p) ?? []),
    paymentHabit: str(memory.payment_habit),
    objectStage: str(memory.object_stage),
  };
  const empty =
    !view.lastOrder && !view.usualProducts.length && !view.paymentHabit && !view.objectStage;
  return empty ? null : view;
}

export interface ApprovalFacts {
  /** Bitim/qaytarish summasi (chegirmadan keyin). */
  amount: string | null;
  /** Chegirma summasi. */
  discount: string | null;
  /** Qarzga berilayotgan (to'lanmagan) summa. */
  unpaid: string | null;
  currency: string | null;
  /** Chegirma foizi va kompaniya chegarasi (chegirma so'rovi). */
  pct: string | null;
  maxPct: string | null;
  /** Minimal narxdan past pozitsiyalar soni. */
  belowPrice: number;
}

/** Tasdiq so'rovi `payload`idan qaror qiluvchiga kerakli raqamlar (turi bo'yicha maydonlar turlicha). */
export function approvalFacts(payload: Record<string, unknown> | null | undefined): ApprovalFacts {
  const p = payload ?? {};
  const violations = Array.isArray(p.violations) ? p.violations : [];
  let pct: string | null = null;
  let maxPct: string | null = null;
  let belowPrice = 0;
  for (const v of violations) {
    if (!v || typeof v !== "object") continue;
    const row = v as Record<string, unknown>;
    if (row.kind === "discount") {
      pct = decimalText(row.pct);
      maxPct = decimalText(row.max);
    } else if (row.kind === "below_price") belowPrice += 1;
  }
  return {
    amount: decimalText(p.amount),
    discount: decimalText(p.discount),
    unpaid: decimalText(p.unpaid),
    currency: str(p.currency),
    pct: pct === null ? null : trimZeros(pct),
    maxPct: maxPct === null ? null : trimZeros(maxPct),
    belowPrice,
  };
}

/** "Ali Valiyev" → "AV": avatar uchun ism-familiya bosh harflari (ko'pi 2 ta). */
export function initials(name: string | null | undefined): string {
  return (name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toLocaleUpperCase())
    .join("");
}

/** Avatar rangi (0–5): bir ism doim bir xil rangda — ro'yxatda odamni ko'z bilan tez topish uchun. */
export function avatarTone(name: string | null | undefined): number {
  let h = 0;
  for (const ch of name ?? "") h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 6;
}
