"use client";

import { useEffect } from "react";

import { ErrorView } from "@/components/ErrorViews";

/** Sahifa render xatosi: sayt qobig'i qoladi, tashrifchi tilida xabar va "Qayta urinish". */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Sentry ulanganida shu yerdan yuboriladi; hozircha brauzer konsoliga
    console.error(error);
  }, [error]);
  return <ErrorView retry={retry} />;
}
