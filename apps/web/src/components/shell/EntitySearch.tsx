"use client";

import { useQuery } from "@tanstack/react-query";
import { FileSearch, Handshake, Loader2, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { formatMoney, signOf } from "@/lib/money";
import { formatPhone } from "@/lib/phone";

type SearchHit = S["SearchHitOut"];
type SearchResult = S["SearchOut"];

/** Server bilan bir xil: bundan qisqa so'rov yuborilmaydi. */
export const ENTITY_SEARCH_MIN = 2;
const SEARCH_PERMISSIONS = ["crm.read", "deals.read", "radar.read"] as const;

interface Group {
  key: "contacts" | "deals" | "tenders";
  label: MessageKey;
  icon: LucideIcon;
  href: (id: string) => string;
}

const GROUPS: readonly Group[] = [
  { key: "contacts", label: "nav.contacts", icon: UserRound, href: (id) => `/contacts/${id}` },
  { key: "deals", label: "nav.deals", icon: Handshake, href: (id) => `/deals/${id}` },
  { key: "tenders", label: "nav.tenders", icon: FileSearch, href: (id) => `/tenders/${id}` },
];

function useDebounced(value: string, ms: number): string {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/** Natijalar tartibi bo'yicha havolalar (Enter — birinchisiga o'tish uchun). */
export function entityHrefs(data: SearchResult | undefined): string[] {
  if (!data) return [];
  return GROUPS.flatMap((g) => (data[g.key] ?? []).map((hit) => g.href(hit.id)));
}

/**
 * Ctrl+K qidiruvi: mijoz (ism, telefon), bitim va tender bo'yicha. Server ruxsat doirasini
 * hisobga oladi (menejer — faqat o'z mijozlari). Natija bo'lmasa — hech narsa chiqmaydi.
 */
export function useEntitySearch(query: string) {
  const { can } = useAuth();
  const allowed = SEARCH_PERMISSIONS.some((p) => can(p));
  const q = useDebounced(query.trim(), 250);
  const enabled = allowed && q.length >= ENTITY_SEARCH_MIN;
  const result = useQuery({
    queryKey: ["search", q],
    queryFn: ({ signal }) =>
      unwrap(api.GET("/api/v1/search", { params: { query: { q } }, signal })),
    enabled,
    staleTime: 30_000,
  });
  return {
    enabled,
    // Yozish davom etayotganda eski natija ko'rsatiladi, yangisi kelguncha belgi aylanadi
    pending: enabled && (result.isFetching || q !== query.trim()),
    data: enabled ? result.data : undefined,
  };
}

export function EntitySearchResults({
  data,
  pending,
  onNavigate,
  sectionsFollow,
}: {
  data: SearchResult | undefined;
  pending: boolean;
  onNavigate: () => void;
  /** Ostida menyu bo'limlari ham bor — ularga sarlavha qo'yiladi */
  sectionsFollow: boolean;
}) {
  const { t, lang } = useI18n();
  const groups = GROUPS.map((g) => ({ ...g, hits: data?.[g.key] ?? [] })).filter(
    (g) => g.hits.length > 0,
  );
  if (groups.length === 0) {
    return pending ? (
      <p className="flex items-center gap-2 px-2 py-2 text-xs text-sidebar-foreground/60">
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        {t("search.searching")}
      </p>
    ) : null;
  }
  const subtitle = (g: Group, hit: SearchHit): string | null => {
    if (g.key === "contacts") return hit.subtitle ? formatPhone(hit.subtitle) : null;
    if (g.key === "deals") {
      const money =
        hit.amount && signOf(hit.amount) !== 0 ? formatMoney(hit.amount, hit.currency, lang) : null;
      return [money, hit.subtitle].filter(Boolean).join(" · ") || null;
    }
    return hit.subtitle ?? null;
  };
  return (
    <div className="mb-3" aria-busy={pending}>
      {groups.map((g) => (
        <div key={g.key} className="mb-2">
          <p className="px-2 py-1 text-xs font-semibold tracking-wide text-sidebar-foreground/70">
            {t(g.label)}
          </p>
          <ul className="flex flex-col gap-0.5">
            {g.hits.map((hit) => {
              const Icon = g.icon;
              const sub = subtitle(g, hit);
              return (
                <li key={hit.id}>
                  <Link
                    href={g.href(hit.id)}
                    onClick={onNavigate}
                    className="group flex items-center gap-3 rounded-xl px-2 py-1.5 text-[13.5px] text-sidebar-foreground/80 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:bg-white/[0.08] focus-visible:outline-none"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/[0.05] text-sidebar-foreground/70 group-hover:bg-white/10 group-hover:text-white">
                      <Icon className="size-[15px]" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{hit.title}</span>
                      {sub ? (
                        <span className="block truncate text-[11px] text-sidebar-foreground/55 tabular-nums">
                          {sub}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {sectionsFollow ? (
        <p className="px-2 pb-1 pt-2 text-xs font-semibold tracking-wide text-sidebar-foreground/70">
          {t("search.sections")}
        </p>
      ) : null}
    </div>
  );
}
