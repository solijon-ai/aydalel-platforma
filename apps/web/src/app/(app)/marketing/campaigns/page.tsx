"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function AdCampaignsPage() {
  return (
    <CrudPage
      resource="ad-campaigns"
      title="nav.adCampaigns"
      managePermission="ads.manage"
      search
      filters={[
        { name: "ad_account_id", kind: "ref", ref: { resource: "ad-accounts" } },
        {
          name: "status",
          kind: "select",
          options: ENUMS.campaignStatus,
          enumGroup: "campaignStatus",
        },
        { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
      ]}
      columns={[
        { key: "name" },
        { key: "ad_account_id", kind: "ref", ref: "ad-accounts" },
        { key: "platform", kind: "enum", enumGroup: "adPlatform" },
        { key: "status", kind: "enum", enumGroup: "campaignStatus" },
        { key: "utm_campaign", kind: "mono" },
        { key: "market", kind: "enum", enumGroup: "market" },
        { key: "source_id", kind: "ref", ref: "lead-sources" },
      ]}
      fields={[
        {
          name: "ad_account_id",
          kind: "ref",
          ref: { resource: "ad-accounts" },
          required: true,
          createOnly: true,
        },
        { name: "external_id", kind: "text", required: true },
        { name: "name", kind: "text", required: true },
        {
          name: "status",
          kind: "select",
          options: ENUMS.campaignStatus,
          enumGroup: "campaignStatus",
        },
        { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
        { name: "utm_campaign", kind: "text" },
      ]}
    />
  );
}
