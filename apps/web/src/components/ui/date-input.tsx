"use client";

import { CalendarDays } from "lucide-react";
import * as React from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { Input } from "./input";

/** ISO (YYYY-MM-DD) → "25.11.2026". */
export function isoToDisplayDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}

/** "25.11.2026", "5.1.2026" yoki "25112026" → ISO; noto'g'ri yoki mavjud bo'lmagan sana — `null`. */
export function displayDateToIso(text: string): string | null {
  const clean = text.trim();
  const m =
    /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(clean) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(clean);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    year > 2200 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Yozish paytida nuqtalarni o'zi qo'yadi: "2511" → "25.11.", faqat raqam va nuqta qoladi. */
export function maskDateText(text: string): string {
  const raw = text.replace(/[^\d.]/g, "").slice(0, 10);
  if (raw.includes(".")) return raw;
  if (raw.length > 4) return `${raw.slice(0, 2)}.${raw.slice(2, 4)}.${raw.slice(4, 8)}`;
  if (raw.length > 2) return `${raw.slice(0, 2)}.${raw.slice(2)}`;
  return raw;
}

/**
 * Sana maydoni interfeys formatida (kk.oo.yyyy) — brauzer tiliga bog'liq emas. Qo'lda yozish
 * mumkin; taqvim tugmasi brauzerning o'z tanlagichini ochadi. Qiymat — ISO (YYYY-MM-DD) yoki "".
 */
export function DateInput({
  value,
  onChange,
  id,
  disabled,
  min,
  max,
  className,
  invalid,
  describedBy,
  ariaLabel,
}: {
  value: string | null | undefined;
  onChange: (iso: string) => void;
  id?: string;
  disabled?: boolean;
  min?: string;
  max?: string;
  className?: string;
  invalid?: boolean;
  describedBy?: string;
  ariaLabel?: string;
}) {
  const { t } = useI18n();
  const iso = (value ?? "").slice(0, 10);
  const [text, setText] = React.useState(() => isoToDisplayDate(iso));
  const [synced, setSynced] = React.useState(iso);
  // Tashqaridan qiymat o'zgarsa (forma tiklandi, taqvimdan tanlandi) — matn yangilanadi
  if (iso !== synced) {
    setSynced(iso);
    setText(isoToDisplayDate(iso));
  }
  const picker = React.useRef<HTMLInputElement>(null);
  const bad = text !== "" && displayDateToIso(text) === null;

  const within = (candidate: string) => (!min || candidate >= min) && (!max || candidate <= max);

  return (
    <span className={cn("relative block", className)}>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        placeholder={t("common.datePlaceholder")}
        aria-label={ariaLabel}
        aria-invalid={invalid || bad || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        className="pr-9 tabular-nums"
        value={text}
        onChange={(e) => {
          const next = maskDateText(e.target.value);
          setText(next);
          if (next === "") {
            setSynced("");
            onChange("");
            return;
          }
          const parsed = displayDateToIso(next);
          if (parsed && within(parsed)) {
            setSynced(parsed);
            onChange(parsed);
          }
        }}
        onBlur={() => {
          // Tugallanmagan yoki noto'g'ri sana — oxirgi to'g'ri qiymatga qaytadi
          const parsed = displayDateToIso(text);
          if (text !== "" && (!parsed || !within(parsed))) setText(isoToDisplayDate(iso));
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label={t("common.pickDate")}
        className="absolute right-1 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        onClick={() => {
          const el = picker.current;
          if (!el) return;
          if (typeof el.showPicker === "function") el.showPicker();
          else el.focus();
        }}
      >
        <CalendarDays className="size-4" aria-hidden />
      </button>
      {/* Brauzer taqvimi: ko'rinmaydi, faqat tanlagich sifatida ishlatiladi */}
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden
        value={iso}
        min={min}
        max={max}
        disabled={disabled}
        className="pointer-events-none absolute bottom-0 right-0 size-0 opacity-0"
        onChange={(e) => onChange(e.target.value)}
      />
    </span>
  );
}
