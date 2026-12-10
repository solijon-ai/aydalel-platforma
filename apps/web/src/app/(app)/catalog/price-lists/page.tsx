"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { CurrencyName } from "@/features/currencyName";

export default function PriceListsPage() {
  return (
    <CrudPage
      resource="price-lists"
      title="nav.priceLists"
      description="page.priceLists.description"
      managePermission="prices.manage"
      filters={[
        { name: "currency", kind: "text" },
        { name: "is_public", kind: "bool" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "name", kind: "localized" },
        { key: "currency", render: (row) => <CurrencyName code={row.currency} /> },
        { key: "is_default", kind: "bool" },
        { key: "is_public", kind: "bool" },
        { key: "active", kind: "bool" },
        { key: "position", kind: "int", label: "field.sortOrder" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        {
          name: "code",
          kind: "text",
          required: true,
          createOnly: true,
          hint: "page.priceLists.codeHint",
        },
        { name: "name", kind: "localized", required: true },
        { name: "currency", kind: "currency", required: true, createOnly: true },
        { name: "is_default", kind: "bool" },
        { name: "is_public", kind: "bool" },
        { name: "active", kind: "bool", default: true },
        { name: "position", kind: "int", label: "field.sortOrder", default: "1" },
      ]}
    />
  );
}
