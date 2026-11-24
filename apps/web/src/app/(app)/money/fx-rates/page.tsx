"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function FxRatesPage() {
  return (
    <CrudPage
      resource="fx-rates"
      title="nav.fxRates"
      description="page.fxRates.description"
      managePermission="finance.manage"
      filters={[
        { name: "currency", kind: "text" },
        { name: "source", kind: "select", options: ENUMS.fxSource, enumGroup: "fxSource" },
        { name: "from", param: "day__gte", kind: "date", label: "common.dateFrom" },
      ]}
      columns={[
        { key: "day", kind: "date" },
        { key: "currency", kind: "mono" },
        { key: "rate", render: (row) => <span className="tabular-nums">{row.rate ?? "—"}</span> },
        { key: "source", kind: "enum", enumGroup: "fxSource" },
      ]}
      fields={[
        { name: "currency", kind: "currency", required: true },
        { name: "day", kind: "date", required: true },
        { name: "rate", kind: "decimal", required: true, hint: "page.fxRates.rateHint" },
        {
          name: "source",
          kind: "select",
          options: ENUMS.fxSource,
          enumGroup: "fxSource",
          default: "manual",
        },
      ]}
    />
  );
}
