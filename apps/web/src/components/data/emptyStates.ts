import type { ResourceKey } from "@/api/types";
import type { MessageKey } from "@/i18n/messages";

/**
 * Bo'sh ro'yxat matni har bir bo'lim uchun alohida: nega bo'sh va nima qilish kerak.
 * `link` — yozuvlar qayerdan paydo bo'ladigan bo'lim (tugma nomi menyudagi nomdan olinadi va
 * foydalanuvchiga o'sha bo'lim ochiq bo'lsagina ko'rsatiladi). Sahifa o'z `emptyTitle` /
 * `emptyHint` ini bersa — o'shalar ustun.
 */
export interface EmptyStateConfig {
  title: MessageKey;
  hint: MessageKey;
  link?: string;
}

export const EMPTY_STATES: Partial<Record<ResourceKey, EmptyStateConfig>> = {
  quotes: { title: "empty.quotes.title", hint: "empty.quotes.hint", link: "/deals" },
  reservations: {
    title: "empty.reservations.title",
    hint: "empty.reservations.hint",
    link: "/deals",
  },
  calls: { title: "empty.calls.title", hint: "empty.calls.hint", link: "/settings/integrations" },
  visits: { title: "empty.visits.title", hint: "empty.visits.hint", link: "/field/objects" },
  "export-documents": {
    title: "empty.exportDocuments.title",
    hint: "empty.exportDocuments.hint",
    link: "/export/shipments",
  },
  "loyalty-points": {
    title: "empty.loyaltyPoints.title",
    hint: "empty.loyaltyPoints.hint",
    link: "/partners",
  },
  bonuses: { title: "empty.bonuses.title", hint: "empty.bonuses.hint", link: "/kpi/compensations" },
  "cashback-ledger": {
    title: "empty.cashback.title",
    hint: "empty.cashback.hint",
    link: "/partners",
  },
  deals: { title: "empty.deals.title", hint: "empty.deals.hint", link: "/deals" },
  "price-history": {
    title: "empty.priceHistory.title",
    hint: "empty.priceHistory.hint",
    link: "/catalog/products",
  },
  "tender-awards": {
    title: "empty.tenderAwards.title",
    hint: "empty.tenderAwards.hint",
    link: "/radar/sources",
  },
  touchpoints: {
    title: "empty.touchpoints.title",
    hint: "empty.touchpoints.hint",
    link: "/marketing/lead-sources",
  },
};
