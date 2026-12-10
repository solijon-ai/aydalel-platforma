"use client";

import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { MemberName } from "@/components/data/refs";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

export default function KpiPlansPage() {
  const { t } = useI18n();
  const { canViewMargin } = useAuth();
  // Foyda rejasi faqat marja ruxsati bilan tanlanadi.
  const metrics = ENUMS.kpiMetric.filter((m) => canViewMargin || m !== "profit");
  return (
    <CrudPage
      resource="kpi-plans"
      title="nav.kpiPlans"
      description="page.kpiPlans.description"
      managePermission="kpi.manage"
      filters={[
        { name: "period", kind: "month" },
        { name: "membership_id", kind: "member" },
        { name: "metric", kind: "select", options: metrics, enumGroup: "kpiMetric" },
      ]}
      columns={[
        { key: "period", kind: "month" },
        {
          key: "membership_id",
          render: (row) =>
            row.membership_id ? (
              <MemberName id={row.membership_id} />
            ) : (
              <span className="text-muted-foreground">{t("page.kpiPlans.company")}</span>
            ),
        },
        { key: "channel", kind: "mono" },
        { key: "metric", kind: "enum", enumGroup: "kpiMetric" },
        { key: "target", kind: "decimal" },
      ]}
      fields={[
        { name: "period", kind: "month", required: true, hint: "page.kpiPlans.periodHint" },
        {
          name: "metric",
          kind: "select",
          options: metrics,
          enumGroup: "kpiMetric",
          required: true,
        },
        { name: "target", kind: "decimal", required: true },
        { name: "membership_id", kind: "member", hint: "page.kpiPlans.memberHint" },
        { name: "channel", kind: "text", hint: "page.kpiPlans.channelHint" },
      ]}
    />
  );
}
