"use client";

import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import * as React from "react";
import { useI18n } from "@/i18n/I18nProvider";
import {
  addMonths,
  formatMonthLabel,
  isoMonth,
  monthGrid,
  parseYearMonth,
  splitNames,
} from "@/lib/calendar";
import { todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Oy va hafta kunlari nomlari interfeys tilida (brauzer tilida emas). */
export function useCalendarNames() {
  const { t } = useI18n();
  return React.useMemo(
    () => ({
      months: splitNames(t("calendar.monthsLong"), 12),
      monthsShort: splitNames(t("calendar.monthsShort"), 12),
      weekdays: splitNames(t("calendar.weekdaysShort"), 7),
      monthYear: t("calendar.monthYear"),
    }),
    [t],
  );
}

/** "2026-12" → "Dekabr 2026" interfeys tilida. */
export function useMonthLabel(): (value: string | null | undefined) => string {
  const names = useCalendarNames();
  return React.useCallback(
    (value) => formatMonthLabel(value, names.months, names.monthYear),
    [names],
  );
}

const NAV_BUTTON =
  "grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40";

const POPOVER_CLASS = "z-50 w-72 animate-fade-up rounded-xl border bg-card p-3 shadow-xl";

/** Kunlar jadvali (dushanbadan). Qiymat — ISO sana yoki "". */
export function Calendar({
  value,
  onSelect,
  min,
  max,
}: {
  value: string;
  onSelect: (iso: string) => void;
  min?: string;
  max?: string;
}) {
  const { t } = useI18n();
  const names = useCalendarNames();
  const today = todayIso();
  const start = parseYearMonth(value) ?? parseYearMonth(today) ?? { year: 2026, month: 1 };
  const [view, setView] = React.useState(start);
  const allowed = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const shift = (delta: number) => setView((v) => addMonths(v.year, v.month, delta));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          className={NAV_BUTTON}
          aria-label={t("calendar.prevMonth")}
          onClick={() => shift(-1)}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <span className="text-sm font-semibold" aria-live="polite">
          {formatMonthLabel(isoMonth(view.year, view.month), names.months, names.monthYear)}
        </span>
        <button
          type="button"
          className={NAV_BUTTON}
          aria-label={t("calendar.nextMonth")}
          onClick={() => shift(1)}
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
      <table className="w-full table-fixed border-collapse text-center text-sm" role="grid">
        <thead>
          <tr>
            {names.weekdays.map((d, i) => (
              <th key={i} scope="col" className="pb-1 text-xs font-medium text-muted-foreground">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthGrid(view.year, view.month).map((week) => (
            <tr key={week[0]?.iso}>
              {week.map((cell) => {
                const selected = cell.iso === value;
                const disabled = !allowed(cell.iso);
                return (
                  <td key={cell.iso} className="p-0.5">
                    <button
                      type="button"
                      disabled={disabled}
                      aria-pressed={selected}
                      aria-label={cell.iso.split("-").reverse().join(".")}
                      onClick={() => onSelect(cell.iso)}
                      className={cn(
                        "grid h-8 w-full place-items-center rounded-md tabular-nums transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-30",
                        !cell.inMonth && "text-muted-foreground/60",
                        cell.iso === today &&
                          !selected &&
                          "font-semibold text-primary ring-1 ring-primary/40",
                        selected && "bg-primary text-primary-foreground hover:bg-primary",
                      )}
                    >
                      {cell.day}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        disabled={!allowed(today)}
        className="self-start rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-muted disabled:opacity-40"
        onClick={() => onSelect(today)}
      >
        {t("calendar.today")}
      </button>
    </div>
  );
}

/** Kalendar tugmasi + ochiladigan oyna (sana maydoni yonida). */
export function CalendarPopover({
  value,
  onSelect,
  min,
  max,
  disabled,
}: {
  value: string;
  onSelect: (iso: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={t("common.pickDate")}
          className="absolute right-1 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          <CalendarDays className="size-4" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={6} className={POPOVER_CLASS}>
          <Calendar
            value={value}
            min={min}
            max={max}
            onSelect={(iso) => {
              onSelect(iso);
              setOpen(false);
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * Oy tanlash (interfeys tilida: "Dekabr 2026"). Qiymat — "YYYY-MM". Brauzerning
 * `<input type="month">` i o'rniga: u brauzer tilida chiqadi va Safari/Firefox'da yo'q.
 */
export function MonthInput({
  value,
  onChange,
  id,
  min,
  max,
  disabled,
  className,
  ariaLabel,
  onClear,
}: {
  value: string;
  onChange: (month: string) => void;
  id?: string;
  /** "YYYY-MM" */
  min?: string;
  max?: string;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  /** Berilsa — tanlovni tozalash tugmasi (filtrlar uchun) */
  onClear?: () => void;
}) {
  const { t } = useI18n();
  const names = useCalendarNames();
  const current = parseYearMonth(value);
  const today = parseYearMonth(todayIso()) ?? { year: 2026, month: 1 };
  const [open, setOpen] = React.useState(false);
  const [year, setYear] = React.useState((current ?? today).year);
  const allowed = (ym: string) => (!min || ym >= min) && (!max || ym <= max);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setYear((current ?? today).year);
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn(
            "flex h-9 w-full min-w-40 items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-left text-sm shadow-xs transition-[border-color,box-shadow] hover:border-ring/60 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-60",
            className,
          )}
        >
          <span className={cn("truncate", !current && "text-muted-foreground")}>
            {current
              ? formatMonthLabel(value, names.months, names.monthYear)
              : t("calendar.pickMonth")}
          </span>
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className={POPOVER_CLASS}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              className={NAV_BUTTON}
              aria-label={t("calendar.prevYear")}
              onClick={() => setYear((y) => y - 1)}
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span className="text-sm font-semibold tabular-nums" aria-live="polite">
              {year}
            </span>
            <button
              type="button"
              className={NAV_BUTTON}
              aria-label={t("calendar.nextYear")}
              onClick={() => setYear((y) => y + 1)}
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {names.monthsShort.map((label, i) => {
              const ym = isoMonth(year, i + 1);
              const selected = ym === value;
              const isNow = year === today.year && i + 1 === today.month;
              return (
                <button
                  key={ym}
                  type="button"
                  disabled={!allowed(ym)}
                  aria-pressed={selected}
                  aria-label={formatMonthLabel(ym, names.months, names.monthYear)}
                  onClick={() => {
                    onChange(ym);
                    setOpen(false);
                  }}
                  className={cn(
                    "h-9 rounded-md text-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-30",
                    isNow && !selected && "font-semibold text-primary ring-1 ring-primary/40",
                    selected && "bg-primary text-primary-foreground hover:bg-primary",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {onClear && current ? (
            <button
              type="button"
              className="mt-2 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => {
                onClear();
                setOpen(false);
              }}
            >
              {t("common.clear")}
            </button>
          ) : null}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
