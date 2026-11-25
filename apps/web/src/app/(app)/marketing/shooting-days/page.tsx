"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { RefName } from "@/components/data/refs";

export default function ShootingDaysPage() {
  return (
    <CrudPage
      resource="shooting-days"
      title="nav.shootingDays"
      description="page.shootingDays.description"
      managePermission="marketing.manage"
      wideForm
      filters={[
        { name: "from", param: "day__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "day__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "day", kind: "date" },
        { key: "location" },
        {
          key: "script_ids",
          render: (row) =>
            row.script_ids && row.script_ids.length > 0 ? (
              <ul className="text-xs">
                {row.script_ids.map((id) => (
                  <li key={id}>
                    <RefName resource="content-scripts" id={id} link={false} />
                  </li>
                ))}
              </ul>
            ) : (
              "—"
            ),
        },
        { key: "notes" },
      ]}
      fields={[
        { name: "day", kind: "date", required: true },
        { name: "location", kind: "text" },
        { name: "script_ids", kind: "tags", wide: true, hint: "page.shootingDays.scriptsHint" },
        { name: "notes", kind: "textarea" },
      ]}
    />
  );
}
