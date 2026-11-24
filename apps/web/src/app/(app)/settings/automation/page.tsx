"use client";

import { CrudPage } from "@/components/data/CrudPage";

export default function AutomationRulesPage() {
  return (
    <CrudPage
      resource="automation-rules"
      title="nav.automation"
      description="page.automation.description"
      managePermission="tenant.manage"
      wideForm
      filters={[
        { name: "trigger", kind: "text" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "name" },
        { key: "code", kind: "mono" },
        { key: "trigger", kind: "mono" },
        { key: "conditions", kind: "json" },
        { key: "actions", kind: "json" },
        { key: "active", kind: "bool" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "text", required: true },
        { name: "trigger", kind: "text", required: true, hint: "page.automation.triggerHint" },
        {
          name: "conditions",
          kind: "json",
          jsonEmpty: "array",
          hint: "page.automation.conditionsHint",
        },
        {
          name: "actions",
          kind: "json",
          jsonEmpty: "array",
          required: true,
          hint: "page.automation.actionsHint",
        },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
