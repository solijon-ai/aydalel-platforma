"use client";

import {
  ArrowRightLeft,
  CheckSquare,
  Circle,
  FileText,
  MessageSquare,
  Phone,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import type { TimelineEntry } from "@/api/types";
import { useI18n } from "@/i18n/I18nProvider";
import { formatMoney, type UiLang } from "@/lib/money";
import { DateText } from "./display";

const ICONS: Record<string, typeof Circle> = {
  deal: ShoppingBag,
  task: CheckSquare,
  message: MessageSquare,
  conversation: MessageSquare,
  call: Phone,
  payment: Wallet,
  quote: FileText,
  stage: ArrowRightLeft,
};

const LINKS: Record<string, (id: string) => string> = {
  deal: (id) => `/deals/${id}`,
  contact: (id) => `/contacts/${id}`,
  company: (id) => `/companies/${id}`,
  conversation: (id) => `/inbox?conversation=${id}`,
};

/** Sarlavha faqat summadan iborat bo'lsa ("660000.00 UZS") — interfeys formatida. */
const MONEY_TITLE = /^(-?\d+(?:\.\d+)?) ([A-Z]{3})$/;

export function timelineTitle(title: string, lang: UiLang): string {
  const m = MONEY_TITLE.exec(title);
  return m ? formatMoney(m[1], m[2], lang) : title;
}

export function Timeline({ entries }: { entries: readonly TimelineEntry[] }) {
  const { te, lang } = useI18n();
  return (
    <ol className="relative flex flex-col gap-4 border-l pl-5">
      {entries.map((e, i) => {
        const Icon = ICONS[e.object_type] ?? ICONS[e.kind] ?? Circle;
        const href = LINKS[e.object_type]?.(e.object_id);
        return (
          <li key={`${e.object_id}-${e.at}-${i}`} className="relative">
            <span className="absolute -left-[1.85rem] top-0.5 flex size-5 items-center justify-center rounded-full border bg-card">
              <Icon className="size-3 text-muted-foreground" aria-hidden />
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2 text-sm [overflow-wrap:anywhere]">
              {href ? (
                <Link href={href} className="font-medium text-primary hover:underline">
                  {timelineTitle(e.title, lang)}
                </Link>
              ) : (
                <span className="font-medium">{timelineTitle(e.title, lang)}</span>
              )}
              <span className="text-xs text-muted-foreground">{te("timeline", e.kind)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              <DateText value={e.at} time />
            </p>
          </li>
        );
      })}
    </ol>
  );
}
