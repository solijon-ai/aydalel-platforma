"use client";

import { useEffect, useSyncExternalStore } from "react";

import { ERROR_LABELS } from "@/lib/i18n/dictionaries/errors";
import { DEFAULT_LOCALE, splitLocalePath, type Locale } from "@/lib/i18n/locales";

const noopSubscribe = () => () => undefined;

function localeFromLocation(): Locale {
  return splitLocalePath(window.location.pathname).locale ?? DEFAULT_LOCALE;
}

const BUTTON = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 48,
  padding: "0 24px",
  borderRadius: 999,
  font: "600 16px/1 system-ui, sans-serif",
  textDecoration: "none",
  cursor: "pointer",
} as const;

/**
 * Ildiz layout'ning o'zi yiqilganda (sarlavha/footer ham chizilmaydi) — mustaqil hujjat: global
 * uslublar va shriftlarsiz, ichki uslublar bilan (saytning qorong'i "kino" ko'rinishida). Til
 * manzildan olinadi (`/ru/...`).
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const lang = useSyncExternalStore(noopSubscribe, localeFromLocation, () => DEFAULT_LOCALE);
  const labels = ERROR_LABELS[lang];
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang={lang}>
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: 24,
          background: "#121417",
          color: "#ece6dc",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
          textAlign: "center",
        }}
      >
        <title>{labels.errorTitle}</title>
        <main role="alert" style={{ maxWidth: 560 }}>
          <h1 style={{ margin: 0, fontSize: "clamp(2rem, 6vw, 3rem)", fontWeight: 600 }}>
            {labels.errorTitle}
          </h1>
          <p style={{ margin: "16px 0 32px", fontSize: 18, lineHeight: 1.6, color: "#c9ced4" }}>
            {labels.errorText}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
            <button
              type="button"
              onClick={() => retry()}
              style={{ ...BUTTON, border: 0, background: "#8a5826", color: "#ffffff" }}
            >
              {labels.retry}
            </button>
            <a
              href={`/${lang}`}
              style={{ ...BUTTON, border: "1px solid rgb(255 255 255 / 0.3)", color: "#ece6dc" }}
            >
              {labels.home}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
