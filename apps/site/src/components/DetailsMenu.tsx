"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Ochiladigan menyu (`<details>` — JS'siz ham ishlaydi). JS bilan: havola tanlanganda, tashqariga
 * bosilganda, fokus tashqariga chiqqanda va Escape bosilganda yopiladi (Escape fokusni tugmaga
 * qaytaradi).
 */
export function DetailsMenu({
  summary,
  summaryLabel,
  summaryClassName,
  className,
  onOpen,
  children,
}: {
  summary: ReactNode;
  /** Tugmaning ekran o'quvchi uchun nomi (matni tushunarsiz bo'lsa, masalan "UZ"). */
  summaryLabel?: string;
  summaryClassName?: string;
  className?: string;
  /** Menyu ochilganda (masalan, havolalarni joriy manzilga moslash uchun). */
  onOpen?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const details = ref.current;
    if (!details) return;
    const close = (returnFocus: boolean) => {
      if (!details.open) return;
      details.open = false;
      if (returnFocus) details.querySelector("summary")?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !details.contains(event.target)) close(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && details.open) {
        event.stopPropagation();
        close(true);
      }
    };
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget;
      if (next instanceof Node && !details.contains(next)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    details.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      details.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return (
    <details
      ref={ref}
      className={className}
      onToggle={(event) => {
        if (event.currentTarget.open) onOpen?.();
      }}
      onClick={(event) => {
        // Havola tanlandi — menyu yopiladi (bir sahifadagi #bo'limga o'tganda ham ochiq qolmaydi)
        if (event.target instanceof Element && event.target.closest("a") && ref.current) {
          ref.current.open = false;
        }
      }}
    >
      <summary aria-label={summaryLabel} className={summaryClassName}>
        {summary}
      </summary>
      {children}
    </details>
  );
}
