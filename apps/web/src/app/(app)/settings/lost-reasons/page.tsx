"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function LostReasonsPage() {
  return (
    <CrudPage
      resource="lost-reasons"
      title="nav.lostReasons"
      description="page.lostReasons.description"
      managePermission="tenant.manage"
      filters={[
        {
          name: "category",
          kind: "select",
          options: ENUMS.lostCategory,
          enumGroup: "lostCategory",
        },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "name", kind: "localized" },
        { key: "code", kind: "mono" },
        { key: "category", kind: "enum", enumGroup: "lostCategory" },
        { key: "position", kind: "int" },
        { key: "active", kind: "bool" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "localized", required: true },
        {
          name: "category",
          kind: "select",
          options: ENUMS.lostCategory,
          enumGroup: "lostCategory",
        },
        { name: "position", kind: "int" },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
