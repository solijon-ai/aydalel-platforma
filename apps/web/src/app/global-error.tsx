"use client";

import * as React from "react";
import { detectUiLang } from "@/i18n/detect";
import { en } from "@/i18n/en";
import { ru } from "@/i18n/ru";
import { uz } from "@/i18n/uz";
import { zh } from "@/i18n/zh";

const MESSAGES = { uz, ru, en, zh };

/** Ildiz layout'ning o'zi yiqilsa (provayderlar ham yo'q): eng sodda, bog'liqliksiz sahifa. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error(error);
  }, [error]);
  const lang = detectUiLang(typeof navigator === "undefined" ? null : navigator.languages);
  const t = MESSAGES[lang];
  return (
    <html lang={lang}>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#0f1115",
          color: "#e6e8eb",
          textAlign: "center",
          padding: 24,
        }}
      >
        <div>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>{t["error.pageTitle"]}</h1>
          <p style={{ opacity: 0.7, maxWidth: 420, margin: "0 auto 16px" }}>
            {t["error.pageHint"]}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              padding: "8px 16px",
              borderRadius: 6,
              border: "1px solid #3a3f47",
              background: "transparent",
              color: "inherit",
              cursor: "pointer",
            }}
          >
            {t["common.retry"]}
          </button>
        </div>
      </body>
    </html>
  );
}
