"use client";

import * as React from "react";
import { CrudPage } from "@/components/data/CrudPage";
import { PageHeader, Tabs } from "@/components/ui/misc";
import { APPOINTMENT_FIELDS, AppointmentsCalendar } from "@/features/appointmentsCalendar";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

type View = "list" | "week" | "month";

export default function AppointmentsPage() {
  const { t } = useI18n();
  const [view, setView] = React.useState<View>("list");
  const switcher = (
    <div className="mb-4">
      <Tabs<View>
        value={view}
        onChange={setView}
        items={[
          { value: "list", label: t("appointments.view.list") },
          { value: "week", label: t("appointments.view.week") },
          { value: "month", label: t("appointments.view.month") },
        ]}
      />
    </div>
  );

  if (view !== "list") {
    return (
      <div>
        <PageHeader
          title={t("nav.appointments")}
          description={t("page.appointments.description")}
        />
        {switcher}
        <AppointmentsCalendar view={view} onViewChange={setView} />
      </div>
    );
  }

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
      fields={APPOINTMENT_FIELDS}
    >
      {switcher}
    </CrudPage>
  );
}
