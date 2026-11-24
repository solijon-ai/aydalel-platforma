"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function DebtLimitsPage() {
  return (
    <CrudPage
      resource="debt-limits"
      title="nav.debtLimits"
      description="page.debtLimits.description"
      managePermission="credit.manage"
      filters={[
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "trust_level", kind: "select", options: ENUMS.trustLevel, enumGroup: "trustLevel" },
        { name: "blocked", kind: "bool" },
      ]}
      columns={[
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "limit_amount", kind: "money", currencyKey: "currency" },
        { key: "term_days", kind: "int" },
        { key: "trust_level", kind: "enum", enumGroup: "trustLevel" },
        { key: "blocked", kind: "bool" },
        { key: "note" },
      ]}
      fields={[
        {
          name: "contact_id",
          kind: "ref",
          ref: { resource: "contacts" },
          required: true,
          createOnly: true,
        },
        { name: "limit_amount", kind: "decimal", required: true },
        { name: "currency", kind: "currency", required: true, default: "USD" },
        { name: "term_days", kind: "int" },
        { name: "trust_level", kind: "select", options: ENUMS.trustLevel, enumGroup: "trustLevel" },
        { name: "blocked", kind: "bool" },
        { name: "note", kind: "textarea" },
      ]}
    />
  );
}
