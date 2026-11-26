"use client";

import { AlertTriangle } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/I18nProvider";

/** Sahifa chizilishida xato: butun panel oqarib qolmaydi — menyu joyida, qayta urinish mumkin. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useI18n();
  React.useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-20 text-center">
      <AlertTriangle className="size-10 text-destructive" aria-hidden />
      <p className="text-lg font-semibold">{t("error.pageTitle")}</p>
      <p className="max-w-md text-sm text-muted-foreground">{t("error.pageHint")}</p>
      <Button variant="outline" onClick={reset}>
        {t("common.retry")}
      </Button>
    </div>
  );
}
