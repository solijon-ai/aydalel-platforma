"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { PhotosButton } from "@/features/files";
import { ENUMS } from "@/lib/enums";

/** Tashriflar xodimlar ilovasida (GPS, rasm, oflayn) yoziladi; panelda — ko'rish va tuzatish. */
export default function VisitsPage() {
  return (
    <CrudPage
      resource="visits"
      title="nav.visits"
      description="page.visits.description"
      managePermission="visits.manage"
      canCreate={false}
      wideForm
      filters={[
        { name: "result", kind: "select", options: ENUMS.visitResult, enumGroup: "visitResult" },
        { name: "membership_id", kind: "member" },
        { name: "site_object_id", kind: "ref", ref: { resource: "site-objects" } },
        { name: "from", param: "visited_at__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "visited_at__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "visited_at", kind: "datetime" },
        { key: "membership_id", kind: "member" },
        { key: "result", kind: "enum", enumGroup: "visitResult" },
        { key: "site_object_id", kind: "ref", ref: "site-objects" },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "next_step" },
        { key: "next_step_at", kind: "datetime" },
        {
          key: "photo_keys",
          render: (row) => <PhotosButton keys={row.photo_keys} />,
        },
        { key: "notes" },
      ]}
      fields={[
        {
          name: "result",
          kind: "select",
          options: ENUMS.visitResult,
          enumGroup: "visitResult",
          required: true,
        },
        { name: "visited_at", kind: "datetime", required: true },
        { name: "site_object_id", kind: "ref", ref: { resource: "site-objects" } },
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
        { name: "next_step", kind: "text" },
        { name: "next_step_at", kind: "datetime" },
        { name: "notes", kind: "textarea" },
      ]}
    />
  );
}
