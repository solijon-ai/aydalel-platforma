"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function CustomFieldsPage() {
  return (
    <CrudPage
      resource="custom-fields"
      title="nav.customFields"
      description="page.customFields.description"
      managePermission="tenant.manage"
      wideForm
      filters={[
        { name: "entity", kind: "select", options: ENUMS.customEntity, enumGroup: "customEntity" },
      ]}
      columns={[
        { key: "label", kind: "localized" },
        { key: "key", kind: "mono" },
        { key: "entity", kind: "enum", enumGroup: "customEntity" },
        { key: "field_type", kind: "enum", enumGroup: "fieldType" },
        { key: "required", kind: "bool" },
        { key: "position", kind: "int", label: "field.sortOrder" },
      ]}
      fields={[
        {
          name: "entity",
          kind: "select",
          options: ENUMS.customEntity,
          enumGroup: "customEntity",
          required: true,
          createOnly: true,
        },
        {
          name: "key",
          kind: "text",
          required: true,
          createOnly: true,
          hint: "page.customFields.keyHint",
        },
        { name: "label", kind: "localized", required: true },
        {
          name: "field_type",
          kind: "select",
          options: ENUMS.fieldType,
          enumGroup: "fieldType",
          required: true,
        },
        {
          name: "options",
          kind: "json",
          jsonEmpty: "array",
          hint: "page.customFields.optionsHint",
          visible: (v) => v.field_type === "select" || v.field_type === "multiselect",
        },
        { name: "required", kind: "bool" },
        { name: "position", kind: "int", label: "field.sortOrder" },
      ]}
    />
  );
}
