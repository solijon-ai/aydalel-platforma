"use client";

import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import { DataTable } from "@/components/data/CrudPage";
import { Num, Ratio } from "@/components/data/display";
import { Card, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { StatCard } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { divideStrings } from "@/lib/decimal";
import { formatInt } from "@/lib/format";
import { formatDelta, signOf } from "@/lib/money";

export default function CompetitorsPage() {
  const { t, lang } = useI18n();
  const report = useQuery({
    queryKey: ["analytics", "competitors"],
    queryFn: () => unwrap(api.GET("/api/v1/analytics/competitors")),
  });
  const data = report.data;
  const gap = data?.avg_price_gap ?? null;
  const gapSign = signOf(gap);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.competitors")} description={t("page.competitors.description")} />
      {report.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : !data ? null : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard
              label={t("page.competitors.participations")}
              value={formatInt(data.our_participations, lang)}
            />
            <StatCard
              label={t("page.competitors.wins")}
              value={formatInt(data.our_wins, lang)}
              hint={
                data.our_participations > 0 ? (
                  <Ratio
                    value={divideStrings(String(data.our_wins), String(data.our_participations))}
                  />
                ) : undefined
              }
            />
            <StatCard
              label={t("page.competitors.priceGap")}
              value={formatDelta(gap, lang) ?? "—"}
              hint={
                gapSign === null
                  ? t("page.competitors.priceGapNone")
                  : gapSign > 0
                    ? t("page.competitors.priceGapHigher")
                    : t("page.competitors.priceGapLower")
              }
              tone={gapSign !== null && gapSign > 0 ? "warning" : undefined}
            />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{t("page.competitors.table")}</CardTitle>
            </CardHeader>
            {data.competitors.length === 0 ? (
              <EmptyState title={t("page.competitors.empty")} />
            ) : (
              <DataTable
                rowKey={(r) => `${r.name}-${r.inn ?? ""}`}
                rows={data.competitors}
                columns={[
                  { key: "name", label: "page.competitors.name" },
                  { key: "inn", kind: "mono" },
                  { key: "wins", label: "page.competitors.winsCol", kind: "int" },
                  {
                    key: "total",
                    label: "page.competitors.total",
                    render: (r) => <Num value={r.total} />,
                  },
                  {
                    key: "avg",
                    label: "page.competitors.avg",
                    render: (r) => <Num value={r.avg} />,
                  },
                  {
                    key: "share",
                    label: "page.competitors.share",
                    render: (r) => <Ratio value={r.share} />,
                  },
                ]}
              />
            )}
          </Card>
        </>
      )}
    </div>
  );
}
