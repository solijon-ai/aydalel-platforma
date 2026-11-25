"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function SiteObjectsPage() {
  return (
    <CrudPage
      resource="site-objects"
      title="nav.siteObjects"
      description="page.siteObjects.description"
      managePermission="visits.manage"
      search
      wideForm
      filters={[
        {
          name: "status",
          kind: "select",
          options: ENUMS.siteObjectStatus,
          enumGroup: "siteObjectStatus",
        },
        { name: "owner_id", kind: "member" },
      ]}
      columns={[
        { key: "name" },
        { key: "status", kind: "enum", enumGroup: "siteObjectStatus" },
        { key: "address" },
        {
          key: "lat",
          label: "page.siteObjects.coordinates",
          render: (row) => (
            <span className="font-mono text-xs">
              {row.lat && row.lng ? `${row.lat}, ${row.lng}` : "—"}
            </span>
          ),
        },
        { key: "owner_id", kind: "member" },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "deal_id", kind: "ref", ref: "deals" },
      ]}
      fields={[
        { name: "name", kind: "text", required: true, wide: true },
        { name: "lat", kind: "decimal", required: true, hint: "page.siteObjects.latHint" },
        { name: "lng", kind: "decimal", required: true, hint: "page.siteObjects.lngHint" },
        { name: "address", kind: "text", wide: true },
        {
          name: "status",
          kind: "select",
          options: ENUMS.siteObjectStatus,
          enumGroup: "siteObjectStatus",
          default: "new",
        },
        { name: "owner_id", kind: "member" },
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
        { name: "notes", kind: "textarea" },
      ]}
    />
  );
}
