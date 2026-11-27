"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import { DateText } from "@/components/data/display";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import { Badge, Card, Field, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { localized } from "@/lib/utils";

type TenantRow = components["schemas"]["TenantAdminOut"];

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "default"> = {
  unlimited: "default",
  active: "success",
  trial: "warning",
  past_due: "danger",
  canceled: "danger",
};

const QUERY_KEY = ["platform", "tenants"] as const;
const NO_PLAN = "";

function PlanDialog({ tenant, onClose }: { tenant: TenantRow; onClose: () => void }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const plans = useQuery({
    queryKey: ["plans"],
    queryFn: () => unwrap(api.GET("/api/v1/plans")),
  });
  // So'rov bo'lsa — o'sha tarif tanlangan holda ochiladi (bir bosishda tasdiqlash)
  const [plan, setPlan] = React.useState<string>(
    tenant.billing.requested_plan?.plan_code ?? tenant.billing.plan?.code ?? NO_PLAN,
  );
  const [status, setStatus] = React.useState<"active" | "trial">("active");
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT("/api/v1/platform/tenants/{tenant_id}/subscription", {
          params: { path: { tenant_id: tenant.id } },
          body: { plan_code: plan === NO_PLAN ? null : plan, status },
        }),
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(t("common.saved"));
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={t("page.tenants.changePlan")} closeLabel={t("common.close")}>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <p className="text-sm text-muted-foreground">
            {t("page.tenants.changePlanText", { name: tenant.name })}
          </p>
          <Field label={t("billing.plan")} htmlFor="pt-plan">
            <Select id="pt-plan" value={plan} onChange={(e) => setPlan(e.target.value)}>
              <option value={NO_PLAN}>{t("billing.noPlan")}</option>
              {(plans.data ?? []).map((p) => (
                <option key={p.code} value={p.code}>
                  {localized(p.name, lang, p.code)}
                </option>
              ))}
            </Select>
          </Field>
          {plan !== NO_PLAN ? (
            <Field
              label={t("field.status")}
              htmlFor="pt-status"
              hint={t("page.tenants.statusHint")}
            >
              <Select
                id="pt-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as "active" | "trial")}
              >
                <option value="active">{t("enum.billingStatus.active")}</option>
                <option value="trial">{t("enum.billingStatus.trial")}</option>
              </Select>
            </Field>
          ) : null}
          <InlineError error={save.error} />
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {t("common.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function PlatformTenantsPage() {
  const { t, te, lang } = useI18n();
  const [editing, setEditing] = React.useState<TenantRow | null>(null);
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => unwrap(api.GET("/api/v1/platform/tenants")),
  });
  const rows = query.data ?? [];

  return (
    <div>
      <PageHeader title={t("nav.platformTenants")} description={t("page.tenants.description")} />
      <Card>
        {query.isPending ? (
          <Spinner />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>{t("field.name")}</TH>
                <TH>{t("page.tenants.template")}</TH>
                <TH>{t("billing.seats")}</TH>
                <TH>{t("billing.plan")}</TH>
                <TH>{t("field.status")}</TH>
                <TH>{t("billing.periodEnd")}</TH>
                <TH>{t("field.created_at")}</TH>
                <TH className="w-px" />
              </tr>
            </THead>
            <TBody>
              {rows.map((row) => {
                const b = row.billing;
                return (
                  <TR key={row.id}>
                    <TD>
                      <span className="block font-medium">{row.name}</span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {row.slug}
                      </span>
                    </TD>
                    <TD className="font-mono text-xs">{row.template_key}</TD>
                    <TD className="whitespace-nowrap">
                      {b.seat_limit === null || b.seat_limit === undefined
                        ? t("billing.seatsUnlimited", { used: b.seats_used })
                        : t("billing.seatsOf", { used: b.seats_used, limit: b.seat_limit })}
                    </TD>
                    <TD>
                      {b.plan ? localized(b.plan.name, lang, b.plan.code) : t("billing.noPlan")}
                      {b.requested_plan ? (
                        <Badge tone="warning" className="ml-2">
                          {t("page.tenants.requested", { plan: b.requested_plan.plan_code })}
                        </Badge>
                      ) : null}
                    </TD>
                    <TD>
                      <Badge tone={STATUS_TONE[b.status] ?? "default"}>
                        {te("billingStatus", b.status)}
                      </Badge>
                    </TD>
                    <TD>{b.period_end ? <DateText value={b.period_end} /> : "—"}</TD>
                    <TD>
                      <DateText value={row.created_at} />
                    </TD>
                    <TD className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("page.tenants.changePlan")}
                        title={t("page.tenants.changePlan")}
                        onClick={() => setEditing(row)}
                      >
                        <Pencil />
                      </Button>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
      {editing ? <PlanDialog tenant={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}
