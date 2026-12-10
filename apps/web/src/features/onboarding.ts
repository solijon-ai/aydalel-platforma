/** Ishga tushirish bosqichlari (`/onboarding`): sahifa va direktor ekrani bitta manbadan. */

export type OnboardingStepCode =
  "template" | "products" | "contacts_import" | "channels" | "team" | "site_contacts";

/** Har bir qadam uchun bo'lim (ruxsat bo'lsa — havola). */
export const ONBOARDING_STEP_HREF: Record<OnboardingStepCode, string> = {
  template: "/settings/company",
  products: "/catalog/products",
  contacts_import: "/import",
  channels: "/settings/channels",
  team: "/settings/members",
  site_contacts: "/settings/company#site-contacts",
};
