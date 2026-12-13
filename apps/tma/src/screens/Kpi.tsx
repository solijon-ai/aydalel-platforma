import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import type { KpiMe, KpiValues } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Screen } from "../components/nav";
import { Money, Progress, Section, SoonOrError, Spinner } from "../components/ui";
import { useI18n, type MessageKey } from "../i18n";
import { bonusRows } from "../lib/labels";
import { formatMoney, formatNumber, toPercent } from "../lib/money";
import { formatPeriod } from "../lib/time";

const METRICS: (keyof KpiValues)[] = ["leads", "contracts", "quantity", "revenue"];

const hasValue = (v: unknown) => v !== undefined && v !== null && v !== "";

export default function Kpi() {
  const { t, lang } = useI18n();
  const { me, can } = useAuth();
  const kpi = useQuery({
    queryKey: ["kpi", "me"],
    queryFn: () => api.get<KpiMe>("/kpi/me"),
    retry: false,
  });
  const k = kpi.data;
  const fmt = (metric: keyof KpiValues, v: KpiValues[keyof KpiValues]) =>
    metric === "revenue"
      ? formatMoney(v === null || v === undefined ? null : String(v), me.tenant.base_currency, lang)
      : formatNumber(
          v === null || v === undefined ? null : String(v),
          lang,
          metric === "quantity" ? 1 : 0,
        );

  return (
    <Screen title={t("more.kpi")} back="/more">
      {kpi.isLoading && <Spinner />}
      {kpi.error && <SoonOrError error={kpi.error} onRetry={() => void kpi.refetch()} />}
      {k && (
        <>
          <div className="hero">
            <div className="muted">{formatPeriod(k.period, lang)}</div>
            {k.rank !== null && <div className="hero-title">{t("kpi.rank", { rank: k.rank })}</div>}
          </div>
          <Section title={t("kpi.plan_fact")}>
            {METRICS.filter(
              // Rejasi qo'yilmagan va hali fakti yo'q ko'rsatkich — bo'sh "0 / —" qatori ko'rsatilmaydi
              (m) => hasValue(k.plan[m]) || Number(k.fact[m] ?? 0) !== 0,
            ).map((m) => {
              const pct = toPercent(
                k.progress[m] === undefined || k.progress[m] === null
                  ? null
                  : String(k.progress[m]),
              );
              return (
                <div key={m} className="kpi-row">
                  <div className="kv">
                    <span>{t(`kpi.${m}` as MessageKey)}</span>
                    <span>
                      <b>{fmt(m, k.fact[m])}</b>
                      <span className="muted"> / {fmt(m, k.plan[m])}</span>
                      {pct !== null && <span className="muted small"> · {pct}%</span>}
                    </span>
                  </div>
                  <Progress value={pct} />
                  {k.forecast[m] !== undefined && k.forecast[m] !== null && (
                    <div className="muted small">
                      {t("kpi.forecast")}: {fmt(m, k.forecast[m])}
                    </div>
                  )}
                </div>
              );
            })}
          </Section>
          {can("bonus.read") && (
            <Section title={t("kpi.bonus")}>
              <div className="kv big">
                <span className="muted">{t("kpi.bonus_amount")}</span>
                <Money value={k.bonus.amount} currency={k.bonus.currency} />
              </div>
              {bonusRows(k.bonus.details).map((row) =>
                row.kind === "flag" ? (
                  <div key={row.key} className="hint warn-text pad">
                    {t(row.label)}
                  </div>
                ) : (
                  <div key={row.key} className="kv">
                    <span className="muted">{row.label ? t(row.label) : row.title}</span>
                    <span>
                      {row.kind === "base" && t(`kpi.bonus.base.${row.value}`)}
                      {row.kind === "percent" && `${formatNumber(row.value, lang)}%`}
                      {row.kind === "count" && formatNumber(row.value, lang, 0)}
                      {row.kind === "money" && (
                        <Money value={row.value} currency={k.bonus.currency} />
                      )}
                      {row.kind === "text" && row.value}
                    </span>
                  </div>
                ),
              )}
            </Section>
          )}
        </>
      )}
    </Screen>
  );
}
