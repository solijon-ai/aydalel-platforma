"use client";

import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { KpiTeamRow } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Card, CardContent, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { AdvicePanel } from "@/features/advice";
import { MonthPicker, useMonth } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { cmp, divideStrings, parseDec } from "@/lib/decimal";
import { ENUMS } from "@/lib/enums";
import { formatMoney, formatNumber, formatRatio, type UiLang } from "@/lib/money";
import { cn } from "@/lib/utils";

const MONEY_METRICS = new Set(["revenue", "profit"]);
const DECIMAL_METRICS = new Set(["quantity"]);

function formatMetric(metric: string, value: string | undefined, currency: string, lang: UiLang) {
  if (value === undefined) return "—";
  if (MONEY_METRICS.has(metric)) return formatMoney(value, currency, lang);
  return formatNumber(value, lang, DECIMAL_METRICS.has(metric) ? 2 : 0);
}

function sameValue(a: string | undefined, b: string | undefined): boolean {
  const x = parseDec(a);
  const y = parseDec(b);
  return x !== null && y !== null && cmp(x, y) === 0;
}

/** Bajarilish ulushi: ≥ 100% yashil, < 70% qizil (faqat rang). */
function progressTone(progress: string | null): string {
  const d = parseDec(progress);
  if (!d) return "";
  if (cmp(d, { units: 1n, scale: 0 }) >= 0) return "text-success";
  if (cmp(d, { units: 7n, scale: 1 }) < 0) return "text-destructive";
  return "";
}

function MetricCell({
  metric,
  row,
  currency,
}: {
  metric: string;
  row: KpiTeamRow;
  currency: string;
}) {
  const { lang, t } = useI18n();
  const fact = row.fact[metric];
  const plan = row.plan[metric];
  const forecast = row.forecast?.[metric];
  const progress = divideStrings(fact, plan);
  const forecastProgress = divideStrings(forecast, plan);
  return (
    <div className="flex flex-col whitespace-nowrap tabular-nums">
      <span className="font-medium">{formatMetric(metric, fact, currency, lang)}</span>
      {plan !== undefined ? (
        <span className="text-xs text-muted-foreground">
          / {formatMetric(metric, plan, currency, lang)}
          {progress !== null ? (
            <span className={cn("ml-1", progressTone(progress))}>
              ({formatRatio(progress, lang, 0)})
            </span>
          ) : null}
        </span>
      ) : null}
      {forecast !== undefined && !sameValue(forecast, fact) ? (
        <span className={cn("text-xs", progressTone(forecastProgress))}>
          {t("page.kpiTeam.forecast")}: {formatMetric(metric, forecast, currency, lang)}
        </span>
      ) : null}
    </div>
  );
}

export default function KpiTeamPage() {
  const { t, te } = useI18n();
  const { me } = useAuth();
  const currency = me?.tenant.base_currency ?? "";
  const [period, setPeriod] = useMonth();
  const team = useQuery({
    queryKey: ["kpi", "team", period],
    queryFn: () => unwrap(api.GET("/api/v1/kpi/team", { params: { query: { period } } })),
  });
  const rows = team.data ?? [];
  // Ko'rsatkichlar — server qaytarganlari (marja ruxsatisiz `profit` kelmaydi).
  const present = new Set(rows.flatMap((r) => Object.keys(r.fact)));
  const metrics = ENUMS.kpiMetric.filter((m) => present.has(m));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("nav.kpiTeam")}
        description={t("page.kpiTeam.description")}
        actions={<MonthPicker value={period} onChange={setPeriod} />}
      />
      <AdvicePanel screen="kpi" query={{ period }} />
      <Card>
        {team.isPending ? (
          <CardContent>
            <Skeleton className="h-48 w-full" />
          </CardContent>
        ) : team.isError ? (
          <ErrorState error={team.error} onRetry={() => void team.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH className="w-px">#</TH>
                <TH>{t("field.membership_id")}</TH>
                {metrics.map((m) => (
                  <TH key={m}>{te("kpiMetric", m)}</TH>
                ))}
              </tr>
            </THead>
            <TBody>
              {rows.map((row, i) => (
                <TR key={row.membership_id}>
                  <TD className="tabular-nums text-muted-foreground">{i + 1}</TD>
                  <TD className="font-medium">{row.name}</TD>
                  {metrics.map((m) => (
                    <TD key={m}>
                      <MetricCell metric={m} row={row} currency={currency} />
                    </TD>
                  ))}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
      <p className="text-xs text-muted-foreground">{t("page.kpiTeam.legend")}</p>
    </div>
  );
}
