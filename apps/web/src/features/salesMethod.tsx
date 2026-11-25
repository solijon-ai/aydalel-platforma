"use client";

import { Check, X } from "lucide-react";
import { useI18n } from "@/i18n/I18nProvider";

/** Suhbat bahosi: qaysi skript qadamlari bajarilgan (CLOSER yoki playbook kodlari). */
export function StepMarks({ steps }: { steps: Record<string, boolean> | null | undefined }) {
  const { tx } = useI18n();
  const entries = Object.entries(steps ?? {});
  if (entries.length === 0) return <>—</>;
  return (
    <span className="flex flex-wrap gap-1">
      {entries.map(([code, done]) => (
        <span
          key={code}
          className={
            done
              ? "inline-flex items-center gap-0.5 rounded bg-success/15 px-1.5 py-0.5 text-xs text-success"
              : "inline-flex items-center gap-0.5 rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive"
          }
          title={tx(`closer.${code}`, undefined, code)}
        >
          {done ? <Check className="size-3" aria-hidden /> : <X className="size-3" aria-hidden />}
          {tx(`closer.${code}`, undefined, code)}
        </span>
      ))}
    </span>
  );
}
