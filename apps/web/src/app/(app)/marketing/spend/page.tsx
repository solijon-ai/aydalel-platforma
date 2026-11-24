"use client";

import { CrudPage } from "@/components/data/CrudPage";

export default function AdSpendPage() {
  return (
    <CrudPage
      resource="ad-spend"
      title="nav.adSpend"
      description="page.adSpend.description"
      managePermission="ads.manage"
      filters={[
        { name: "campaign_id", kind: "ref", ref: { resource: "ad-campaigns" } },
        { name: "day_from", param: "day__gte", kind: "date", label: "common.dateFrom" },
        { name: "day_to", param: "day__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "day", kind: "date" },
        { key: "campaign_id", kind: "ref", ref: "ad-campaigns" },
        { key: "impressions", kind: "int" },
        { key: "clicks", kind: "int" },
        { key: "platform_leads", kind: "int" },
        { key: "spend", kind: "money", currencyKey: "currency" },
      ]}
      fields={[
        { name: "campaign_id", kind: "ref", ref: { resource: "ad-campaigns" }, required: true },
        { name: "day", kind: "date", required: true },
        { name: "spend", kind: "decimal", required: true },
        { name: "currency", kind: "currency", required: true, default: "USD" },
        { name: "impressions", kind: "int" },
        { name: "clicks", kind: "int" },
        { name: "platform_leads", kind: "int" },
      ]}
    />
  );
}
