"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { collectCustom, spreadCustom } from "@/features/customFields";
import { DuplicateLink, useCompanyFields } from "@/features/crm";

export default function CompaniesPage() {
  const fields = useCompanyFields();
  return (
    <CrudPage
      resource="companies"
      title="nav.companies"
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
        { key: "name" },
        { key: "kind", kind: "enum", enumGroup: "contactKind" },
        { key: "inn", kind: "mono" },
        { key: "phone", kind: "mono" },
        { key: "city" },
        { key: "country" },
        { key: "owner_id", kind: "member" },
        { key: "created_at", kind: "date" },
      ]}
      rowHref={(row) => `/companies/${row.id}`}
      fields={fields}
      toFormSource={(row) => spreadCustom(row, "custom_fields") ?? row}
      prepare={(body, _mode, source) => collectCustom(body, "custom_fields", source?.custom_fields)}
      renderErrorExtra={(error) => <DuplicateLink error={error} base="/companies" />}
    />
  );
}
