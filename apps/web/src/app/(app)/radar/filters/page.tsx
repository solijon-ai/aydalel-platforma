"use client";

import { CrudPage } from "@/components/data/CrudPage";

export default function TenderFiltersPage() {
  return (
    <CrudPage
      resource="tender-filters"
      title="nav.tenderFilters"
      description="page.tenderFilters.description"
      managePermission="radar.manage"
      wideForm
      filters={[{ name: "active", kind: "bool" }]}
      columns={[
        { key: "name" },
        { key: "keywords" },
        { key: "exclude_keywords" },
        { key: "ikpu_codes" },
        { key: "regions" },
        { key: "min_amount", kind: "decimal" },
        { key: "max_amount", kind: "decimal" },
        { key: "active", kind: "bool" },
      ]}
      fields={[
        { name: "name", kind: "text", required: true, wide: true },
        { name: "keywords", kind: "tags", wide: true, hint: "page.tenderFilters.keywordsHint" },
        { name: "exclude_keywords", kind: "tags", wide: true },
        { name: "ikpu_codes", kind: "tags", wide: true, hint: "page.tenders.ikpuHint" },
        { name: "regions", kind: "tags", wide: true },
        { name: "min_amount", kind: "decimal" },
        { name: "max_amount", kind: "decimal" },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
