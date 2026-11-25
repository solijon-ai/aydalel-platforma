"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { Duration } from "@/features/calls";
import { ENUMS } from "@/lib/enums";

export default function CallsPage() {
  return (
    <CrudPage
      resource="calls"
      title="nav.calls"
      description="page.calls.description"
      managePermission="calls.manage"
      canCreate={false}
      canEdit={false}
      canDelete={false}
      rowHref={(row) => `/calls/${row.id}`}
      filters={[
        {
          name: "direction",
          kind: "select",
          options: ENUMS.callDirection,
          enumGroup: "callDirection",
        },
        { name: "status", kind: "select", options: ENUMS.callStatus, enumGroup: "callStatus" },
        { name: "membership_id", kind: "member" },
        { name: "from", param: "started_at__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "started_at__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "started_at", kind: "datetime" },
        { key: "direction", kind: "enum", enumGroup: "callDirection" },
        { key: "status", kind: "enum", enumGroup: "callStatus" },
        { key: "from_phone", kind: "mono" },
        { key: "to_phone", kind: "mono" },
        {
          key: "duration_seconds",
          render: (row) => <Duration seconds={row.duration_seconds} />,
        },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "membership_id", kind: "member" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        {
          key: "summary",
          render: (row) => (
            <span className="line-clamp-2 max-w-xs text-xs text-muted-foreground">
              {row.summary || "—"}
            </span>
          ),
        },
      ]}
    />
  );
}
