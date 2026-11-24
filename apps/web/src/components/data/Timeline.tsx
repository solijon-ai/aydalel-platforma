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

export function Timeline({ entries }: { entries: readonly TimelineEntry[] }) {
  const { te } = useI18n();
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
                  {e.title}
                </Link>
              ) : (
                <span className="font-medium">{e.title}</span>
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
