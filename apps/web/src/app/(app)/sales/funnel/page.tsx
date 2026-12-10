"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { Funnel } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Ratio } from "@/components/data/display";
import { MemberPicker } from "@/components/data/refs";
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { DateRangePicker, StatCard, useDateRange } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

function FunnelBars({ data }: { data: Funnel }) {
  const { te, t, lang } = useI18n();
  const max = Math.max(1, ...data.stages.map((s) => s.count));
  return (
    <ol className="flex flex-col gap-3">
      {data.stages.map((stage) => {
        const narrow = stage.code === data.bottleneck;
        return (
          <li key={stage.code} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className={cn("font-medium", narrow && "text-destructive")}>
                {te("funnelStage", stage.code)}
                {narrow ? (
                  <span className="ml-2 text-xs font-normal">({t("funnel.bottleneck")})</span>
                ) : null}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {formatInt(stage.count, lang)}
                {stage.rate !== null ? (
                  <>
                    {" · "}
                    <Ratio value={stage.rate} />
                  </>
                ) : null}
              </span>
            </div>
            {/* Faqat ko'rsatish uchun: kenglik — soni bo'yicha nisbat. */}
            <div className="h-3 w-full rounded bg-muted" aria-hidden>
              <div
                className={cn("h-3 rounded", narrow ? "bg-destructive" : "bg-primary")}
                style={{ width: `${Math.max(2, Math.round((stage.count / max) * 100))}%` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function FunnelPage() {
  const { t, te } = useI18n();
  const { can } = useAuth();
  const [range, setRange] = useDateRange(30);
  const [owner, setOwner] = React.useState<string | null>(null);
  const funnel = useQuery({
    queryKey: ["analytics", "funnel", range, owner],
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/analytics/funnel", {
          params: { query: { start: range.start, end: range.end, owner_id: owner } },
        }),
      ),
  });
  const data = funnel.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("nav.funnel")}
        description={t("page.funnel.description")}
        actions={
          <div className="flex flex-wrap items-end gap-2">
            <DateRangePicker value={range} onChange={setRange} />
            {can("deals.read", "team") ? (
              <label className="flex min-w-48 flex-col gap-1 text-xs text-muted-foreground">
                {t("field.owner_id")}
                <MemberPicker value={owner} onChange={setOwner} />
              </label>
            ) : null}
          </div>
        }
      />
      {funnel.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : funnel.isError ? (
        <ErrorState error={funnel.error} onRetry={() => void funnel.refetch()} />
      ) : !data || data.stages[0]?.count === 0 ? (
        <Card>
          <EmptyState title={t("page.funnel.empty")} />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label={t("funnel.showRate")}
              value={<Ratio value={data.show_rate} />}
              hint={t("funnel.showRateHint")}
              tone={data.bottleneck === "held" ? "danger" : undefined}
            />
            <StatCard
              label={t("funnel.offerRate")}
              value={<Ratio value={data.offer_rate} />}
              hint={t("funnel.offerRateHint")}
              tone={data.bottleneck === "offered" ? "danger" : undefined}
            />
            <StatCard
              label={t("funnel.closeRate")}
              value={<Ratio value={data.close_rate} />}
              hint={t("funnel.closeRateHint")}
              tone={data.bottleneck === "won" ? "danger" : undefined}
            />
            <StatCard
              label={t("funnel.cashCollected")}
              value={<Ratio value={data.cash_collected} />}
              hint={t("funnel.cashCollectedHint")}
            />
          </div>
          {!data.bottleneck && (data.stages[0]?.count ?? 0) < (data.min_leads ?? 20) ? (
            // Kam so'rovda "tor joy" — tasodif: xulosa chiqarilmaydi.
            <Card>
              <CardContent className="flex flex-col gap-1 p-4 text-sm">
                <p className="font-medium">
                  {t("funnel.minLeads", {
                    n: data.min_leads ?? 20,
                    leads: data.stages[0]?.count ?? 0,
                  })}
                </p>
                <p className="text-muted-foreground">{t("funnel.minLeadsHint")}</p>
              </CardContent>
            </Card>
          ) : null}
          {data.bottleneck ? (
            <Card className="border-destructive/40">
              <CardContent className="flex items-start gap-3 p-4">
                <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden />
                <div className="flex flex-col gap-1 text-sm">
                  <p className="font-medium">
                    {t("funnel.bottleneckTitle", { stage: te("funnelStage", data.bottleneck) })}
                  </p>
                  <p className="text-muted-foreground">
                    {t(`funnel.advice.${data.bottleneck}` as const)}
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>{t("page.funnel.stages")}</CardTitle>
            </CardHeader>
            <CardContent>
              <FunnelBars data={data} />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
