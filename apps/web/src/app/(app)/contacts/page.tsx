"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { Avatar } from "@/components/ui/avatar";
import { collectCustom, spreadCustom } from "@/features/customFields";
import { ContactKindName, useContactKinds } from "@/features/contactKinds";
import { DuplicateLink, normalizePlaceFields, useContactFields } from "@/features/crm";
import { ENUMS } from "@/lib/enums";

export default function ContactsPage() {
  const fields = useContactFields();
  const kinds = useContactKinds();
  return (
    <CrudPage
      resource="contacts"
      title="nav.contacts"
      description="page.contacts.description"
      managePermission="crm.manage"
      search
      wideForm
      canEdit={false}
      filters={[
        {
          name: "kind",
          kind: "select",
          options: kinds.options,
          optionLabels: kinds.labels,
          enumGroup: "contactKind",
        },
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
        {
          key: "full_name",
          className: "min-w-[13rem]",
          render: (row) => (
            <span className="flex items-center gap-2.5">
              <Avatar name={String(row.full_name ?? "")} className="size-8 text-[11px]" />
              <span className="font-medium">{row.full_name}</span>
            </span>
          ),
        },
        { key: "phone", kind: "phone" },
        { key: "kind", render: (row) => <ContactKindName code={row.kind} /> },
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
      prepare={(body, _mode, source) =>
        normalizePlaceFields(collectCustom(body, "custom_fields", source?.custom_fields))
      }
      renderErrorExtra={(error) => <DuplicateLink error={error} base="/contacts" />}
    />
  );
}
