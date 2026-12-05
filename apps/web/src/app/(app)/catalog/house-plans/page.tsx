"use client";

import { CrudPage } from "@/components/data/CrudPage";

/** Modulli uylar uchun bo'lib to'lash rejalari (oylar, boshlang'ich to'lov, ustama). */
export default function HousePlansPage() {
  return (
    <CrudPage
      resource="house-plans"
      title="nav.housePlans"
      description="page.housePlans.description"
      managePermission="houses.manage"
      filters={[{ name: "active", kind: "bool" }]}
      columns={[
        { key: "name", kind: "localized" },
        { key: "months", kind: "int" },
        { key: "down_payment_pct", kind: "decimal" },
        { key: "markup_pct", kind: "decimal" },
        { key: "house_type_id", kind: "ref", ref: "house-types" },
        { key: "active", kind: "bool" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "localized", required: true },
        { name: "months", kind: "int", required: true },
        { name: "down_payment_pct", kind: "decimal" },
        { name: "markup_pct", kind: "decimal" },
        {
          name: "house_type_id",
          kind: "ref",
          ref: { resource: "house-types" },
          hint: "page.housePlans.typeHint",
        },
        { name: "active", kind: "bool", default: true },
        { name: "position", kind: "int", label: "field.sortOrder" },
      ]}
    />
  );
}
