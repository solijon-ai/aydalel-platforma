"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { createResource } from "@/api/client";
import { useResourceAll } from "@/api/hooks";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";
import { ErrorState, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import type { MessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/I18nProvider";
import {
  addDays,
  addMonths,
  calendarDays,
  type CalendarView,
  dayKey,
  rangeParams,
} from "@/lib/appointmentDays";
import { ENUMS } from "@/lib/enums";
import { isoToLocalInput, localInputToIso, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";

type Appointment = S["AppointmentOut"];

export const APPOINTMENT_FIELDS: readonly FormField[] = [
  { name: "scheduled_at", kind: "datetime", required: true },
  {
    name: "kind",
    kind: "select",
    options: ENUMS.appointmentKind,
    enumGroup: "appointmentKind",
    default: "meeting",
  },
  {
    name: "status",
    kind: "select",
    options: ENUMS.appointmentStatus,
    enumGroup: "appointmentStatus",
    default: "scheduled",
    hint: "page.appointments.statusHint",
  },
  { name: "owner_id", kind: "member" },
  { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
  { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
  { name: "result", kind: "textarea" },
];

const STATUS_LOOK: Record<string, string> = {
  scheduled: "border-l-[var(--color-brand)] bg-[var(--color-brand)]/8",
  held: "border-l-[var(--color-success)] bg-success/10",
  no_show: "border-l-[var(--color-destructive)] bg-destructive/8",
  canceled: "border-l-muted-foreground/40 bg-muted text-muted-foreground line-through",
};

/** Ko'rinishda bir kunda shuncha uchrashuv, qolgani "yana N ta" (oy ko'rinishida). */
const MONTH_CELL_LIMIT = 3;

function weekdayKey(index: number): MessageKey {
  return `settings.choice.weekly_report_weekday.${index + 1}` as MessageKey;
}

function AppointmentChip({ item, compact }: { item: Appointment; compact: boolean }) {
  const { te } = useI18n();
  const time = isoToLocalInput(item.scheduled_at).slice(11, 16);
  const href = item.deal_id
    ? `/deals/${item.deal_id}`
    : item.contact_id
      ? `/contacts/${item.contact_id}`
      : null;
  const body = (
    <>
      <span className="font-semibold tabular-nums">{time}</span>{" "}
      <span>{te("appointmentKind", item.kind)}</span>
      {!compact && item.contact_id ? (
        <span className="block truncate text-muted-foreground">
          <RefName resource="contacts" id={item.contact_id} link={false} />
        </span>
      ) : null}
    </>
  );
  const className = cn(
    "block truncate rounded-md border-l-2 px-1.5 py-1 text-xs leading-snug",
    STATUS_LOOK[item.status ?? "scheduled"],
    href && "hover:ring-1 hover:ring-border",
  );
  return href ? (
    <Link href={href} className={className} title={te("appointmentStatus", item.status)}>
      {body}
    </Link>
  ) : (
    <span className={className} title={te("appointmentStatus", item.status)}>
      {body}
    </span>
  );
}

/** Uchrashuvlar taqvimi: hafta yoki oy, tenant vaqt zonasida; kunga bosib yangi uchrashuv. */
export function AppointmentsCalendar({
  view,
  onViewChange,
}: {
  view: CalendarView;
  onViewChange: (view: CalendarView) => void;
}) {
  const { t } = useI18n();
  const { me, can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const tz = me?.tenant.timezone ?? undefined;
  const today = todayIso(tz);
  const [anchor, setAnchor] = React.useState(today);
  const [creatingOn, setCreatingOn] = React.useState<string | null>(null);
  const days = React.useMemo(() => calendarDays(anchor, view), [anchor, view]);
  const range = React.useMemo(() => rangeParams(days, tz), [days, tz]);
  const list = useResourceAll("appointments", range);
  const canManage = can("deals.manage");

  const byDay = React.useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const item of list.data ?? []) {
      if (!item.scheduled_at) continue;
      const key = dayKey(item.scheduled_at, tz);
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    for (const items of map.values()) {
      items.sort((a, b) => (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? ""));
    }
    return map;
  }, [list.data, tz]);

  const shift = (dir: -1 | 1) =>
    setAnchor((a) => (view === "week" ? addDays(a, dir * 7) : addMonths(a, dir)));
  const first = days[0] ?? anchor;
  const last = days[days.length - 1] ?? anchor;
  const dmy = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`;
  const title =
    view === "month"
      ? `${t(`appointments.month.${Number(anchor.slice(5, 7))}` as MessageKey)} ${anchor.slice(0, 4)}`
      : `${dmy(first)} – ${dmy(last)}`;
  const month = anchor.slice(0, 7);
  const total = list.data?.length ?? 0;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label={t("appointments.prev")}
            onClick={() => shift(-1)}
          >
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setAnchor(today)}>
            {t("appointments.today")}
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t("appointments.next")}
            onClick={() => shift(1)}
          >
            <ChevronRight />
          </Button>
          <h2 className="ml-2 text-base font-semibold tabular-nums">{title}</h2>
        </div>
        {list.isSuccess && total === 0 ? (
          <span className="text-sm text-muted-foreground">{t("appointments.emptyPeriod")}</span>
        ) : null}
      </div>
      {list.isPending ? (
        <Spinner className="py-10" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <div className="overflow-x-auto">
          <div className="grid min-w-[46rem] grid-cols-7">
            {Array.from({ length: 7 }, (_, i) => (
              <div
                key={i}
                className="border-b px-2 py-1.5 text-xs font-medium text-muted-foreground"
              >
                {t(weekdayKey(i))}
              </div>
            ))}
            {days.map((day, i) => {
              const items = byDay.get(day) ?? [];
              const shown = view === "month" ? items.slice(0, MONTH_CELL_LIMIT) : items;
              const outside = view === "month" && !day.startsWith(month);
              return (
                <div
                  key={day}
                  className={cn(
                    "group flex flex-col gap-1 border-b p-1.5",
                    i % 7 !== 6 && "border-r",
                    view === "week" ? "min-h-64" : "min-h-28",
                    outside && "bg-muted/40",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        "grid size-6 place-items-center rounded-full text-xs tabular-nums",
                        day === today && "bg-[var(--color-brand)] font-semibold text-white",
                        outside && "text-muted-foreground",
                      )}
                    >
                      {view === "week" ? dmy(day).slice(0, 5) : Number(day.slice(8, 10))}
                    </span>
                    {canManage ? (
                      <button
                        type="button"
                        aria-label={`${t("appointments.add")} — ${dmy(day)}`}
                        title={t("appointments.add")}
                        onClick={() => setCreatingOn(day)}
                        className="grid size-6 place-items-center rounded-md text-muted-foreground opacity-0 transition hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <Plus className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                  {shown.map((item) => (
                    <AppointmentChip key={item.id} item={item} compact={view === "month"} />
                  ))}
                  {items.length > shown.length ? (
                    <button
                      type="button"
                      className="text-left text-xs font-medium text-primary hover:underline"
                      onClick={() => {
                        // Katakka sig'magan kun — shu hafta batafsil ko'rinadi
                        setAnchor(day);
                        onViewChange("week");
                      }}
                    >
                      {t("appointments.more", { n: items.length - shown.length })}
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <FormDialog
        open={Boolean(creatingOn)}
        onOpenChange={(v) => !v && setCreatingOn(null)}
        title={t("appointments.add")}
        wide
        fields={APPOINTMENT_FIELDS}
        source={
          creatingOn
            ? {
                scheduled_at: localInputToIso(`${creatingOn}T10:00`, tz),
                kind: "meeting",
                status: "scheduled",
                owner_id: me?.membership_id,
              }
            : undefined
        }
        mode="create"
        onSubmit={async (body) => {
          await createResource("appointments", body as S["AppointmentIn"]);
          await qc.invalidateQueries({ queryKey: ["appointments"] });
          toast.success(t("common.created"));
          setCreatingOn(null);
        }}
      />
    </Card>
  );
}
