"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function UnitsPage() {
  return (
    <CrudPage
      resource="units"
      title="nav.units"
      description="page.units.description"
      managePermission="tenant.manage"
      filters={[{ name: "kind", kind: "select", options: ENUMS.unitKind, enumGroup: "unitKind" }]}
      columns={[
        { key: "name", kind: "localized" },
        { key: "kind", kind: "enum", enumGroup: "unitKind" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "localized", required: true },
        { name: "kind", kind: "select", options: ENUMS.unitKind, enumGroup: "unitKind" },
      ]}
    />
  );
}
