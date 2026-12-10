"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, UserPlus } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { OutOf } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { type MissingEventInfo, missingEventInfo, orderEvents } from "@/features/radarEvents";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { todayIso } from "@/lib/format";

type EventRow = OutOf<"events">;

const LEAD_FIELDS: readonly FormField[] = [
  { name: "full_name", kind: "text", required: true },
  { name: "company", kind: "text" },
  { name: "phone", kind: "tel" },
  { name: "email", kind: "email" },
  { name: "country", kind: "text", hint: "page.events.countryHint" },
  {
    name: "sequence_id",
    kind: "ref",
    ref: { resource: "email-sequences", params: { active: true } },
    hint: "page.events.sequenceHint",
  },
  { name: "consent_marketing", kind: "bool" },
  { name: "notes", kind: "textarea" },
];

function ChecklistProgress({ items }: { items: { done?: boolean }[] | null | undefined }) {
  if (!items || items.length === 0) return <>—</>;
  const done = items.filter((i) => i.done).length;
  return (
    <span className="tabular-nums">
      {done}/{items.length}
    </span>
  );
}

/** Ko'rgazma nomi ostida: nima kiritilmagani va shuning uchun qaysi eslatma kelmasligi. */
function MissingInfo({ missing }: { missing: MissingEventInfo[] }) {
  const { t } = useI18n();
  if (missing.length === 0) return null;
  const items = missing.map((m) => t(`page.events.missing.${m}`)).join(", ");
  return (
    <span className="mt-1 flex items-start gap-1 text-xs font-normal text-[oklch(0.5_0.13_60)] dark:text-warning">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{t("page.events.missingInfo", { items })}</span>
    </span>
  );
}

export default function EventsPage() {
  const { t } = useI18n();
  const today = todayIso();
  const [incomplete, setIncomplete] = React.useState(0);
  const orderRows = React.useCallback(
    (rows: readonly EventRow[]) => orderEvents(rows, today),
    [today],
  );
  const countIncomplete = React.useCallback(
    (rows: readonly EventRow[]) =>
      setIncomplete(rows.filter((r) => missingEventInfo(r, today).length > 0).length),
    [today],
  );
  const { can, hasModule, me } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [leadFor, setLeadFor] = React.useState<EventRow | null>(null);
  const leadFields = hasModule("export")
    ? LEAD_FIELDS
    : LEAD_FIELDS.filter((f) => f.name !== "sequence_id");

  return (
    <>
      <CrudPage
        resource="events"
        title="nav.events"
        description="page.events.description"
        managePermission="radar.manage"
        search
        wideForm
        orderRows={orderRows}
        onRowsChange={countIncomplete}
        filters={[
          { name: "status", kind: "select", options: ENUMS.eventStatus, enumGroup: "eventStatus" },
          { name: "country", kind: "text" },
          { name: "from", param: "starts_on__gte", kind: "date", label: "common.dateFrom" },
          { name: "to", param: "starts_on__lte", kind: "date", label: "common.dateTo" },
        ]}
        columns={[
          { key: "starts_on", kind: "date" },
          {
            key: "name",
            className: "min-w-48",
            sortable: true,
            render: (row) => (
              <span className="flex flex-col">
                <span>{row.name}</span>
                <MissingInfo missing={missingEventInfo(row, today)} />
              </span>
            ),
          },
          {
            key: "city",
            render: (row) => [row.city, row.country].filter(Boolean).join(", ") || "—",
          },
          { key: "status", kind: "enum", enumGroup: "eventStatus" },
          { key: "registration_deadline", kind: "date" },
          { key: "compensation_deadline", kind: "date" },
          { key: "budget", kind: "money", currencyKey: "currency" },
          {
            key: "checklist",
            render: (row) => (
              <ChecklistProgress items={row.checklist as { done?: boolean }[] | null} />
            ),
          },
        ]}
        fields={[
          { name: "name", kind: "text", required: true, wide: true },
          { name: "starts_on", kind: "date", required: true },
          { name: "ends_on", kind: "date" },
          { name: "city", kind: "text" },
          { name: "country", kind: "text", hint: "page.events.countryHint" },
          {
            name: "status",
            kind: "select",
            options: ENUMS.eventStatus,
            enumGroup: "eventStatus",
            default: "planned",
          },
          { name: "url", kind: "url" },
          { name: "registration_deadline", kind: "date" },
          { name: "compensation_deadline", kind: "date" },
          { name: "budget", kind: "decimal" },
          { name: "currency", kind: "currency", default: me?.tenant.base_currency },
          {
            name: "checklist",
            kind: "json",
            jsonEmpty: "array",
            hint: "page.events.checklistHint",
          },
          { name: "notes", kind: "textarea" },
        ]}
        extraActions={(row) =>
          can("crm.manage") ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("page.events.addLead")}
              title={t("page.events.addLead")}
              onClick={() => setLeadFor(row)}
            >
              <UserPlus />
            </Button>
          ) : null
        }
      >
        {incomplete > 0 ? (
          <Alert
            variant="warning"
            icon={AlertTriangle}
            title={t("page.events.incompleteTitle", { count: incomplete })}
            className="mb-4"
          >
            {t("page.events.incompleteText")}
          </Alert>
        ) : null}
      </CrudPage>
      <FormDialog
        open={Boolean(leadFor)}
        onOpenChange={(v) => !v && setLeadFor(null)}
        title={`${t("page.events.addLead")}: ${leadFor?.name ?? ""}`}
        wide
        fields={leadFields}
        mode="create"
        onSubmit={async (body) => {
          if (!leadFor) return;
          await unwrap(
            api.POST("/api/v1/events/{event_id}/leads", {
              params: { path: { event_id: leadFor.id } },
              body: {
                full_name: String(body.full_name),
                company: (body.company as string | undefined) ?? null,
                phone: (body.phone as string | undefined) ?? null,
                email: (body.email as string | undefined) ?? null,
                country: body.country ? String(body.country).toUpperCase() : null,
                notes: (body.notes as string | undefined) ?? null,
                consent_marketing: Boolean(body.consent_marketing),
                sequence_id: (body.sequence_id as string | undefined) ?? null,
              },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["contacts"] });
          await qc.invalidateQueries({ queryKey: ["deals"] });
          toast.success(t("page.events.leadCreated"));
          setLeadFor(null);
        }}
      />
    </>
  );
}
