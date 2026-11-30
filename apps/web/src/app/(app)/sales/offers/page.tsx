"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function OffersPage() {
  return (
    <CrudPage
      resource="offers"
      title="nav.offers"
      description="page.offers.description"
      managePermission="sales_method.manage"
      wideForm
      filters={[
        { name: "kind", kind: "select", options: ENUMS.offerKind, enumGroup: "offerKind" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "kind", kind: "enum", enumGroup: "offerKind" },
        { key: "title", kind: "localized" },
        { key: "description", kind: "localized" },
        { key: "active", kind: "bool" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true, hint: "page.codeHint" },
        {
          name: "kind",
          kind: "select",
          options: ENUMS.offerKind,
          enumGroup: "offerKind",
          required: true,
        },
        { name: "title", kind: "localized", required: true },
        { name: "description", kind: "localized" },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
