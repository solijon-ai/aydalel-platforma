"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, Languages } from "lucide-react";
import { useI18n, LANGS } from "@/i18n/I18nProvider";
import type { UiLang } from "@/lib/money";
import { Flag } from "@/components/ui/flag";
import { cn } from "@/lib/utils";

/** Har til o'z nomi bilan (foydalanuvchi o'z tilini tanib olishi uchun) va qisqa kod. */
const LANG_INFO: Record<UiLang, { name: string; native: string; code: string }> = {
  uz: {
    name: "O'zbekcha",
    native: "Oʻzbek tili",
    code: "UZ",
  },
  ru: {
    name: "Русский",
    native: "Русский язык",
    code: "RU",
  },
  en: {
    name: "English",
    native: "English",
    code: "EN",
  },
  zh: {
    name: "中文",
    native: "简体中文",
    code: "ZH",
  },
};

export function LanguageSwitcher({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  const current = LANG_INFO[lang];
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={t("shell.language")}
        className={cn(
          "group inline-flex h-9 items-center gap-2 rounded-full border border-input bg-card pl-1 pr-2.5 text-sm font-medium shadow-xs transition-all hover:border-primary/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25 data-[state=open]:border-primary/50",
          className,
        )}
      >
        <Flag lang={lang} className="size-7" />
        <span className="hidden sm:inline">{current.name}</span>
        <ChevronDown
          aria-hidden
          className="size-3.5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 w-56 animate-fade-up rounded-2xl border bg-card p-1.5 shadow-xl"
        >
          <DropdownMenu.Label className="flex items-center gap-2 px-2.5 pb-1.5 pt-1 text-xs text-muted-foreground">
            <Languages className="size-3.5" aria-hidden />
            {t("shell.language")}
          </DropdownMenu.Label>
          <DropdownMenu.RadioGroup value={lang} onValueChange={(v) => setLang(v as UiLang)}>
            {LANGS.map((l) => {
              const info = LANG_INFO[l];
              return (
                <DropdownMenu.RadioItem
                  key={l}
                  value={l}
                  className="flex cursor-pointer select-none items-center gap-3 rounded-xl px-2.5 py-2 text-sm outline-none transition-colors data-[highlighted]:bg-muted data-[state=checked]:bg-accent"
                >
                  <Flag lang={l} className="size-8" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{info.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {info.native} · {info.code}
                    </span>
                  </span>
                  <DropdownMenu.ItemIndicator>
                    <Check className="size-4 text-primary" aria-hidden />
                  </DropdownMenu.ItemIndicator>
                </DropdownMenu.RadioItem>
              );
            })}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
