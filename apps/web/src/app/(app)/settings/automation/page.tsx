"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { RuleActions, RuleConditions } from "@/features/automation";

/** Qoida ishga tushadigan hodisalar (tarjimasi `enum.event.*`). */
const TRIGGERS = [
  "deal.created",
  "deal.stage_changed",
  "deal.won",
  "deal.lost",
  "deal.rethink",
  "contact.created",
  "message.received",
  "call.missed",
  "payment.recorded",
  "quote.created",
  "quote.sent",
  "delivery.completed",
  // Vaqt va holatga bog'liq (worker kuzatadi)
  "schedule.deal_no_contact",
  "schedule.conversation_unanswered",
  "retention.at_risk",
  "manual.deal_rethink",
] as const;

export default function AutomationRulesPage() {
  return (
    <CrudPage
      resource="automation-rules"
      title="nav.automation"
      description="page.automation.description"
      managePermission="tenant.manage"
      wideForm
      filters={[
        { name: "trigger", kind: "select", options: TRIGGERS, enumGroup: "event" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "name" },
        { key: "trigger", kind: "enum", enumGroup: "event" },
        { key: "conditions", render: (row) => <RuleConditions value={row.conditions} /> },
        {
          key: "actions",
          className: "min-w-[16rem]",
          render: (row) => <RuleActions value={row.actions} />,
        },
        { key: "active", kind: "bool" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "text", required: true },
        // Hodisa ro'yxatdan nomi bilan tanlanadi (kod yozilmaydi)
        { name: "trigger", kind: "select", options: TRIGGERS, enumGroup: "event", required: true },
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
