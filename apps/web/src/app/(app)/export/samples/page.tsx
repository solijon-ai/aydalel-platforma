"use client";

import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function SamplesPage() {
  const { me } = useAuth();
  return (
    <CrudPage
      resource="samples"
      title="nav.samples"
      description="page.samples.description"
      managePermission="export.manage"
      wideForm
      filters={[
        { name: "status", kind: "select", options: ENUMS.sampleStatus, enumGroup: "sampleStatus" },
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "from", param: "sent_on__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "sent_on__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "description" },
        { key: "product_id", kind: "ref", ref: "products" },
        { key: "status", kind: "enum", enumGroup: "sampleStatus" },
        { key: "sent_on", kind: "date" },
        { key: "delivered_on", kind: "date" },
        {
          key: "tracking_number",
          render: (row) => [row.carrier, row.tracking_number].filter(Boolean).join(" · ") || "—",
        },
        { key: "feedback" },
        { key: "cost", kind: "money", currencyKey: "currency" },
        { key: "deal_id", kind: "ref", ref: "deals" },
      ]}
      fields={[
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" }, required: true },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "description", kind: "text" },
        {
          name: "status",
          kind: "select",
          options: ENUMS.sampleStatus,
          enumGroup: "sampleStatus",
          default: "requested",
          hint: "page.samples.statusHint",
        },
        { name: "sent_on", kind: "date" },
        { name: "delivered_on", kind: "date" },
        { name: "carrier", kind: "text" },
        { name: "tracking_number", kind: "text" },
        { name: "cost", kind: "decimal" },
        { name: "currency", kind: "currency", default: me?.tenant.base_currency },
        { name: "feedback", kind: "textarea" },
      ]}
    />
  );
}
