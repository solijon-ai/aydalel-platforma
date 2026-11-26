"use client";

import { useSyncExternalStore } from "react";

import { isThemeChoice, nextTheme, resolveTheme, THEME_KEY, type ThemeChoice } from "@/lib/theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();

function read(): ThemeChoice {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return isThemeChoice(value) ? value : "system";
  } catch {
    return "system";
  }
}

function apply(choice: ThemeChoice) {
  const dark = resolveTheme(choice, matchMedia(DARK_QUERY).matches) === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

function subscribe(callback: () => void) {
  const media = matchMedia(DARK_QUERY);
  const onSystem = () => {
    apply(read());
    callback();
  };
  listeners.add(callback);
  media.addEventListener("change", onSystem);
  return () => {
    listeners.delete(callback);
    media.removeEventListener("change", onSystem);
  };
}

export interface ThemeLabels {
  label: string;
  system: string;
  light: string;
  dark: string;
}

/** Kun / tun / avtomatik — bitta tugma, har bosishda keyingi rejim. */
export function ThemeToggle({ labels }: { labels: ThemeLabels }) {
  const choice = useSyncExternalStore(subscribe, read, () => "system" as ThemeChoice);
  const current = labels[choice];
  return (
    <button
      type="button"
      onClick={() => {
        const next = nextTheme(choice);
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {
          // Saqlab bo'lmasa — faqat shu sahifada
        }
        apply(next);
        listeners.forEach((l) => l());
      }}
      aria-label={`${labels.label}: ${current}`}
      title={`${labels.label}: ${current}`}
      className="inline-flex size-10 items-center justify-center rounded-md border border-white/20 text-white/85 transition hover:bg-white/10 hover:text-white"
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="size-[18px]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {choice === "light" ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        ) : choice === "dark" ? (
          <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="8.5" />
            <path d="M12 3.5v17" />
            <path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" stroke="none" />
          </>
        )}
      </svg>
    </button>
  );
}
