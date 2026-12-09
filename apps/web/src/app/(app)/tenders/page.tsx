"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { EimzoNote, PortalLink, ScoreBadge, TENDER_FIELDS } from "@/features/tenders";
import { ENUMS } from "@/lib/enums";

const SCORES = ["5", "6", "7", "8", "9", "10"] as const;

export default function TendersPage() {
  return (
    <CrudPage
      resource="tenders"
      title="nav.tenders"
      description="page.tenders.description"
      managePermission="radar.manage"
      search
      wideForm
      canEdit={false}
      rowHref={(row) => `/tenders/${row.id}`}
      filters={[
        { name: "status", kind: "select", options: ENUMS.tenderStatus, enumGroup: "tenderStatus" },
        { name: "region", kind: "text" },
        {
          name: "min_score",
          param: "score__gte",
          kind: "select",
          options: SCORES,
          enumGroup: "score",
          label: "page.tenders.minScore",
        },
        {
          name: "from",
          param: "deadline_at__gte",
          kind: "date",
          label: "page.tenders.deadlineFrom",
        },
        { name: "to", param: "deadline_at__lte", kind: "date", label: "page.tenders.deadlineTo" },
        { name: "owner_id", kind: "member" },
      ]}
      columns={[
        { key: "title", className: "min-w-64" },
        { key: "score", render: (row) => <ScoreBadge score={row.score} /> },
        { key: "status", kind: "enum", enumGroup: "tenderStatus" },
        { key: "customer_name" },
        { key: "region" },
        { key: "amount", kind: "money", currencyKey: "currency" },
        { key: "deadline_at", kind: "datetime" },
        { key: "source_code", kind: "mono" },
        { key: "owner_id", kind: "member" },
        {
          key: "url",
          label: "page.tender.portalShort",
          sortable: false,
          render: (row) => <PortalLink url={row.url} compact />,
        },
      ]}
      fields={TENDER_FIELDS}
    >
      <div className="mb-4">
        <EimzoNote />
      </div>
    </CrudPage>
  );
}
