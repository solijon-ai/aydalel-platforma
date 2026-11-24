import { can, canAny, moduleEnabled, type AccessInfo } from "@/lib/permissions";
import type { NavGroup, NavItem } from "./types";

export function isItemVisible(item: NavItem, access: AccessInfo): boolean {
  if (!moduleEnabled(access, item.module)) return false;
  if (item.anyOf && item.anyOf.length > 0 && !canAny(access, item.anyOf)) return false;
  if (item.allOf && !item.allOf.every((p) => can(access, p))) return false;
  return true;
}

/** Foydalanuvchiga ko'rinadigan bo'limlar (bo'sh guruhlar tashlab ketiladi). */
export function filterNav(groups: readonly NavGroup[], access: AccessInfo): NavGroup[] {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => isItemVisible(i, access)) }))
    .filter((g) => g.items.length > 0);
}

/** Kirgandan keyin birinchi ochiladigan sahifa. */
export function firstVisibleHref(groups: readonly NavGroup[], access: AccessInfo): string | null {
  for (const g of filterNav(groups, access)) {
    const first = g.items[0];
    if (first) return first.href;
  }
  return null;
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
