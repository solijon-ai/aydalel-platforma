import type { UiLang } from "@/lib/money";

/** MDH tillari — panel ruscha ochiladi. */
const RU_REGION = new Set(["ru", "kk", "ky", "tg", "be", "uk", "hy", "ka", "mn", "az", "tk"]);

/**
 * Brauzer tillaridan (`navigator.languages`) panel tilini tanlaydi: o'zbekcha → `uz`, rus va MDH
 * tillari → `ru`, xitoycha → `zh`, qolgan hammasi (Yevropa, Turkiya...) → `en`. Ro'yxat bo'sh bo'lsa — `uz`.
 */
export function detectUiLang(languages: readonly string[] | null | undefined): UiLang {
  const list = (languages ?? []).map((l) => l.toLowerCase().split("-")[0] ?? "").filter(Boolean);
  if (list.length === 0) return "uz";
  for (const primary of list) {
    if (primary === "uz" || primary === "ru" || primary === "en" || primary === "zh")
      return primary;
  }
  return RU_REGION.has(list[0] ?? "") ? "ru" : "en";
}
