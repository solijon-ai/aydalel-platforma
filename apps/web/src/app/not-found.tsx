"use client";

import { Compass } from "lucide-react";
import Link from "next/link";
import { useI18n } from "@/i18n/I18nProvider";

/** Noma'lum manzil: foydalanuvchi tilida, panelga qaytish havolasi bilan. */
export default function NotFound() {
  const { t } = useI18n();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <Compass className="size-10 text-muted-foreground" aria-hidden />
      <h1 className="text-xl font-semibold">{t("error.notFound")}</h1>
      <p className="max-w-md text-sm text-muted-foreground">{t("error.notFoundHint")}</p>
      <Link
        href="/"
        className="rounded-md border bg-card px-4 py-2 text-sm font-medium shadow-xs hover:bg-muted"
      >
        {t("error.goHome")}
      </Link>
    </main>
  );
}
