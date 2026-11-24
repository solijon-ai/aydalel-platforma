"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { Num } from "@/components/data/display";
import { sub, parseDec, toFixed } from "@/lib/decimal";

function available(quantity: unknown, reserved: unknown): string | null {
  const q = parseDec(typeof quantity === "string" ? quantity : null);
  if (!q) return null;
  const r = parseDec(typeof reserved === "string" ? reserved : null) ?? { units: 0n, scale: 0 };
  return toFixed(sub(q, r), Math.max(q.scale, r.scale, 2));
}

export default function StockPage() {
  return (
    <CrudPage
      resource="stock-batches"
      title="nav.stock"
      description="page.stock.description"
      managePermission="stock.manage"
      search
      wideForm
      filters={[
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "location", kind: "text" },
        { name: "grade", kind: "text" },
      ]}
      columns={[
        { key: "batch_code", kind: "mono" },
        { key: "product_id", kind: "ref", ref: "products" },
        { key: "grade" },
        { key: "location" },
        { key: "quantity", kind: "decimal" },
        { key: "reserved", kind: "decimal" },
        {
          key: "available",
          label: "page.stock.available",
          render: (row) => <Num value={available(row.quantity, row.reserved)} />,
        },
        { key: "unit_code", kind: "mono" },
        { key: "cost_price", kind: "decimal", margin: true },
        { key: "received_on", kind: "date" },
      ]}
      fields={[
        {
          name: "product_id",
          kind: "ref",
          ref: { resource: "products" },
          required: true,
          createOnly: true,
        },
        { name: "batch_code", kind: "text", required: true },
        { name: "quantity", kind: "decimal", required: true },
        {
          name: "unit_code",
          kind: "ref",
          ref: { resource: "units", valueKey: "code" },
          required: true,
        },
        { name: "grade", kind: "text" },
        { name: "location", kind: "text" },
        { name: "received_on", kind: "date" },
        { name: "note", kind: "textarea" },
      ]}
    />
  );
}
