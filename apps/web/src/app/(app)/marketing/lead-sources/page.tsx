"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function LeadSourcesPage() {
  return (
    <CrudPage
      resource="lead-sources"
      title="nav.leadSources"
      description="page.leadSources.description"
      managePermission="crm.configure"
      search
      wideForm
      filters={[
        {
          name: "kind",
          kind: "select",
          options: ENUMS.leadSourceKind,
          enumGroup: "leadSourceKind",
        },
        { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "name" },
        { key: "kind", kind: "enum", enumGroup: "leadSourceKind" },
        { key: "channel" },
        { key: "utm_campaign", kind: "mono" },
        { key: "phone", kind: "phone" },
        { key: "market", kind: "enum", enumGroup: "market" },
        { key: "active", kind: "bool" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "text", required: true },
        {
          name: "kind",
          kind: "select",
          options: ENUMS.leadSourceKind,
          enumGroup: "leadSourceKind",
          required: true,
        },
        { name: "channel", kind: "text", required: true, hint: "page.leadSources.channelHint" },
        { name: "utm_source", kind: "text" },
        { name: "utm_medium", kind: "text" },
        { name: "utm_campaign", kind: "text" },
        { name: "phone", kind: "tel" },
        { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
        { name: "ad_campaign_id", kind: "ref", ref: { resource: "ad-campaigns" } },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
