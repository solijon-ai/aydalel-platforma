"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Calculator } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { formatMoney } from "@/lib/money";

const CALC_FIELDS: readonly FormField[] = [
  { name: "period", kind: "month", required: true, hint: "page.bonuses.periodHint" },
];

interface BonusDetails {
  base?: string;
  percent?: string;
  fixed_period?: boolean;
  contracts?: number;
  salary?: string | null;
}

function DetailsCell({ details, currency }: { details: BonusDetails | null; currency?: string }) {
  const { t, lang, te } = useI18n();
  if (!details) return <>—</>;
  const parts: string[] = [];
  if (details.fixed_period) parts.push(t("page.bonuses.fixedPeriod"));
  else if (details.base && details.percent)
    parts.push(
      t("page.bonuses.formula", { percent: details.percent, base: te("kpiMetric", details.base) }),
    );
  if (details.salary)
    parts.push(`${t("field.base_salary")}: ${formatMoney(details.salary, currency, lang)}`);
  if (details.contracts !== undefined)
    parts.push(`${te("kpiMetric", "contracts")}: ${details.contracts}`);
  return <span className="text-xs text-muted-foreground">{parts.join(" · ") || "—"}</span>;
}

export default function BonusesPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [calculating, setCalculating] = React.useState(false);

  return (
    <>
      <CrudPage
        resource="bonuses"
        title="nav.bonuses"
        description="page.bonuses.description"
        managePermission="bonus.manage"
        canCreate={false}
        canDelete={false}
        headerActions={
          can("bonus.manage") ? (
            <Button variant="outline" onClick={() => setCalculating(true)}>
              <Calculator />
              {t("page.bonuses.calculate")}
            </Button>
          ) : null
        }
        filters={[
          { name: "membership_id", kind: "member" },
          { name: "status", kind: "select", options: ENUMS.bonusStatus, enumGroup: "bonusStatus" },
          { name: "period", kind: "month" },
        ]}
        columns={[
          { key: "period", kind: "month" },
          { key: "membership_id", kind: "member" },
          { key: "amount", kind: "money", currencyKey: "currency" },
          { key: "status", kind: "enum", enumGroup: "bonusStatus" },
          {
            key: "details",
            render: (row) => (
              <DetailsCell
                details={row.details as BonusDetails | null}
                currency={row.currency ?? undefined}
              />
            ),
          },
        ]}
        fields={[
          {
            name: "status",
            kind: "select",
            options: ENUMS.bonusStatus,
            enumGroup: "bonusStatus",
            required: true,
          },
        ]}
      />
      <FormDialog
        open={calculating}
        onOpenChange={setCalculating}
        title={t("page.bonuses.calculate")}
        fields={CALC_FIELDS}
        mode="create"
        submitLabel={t("page.bonuses.calculate")}
        onSubmit={async (body) => {
          const result = await unwrap(
            api.POST("/api/v1/bonuses/calculate", {
              params: { query: { period: String(body.period) } },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["bonuses"] });
          toast.success(t("page.bonuses.calculated", { count: result.count }));
          setCalculating(false);
        }}
      />
    </>
  );
}
