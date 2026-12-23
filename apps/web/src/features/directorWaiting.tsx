"use client";

/**
 * Direktor ekranining yordamchi bloklari: qolgan ko'rsatkichlar qatori va "keyingi grafiklar" —
 * hali ma'lumoti yo'q bloklar bo'sh karta bo'lib turmaydi, bitta ro'yxatga yig'iladi:
 * nima chiqadi va qayerdan to'ldiriladi.
 */
import { ArrowRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import type { DirectorData } from "@/api/types";
import { Money } from "@/components/data/display";
import { InfoTip } from "@/components/ui/info-tip";
import { Tile, TileHeader } from "@/features/directorVisuals";
import { useI18n } from "@/i18n/I18nProvider";
import { formatMoney, formatNumber } from "@/lib/money";

export interface WaitingItem {
  key: string;
  icon: LucideIcon;
  title: string;
  hint: string;
  /** Ruxsati bo'lmasa — null (faqat izoh ko'rinadi) */
  href: string | null;
}

export function WaitingTile({ items }: { items: WaitingItem[] }) {
  const { t } = useI18n();
  return (
    <Tile className="h-full">
      <TileHeader title={t("dashboard.waiting.title")} hint={t("dashboard.waiting.hint")} />
      <ul className="flex flex-col gap-1 px-3 pb-3">
        {items.map(({ key, icon: Icon, title, hint, href }) => {
          const body = (
            <>
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium leading-snug">{title}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                  {hint}
                </span>
              </span>
              {href ? (
                <ArrowRight
                  className="mt-2.5 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden
                />
              ) : null}
            </>
          );
          const cls = "group flex items-start gap-3 rounded-xl px-2 py-2.5";
          return (
            <li key={key}>
              {href ? (
                <Link href={href} className={`${cls} transition-colors hover:bg-muted/60`}>
                  {body}
                </Link>
              ) : (
                <div className={cls}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Tile>
  );
}

/** Qolgan ko'rsatkichlardan birortasi noldan farq qiladimi. */
export function hasStats(d: DirectorData): boolean {
  return [d.net_profit, d.totals.avg_deal, d.expenses, d.ad_spend, d.cac, d.new_customers].some(
    (v) => Number(v ?? 0) !== 0,
  );
}

export function StatStrip({ d }: { d: DirectorData }) {
  const { t, lang } = useI18n();
  const cur = d.currency;
  const items: { label: string; help: string; value: React.ReactNode }[] = [
    ...(d.net_profit !== undefined && d.net_profit !== null
      ? [
          {
            label: t("dashboard.netProfit"),
            help: t("dashboard.help.netProfit"),
            value: <Money value={d.net_profit} currency={cur} />,
          },
        ]
      : []),
    {
      label: t("dashboard.avgDeal"),
      help: t("dashboard.help.avgDeal"),
      value: formatMoney(d.totals.avg_deal, cur, lang),
    },
    {
      label: t("dashboard.expenses"),
      help: t("dashboard.help.expenses"),
      value: <Money value={d.expenses} currency={cur} />,
    },
    {
      label: t("dashboard.adSpend"),
      help: t("dashboard.help.adSpend"),
      value: <Money value={d.ad_spend} currency={cur} />,
    },
    {
      label: t("dashboard.cac"),
      help: t("dashboard.help.adSpend"),
      value: formatMoney(d.cac, cur, lang),
    },
    {
      label: t("dashboard.newCustomers"),
      help: t("reports.help.newCustomers"),
      value: formatNumber(d.new_customers, lang, 0),
    },
  ];
  return (
    <section
      aria-label={t("dashboard.otherMetrics")}
      className="rounded-2xl border bg-card px-5 py-4 shadow-card"
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-3 xl:flex xl:justify-between">
        {items.map((it) => (
          <div key={it.label} className="min-w-0">
            <dt className="flex items-center gap-1 text-xs text-muted-foreground">
              <span className="truncate">{it.label}</span>
              <InfoTip text={it.help} />
            </dt>
            <dd className="mt-0.5 truncate font-display text-lg font-bold">{it.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
