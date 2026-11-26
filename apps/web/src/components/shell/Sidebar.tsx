"use client";

import { ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { useI18n } from "@/i18n/I18nProvider";
import { NAV } from "@/nav/config";
import { filterNav, findNavItem, searchNav } from "@/nav/filter";
import { NavIcon } from "@/nav/icons";
import { cn } from "@/lib/utils";

const COLLAPSED_KEY = "panel.nav.collapsed";
/** Birinchi kirishda ochiq turadigan guruhlar; qolganlari yig'ilgan (ro'yxat bir ekranga sig'adi). */
const OPEN_BY_DEFAULT = new Set(["main", "sales"]);

function readCollapsed(keys: readonly string[]): Set<string> {
  try {
    const raw = localStorage.getItem(COLLAPSED_KEY);
    if (raw) {
      const list: unknown = JSON.parse(raw);
      if (Array.isArray(list)) return new Set(list.filter((k) => typeof k === "string"));
    }
  } catch {
    // Saqlab bo'lmasa — standart holat
  }
  return new Set(keys.filter((k) => !OPEN_BY_DEFAULT.has(k)));
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { access, me } = useAuth();
  const { t } = useI18n();
  const pathname = usePathname();
  const groups = React.useMemo(() => filterNav(NAV, access), [access]);
  const active = findNavItem(groups, pathname);
  const activeGroup = groups.find((g) => g.items.some((i) => i.key === active?.key))?.key;
  const [query, setQuery] = React.useState("");
  const [collapsed, setCollapsed] = React.useState<Set<string> | null>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);

  // Yig'ilgan guruhlar brauzerda saqlanadi (gidratsiyadan keyin o'qiladi)
  React.useEffect(() => {
    const frame = requestAnimationFrame(() =>
      setCollapsed(readCollapsed(groups.map((g) => g.key))),
    );
    return () => cancelAnimationFrame(frame);
  }, [groups]);

  // Ctrl+K / ⌘K — menyu qidiruviga
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggle = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      } catch {
        // faqat shu sessiyada
      }
      return next;
    });
  };

  const searching = query.trim() !== "";
  const shown = searching ? searchNav(groups, query, (key) => t(key)) : groups;
  const first = searching ? shown[0]?.items[0] : undefined;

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
      <div className="px-2 pt-3">
        <label className="relative block">
          <span className="sr-only">{t("shell.navSearch")}</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-sidebar-foreground/50"
          />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder={t("shell.navSearch")}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQuery("");
              if (e.key === "Enter" && first) {
                // Birinchi natijaga o'tish — havolaning o'zi bosiladi (Next marshrutlash)
                document.querySelector<HTMLAnchorElement>(`nav a[href="${first.href}"]`)?.click();
                setQuery("");
              }
            }}
            className="h-8 w-full rounded-md border border-white/10 bg-white/5 pl-8 pr-12 text-sm text-white placeholder:text-sidebar-foreground/50 focus-visible:border-primary focus-visible:outline-none"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-white/15 px-1 text-[10px] text-sidebar-foreground/50">
            Ctrl K
          </kbd>
        </label>
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {searching && shown.length === 0 ? (
          <p className="px-2 py-4 text-sm text-sidebar-foreground/60">{t("shell.navNoResults")}</p>
        ) : null}
        {shown.map((group) => {
          // Qidiruvda va joriy sahifa guruhi doim ochiq
          const open =
            searching || group.key === activeGroup || !(collapsed?.has(group.key) ?? false);
          const panelId = `nav-group-${group.key}`;
          return (
            <div key={group.key} className="mb-2">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => toggle(group.key)}
                className="flex w-full items-center justify-between rounded px-2 py-1.5 text-[11px] font-medium uppercase tracking-wider text-sidebar-foreground/50 hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
              >
                <span>{t(group.label)}</span>
                <ChevronDown
                  aria-hidden
                  className={cn("size-3.5 transition-transform", !open && "-rotate-90")}
                />
              </button>
              <ul id={panelId} hidden={!open}>
                {group.items.map((item) => {
                  const isActive = active?.key === item.key;
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        onClick={() => {
                          setQuery("");
                          onNavigate?.();
                        }}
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
          );
        })}
      </div>
    </nav>
  );
}
