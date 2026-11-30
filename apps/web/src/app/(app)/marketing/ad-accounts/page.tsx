"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function AdAccountsPage() {
  return (
    <CrudPage
      resource="ad-accounts"
      title="nav.adAccounts"
      description="page.adAccounts.description"
      managePermission="ads.manage"
      filters={[
        { name: "platform", kind: "select", options: ENUMS.adPlatform, enumGroup: "adPlatform" },
        { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "name" },
        { key: "platform", kind: "enum", enumGroup: "adPlatform" },
        { key: "external_id", kind: "mono" },
        { key: "currency" },
        { key: "market", kind: "enum", enumGroup: "market" },
        { key: "integration_id", kind: "ref", ref: "integrations" },
        { key: "active", kind: "bool" },
      ]}
      fields={[
        {
          name: "platform",
          kind: "select",
          options: ENUMS.adPlatform,
          enumGroup: "adPlatform",
          required: true,
          createOnly: true,
        },
        { name: "external_id", kind: "text", required: true },
        { name: "name", kind: "text", required: true },
        { name: "currency", kind: "currency", required: true },
        { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
        { name: "integration_id", kind: "ref", ref: { resource: "integrations" } },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
