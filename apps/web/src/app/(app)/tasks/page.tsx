"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { ListParams } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { DateText } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { Button } from "@/components/ui/button";
import { Badge, Tabs } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { endOfTodayIso } from "@/lib/format";

type Tab = "today" | "overdue" | "open" | "done";

const COMPLETE_FIELDS: readonly FormField[] = [{ name: "result", kind: "textarea" }];

export default function TasksPage() {
  const { t } = useI18n();
  const { me, can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<Tab>("today");
  const [completing, setCompleting] = React.useState<string | null>(null);
  // Vaqt chegaralari har 5 daqiqada yangilanadi (so'rov kaliti orada barqaror turadi);
  // kun oxiri — tenant vaqt zonasida.
  const [clock, setClock] = React.useState(() => ({
    now: new Date().toISOString(),
    endOfDay: endOfTodayIso(),
  }));
  React.useEffect(() => {
    const timer = window.setInterval(
      () => setClock({ now: new Date().toISOString(), endOfDay: endOfTodayIso() }),
      5 * 60_000,
    );
    return () => window.clearInterval(timer);
  }, []);
  const { now, endOfDay } = clock;

  const params: ListParams = React.useMemo(() => {
    const mine = { assignee_id: me?.membership_id };
    switch (tab) {
      case "today":
        return { ...mine, status: "open", due_at__lte: endOfDay };
      case "overdue":
        return { ...mine, status: "open", due_at__lte: now };
      case "open":
        return { status: "open" };
      default:
        return { status: "done" };
    }
  }, [tab, me, now, endOfDay]);

  const fields: FormField[] = [
    { name: "title", kind: "text", required: true, wide: true },
    {
      name: "kind",
      kind: "select",
      options: ENUMS.taskKind,
      enumGroup: "taskKind",
      default: "todo",
    },
    {
      name: "priority",
      kind: "select",
      options: ENUMS.priority,
      enumGroup: "priority",
      default: "normal",
    },
    { name: "assignee_id", kind: "member" },
    { name: "due_at", kind: "datetime" },
    { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
    { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
    { name: "description", kind: "textarea" },
  ];

  return (
    <>
      <CrudPage
        key={tab}
        resource="tasks"
        title="nav.tasks"
        managePermission="tasks.manage"
        search
        wideForm
        defaultParams={params}
        createDefaults={{ assignee_id: me?.membership_id, kind: "todo", priority: "normal" }}
        filters={[
          { name: "kind", kind: "select", options: ENUMS.taskKind, enumGroup: "taskKind" },
          { name: "priority", kind: "select", options: ENUMS.priority, enumGroup: "priority" },
          ...(tab === "open" || tab === "done"
            ? [{ name: "assignee_id", kind: "member" as const }]
            : []),
        ]}
        columns={[
          {
            key: "title",
            render: (row) => (
              <span className="flex flex-col">
                <span className="font-medium">{row.title}</span>
                {row.description ? (
                  <span className="text-xs text-muted-foreground">{row.description}</span>
                ) : null}
              </span>
            ),
          },
          { key: "kind", kind: "enum", enumGroup: "taskKind" },
          { key: "priority", kind: "enum", enumGroup: "priority" },
          {
            key: "due_at",
            render: (row) => {
              const overdue = row.status === "open" && row.due_at && row.due_at < now;
              return (
                <span className={overdue ? "font-medium text-destructive" : undefined}>
                  <DateText value={row.due_at} time />
                  {overdue ? (
                    <Badge tone="danger" className="ml-1">
                      {t("tasks.overdue")}
                    </Badge>
                  ) : null}
                </span>
              );
            },
          },
          { key: "assignee_id", kind: "member" },
          { key: "contact_id", kind: "ref", ref: "contacts" },
          { key: "deal_id", kind: "ref", ref: "deals" },
          { key: "status", kind: "enum", enumGroup: "taskStatus" },
        ]}
        fields={fields}
        extraActions={(row) =>
          row.status === "open" && can("tasks.manage") ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("tasks.complete")}
              title={t("tasks.complete")}
              onClick={() => setCompleting(String(row.id))}
            >
              <CheckCircle2 className="text-success" />
            </Button>
          ) : null
        }
      >
        <Tabs<Tab>
          className="mb-3"
          value={tab}
          onChange={setTab}
          items={[
            { value: "today", label: t("tasks.today") },
            { value: "overdue", label: t("tasks.overdue") },
            { value: "open", label: t("tasks.allOpen") },
            { value: "done", label: t("tasks.done") },
          ]}
        />
      </CrudPage>
      <FormDialog
        open={Boolean(completing)}
        onOpenChange={(v) => !v && setCompleting(null)}
        title={t("tasks.complete")}
        fields={COMPLETE_FIELDS}
        mode="create"
        submitLabel={t("tasks.complete")}
        onSubmit={async (body) => {
          if (!completing) return;
          await unwrap(
            api.POST("/api/v1/tasks/{task_id}/complete", {
              params: { path: { task_id: completing } },
              body: { result: (body.result as string | undefined) ?? null },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["tasks"] });
          toast.success(t("tasks.completed"));
          setCompleting(null);
        }}
      />
    </>
  );
}
