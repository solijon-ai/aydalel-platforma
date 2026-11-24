"use client";

import { Languages } from "lucide-react";
import { useI18n, isUiLang, LANGS } from "@/i18n/I18nProvider";
import { cn } from "@/lib/utils";

const LABELS: Record<string, string> = { uz: "O'zbekcha", ru: "Русский", en: "English" };

export function LanguageSwitcher({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <label className={cn("relative inline-flex items-center", className)}>
      <span className="sr-only">{t("shell.language")}</span>
      <Languages
        className="pointer-events-none absolute left-2 size-4 text-muted-foreground"
        aria-hidden
      />
      <select
        value={lang}
        onChange={(e) => {
          if (isUiLang(e.target.value)) setLang(e.target.value);
        }}
        className="h-9 rounded-md border border-input bg-card pl-8 pr-2 text-sm"
      >
        {LANGS.map((l) => (
          <option key={l} value={l}>
            {LABELS[l]}
          </option>
        ))}
      </select>
    </label>
  );
}
