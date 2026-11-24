"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function UnitsPage() {
  return (
    <CrudPage
      resource="units"
      title="nav.units"
      managePermission="tenant.manage"
      filters={[{ name: "kind", kind: "select", options: ENUMS.unitKind, enumGroup: "unitKind" }]}
      columns={[
        { key: "code", kind: "mono" },
        { key: "name", kind: "localized" },
        { key: "kind", kind: "enum", enumGroup: "unitKind" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "localized", required: true },
        { name: "kind", kind: "select", options: ENUMS.unitKind, enumGroup: "unitKind" },
      ]}
    />
  );
}
