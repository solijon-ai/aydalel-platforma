"use client";

/**
 * Valyuta nomi: kod emas, odam o'qiydigan nom ("So'm", "AQSh dollari") — tarjima
 * `enum.currency.<KOD>` dan, noma'lum valyutada kodning o'zi.
 */
import { useI18n } from "@/i18n/I18nProvider";
import { CURRENCIES } from "@/lib/enums";

/** Tanlash ro'yxati: odatiy valyutalar + joriy qiymat (ro'yxatda bo'lmasa ham yo'qolmaydi). */
export function currencyChoices(current?: string | null): string[] {
  const list: string[] = [...CURRENCIES];
  if (current && !list.includes(current)) list.unshift(current);
  return list;
}

/** "So'm (UZS)" ko'rinishidagi yorliq. */
export function useCurrencyLabel(): (code: string | null | undefined) => string {
  const { te } = useI18n();
  return (code) => {
    if (!code) return "—";
    const name = te("currency", code);
    return name === code ? code : `${name} (${code})`;
  };
}

export function CurrencyName({ code }: { code: string | null | undefined }) {
  const { te } = useI18n();
  if (!code) return <>—</>;
  const name = te("currency", code);
  return (
    <span className="whitespace-nowrap">
      {name}
      {name !== code ? <span className="ml-1 text-xs text-muted-foreground">{code}</span> : null}
    </span>
  );
}
