"use client";

import * as React from "react";
import { useResourceAll } from "@/api/hooks";
import type { ListParams, ResourceKey } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { canReadRef, refLabel } from "./refs";

/** "a, b" → ["a", "b"] (forma qiymati — vergul bilan ajratilgan satr, `tags` turi kabi). */
export function splitCodes(value: string): string[] {
  return value
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

export function toggleCode(value: string, code: string): string {
  const list = splitCodes(value);
  return (list.includes(code) ? list.filter((c) => c !== code) : [...list, code]).join(", ");
}

/**
 * Bir nechta qiymatni ro'yxatdan tanlash (kod yoki ID'ni qo'lda yozish o'rniga).
 * Variantlar — tayyor ro'yxat (`options`, tarjimasi `enumGroup`) yoki ma'lumotnoma (`resource`).
 * Ro'yxatda yo'q, lekin avval saqlangan qiymatlar ham ko'rinadi (o'chirib tashlash mumkin).
 */
export function MultiChoice({
  id,
  value,
  onChange,
  options,
  enumGroup,
  resource,
  valueKey = "id",
  params,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options?: readonly string[];
  enumGroup?: string;
  resource?: ResourceKey;
  valueKey?: "id" | "code";
  params?: ListParams;
  disabled?: boolean;
}) {
  const { t, te, lang } = useI18n();
  const { can } = useAuth();
  const allowed = !resource || canReadRef(resource, can);
  const query = useResourceAll(resource ?? ("units" as ResourceKey), params, {
    enabled: Boolean(resource) && allowed,
  });
  const selected = splitCodes(value);

  const choices = React.useMemo(() => {
    const list: { code: string; label: string }[] = [];
    if (resource) {
      for (const row of (query.data ?? []) as Record<string, unknown>[]) {
        const code = String(row[valueKey] ?? "");
        if (code) list.push({ code, label: refLabel(resource, row, lang) });
      }
    } else {
      for (const code of options ?? []) {
        list.push({ code, label: enumGroup ? te(enumGroup, code) : code });
      }
    }
    return list;
  }, [resource, query.data, valueKey, options, enumGroup, te, lang]);

  if (resource && allowed && query.isPending) return <Spinner className="justify-start py-2" />;

  const known = new Set(choices.map((c) => c.code));
  const orphans = selected.filter((code) => !known.has(code));
  const all = [...choices, ...orphans.map((code) => ({ code, label: code.slice(0, 12) }))];

  if (all.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("common.empty")}</p>;
  }
  return (
    <div id={id} role="group" className="flex flex-wrap gap-1.5">
      {all.map((choice) => {
        const on = selected.includes(choice.code);
        return (
          <button
            key={choice.code}
            type="button"
            role="checkbox"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(toggleCode(value, choice.code))}
            className={cn(
              "rounded-md border px-2.5 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-60",
              on
                ? "border-primary bg-primary/15 font-medium text-foreground"
                : "bg-card text-muted-foreground hover:bg-muted",
            )}
          >
            {choice.label}
          </button>
        );
      })}
    </div>
  );
}
