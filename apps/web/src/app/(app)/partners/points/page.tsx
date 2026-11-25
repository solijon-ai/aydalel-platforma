"use client";

import { CrudPage } from "@/components/data/CrudPage";

export default function LoyaltyPointsPage() {
  return (
    <CrudPage
      resource="loyalty-points"
      title="nav.loyaltyPoints"
      description="page.loyaltyPoints.description"
      managePermission="partners.manage"
      canCreate={false}
      canEdit={false}
      canDelete={false}
      filters={[
        { name: "partner_id", kind: "ref", ref: { resource: "partners" } },
        { name: "from", param: "created_at__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "created_at__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "created_at", kind: "datetime" },
        { key: "partner_id", kind: "ref", ref: "partners" },
        { key: "points", kind: "int" },
        { key: "reason" },
        { key: "deal_id", kind: "ref", ref: "deals" },
      ]}
    />
  );
}
