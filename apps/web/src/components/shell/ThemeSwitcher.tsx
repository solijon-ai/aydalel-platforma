"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import * as React from "react";
import { useI18n } from "@/i18n/I18nProvider";
import {
  readThemeChoice,
  setThemeChoice,
  subscribeTheme,
  THEMES,
  type ThemeChoice,
} from "@/lib/theme";
import { cn } from "@/lib/utils";

const ICONS = { system: Monitor, light: Sun, dark: Moon } as const;
const LABEL_KEYS = {
  system: "shell.themeSystem",
  light: "shell.themeLight",
  dark: "shell.themeDark",
} as const;

/** Kun / tun / avtomatik rejim — uch tugmali almashtirgich. */
export function ThemeSwitcher({ className }: { className?: string }) {
  const { t } = useI18n();
  const choice = React.useSyncExternalStore<ThemeChoice>(
    subscribeTheme,
    readThemeChoice,
    () => "system",
  );
  return (
    <div
      role="radiogroup"
      aria-label={t("shell.theme")}
      className={cn(
        "inline-flex h-9 items-center rounded-md border border-input bg-card p-0.5",
        className,
      )}
    >
      {THEMES.map((value) => {
        const Icon = ICONS[value];
        const active = value === choice;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            title={t(LABEL_KEYS[value])}
            onClick={() => setThemeChoice(value)}
            className={cn(
              "inline-flex size-8 items-center justify-center rounded-[5px] text-muted-foreground transition-colors hover:text-foreground",
              active && "bg-accent text-accent-foreground shadow-sm",
            )}
          >
            <Icon className="size-4" aria-hidden />
            <span className="sr-only">{t(LABEL_KEYS[value])}</span>
          </button>
        );
      })}
    </div>
  );
}
