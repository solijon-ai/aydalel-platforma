"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { collectCustom, spreadCustom } from "@/features/customFields";
import { ContactKindName } from "@/features/contactKinds";
import { DuplicateLink, normalizePlaceFields, useCompanyFields } from "@/features/crm";

export default function CompaniesPage() {
  const fields = useCompanyFields();
  return (
    <CrudPage
      resource="companies"
      title="nav.companies"
      description="page.companies.description"
      managePermission="crm.manage"
      search
      wideForm
      canEdit={false}
      filters={[
        { name: "kind", kind: "text" },
        { name: "owner_id", kind: "member" },
        { name: "city", kind: "text" },
        { name: "country", kind: "text" },
      ]}
      columns={[
        {
          key: "name",
          className: "min-w-[13rem]",
          render: (row) => (
            <span className="flex items-center gap-2.5">
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-[var(--color-tone-sky)] to-[var(--color-brand)] text-[11px] font-bold text-white shadow-sm"
              >
                {String(row.name ?? "?")
                  .trim()
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <span className="font-medium">{row.name}</span>
            </span>
          ),
        },
        { key: "kind", render: (row) => <ContactKindName code={row.kind} /> },
        { key: "inn", kind: "mono" },
        { key: "phone", kind: "phone" },
        { key: "city" },
        { key: "country" },
        { key: "owner_id", kind: "member" },
        { key: "created_at", kind: "date" },
      ]}
      rowHref={(row) => `/companies/${row.id}`}
      fields={fields}
      toFormSource={(row) => spreadCustom(row, "custom_fields") ?? row}
      prepare={(body, _mode, source) =>
        normalizePlaceFields(collectCustom(body, "custom_fields", source?.custom_fields))
      }
      renderErrorExtra={(error) => <DuplicateLink error={error} base="/companies" />}
    />
  );
}
