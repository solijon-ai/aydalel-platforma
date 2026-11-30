"use client";

import { useI18n } from "@/i18n/I18nProvider";

/**
 * To'liq ekranli yuklanish: sessiya tekshirilayotganda va sahifa kompilyatsiya/yuklanayotganda.
 * Logotip atrofida aylanuvchi halqa va pastda yugurib turgan chiziq — "ilova ishlayapti" hissi.
 */
export function PageLoader() {
  const { t } = useI18n();
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[80] grid place-items-center bg-background"
    >
      <div className="flex flex-col items-center gap-6">
        <div className="relative grid size-20 place-items-center">
          <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-primary/15 border-t-primary [animation-duration:900ms]" />
          <span className="absolute inset-2 animate-spin rounded-full border-2 border-transparent border-b-[var(--color-tone-teal)] [animation-direction:reverse] [animation-duration:1400ms]" />
          <span className="grid size-11 animate-pulse place-items-center rounded-2xl bg-gradient-to-br from-primary to-[var(--color-brand-deep)] text-lg font-bold text-primary-foreground shadow-lg">
            {t("shell.product").charAt(0)}
          </span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <p className="text-sm font-medium">{t("shell.product")}</p>
          <div className="relative h-1 w-40 overflow-hidden rounded-full bg-muted">
            <span className="absolute inset-y-0 left-0 w-1/3 animate-[top-progress_1.1s_ease-in-out_infinite] rounded-full bg-primary" />
          </div>
          <p className="text-xs text-muted-foreground">{t("common.loading")}</p>
        </div>
      </div>
    </div>
  );
}
