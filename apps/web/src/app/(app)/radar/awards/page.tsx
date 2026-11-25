"use client";

import { CrudPage } from "@/components/data/CrudPage";

export default function TenderAwardsPage() {
  return (
    <CrudPage
      resource="tender-awards"
      title="nav.tenderAwards"
      description="page.tenderAwards.description"
      managePermission="radar.manage"
      search
      canCreate={false}
      canEdit={false}
      canDelete={false}
      filters={[
        { name: "region", kind: "text" },
        { name: "winner_inn", kind: "text" },
        { name: "we_participated", kind: "bool" },
        { name: "from", param: "awarded_at__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "awarded_at__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "awarded_at", kind: "date" },
        { key: "title", className: "min-w-64" },
        { key: "winner_name" },
        { key: "winner_inn", kind: "mono" },
        { key: "amount", kind: "money", currencyKey: "currency" },
        { key: "participants", kind: "int" },
        { key: "region" },
        { key: "tender_external_id", kind: "mono" },
      ]}
    />
  );
}
