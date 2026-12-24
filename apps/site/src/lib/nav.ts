import type { Dictionary } from "./i18n";
import type { Locale } from "./i18n/locales";

export interface NavLink {
  href: string;
  label: string;
  /** Alohida sahifa (Next `<Link>`); aks holda bosh sahifa bo'limiga havola. */
  route?: boolean;
}

/** Sarlavha va footer menyusi: yoqilgan modullarga qarab (o'chirilgan modul bo'limi chiqmaydi). */
export function navLinks(lang: Locale, dict: Dictionary, modules: readonly string[]): NavLink[] {
  return [
    { href: `/${lang}/products`, label: dict.nav.products, route: true },
    // «Mening hovlim»: layout `yard` ni modullar qatoriga qo'shadi (profil `yard: true` bo'lsa)
    ...(modules.includes("yard")
      ? [{ href: `/${lang}/hovli`, label: dict.nav.yard, route: true }]
      : []),
    ...(modules.includes("stone_tools")
      ? [{ href: `/${lang}#calculator`, label: dict.nav.calculator }]
      : []),
    ...(modules.includes("export") ? [{ href: `/${lang}#export`, label: dict.nav.export }] : []),
    ...(modules.includes("partners")
      ? [{ href: `/${lang}#partners`, label: dict.nav.partners }]
      : []),
    { href: `/${lang}#faq`, label: dict.nav.faq },
    { href: `/${lang}#contacts`, label: dict.nav.contacts },
  ];
}
