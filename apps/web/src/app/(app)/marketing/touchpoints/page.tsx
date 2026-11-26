"use client";

import { CrudPage } from "@/components/data/CrudPage";

export default function TouchpointsPage() {
  return (
    <CrudPage
      resource="touchpoints"
      title="nav.touchpoints"
      description="page.touchpoints.description"
      managePermission="ads.manage"
      canCreate={false}
      canEdit={false}
      canDelete={false}
      filters={[
        { name: "source_id", kind: "ref", ref: { resource: "lead-sources" } },
        { name: "ad_campaign_id", kind: "ref", ref: { resource: "ad-campaigns" } },
        { name: "channel", kind: "text" },
        { name: "is_direct", kind: "bool" },
        { name: "from", param: "occurred_at__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "occurred_at__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "occurred_at", kind: "datetime" },
        { key: "channel", kind: "enum", enumGroup: "sourceChannel" },
        { key: "source_id", kind: "ref", ref: "lead-sources" },
        { key: "ad_campaign_id", kind: "ref", ref: "ad-campaigns" },
        { key: "utm_source", kind: "mono" },
        { key: "utm_campaign", kind: "mono" },
        { key: "click_id_kind", kind: "mono" },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "is_direct", kind: "bool" },
      ]}
    />
  );
}
