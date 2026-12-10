"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlarmClock, CalendarCheck, CheckCircle2, ListTodo, Plus } from "lucide-react";
import * as React from "react";
import { api, createResource, unwrap } from "@/api/client";
import type { ListParams, S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { DateText } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { StatTabs, useCount } from "@/features/statTabs";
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
  // Tanlanmagan bo'lsa: bugungi vazifalar bor — "Bugun", yo'q — "Barcha ochiq" (bo'sh ro'yxat
  // ochilib, ochiq vazifalar boshqa tabda ko'rinmay qolmasin).
  const [picked, setTab] = React.useState<Tab | null>(null);
  const [completing, setCompleting] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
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

  const byTab: Record<Tab, ListParams> = React.useMemo(() => {
    const mine = { assignee_id: me?.membership_id };
    return {
      today: { ...mine, status: "open", due_at__lte: endOfDay },
      overdue: { ...mine, status: "open", due_at__lte: now },
      open: { status: "open" },
      done: { status: "done" },
    };
  }, [me, now, endOfDay]);
  const ready = Boolean(me);
  const counts = {
    today: useCount("tasks", byTab.today, ready),
    overdue: useCount("tasks", byTab.overdue, ready),
    open: useCount("tasks", byTab.open, ready),
    done: useCount("tasks", byTab.done, ready),
  };
  const tab: Tab = picked ?? (counts.today === 0 && (counts.open ?? 0) > 0 ? "open" : "today");
  const params = byTab[tab];
  const canManage = can("tasks.manage");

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
        description="page.tasks.description"
        managePermission="tasks.manage"
        search
        wideForm
        defaultParams={params}
        emptyTitle={t(`tasks.empty.${tab}`)}
        emptyHint={t(`tasks.emptyHint.${tab}`)}
        // Bitta "Yangi vazifa" tugmasi sarlavhada (bo'sh ro'yxatdagi ikkinchi tugma takrorlanmasin)
        canCreate={false}
        headerActions={
          canManage ? (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              {t("tasks.new")}
            </Button>
          ) : null
        }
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
          row.status === "open" && canManage ? (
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
        <StatTabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            {
              value: "today",
              label: t("tasks.today"),
              hint: t("tasks.hint.today"),
              icon: CalendarCheck,
              tone: "--color-brand",
              count: counts.today,
            },
            {
              value: "overdue",
              label: t("tasks.overdue"),
              hint: t("tasks.hint.overdue"),
              icon: AlarmClock,
              tone: "--color-tone-rose",
              count: counts.overdue,
            },
            {
              value: "open",
              label: t("tasks.allOpen"),
              hint: t("tasks.hint.open"),
              icon: ListTodo,
              tone: "--color-tone-amber",
              count: counts.open,
            },
            {
              value: "done",
              label: t("tasks.done"),
              hint: t("tasks.hint.done"),
              icon: CheckCircle2,
              tone: "--color-tone-teal",
              count: counts.done,
            },
          ]}
        />
      </CrudPage>
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title={t("tasks.new")}
        wide
        fields={fields}
        source={{ assignee_id: me?.membership_id, kind: "todo", priority: "normal" }}
        mode="create"
        onSubmit={async (body) => {
          await createResource("tasks", body as S["TaskIn"]);
          await qc.invalidateQueries({ queryKey: ["tasks"] });
          toast.success(t("common.created"));
          setCreating(false);
        }}
      />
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
