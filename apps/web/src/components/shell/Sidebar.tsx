"use client";

import { ChevronDown, Search, Settings2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { Avatar } from "@/components/ui/avatar";
import { EntitySearchResults, entityHrefs, useEntitySearch } from "./EntitySearch";
import { useI18n } from "@/i18n/I18nProvider";
import { NAV } from "@/nav/config";
import { filterNav, findNavItem, searchNav } from "@/nav/filter";
import { NavIcon } from "@/nav/icons";
import { cn } from "@/lib/utils";

// v2: menyu guruhlari qayta tuzildi — hamma yangi standart holatdan boshlaydi
const COLLAPSED_KEY = "panel.nav.collapsed.v2";
/** Birinchi kirishda ochiq turadigan guruhlar (kundalik ish); qolganlari yig'ilgan — guruh nomini
 *  bosib ochiladi. Ro'yxat bir ekranga sig'adi. */
const OPEN_BY_DEFAULT = new Set(["main", "sales", "radar"]);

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
  const { t, te } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const groups = React.useMemo(() => filterNav(NAV, access), [access]);
  // Logotip faqat to'liq havola bo'lsa (ommaviy media manzili sozlangan); aks holda — bosh harf
  const logoUrl = /^https?:\/\//.test(me?.tenant.logo_url ?? "") ? me?.tenant.logo_url : null;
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

  // Ctrl+K / ⌘K — qidiruvga (menyu bo'limlari + mijoz, bitim, tender)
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
  const entities = useEntitySearch(query);
  const firstEntity = entityHrefs(entities.data)[0];

  return (
    <nav
      aria-label={t("shell.mainNav")}
      className="relative flex h-full flex-col overflow-hidden bg-[linear-gradient(180deg,var(--color-ink-2)_0%,var(--color-ink)_50%,var(--color-ink-deep)_100%)] text-sidebar-foreground"
    >
      {/* Fon nurlari */}
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-[var(--color-brand)]/30 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-32 -right-24 size-72 rounded-full bg-[var(--color-brand-deep)]/25 blur-3xl"
      />

      {/* Kompaniya */}
      <div className="relative px-3 pb-2 pt-4">
        <div className="flex items-center gap-3 rounded-2xl bg-white/[0.06] p-2.5 ring-1 ring-white/10">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- kompaniya logotipi (ommaviy fayl, kichik)
            <img
              src={logoUrl}
              alt=""
              className="size-10 shrink-0 rounded-xl bg-white object-contain p-1 shadow-lg shadow-black/30"
            />
          ) : (
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--color-brand)] to-[var(--color-brand-deep)] text-base font-bold text-white shadow-lg shadow-black/30"
            >
              {(me?.tenant.name ?? "·").trim().charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white" title={me?.tenant.name}>
              {me?.tenant.name}
            </p>
            <p
              className="line-clamp-2 text-[11px] leading-tight text-sidebar-foreground/60"
              title={t("shell.product")}
            >
              {t("shell.product")}
            </p>
          </div>
        </div>
      </div>

      {/* Qidiruv */}
      <div className="relative px-3 pb-1 pt-2">
        <label className="relative block">
          <span className="sr-only">{t("shell.navSearch")}</span>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-sidebar-foreground/50"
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
              } else if (e.key === "Enter" && firstEntity) {
                router.push(firstEntity);
                setQuery("");
                onNavigate?.();
              }
            }}
            className="h-9 w-full rounded-xl border border-white/10 bg-black/20 pl-9 pr-14 text-sm text-white transition-colors placeholder:text-sidebar-foreground/45 focus-visible:border-[var(--color-brand)] focus-visible:bg-black/30 focus-visible:outline-none"
          />
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-md bg-white/10 px-1.5 py-0.5 font-sans text-[10px] font-medium text-sidebar-foreground/60">
            Ctrl K
          </kbd>
        </label>
      </div>

      {/* Bo'limlar */}
      <div className="relative flex-1 overflow-y-auto px-3 py-3 [scrollbar-color:rgb(255_255_255/0.15)_transparent] [scrollbar-width:thin]">
        {searching ? (
          <EntitySearchResults
            data={entities.data}
            pending={entities.pending}
            sectionsFollow={shown.length > 0}
            onNavigate={() => {
              setQuery("");
              onNavigate?.();
            }}
          />
        ) : null}
        {searching &&
        shown.length === 0 &&
        !entities.pending &&
        entityHrefs(entities.data).length === 0 ? (
          <p className="px-2 py-4 text-sm text-sidebar-foreground/60">{t("shell.navNoResults")}</p>
        ) : null}
        {shown.map((group) => {
          // Qidiruvda va joriy sahifa guruhi doim ochiq
          const open =
            searching || group.key === activeGroup || !(collapsed?.has(group.key) ?? false);
          const panelId = `nav-group-${group.key}`;
          const hasActive = group.key === activeGroup;
          return (
            <div key={group.key} className="mb-3">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => toggle(group.key)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-semibold tracking-wide transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40",
                  hasActive ? "text-white" : "text-sidebar-foreground/70 hover:text-white",
                )}
              >
                <span className="truncate" title={t(group.label)}>
                  {t(group.label)}
                </span>
                {!open ? (
                  <span className="ml-auto rounded-full bg-white/10 px-1.5 text-[10px] font-medium tabular-nums text-sidebar-foreground/60">
                    {group.items.length}
                  </span>
                ) : null}
                <ChevronDown
                  aria-hidden
                  className={cn(
                    "size-3.5 shrink-0 transition-transform duration-200",
                    !open && "-rotate-90",
                  )}
                />
              </button>
              <ul id={panelId} hidden={!open} className="mt-0.5 flex flex-col gap-0.5">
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
                          "group relative flex items-center gap-3 rounded-xl px-2 py-1.5 text-[13.5px] transition-all duration-200",
                          isActive
                            ? "bg-gradient-to-r from-[var(--color-brand)] to-[var(--color-brand)] font-medium text-white shadow-lg shadow-black/25 ring-1 ring-white/15"
                            : "text-sidebar-foreground/80 hover:bg-white/[0.06] hover:text-white",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-7 shrink-0 place-items-center rounded-lg transition-colors",
                            isActive
                              ? "bg-white/20 text-white"
                              : "bg-white/[0.05] text-sidebar-foreground/70 group-hover:bg-white/10 group-hover:text-white",
                          )}
                        >
                          <NavIcon name={item.icon} className="size-[15px]" />
                        </span>
                        {/* Uzun nomlar (masalan, rus tilida) kesilmaydi: 2 qatorgacha, to'liq — title'da */}
                        <span className="line-clamp-2 leading-tight" title={t(item.label)}>
                          {t(item.label)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>

      {/* Foydalanuvchi */}
      {me ? (
        <div className="relative border-t border-white/10 p-3">
          <Link
            href="/profile"
            onClick={() => onNavigate?.()}
            className="flex items-center gap-3 rounded-2xl p-2 transition-colors hover:bg-white/[0.06]"
          >
            <Avatar name={me.display_name} className="size-9 text-xs ring-white/20" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-white">
                {me.display_name}
              </span>
              <span className="block truncate text-[11px] text-sidebar-foreground/60">
                {me.roles.map((r) => te("role", r)).join(", ")}
              </span>
            </span>
            <Settings2 className="size-4 text-sidebar-foreground/50" aria-hidden />
          </Link>
        </div>
      ) : null}
    </nav>
  );
}
