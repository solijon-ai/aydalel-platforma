"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { collectCustom, spreadCustom } from "@/features/customFields";
import { DuplicateLink, useContactFields } from "@/features/crm";
import { ENUMS } from "@/lib/enums";

export default function ContactsPage() {
  const fields = useContactFields();
  return (
    <CrudPage
      resource="contacts"
      title="nav.contacts"
      managePermission="crm.manage"
      search
      wideForm
      canEdit={false}
      filters={[
        { name: "kind", kind: "text" },
        { name: "owner_id", kind: "member" },
        { name: "source_id", kind: "ref", ref: { resource: "lead-sources" } },
        { name: "city", kind: "text" },
        {
          name: "retention_status",
          kind: "select",
          options: ENUMS.retention,
          enumGroup: "retention",
        },
      ]}
      columns={[
        { key: "full_name" },
        { key: "phone", kind: "mono" },
        { key: "kind", kind: "enum", enumGroup: "contactKind" },
        { key: "company_id", kind: "ref", ref: "companies" },
        { key: "city" },
        { key: "owner_id", kind: "member" },
        { key: "source_id", kind: "ref", ref: "lead-sources" },
        { key: "purchase_count", kind: "int" },
        { key: "last_purchase_at", kind: "date" },
        { key: "retention_status", kind: "enum", enumGroup: "retention" },
      ]}
      rowHref={(row) => `/contacts/${row.id}`}
      fields={fields}
      toFormSource={(row) => spreadCustom(row, "custom_fields") ?? row}
      prepare={(body, _mode, source) => collectCustom(body, "custom_fields", source?.custom_fields)}
      renderErrorExtra={(error) => <DuplicateLink error={error} base="/contacts" />}
    />
  );
}
