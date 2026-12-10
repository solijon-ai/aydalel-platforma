"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { ApiError } from "@/api/http";
import type { Plan } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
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
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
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

/** `billing.plan_mismatch`: nima sig'mayotgani (xodimlar soni, tarifga kirmagan modullar). */
function MismatchDetails({ error }: { error: unknown }) {
  const { t, te } = useI18n();
  if (!(error instanceof ApiError) || error.code !== "billing.plan_mismatch") return null;
  const problems = Array.isArray(error.details.problems)
    ? (error.details.problems as Record<string, unknown>[])
    : [];
  return (
    <ul className="list-disc pl-5 text-xs text-destructive">
      {problems.map((p, i) => (
        <li key={i}>
          {p.code === "billing.seat_limit"
            ? t("billing.mismatchSeats", { used: String(p.used), limit: String(p.limit) })
            : t("billing.mismatchModules", {
                modules: (Array.isArray(p.modules) ? p.modules : [])
                  .map((m) => te("module", String(m)))
                  .join(", "),
              })}
        </li>
      ))}
    </ul>
  );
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

function PlanCard({
  plan,
  current,
  requested,
  canRequest,
}: {
  plan: Plan;
  current: boolean;
  requested: boolean;
  canRequest: boolean;
}) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [error, setError] = React.useState<unknown>(null);
  const request = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/api/v1/billing/plan-request", { body: { plan_code: plan.code } })),
    onSuccess: () => {
      setError(null);
      toast.success(t("billing.requestSent"));
      void qc.invalidateQueries({ queryKey: ["billing"] });
    },
    onError: setError,
  });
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
        {requested ? (
          <Badge tone="warning" className="self-start">
            {t("billing.requested")}
          </Badge>
        ) : !current && canRequest ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="self-start"
            loading={request.isPending}
            onClick={() => request.mutate()}
          >
            {t("billing.requestPlan")}
          </Button>
        ) : null}
        <InlineError error={error} />
        <MismatchDetails error={error} />
      </CardContent>
    </Card>
  );
}

/** Shartnoma asosida ishlaydigan (obunasi yo'q) kompaniya: tariflar va "so'rash" tugmalari yo'q. */
function ContractNotice() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.billing")} />
      <Card>
        <CardHeader>
          <CardTitle>{t("billing.contractTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{t("billing.contractHint")}</p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function BillingPage() {
  const { me } = useAuth();
  if (!me?.has_subscription) return <ContractNotice />;
  return <SubscriptionPage />;
}

function SubscriptionPage() {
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
            <PlanCard
              key={p.code}
              plan={p}
              current={b?.plan?.code === p.code}
              requested={b?.requested_plan?.plan_code === p.code}
              canRequest={Boolean(b)}
            />
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("billing.changeHint")}</p>
    </div>
  );
}
