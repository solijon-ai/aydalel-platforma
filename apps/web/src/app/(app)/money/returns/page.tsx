"use client";

import { CrudPage } from "@/components/data/CrudPage";

export default function ReturnsPage() {
  return (
    <CrudPage
      resource="returns"
      title="nav.returns"
      description="page.returns.description"
      managePermission="deals.manage"
      canEdit={false}
      filters={[
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
        {
          name: "status",
          kind: "select",
          options: ["pending", "approved", "rejected", "refunded"],
          enumGroup: "approvalStatus",
        },
      ]}
      columns={[
        { key: "created_at", kind: "date" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "product_id", kind: "ref", ref: "products" },
        { key: "quantity", kind: "decimal" },
        { key: "amount", kind: "money", currencyKey: "currency" },
        { key: "reason" },
        { key: "status", kind: "enum", enumGroup: "approvalStatus" },
      ]}
      fields={[
        { name: "deal_id", kind: "ref", ref: { resource: "deals" }, required: true },
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "quantity", kind: "decimal", required: true },
        { name: "amount", kind: "decimal", required: true },
        { name: "currency", kind: "currency", required: true, default: "USD" },
        { name: "reason", kind: "textarea", required: true },
      ]}
    />
  );
}
