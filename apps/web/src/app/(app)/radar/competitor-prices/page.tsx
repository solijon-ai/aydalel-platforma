"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { safeHref } from "@/features/reports";

function hostOf(url: string): string {
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}

export default function CompetitorPricesPage() {
  return (
    <CrudPage
      resource="competitor-prices"
      title="nav.competitorPrices"
      description="page.competitorPrices.description"
      managePermission="radar.manage"
      search
      wideForm
      filters={[
        { name: "competitor", kind: "text" },
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "from", param: "observed_on__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "observed_on__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "observed_on", kind: "date" },
        { key: "competitor" },
        { key: "product_ref" },
        { key: "product_id", kind: "ref", ref: "products" },
        { key: "price", kind: "money", currencyKey: "currency" },
        { key: "unit", kind: "codeRef", ref: "units" },
        {
          key: "source_url",
          render: (row) =>
            safeHref(row.source_url) ? (
              <a
                href={safeHref(row.source_url)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                {hostOf(row.source_url ?? "")}
              </a>
            ) : (
              row.source_url || "—"
            ),
        },
        { key: "note" },
      ]}
      fields={[
        { name: "competitor", kind: "text", required: true },
        {
          name: "product_ref",
          kind: "text",
          required: true,
          hint: "page.competitorPrices.productRefHint",
        },
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "price", kind: "decimal", required: true },
        { name: "currency", kind: "currency", required: true },
        { name: "unit", kind: "text" },
        { name: "observed_on", kind: "date", required: true },
        { name: "source_url", kind: "url" },
        { name: "note", kind: "textarea" },
      ]}
    />
  );
}
