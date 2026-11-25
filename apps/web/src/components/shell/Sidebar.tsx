"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { useI18n } from "@/i18n/I18nProvider";
import { NAV } from "@/nav/config";
import { filterNav, findNavItem } from "@/nav/filter";
import { NavIcon } from "@/nav/icons";
import { cn } from "@/lib/utils";

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { access, me } = useAuth();
  const { t } = useI18n();
  const pathname = usePathname();
  const groups = React.useMemo(() => filterNav(NAV, access), [access]);
  const active = findNavItem(groups, pathname);

  return (
    <nav aria-label={t("shell.mainNav")} className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-primary to-[oklch(0.55_0.17_290)] text-sm font-bold text-white shadow-md shadow-black/30"
        >
          {(me?.tenant.name ?? "·").trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{me?.tenant.name}</p>
          <p className="truncate text-xs text-sidebar-foreground/70">{t("shell.product")}</p>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {groups.map((group) => (
          <div key={group.key} className="mb-4">
            <p className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/50">
              {t(group.label)}
            </p>
            <ul>
              {group.items.map((item) => {
                const isActive = active?.key === item.key;
                return (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "relative flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
                        isActive
                          ? "bg-sidebar-accent font-medium text-white before:absolute before:inset-y-1.5 before:-left-2 before:w-[3px] before:rounded-full before:bg-primary"
                          : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-white",
                      )}
                    >
                      <NavIcon name={item.icon} className="size-4 shrink-0" />
                      <span className="truncate">{t(item.label)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
