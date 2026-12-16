import { can, canAny, moduleEnabled, type AccessInfo } from "@/lib/permissions";
import type { NavGroup, NavItem } from "./types";

export function isItemVisible(item: NavItem, access: AccessInfo): boolean {
  if (item.platformAdmin && !access.platformAdmin) return false;
  if (!moduleEnabled(access, item.module)) return false;
  if (item.anyOf && item.anyOf.length > 0 && !canAny(access, item.anyOf)) return false;
  if (item.allOf && !item.allOf.every((p) => can(access, p))) return false;
  return true;
}

/**
 * Menyuda ko'rsatiladimi. Ruxsatdan tashqari: obuna bo'limi shartnoma asosida ishlaydigan
 * (obunasi yo'q) kompaniyada menyudan yashiriladi — sahifaning o'zi ochiladi va buni tushuntiradi.
 * Rol uchun yashirilgan bo'limlar (`Rollar → Menyuni sozlash`) ham shunday: havola ishlayveradi.
 */
function isListed(item: NavItem, access: AccessInfo): boolean {
  if (access.hiddenSections?.includes(item.key)) return false;
  if (item.subscription && !access.hasSubscription) return false;
  return isItemVisible(item, access);
}

/** Foydalanuvchiga ko'rinadigan bo'limlar (bo'sh guruhlar tashlab ketiladi). */
export function filterNav(groups: readonly NavGroup[], access: AccessInfo): NavGroup[] {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => isListed(i, access)) }))
    .filter((g) => g.items.length > 0);
}

/**
 * Rolga mos bosh sahifa: ro'yxatdagi birinchi ochiq sahifa tanlanadi (menyu tartibi emas —
 * ish mazmuni bo'yicha). Direktor — umumiy ekran; buxgalter — pul oqimi; hisobot ko'ruvchi
 * (savdo rahbari, marketolog) — ko'rsatkichlar; menejer — bugungi vazifalar; omborchi — yuk chiqarish.
 */
const HOME_ORDER = [
  "dashboard",
  "cashflow",
  "reports",
  "tasks",
  "inbox",
  "deliveries",
  "stock",
  "payments",
  "deals",
] as const;

/** Kirgandan keyin birinchi ochiladigan sahifa. */
export function firstVisibleHref(groups: readonly NavGroup[], access: AccessInfo): string | null {
  const visible = filterNav(groups, access).flatMap((g) => g.items);
  for (const key of HOME_ORDER) {
    const item = visible.find((i) => i.key === key);
    if (item) return item.href;
  }
  return visible[0]?.href ?? null;
}

/** Menyu qidiruvi: band nomi yoki guruh nomi bo'yicha (katta-kichik harf farqsiz). */
export function searchNav(
  groups: readonly NavGroup[],
  query: string,
  label: (key: NavItem["label"]) => string,
): NavGroup[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...groups];
  return groups
    .map((g) => {
      const groupHit = label(g.label).toLowerCase().includes(needle);
      return {
        ...g,
        items: groupHit
          ? g.items
          : g.items.filter((i) => label(i.label).toLowerCase().includes(needle)),
      };
    })
    .filter((g) => g.items.length > 0);
}

/**
 * Kirgandan keyingi manzil: `next` faqat shu foydalanuvchiga ochiq bo'lsa ishlatiladi,
 * aks holda birinchi ochiq sahifa (boshqa rol "Ruxsat yo'q" ekraniga tushmasin).
 */
export function landingHref(
  next: string | null,
  groups: readonly NavGroup[],
  access: AccessInfo,
  fallback = "/profile",
): string {
  if (next) {
    const item = findNavItem(groups, next.split(/[?#]/)[0] ?? next);
    if (!item || isItemVisible(item, access)) return next;
  }
  return firstVisibleHref(groups, access) ?? fallback;
}

/** Joriy yo'l qaysi menyu elementiga tegishli (eng uzun mos prefiks). */
export function findNavItem(groups: readonly NavGroup[], pathname: string): NavItem | null {
  let best: NavItem | null = null;
  for (const g of groups) {
    for (const item of g.items) {
      if (pathname === item.href || pathname.startsWith(item.href + "/")) {
        if (!best || item.href.length > best.href.length) best = item;
      }
    }
  }
  return best;
}
