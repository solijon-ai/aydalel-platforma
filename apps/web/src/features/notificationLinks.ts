/**
 * Xabarnomadan panel sahifasiga havola. Server havolasi Mini App bilan umumiy (`/inbox/<id>`,
 * `/approvals/<id>`): panelda alohida sahifasi yo'q bo'lganlari ro'yxat (yoki tanlangan suhbat)
 * sahifasiga aylantiriladi; havolasiz eski xabarnomalar — turi bo'yicha bo'limga.
 */

/** Panelda alohida sahifasi bo'lmagan `/<bo'lim>/<id>` havolalari → bo'lim sahifasi. */
const LIST_ONLY = ["/approvals", "/tasks", "/settings/integrations"];

/** Havolasiz xabarnoma: tur prefiksi → bo'lim. */
const BY_KIND: [prefix: string, href: string][] = [
  ["tender", "/tenders"],
  ["radar", "/radar/sources"],
  ["event", "/radar/events"],
  ["approval", "/approvals"],
  ["task", "/tasks"],
  ["report.daily", "/dashboard"],
  ["report.weekly", "/insights"],
  ["report.monthly", "/reports/monthly"],
  ["kpi", "/kpi"],
  ["inbox", "/inbox"],
  ["sales", "/deals"],
  ["rule", "/deals"],
  ["integration", "/settings/integrations"],
  ["security", "/settings/audit"],
  ["auth", "/settings/audit"],
  ["export", "/export/shipments"],
  ["ai.call_score", "/calls"],
];

export function notificationHref(link: string | null | undefined, kind: string): string | null {
  if (link && link.startsWith("/") && !link.startsWith("//")) {
    const inbox = /^\/inbox\/([^/?#]+)$/.exec(link);
    if (inbox) return `/inbox?conversation=${encodeURIComponent(inbox[1] ?? "")}`;
    const base = LIST_ONLY.find((p) => link.startsWith(`${p}/`));
    return base ?? link;
  }
  const hit = BY_KIND.find(([prefix]) => kind === prefix || kind.startsWith(`${prefix}.`));
  return hit ? hit[1] : null;
}

/** Xabar matni: birinchi qator — sarlavha, qolgani — qisqa izoh (bo'sh bo'lishi mumkin). */
export function splitNotification(text: string): { title: string; body: string } {
  const trimmed = text.trim();
  const cut = trimmed.indexOf("\n");
  if (cut < 0) return { title: trimmed, body: "" };
  return {
    title: trimmed.slice(0, cut).trim(),
    body: trimmed
      .slice(cut + 1)
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .join(" · "),
  };
}
