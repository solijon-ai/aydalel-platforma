"use client";

import { useQuery } from "@tanstack/react-query";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Money, Ratio } from "@/components/data/display";
import { MemberName } from "@/components/data/refs";
import { Card, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { DateRangePicker, StatCard, useDateRange } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { formatNumber } from "@/lib/money";

type Bucket = S["BucketOut"];

function BucketHead({ first, margin, spend }: { first: string; margin: boolean; spend: boolean }) {
  const { t } = useI18n();
  return (
    <THead>
      <tr>
        <TH>{first}</TH>
        <TH className="text-right">{t("dashboard.leads")}</TH>
        <TH className="text-right">{t("dashboard.won")}</TH>
        <TH className="text-right">{t("dashboard.conversion")}</TH>
        <TH className="text-right">{t("dashboard.revenue")}</TH>
        <TH className="text-right">{t("dashboard.avgDeal")}</TH>
        {margin ? <TH className="text-right">{t("dashboard.profit")}</TH> : null}
        {spend ? (
          <>
            <TH className="text-right">{t("dashboard.spend")}</TH>
            <TH className="text-right">{t("dashboard.cpl")}</TH>
          </>
        ) : null}
        {spend && margin ? <TH className="text-right">{t("dashboard.roas")}</TH> : null}
      </tr>
    </THead>
  );
}

function BucketCells({
  row,
  currency,
  margin,
  spend,
}: {
  row: Bucket;
  currency: string;
  margin: boolean;
  spend: boolean;
}) {
  const { lang } = useI18n();
  return (
    <>
      <TD className="text-right tabular-nums">{row.leads}</TD>
      <TD className="text-right tabular-nums">{row.won}</TD>
      <TD className="text-right">
        <Ratio value={row.conversion} />
      </TD>
      <TD className="text-right">
        <Money value={row.revenue} currency={currency} />
      </TD>
      <TD className="text-right">
        <Money value={row.avg_deal} currency={currency} />
      </TD>
      {margin ? (
        <TD className="text-right">
          <Money value={row.profit} currency={currency} />
        </TD>
      ) : null}
      {spend ? (
        <>
          <TD className="text-right">
            <Money value={row.spend} currency={currency} />
          </TD>
          <TD className="text-right">
            <Money value={row.cpl} currency={currency} />
          </TD>
        </>
      ) : null}
      {spend && margin ? (
        <TD className="text-right tabular-nums">
          {row.roas === null || row.roas === undefined ? "—" : formatNumber(row.roas, lang)}
        </TD>
      ) : null}
    </>
  );
}

/**
 * Ixtiyoriy davr bo'yicha ko'rsatkichlar: kanallar va reklama (CPL, ROAS), menejerlar, bozorlar.
 * Direktor ekranidan farqi — `analytics.read` yetarli (savdo rahbari, marketolog, buxgalter);
 * foyda va ROAS faqat `finance.view_margin` bilan keladi (server kesadi).
 */
export default function ReportsPage() {
  const { t, te } = useI18n();
  const { can } = useAuth();
  const [range, setRange] = useDateRange(30);
  const report = useQuery({
    queryKey: ["analytics", "report", range],
    queryFn: () => unwrap(api.GET("/api/v1/analytics/report", { params: { query: range } })),
    placeholderData: (previous) => previous,
  });
  const d = report.data;
  const cur = d?.currency ?? "";
  const margin = Boolean(d && d.totals.profit !== undefined && d.totals.profit !== null);
  const showAds = can("ads.read") || can("analytics.director");

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("nav.reports")}
        description={t("page.reports.description")}
        actions={<DateRangePicker value={range} onChange={setRange} />}
      />
      {report.isPending ? (
        <Spinner />
      ) : report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : d ? (
        <>
          {d.fx_missing.length > 0 ? (
            <p role="status" className="rounded-md bg-warning/15 px-3 py-2 text-sm">
              {t("dashboard.fxMissing", { currencies: d.fx_missing.join(", ") })}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label={t("dashboard.leads")} value={d.totals.leads} />
            <StatCard
              label={t("dashboard.won")}
              value={d.totals.won}
              hint={
                <>
                  {t("dashboard.conversion")}: <Ratio value={d.totals.conversion} />
                </>
              }
            />
            <StatCard
              label={t("dashboard.revenue")}
              value={<Money value={d.totals.revenue} currency={cur} />}
              hint={
                <>
                  {t("dashboard.avgDeal")}: <Money value={d.totals.avg_deal} currency={cur} />
                </>
              }
            />
            <StatCard
              label={t("dashboard.cashIn")}
              value={<Money value={d.cash_in} currency={cur} />}
            />
            {margin ? (
              <StatCard
                label={t("dashboard.profit")}
                value={<Money value={d.totals.profit} currency={cur} />}
                hint={
                  <>
                    {t("dashboard.margin")}: <Ratio value={d.totals.margin} />
                  </>
                }
              />
            ) : null}
            <StatCard
              label={t("dashboard.adSpend")}
              value={<Money value={d.ad_spend} currency={cur} />}
              hint={
                <>
                  {t("dashboard.cac")}: <Money value={d.cac} currency={cur} />
                </>
              }
            />
            <StatCard label={t("dashboard.newCustomers")} value={d.new_customers} />
            <StatCard
              label={t("dashboard.speedToLead")}
              value={
                d.avg_speed_to_lead_minutes === null || d.avg_speed_to_lead_minutes === undefined
                  ? "—"
                  : t("dashboard.minutes", { n: d.avg_speed_to_lead_minutes })
              }
              tone={
                d.avg_speed_to_lead_minutes !== null &&
                d.avg_speed_to_lead_minutes !== undefined &&
                d.avg_speed_to_lead_minutes > 15
                  ? "warning"
                  : undefined
              }
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t("dashboard.sources")}</CardTitle>
            </CardHeader>
            {d.by_source.length === 0 ? (
              <EmptyState className="py-6" />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <BucketHead first={t("dashboard.source")} margin={margin} spend={showAds} />
                  <TBody>
                    {d.by_source.map((s) => (
                      <TR key={s.source_id ?? "none"}>
                        <TD>
                          <span className="font-medium">
                            {s.name || te("sourceChannel", "unknown")}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {te("sourceChannel", s.channel)}
                          </span>
                        </TD>
                        <BucketCells row={s} currency={cur} margin={margin} spend={showAds} />
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            )}
          </Card>

          {/* Menejerlar va bozorlar jadvali 9 ustunli — yonma-yon sig'maydi, ustma-ust turadi */}
          <div className="grid gap-4">
            <Card>
              <CardHeader>
                <CardTitle>{t("dashboard.managers")}</CardTitle>
              </CardHeader>
              {d.by_owner.length === 0 ? (
                <EmptyState className="py-6" />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <BucketHead first={t("dashboard.manager")} margin={margin} spend={false} />
                    <TBody>
                      {d.by_owner.map((o) => (
                        <TR key={o.owner_id ?? "none"}>
                          <TD className="whitespace-nowrap font-medium">
                            <MemberName id={o.owner_id} />
                          </TD>
                          <BucketCells row={o} currency={cur} margin={margin} spend={false} />
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </div>
              )}
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t("page.reports.markets")}</CardTitle>
              </CardHeader>
              {d.by_market.length === 0 ? (
                <EmptyState className="py-6" />
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <BucketHead first={t("field.market")} margin={margin} spend={false} />
                    <TBody>
                      {d.by_market.map((m) => (
                        <TR key={m.market}>
                          <TD className="font-medium">{te("market", m.market)}</TD>
                          <BucketCells row={m} currency={cur} margin={margin} spend={false} />
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </div>
              )}
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
