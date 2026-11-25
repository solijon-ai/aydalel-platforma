"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function AppointmentsPage() {
  return (
    <CrudPage
      resource="appointments"
      title="nav.appointments"
      description="page.appointments.description"
      managePermission="deals.manage"
      wideForm
      filters={[
        {
          name: "status",
          kind: "select",
          options: ENUMS.appointmentStatus,
          enumGroup: "appointmentStatus",
        },
        {
          name: "kind",
          kind: "select",
          options: ENUMS.appointmentKind,
          enumGroup: "appointmentKind",
        },
        { name: "owner_id", kind: "member" },
        { name: "from", param: "scheduled_at__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "scheduled_at__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "scheduled_at", kind: "datetime" },
        { key: "kind", kind: "enum", enumGroup: "appointmentKind" },
        { key: "status", kind: "enum", enumGroup: "appointmentStatus" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "owner_id", kind: "member" },
        { key: "result" },
      ]}
      fields={[
        { name: "scheduled_at", kind: "datetime", required: true },
        {
          name: "kind",
          kind: "select",
          options: ENUMS.appointmentKind,
          enumGroup: "appointmentKind",
          default: "meeting",
        },
        {
          name: "status",
          kind: "select",
          options: ENUMS.appointmentStatus,
          enumGroup: "appointmentStatus",
          default: "scheduled",
          hint: "page.appointments.statusHint",
        },
        { name: "owner_id", kind: "member" },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "result", kind: "textarea" },
      ]}
    />
  );
}
