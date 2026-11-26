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
        { key: "trigger", kind: "enum", enumGroup: "event" },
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
          jsonTemplate: { field: "", op: "eq", value: "" },
          hint: "page.automation.conditionsHint",
        },
        {
          name: "actions",
          kind: "json",
          jsonEmpty: "array",
          jsonTemplate: {
            type: "create_task",
            title: { uz: "", ru: "", en: "" },
            assignee: "owner",
            due_in_minutes: 60,
          },
          required: true,
          hint: "page.automation.actionsHint",
        },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
