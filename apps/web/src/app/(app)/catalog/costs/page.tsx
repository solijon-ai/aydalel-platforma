"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function ProductCostsPage() {
  return (
    <CrudPage
      resource="product-costs"
      title="nav.productCosts"
      description="page.productCosts.description"
      managePermission="finance.view_margin"
      filters={[
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "from", param: "valid_from__gte", kind: "date", label: "common.dateFrom" },
      ]}
      columns={[
        { key: "product_id", kind: "ref", ref: "products" },
        { key: "cost_price", kind: "money", currencyKey: "currency" },
        { key: "valid_from", kind: "date" },
        { key: "source", kind: "enum", enumGroup: "costSource" },
        { key: "batch_ref", kind: "mono" },
      ]}
      fields={[
        { name: "product_id", kind: "ref", ref: { resource: "products" }, required: true },
        { name: "cost_price", kind: "decimal", required: true },
        { name: "currency", kind: "currency", required: true },
        { name: "valid_from", kind: "date", required: true },
        { name: "source", kind: "select", options: ENUMS.costSource, enumGroup: "costSource" },
        { name: "batch_ref", kind: "text" },
      ]}
    />
  );
}
