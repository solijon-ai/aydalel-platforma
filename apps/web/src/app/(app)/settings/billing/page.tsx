"use client";

import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { Plan } from "@/api/types";
import { Money } from "@/components/data/display";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
} from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { DateText } from "@/components/data/display";
import { useI18n } from "@/i18n/I18nProvider";
import { localized } from "@/lib/utils";

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "default"> = {
  unlimited: "success",
  active: "success",
  trial: "warning",
  past_due: "danger",
  canceled: "danger",
};

function isZero(value: string | null | undefined): boolean {
  return value !== null && value !== undefined && /^0+(\.0+)?$/.test(value.trim());
}

/** Arzondan qimmatga; kelishiladigan (narxi 0) tarif oxirida. */
function sortPlans(plans: Plan[]): Plan[] {
  const key = (p: Plan) =>
    isZero(p.price_monthly) ? Number.POSITIVE_INFINITY : Number(p.price_monthly);
  return [...plans].sort((a, b) => key(a) - key(b));
}

function LimitList({ limits }: { limits: Record<string, unknown> }) {
  const { t, tx, te } = useI18n();
  const entries = Object.entries(limits);
  if (entries.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
      {entries.map(([key, value]) => (
        <li key={key}>
          {tx(`billing.limit.${key}`, undefined, key)}:{" "}
          {Array.isArray(value)
            ? value.map((m) => te("module", String(m))).join(", ")
            : value === "*"
              ? t("common.all")
              : value === null
                ? t("billing.unlimited")
                : typeof value === "boolean"
                  ? value
                    ? t("common.yes")
                    : t("common.no")
                  : String(value)}
        </li>
      ))}
    </ul>
  );
}

function PlanCard({ plan, current }: { plan: Plan; current: boolean }) {
  const { t, lang } = useI18n();
  return (
    <Card className={current ? "border-primary" : undefined}>
      <CardHeader>
        <CardTitle>{localized(plan.name, lang, plan.code)}</CardTitle>
        {current ? <Badge tone="primary">{t("billing.current")}</Badge> : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <p className="text-lg font-semibold">
          {/* Narxi 0 — kelishiladigan (korporativ) tarif. */}
          {isZero(plan.price_monthly) ? (
            t("billing.priceOnRequest")
          ) : (
            <>
              <Money value={plan.price_monthly} currency={plan.currency} />{" "}
              <span className="text-xs font-normal text-muted-foreground">
                {t("billing.perMonth")}
              </span>
            </>
          )}
        </p>
        <LimitList limits={plan.limits} />
      </CardContent>
    </Card>
  );
}

export default function BillingPage() {
  const { t, te, lang } = useI18n();
  const billing = useQuery({
    queryKey: ["billing"],
    queryFn: () => unwrap(api.GET("/api/v1/billing")),
  });
  const plans = useQuery({
    queryKey: ["plans"],
    queryFn: () => unwrap(api.GET("/api/v1/plans")),
  });
  const b = billing.data;
  // `modules`: ro'yxat yoki "*" (hammasi); bo'lmasa — tarifda cheklov yo'q.
  const modules = Array.isArray(b?.modules)
    ? b.modules.map((m) => te("module", m)).join(", ") || "—"
    : b?.modules === "*"
      ? t("common.all")
      : null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.billing")} description={t("page.billing.description")} />
      <Card>
        <CardHeader>
          <CardTitle>{t("billing.subscription")}</CardTitle>
          {b ? (
            <Badge tone={STATUS_TONE[b.status] ?? "default"}>{te("billingStatus", b.status)}</Badge>
          ) : null}
        </CardHeader>
        <CardContent>
          {billing.isPending ? (
            <Spinner />
          ) : billing.isError ? (
            <ErrorState error={billing.error} onRetry={() => void billing.refetch()} />
          ) : b ? (
            <DescList
              items={[
                {
                  label: t("billing.plan"),
                  value: b.plan ? localized(b.plan.name, lang, b.plan.code) : t("billing.noPlan"),
                },
                ...(b.plan
                  ? [
                      {
                        label: t("billing.price"),
                        value: <Money value={b.plan.price_monthly} currency={b.plan.currency} />,
                      },
                    ]
                  : []),
                { label: t("billing.periodEnd"), value: <DateText value={b.period_end} /> },
                {
                  label: t("billing.seats"),
                  value:
                    b.seat_limit === null
                      ? t("billing.seatsUnlimited", { used: b.seats_used })
                      : t("billing.seatsOf", { used: b.seats_used, limit: b.seat_limit }),
                },
                ...(modules
                  ? [
                      {
                        label: t("billing.modules"),
                        value: modules,
                      },
                    ]
                  : []),
              ]}
            />
          ) : null}
        </CardContent>
      </Card>
      <h2 className="text-sm font-semibold">{t("billing.plans")}</h2>
      {plans.isPending ? (
        <Spinner />
      ) : plans.isError ? (
        <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />
      ) : (plans.data ?? []).length === 0 ? (
        <Card>
          <EmptyState />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sortPlans(plans.data ?? []).map((p) => (
            <PlanCard key={p.code} plan={p} current={b?.plan?.code === p.code} />
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("billing.changeHint")}</p>
    </div>
  );
}
