"use client";

import { useQuery } from "@tanstack/react-query";
import { Lightbulb } from "lucide-react";
import { api, unwrap } from "@/api/client";
import type { ContentReport } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DataTable } from "@/components/data/CrudPage";
import { Money, Num } from "@/components/data/display";
import { RefName } from "@/components/data/refs";
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { DateRangePicker, useDateRange } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { formatInt } from "@/lib/format";
import { formatNumber, type UiLang } from "@/lib/money";

type Finding = ContentReport["analysis"]["findings"][number];

/** API foizni 0–100 ko'rinishida beradi (57.50 = 57,5%), ulush (0–1) emas. */
function formatPercent(value: string | null | undefined, lang: UiLang) {
  return value === null || value === undefined ? "—" : `${formatNumber(value, lang, 1)}%`;
}

function Percent({ value }: { value: string | null | undefined }) {
  const { lang } = useI18n();
  return <span className="tabular-nums">{formatPercent(value, lang)}</span>;
}

function FindingText({ finding }: { finding: Finding }) {
  const { t, lang } = useI18n();
  switch (finding.code) {
    case "weak_hook":
      return (
        <>{t("content.finding.weak_hook", { value: formatPercent(finding.retention_3s, lang) })}</>
      );
    case "weak_cta":
      return <>{t("content.finding.weak_cta", { value: formatInt(finding.views, lang) })}</>;
    case "sales_gap":
      return <>{t("content.finding.sales_gap", { value: formatInt(finding.leads, lang) })}</>;
  }
}

export default function ContentReportPage() {
  const { t, te } = useI18n();
  const { me } = useAuth();
  const currency = me?.tenant.base_currency;
  const [range, setRange] = useDateRange(30);
  const report = useQuery({
    queryKey: ["analytics", "content", range],
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/analytics/content", {
          params: { query: { start: range.start, end: range.end } },
        }),
      ),
  });
  const data = report.data;
  const kinds = data ? Object.entries(data.analysis.by_kind) : [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("nav.contentReport")}
        description={t("page.contentReport.description")}
        actions={<DateRangePicker value={range} onChange={setRange} />}
      />
      {report.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : report.isError ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : !data || data.items.length === 0 ? (
        <Card>
          <EmptyState title={t("page.contentReport.empty")} />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>{t("page.contentReport.byKind")}</CardTitle>
                {data.analysis.best_kind ? (
                  <Badge tone="success">
                    {t("page.contentReport.best", {
                      kind: te("contentKind", data.analysis.best_kind),
                    })}
                  </Badge>
                ) : null}
              </CardHeader>
              <Table>
                <THead>
                  <tr>
                    <TH>{t("field.kind")}</TH>
                    <TH className="text-right">{t("content.views")}</TH>
                    <TH className="text-right">{t("content.leads")}</TH>
                    <TH className="text-right">{t("content.won")}</TH>
                    <TH className="text-right">{t("content.revenue")}</TH>
                  </tr>
                </THead>
                <TBody>
                  {kinds.map(([kind, s]) => (
                    <TR key={kind}>
                      <TD>{te("contentKind", kind)}</TD>
                      <TD className="text-right">
                        <Num value={s.views} digits={0} />
                      </TD>
                      <TD className="text-right">
                        <Num value={s.leads} digits={0} />
                      </TD>
                      <TD className="text-right">
                        <Num value={s.won} digits={0} />
                      </TD>
                      <TD className="text-right">
                        <Money value={s.revenue} currency={currency} />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>{t("page.contentReport.findings")}</CardTitle>
              </CardHeader>
              <CardContent>
                {data.analysis.findings.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("page.contentReport.noFindings")}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {data.analysis.findings.map((f, i) => (
                      <li key={`${f.code}-${i}`} className="flex gap-2 text-sm">
                        <Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium">
                            <RefName resource="content-items" id={f.content_id} link={false} />
                          </span>
                          <span>
                            <FindingText finding={f} />
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {t(`content.advice.${f.code}` as const)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>{t("page.contentReport.posts")}</CardTitle>
            </CardHeader>
            <DataTable
              rowKey={(r) => r.content_id}
              rows={data.items}
              columns={[
                {
                  key: "content_id",
                  label: "page.contentReport.post",
                  render: (r) => (
                    <RefName resource="content-items" id={r.content_id} link={false} />
                  ),
                },
                { key: "kind", kind: "enum", enumGroup: "contentKind" },
                { key: "views", label: "content.views", kind: "int" },
                { key: "reach", label: "content.reach", kind: "int" },
                { key: "saves", label: "content.saves", kind: "int" },
                {
                  key: "retention_3s",
                  label: "content.retention3s",
                  render: (r) => <Percent value={r.retention_3s} />,
                },
                {
                  key: "avg_watch_time_sec",
                  label: "content.avgWatch",
                  render: (r) => <Num value={r.avg_watch_time_sec} digits={1} />,
                },
                {
                  key: "avg_view_pct",
                  label: "content.avgViewPct",
                  render: (r) => <Percent value={r.avg_view_pct} />,
                },
                {
                  key: "completion_rate",
                  label: "content.completion",
                  render: (r) => <Percent value={r.completion_rate} />,
                },
                { key: "direct_messages", label: "content.directMessages", kind: "int" },
                { key: "leads", label: "content.leads", kind: "int" },
                { key: "won", label: "content.won", kind: "int" },
                {
                  key: "revenue",
                  label: "content.revenue",
                  render: (r) => <Money value={r.revenue} currency={currency} />,
                },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
}
