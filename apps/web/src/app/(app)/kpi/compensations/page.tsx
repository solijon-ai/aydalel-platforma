"use client";

import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { useI18n } from "@/i18n/I18nProvider";

interface Scheme {
  base?: string;
  percent?: number | string;
  fixed_months?: number;
}

function SchemeCell({ scheme }: { scheme: Scheme | null }) {
  const { t, te } = useI18n();
  if (!scheme || Object.keys(scheme).length === 0)
    return <span className="text-xs text-muted-foreground">{t("page.compensations.default")}</span>;
  const parts: string[] = [];
  if (scheme.fixed_months)
    parts.push(t("page.compensations.fixedMonths", { n: scheme.fixed_months }));
  if (scheme.percent !== undefined)
    parts.push(
      t("page.bonuses.formula", {
        percent: String(scheme.percent),
        base: te("kpiMetric", scheme.base ?? "profit"),
      }),
    );
  return <span className="text-xs">{parts.join(" · ") || "—"}</span>;
}

export default function CompensationsPage() {
  const { me } = useAuth();
  return (
    <CrudPage
      resource="compensations"
      title="nav.compensations"
      description="page.compensations.description"
      managePermission="bonus.manage"
      wideForm
      filters={[{ name: "membership_id", kind: "member" }]}
      columns={[
        { key: "membership_id", kind: "member" },
        { key: "hired_on", kind: "date" },
        { key: "base_salary", kind: "money", currencyKey: "currency" },
        { key: "scheme", render: (row) => <SchemeCell scheme={row.scheme as Scheme | null} /> },
      ]}
      fields={[
        { name: "membership_id", kind: "member", required: true, createOnly: true },
        { name: "hired_on", kind: "date", required: true },
        { name: "base_salary", kind: "decimal" },
        { name: "currency", kind: "currency", required: true, default: me?.tenant.base_currency },
        {
          name: "scheme",
          kind: "json",
          jsonEmpty: "object",
          hint: "page.compensations.schemeHint",
        },
      ]}
    />
  );
}
