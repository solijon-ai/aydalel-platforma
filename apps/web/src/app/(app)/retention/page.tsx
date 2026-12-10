"use client";

import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Money, Ratio } from "@/components/data/display";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton, useErrorMessage } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { downloadJson, StatCard } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { formatInt } from "@/lib/format";

const AUDIENCES = ["buyers", "at_risk", "churned", "leads"] as const;
type Audience = (typeof AUDIENCES)[number];

/**
 * Auditoriya eksporti. Xaridorlar bo'lmasa, ularga tayanadigan auditoriyalar (xaridorlar, xavf
 * ostida, ketganlar) bo'sh fayl beradi — tugma o'chiq, sababi yozilgan.
 */
function AudienceExport({ counts }: { counts: Partial<Record<Audience, number>> }) {
  const { t, te } = useI18n();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = React.useState<string | null>(null);
  const isEmpty = (kind: Audience) => counts[kind] === 0;
  const noBuyers = counts.buyers === 0;
  const emptyHint = noBuyers ? t("page.retention.noBuyersHint") : t("page.retention.audienceEmpty");

  async function download(kind: Audience) {
    setBusy(kind);
    try {
      const data = await unwrap(
        api.GET("/api/v1/retention/audiences/{kind}", { params: { path: { kind } } }),
      );
      downloadJson(`audience-${kind}.json`, data);
      toast.success(t("page.retention.audienceReady", { count: data.count }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("page.retention.audiences")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("page.retention.audiencesHint")}</p>
        <div className="flex flex-wrap gap-2">
          {AUDIENCES.map((kind) => (
            <Button
              key={kind}
              variant="outline"
              size="sm"
              loading={busy === kind}
              disabled={busy !== null || isEmpty(kind)}
              title={isEmpty(kind) ? emptyHint : undefined}
              onClick={() => void download(kind)}
            >
              <Download />
              {te("audience", kind)}
            </Button>
          ))}
        </div>
        {noBuyers ? (
          <p className="text-xs text-muted-foreground">{t("page.retention.noBuyersHint")}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export default function RetentionPage() {
  const { t, te, lang } = useI18n();
  const { can } = useAuth();
  const metrics = useQuery({
    queryKey: ["retention", "metrics"],
    queryFn: () => unwrap(api.GET("/api/v1/retention/metrics")),
  });
  const data = metrics.data;
  const byStatus = (data?.by_status ?? {}) as Record<string, number>;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.retention")} description={t("page.retention.description")} />
      {metrics.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : metrics.isError ? (
        <ErrorState error={metrics.error} onRetry={() => void metrics.refetch()} />
      ) : !data || data.buyers === 0 ? (
        <Card>
          <EmptyState title={t("page.retention.empty")} />
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label={t("page.retention.buyers")} value={formatInt(data.buyers, lang)} />
            <StatCard
              label={t("page.retention.repeatShare")}
              value={<Ratio value={data.repeat_share} />}
              hint={t("page.retention.repeatShareHint")}
            />
            <StatCard
              label={t("page.retention.churnRate")}
              value={<Ratio value={data.churn_rate} />}
            />
            <StatCard
              label={t("page.retention.atRisk")}
              value={formatInt(data.at_risk.count, lang)}
              tone={data.at_risk.count > 0 ? "warning" : undefined}
              hint={
                <>
                  {t("page.retention.atRiskSum")}:{" "}
                  <Money value={data.at_risk.lifetime_revenue} currency={data.currency} />
                </>
              }
            />
          </div>
          {data.at_risk.count > 0 && can("crm.read") ? (
            <p className="text-sm">
              <Link href="/contacts" className="text-primary hover:underline">
                {t("page.retention.openAtRisk")}
              </Link>
            </p>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t("page.retention.byStatus")}</CardTitle>
              </CardHeader>
              <Table>
                <TBody>
                  {ENUMS.retention
                    .filter((s) => byStatus[s] !== undefined)
                    .map((s) => (
                      <TR key={s}>
                        <TD>{te("retention", s)}</TD>
                        <TD className="text-right tabular-nums">{formatInt(byStatus[s], lang)}</TD>
                      </TR>
                    ))}
                </TBody>
              </Table>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t("page.retention.cohorts")}</CardTitle>
              </CardHeader>
              {data.cohorts.length === 0 ? (
                <EmptyState />
              ) : (
                <Table>
                  <THead>
                    <tr>
                      <TH>{t("page.retention.cohort")}</TH>
                      <TH className="text-right">{t("page.retention.customers")}</TH>
                      <TH className="text-right">{t("page.retention.returned")}</TH>
                      <TH className="text-right">{t("page.retention.rate")}</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {data.cohorts.map((c) => (
                      <TR key={c.cohort}>
                        <TD className="tabular-nums">{c.cohort}</TD>
                        <TD className="text-right tabular-nums">{formatInt(c.customers, lang)}</TD>
                        <TD className="text-right tabular-nums">{formatInt(c.returned, lang)}</TD>
                        <TD className="text-right">
                          <Ratio value={c.rate} />
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
          </div>
        </>
      )}
      {can("retention.manage") || can("ads.manage") ? (
        <AudienceExport
          counts={
            data
              ? {
                  buyers: data.buyers,
                  at_risk: data.at_risk.count,
                  churned: byStatus.churned ?? (data.buyers === 0 ? 0 : undefined),
                }
              : {}
          }
        />
      ) : null}
    </div>
  );
}
