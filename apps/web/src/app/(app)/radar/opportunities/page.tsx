"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function OpportunitiesPage() {
  return (
    <CrudPage
      resource="opportunities"
      title="nav.opportunities"
      description="page.opportunities.description"
      managePermission="radar.manage"
      search
      wideForm
      filters={[
        {
          name: "status",
          kind: "select",
          options: ENUMS.opportunityStatus,
          enumGroup: "opportunityStatus",
        },
        {
          name: "kind",
          kind: "select",
          options: ENUMS.opportunityKind,
          enumGroup: "opportunityKind",
        },
        { name: "region", kind: "text" },
      ]}
      columns={[
        { key: "title", className: "min-w-56" },
        { key: "kind", kind: "enum", enumGroup: "opportunityKind" },
        { key: "status", kind: "enum", enumGroup: "opportunityStatus" },
        { key: "company_name" },
        { key: "inn", kind: "mono" },
        { key: "region" },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "deal_id", kind: "ref", ref: "deals" },
      ]}
      fields={[
        { name: "title", kind: "text", required: true, wide: true },
        {
          name: "kind",
          kind: "select",
          options: ENUMS.opportunityKind,
          enumGroup: "opportunityKind",
          default: "other",
        },
        {
          name: "status",
          kind: "select",
          options: ENUMS.opportunityStatus,
          enumGroup: "opportunityStatus",
          default: "new",
        },
        { name: "company_name", kind: "text" },
        { name: "inn", kind: "text" },
        { name: "region", kind: "text" },
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
      ]}
    />
  );
}
