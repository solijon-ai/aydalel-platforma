"use client";

/**
 * Mijoz turlari shu kompaniyaning shablon/sozlamasidan (`GET /meta/contact-kinds`) — kodda
 * Aydalel ro'yxati yo'q. Tarjima: sozlamadagi nom → `enum.contactKind.<kod>` → kodning o'zi.
 */
import { useQuery } from "@tanstack/react-query";
import * as React from "react";
import { request } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { useI18n } from "@/i18n/I18nProvider";
import type { UiLang } from "@/lib/money";

export interface ContactKind {
  code: string;
  name?: Record<string, string> | null;
}

export interface ContactKindOptions {
  options: string[];
  labels: Record<string, string>;
}

/** Kodlar va yorliqlar (sozlamada nom bo'lsa — joriy til, keyin uz, keyin birinchisi). */
export function contactKindOptions(
  kinds: readonly ContactKind[],
  lang: UiLang,
): ContactKindOptions {
  const options: string[] = [];
  const labels: Record<string, string> = {};
  for (const kind of kinds) {
    if (!kind.code || options.includes(kind.code)) continue;
    options.push(kind.code);
    const name = kind.name ?? {};
    const label = name[lang] || name.uz || Object.values(name).find(Boolean);
    if (label) labels[kind.code] = label;
  }
  return { options, labels };
}

export function useContactKinds(): ContactKindOptions {
  const { lang } = useI18n();
  const { can } = useAuth();
  const enabled = can("crm.read");
  const query = useQuery({
    queryKey: ["meta", "contact-kinds"],
    queryFn: ({ signal }) => request<ContactKind[]>("GET", "/meta/contact-kinds", { signal }),
    enabled,
    staleTime: 10 * 60_000,
  });
  return React.useMemo(() => contactKindOptions(query.data ?? [], lang), [query.data, lang]);
}

/** Turi kodidan yorliq: sozlamadagi nom yoki umumiy tarjima (`enum.contactKind.*`). */
export function useContactKindLabel(): (code: string | null | undefined) => string {
  const { te } = useI18n();
  const { labels } = useContactKinds();
  return React.useCallback(
    (code) => (code ? labels[code] || te("contactKind", code) : "—"),
    [labels, te],
  );
}

/** Mijoz turi yorlig'i (JSX ichida, hook chaqirmasdan ishlatish uchun). */
export function ContactKindName({ code }: { code: string | null | undefined }) {
  const label = useContactKindLabel();
  return <>{label(code)}</>;
}
