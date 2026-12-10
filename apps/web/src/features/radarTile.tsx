"use client";

import { ArrowRight, CalendarDays, Gavel } from "lucide-react";
import Link from "next/link";
import { useResourceList } from "@/api/hooks";
import type { OutOf } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Money } from "@/components/data/display";
import { InfoTip } from "@/components/ui/info-tip";
import { Skeleton } from "@/components/ui/states";
import { Tile, TileHeader } from "@/features/directorVisuals";
import { ScoreBadge, useTenderMinScore } from "@/features/tenders";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDate, todayIso } from "@/lib/format";
import { cn } from "@/lib/utils";
import { uzDisplay } from "@/lib/uzTranslit";

type Tender = OutOf<"tenders">;
type Event = OutOf<"events">;

const DAY = 86_400_000;

/** Kunlar farqi: ISO sana (YYYY-MM-DD) yoki vaqt → bugundan necha kun keyin (0 = bugun). */
export function daysUntil(value: string, today: string): number {
  const target = value.length === 10 ? Date.parse(`${value}T00:00:00Z`) : Date.parse(value);
  const base = Date.parse(`${today}T00:00:00Z`);
  return Math.floor((target - base) / DAY);
}

/**
 * Direktor ekrani uchun tenderlarni tartiblash: avval baho (yuqorisi), keyin muddat (yaqini).
 * Muddati o'tganlar ro'yxatga tushmaydi (server ham `deadline_at >= bugun` bilan beradi).
 */
export function pickTenders(items: readonly Tender[], limit = 5): Tender[] {
  return [...items]
    .sort(
      (a, b) =>
        (b.score ?? 0) - (a.score ?? 0) ||
        (a.deadline_at ?? "9999").localeCompare(b.deadline_at ?? "9999"),
    )
    .slice(0, limit);
}

export function pickEvents(items: readonly Event[], limit = 4): Event[] {
  return [...items]
    .filter((e) => e.status !== "skipped" && e.status !== "done")
    .sort((a, b) => (a.starts_on ?? "9999").localeCompare(b.starts_on ?? "9999"))
    .slice(0, limit);
}

function DaysLeft({ days }: { days: number }) {
  const { t } = useI18n();
  const urgent = days <= 3;
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums",
        urgent ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground",
      )}
    >
      {days <= 0 ? t("dashboard.radar.today") : t("dashboard.radar.daysLeft", { n: days })}
    </span>
  );
}

/**
 * "Tenderlar va ko'rgazmalar" — direktor ekranida. Yangi (qaror kutayotgan) tenderlar va yaqin
 * ko'rgazmalar; har biri o'z sahifasiga olib boradi. Radar moduli yoki ruxsati bo'lmasa chiqmaydi.
 */
export function RadarTile() {
  const { t, lang } = useI18n();
  const { can, hasModule } = useAuth();
  const enabled = hasModule("radar") && can("radar.read");
  const today = todayIso();
  // Qaror kutayotgan — faqat bahosi chegaradan (`tender_min_score`) past bo'lmaganlari
  const minScore = useTenderMinScore();
  const tenders = useResourceList(
    "tenders",
    { status: "new", deadline_at__gte: today, score__gte: minScore },
    { enabled, limit: 50, withTotal: true },
  );
  const events = useResourceList("events", { starts_on__gte: today }, { enabled, limit: 50 });
  if (!enabled) return null;

  const topTenders = pickTenders(tenders.items);
  const nextEvents = pickEvents(events.items);
  const total = tenders.total ?? tenders.items.length;

  return (
    <Tile className="h-full" delay={360}>
      <TileHeader
        title={t("dashboard.radar.title")}
        hint={t("dashboard.radar.hint")}
        help={<InfoTip text={t("dashboard.radar.help")} />}
      />
      <div className="grid gap-5 px-5 pb-5 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary">
                <Gavel className="size-4" aria-hidden />
              </span>
              {t("dashboard.radar.newTenders")}
              {total > 0 ? (
                <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground tabular-nums">
                  {total}
                </span>
              ) : null}
            </h3>
            <Link
              href="/tenders"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              {t("common.viewAll")}
              <ArrowRight className="size-3" aria-hidden />
            </Link>
          </div>
          {tenders.isPending ? (
            <Skeleton className="h-40" />
          ) : topTenders.length === 0 ? (
            <p className="rounded-xl bg-muted/50 px-3 py-4 text-sm text-muted-foreground">
              {t("dashboard.radar.noTenders")}
            </p>
          ) : (
            <ul className="flex flex-col divide-y rounded-xl border">
              {topTenders.map((tender) => (
                <li key={tender.id}>
                  <Link
                    href={`/tenders/${tender.id}`}
                    className="flex items-start gap-3 px-3 py-2.5 transition-colors hover:bg-muted/60"
                  >
                    <ScoreBadge score={tender.score} />
                    <span className="min-w-0 flex-1">
                      <span
                        className="line-clamp-2 text-sm leading-snug"
                        title={tender.title ?? undefined}
                      >
                        {uzDisplay(tender.title, lang)}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {uzDisplay(tender.region, lang) ?? "—"} ·{" "}
                        <Money value={tender.amount} currency={tender.currency} />
                      </span>
                    </span>
                    {tender.deadline_at ? (
                      <DaysLeft days={daysUntil(tender.deadline_at, today)} />
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <span className="grid size-7 place-items-center rounded-lg bg-[var(--color-tone-violet)]/15 text-[var(--color-tone-violet)]">
                <CalendarDays className="size-4" aria-hidden />
              </span>
              {t("dashboard.radar.events")}
            </h3>
            <Link
              href="/radar/events"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              {t("common.viewAll")}
              <ArrowRight className="size-3" aria-hidden />
            </Link>
          </div>
          {events.isPending ? (
            <Skeleton className="h-40" />
          ) : nextEvents.length === 0 ? (
            <p className="rounded-xl bg-muted/50 px-3 py-4 text-sm text-muted-foreground">
              {t("dashboard.radar.noEvents")}
            </p>
          ) : (
            <ul className="flex flex-col divide-y rounded-xl border">
              {nextEvents.map((event) => (
                <li key={event.id}>
                  <Link
                    href="/radar/events"
                    className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/60"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{event.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[event.city, event.country].filter(Boolean).join(", ") || "—"} ·{" "}
                        {formatDate(event.starts_on, lang)}
                      </span>
                    </span>
                    {event.starts_on ? <DaysLeft days={daysUntil(event.starts_on, today)} /> : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Tile>
  );
}
