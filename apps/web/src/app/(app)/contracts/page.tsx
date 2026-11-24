"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function ContractsPage() {
  return (
    <CrudPage
      resource="contracts"
      title="nav.contracts"
      managePermission="deals.manage"
      search
      filters={[
        {
          name: "status",
          kind: "select",
          options: ENUMS.contractStatus,
          enumGroup: "contractStatus",
        },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
      ]}
      columns={[
        { key: "number", kind: "mono" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "status", kind: "enum", enumGroup: "contractStatus" },
        { key: "signed_on", kind: "date" },
        { key: "amount", kind: "money", currencyKey: "currency" },
      ]}
      fields={[
        {
          name: "deal_id",
          kind: "ref",
          ref: { resource: "deals" },
          required: true,
          createOnly: true,
        },
        {
          name: "status",
          kind: "select",
          options: ENUMS.contractStatus,
          enumGroup: "contractStatus",
        },
        { name: "signed_on", kind: "date" },
        { name: "amount", kind: "decimal" },
        { name: "currency", kind: "currency" },
        { name: "terms", kind: "json", hint: "page.contracts.termsHint" },
      ]}
    />
  );
}
