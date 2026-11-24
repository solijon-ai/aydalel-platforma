"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { Ratio } from "@/components/data/display";

export default function PriceHistoryPage() {
  return (
    <CrudPage
      resource="price-history"
      title="nav.priceHistory"
      description="page.priceHistory.description"
      managePermission="prices.manage"
      canCreate={false}
      canEdit={false}
      canDelete={false}
      filters={[
        { name: "price_list_id", kind: "ref", ref: { resource: "price-lists" } },
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "from", param: "created_at__gte", kind: "date", label: "common.dateFrom" },
      ]}
      columns={[
        { key: "created_at", kind: "datetime" },
        { key: "product_id", kind: "ref", ref: "products" },
        { key: "price_list_id", kind: "ref", ref: "price-lists" },
        { key: "old_amount", kind: "money", currencyKey: "currency" },
        { key: "new_amount", kind: "money", currencyKey: "currency" },
        { key: "change_pct", render: (row) => <Ratio value={row.change_pct} /> },
        { key: "created_by", kind: "member" },
        { key: "approval_id", render: (row) => (row.approval_id ? "✓" : "—") },
      ]}
    />
  );
}
