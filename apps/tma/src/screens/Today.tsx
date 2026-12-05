import { type InfiniteData, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { api } from "../api/client";
import { useConversations } from "../api/inbox";
import { invalidateLists, useList, usePagedList } from "../api/queries";
import type { Deal, Page, Task } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Icon, type IconName } from "../components/icons";
import { Screen, go, goTab, warehouseVisible } from "../components/nav";
import { useToast } from "../components/toast";
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  errorText,
  LoadMore,
  Row,
  Section,
  Sheet,
  Spinner,
} from "../components/ui";
import { useOpenDeliveries } from "../api/warehouse";
import { useI18n, type MessageKey } from "../i18n";
import { useNow } from "../lib/clock";
import { addDays, endOfToday, formatDateTime, formatTime } from "../lib/time";
import { useVisitQueue } from "../offline/useVisitQueue";
import { haptic } from "../telegram/webapp";

const TASK_ICON: Partial<Record<NonNullable<Task["kind"]>, IconName>> = {
  call: "phone",
  meeting: "contacts",
  visit: "pin",
  reply: "chat",
  follow_up: "refresh",
};

export function Today() {
  const { t, lang } = useI18n();
  const { me, can, hasModule } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [resultFor, setResultFor] = useState<Task | null>(null);
  const [resultText, setResultText] = useState("");

  // Kun chegarasi soat bilan birga yangilanadi: ilova tun bo'yi ochiq qolsa ham ertalab
  // "bugun" kechagi sana bo'lib qolmaydi (kun almashganda qiymat o'zgaradi va so'rov yangilanadi).
  const now = useNow();
  const dayKey = new Date(now).setHours(0, 0, 0, 0);
  const dayEnd = useMemo(() => endOfToday(new Date(dayKey)).toISOString(), [dayKey]);
  const weekEnd = useMemo(() => addDays(endOfToday(new Date(dayKey)), 7).toISOString(), [dayKey]);
  const tasks = usePagedList<Task>(
    "tasks",
    { status: "open", due_at__lte: dayEnd, limit: 100 },
    { enabled: can("tasks.read"), refetchInterval: 60_000 },
  );
  const nextSteps = useList<Deal>(
    "deals",
    { stage_kind: "open", next_step_at__gte: dayEnd, next_step_at__lte: weekEnd, limit: 20 },
    { enabled: can("deals.read") },
  );
  const inboxOn = hasModule("inbox") && can("inbox.read");
  const convs = useConversations(inboxOn);
  const queue = useVisitQueue();
  const warehouseOn = warehouseVisible(can, hasModule);
  const shipments = useOpenDeliveries(warehouseOn);

  const complete = useMutation({
    mutationFn: ({ id, result }: { id: string; result?: string }) =>
      api.post<Task>(`/tasks/${id}/complete`, { result: result || null }),
    onMutate: ({ id }) => {
      haptic.success();
      qc.setQueriesData<InfiniteData<Page<Task>>>({ queryKey: ["infinite", "tasks"] }, (old) =>
        old
          ? {
              ...old,
              pages: old.pages.map((p) => ({
                ...p,
                items: p.items.filter((task) => task.id !== id),
                total: typeof p.total === "number" ? Math.max(0, p.total - 1) : p.total,
              })),
            }
          : old,
      );
    },
    onSuccess: () => toast.show(t("today.task_done")),
    onError: (e) => toast.show(errorText(e, t("error.generic")), "error"),
    onSettled: () => invalidateLists(qc, "tasks"),
  });

  const all = tasks.items;
  const sorted = [...all].sort((a, b) => (a.due_at ?? "").localeCompare(b.due_at ?? ""));
  const overdue = sorted.filter((task) => task.due_at && new Date(task.due_at).getTime() < now);
  const today = sorted.filter((task) => !task.due_at || new Date(task.due_at).getTime() >= now);
  const unread = (convs.data?.items ?? []).reduce((s, c) => s + (c.unread_count ?? 0), 0);
  const waiting = (convs.data?.items ?? []).filter((c) => c.awaiting_since).length;
  const pendingVisits = queue.items.length + queue.unknown.length;

  const taskRow = (task: Task, late: boolean) => (
    <div className="row task-row" key={task.id}>
      <button
        type="button"
        className="check"
        aria-label={t("today.complete")}
        onClick={() => complete.mutate({ id: task.id })}
      >
        <Icon name="check" size={18} />
      </button>
      <button
        type="button"
        className="row-main row-main-button"
        onClick={() => {
          if (task.deal_id) go(`/deals/${task.deal_id}`);
          else if (task.contact_id) go(`/contacts/${task.contact_id}`);
          else {
            setResultFor(task);
            setResultText("");
          }
        }}
      >
        <span className="row-title">
          {task.kind && TASK_ICON[task.kind] && (
            <span className="inline-icon">
              <Icon name={TASK_ICON[task.kind]!} size={15} />
            </span>
          )}
          {task.title}
        </span>
        <span className={`row-sub${late ? " danger-text" : ""}`}>
          {late ? formatDateTime(task.due_at, lang) : formatTime(task.due_at)}
        </span>
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={t("today.complete_with_result")}
        onClick={() => {
          setResultFor(task);
          setResultText("");
        }}
      >
        ✎
      </button>
    </div>
  );

  const quick: { icon: IconName; label: MessageKey; to: string; show: boolean }[] = [
    { icon: "plus", label: "today.new_deal", to: "/deals/new", show: can("deals.manage") },
    {
      icon: "pin",
      label: "today.log_visit",
      to: "/more/visits/new",
      show: hasModule("field_sales") && can("visits.manage"),
    },
    {
      icon: "calc",
      label: "today.calculator",
      to: "/more/calculator",
      show: hasModule("stone_tools") && can("stone_tools.use"),
    },
    { icon: "tag", label: "more.prices", to: "/more/prices", show: can("catalog.read") },
    { icon: "box", label: "tab.warehouse", to: "/warehouse", show: warehouseOn },
  ];

  return (
    <Screen title={t("today.greeting", { name: me.display_name.split(" ")[0] ?? "" })}>
      <div className="quick-grid">
        {quick
          .filter((q) => q.show)
          .map((q) => (
            <button
              key={q.to}
              type="button"
              className="quick"
              onClick={() => {
                haptic.tap();
                go(q.to);
              }}
            >
              <Icon name={q.icon} />
              <span>{t(q.label)}</span>
            </button>
          ))}
      </div>

      {warehouseOn && (
        <Section>
          <Row
            left={<Icon name="box" />}
            title={t("today.shipments", { count: shipments.total ?? shipments.items.length })}
            subtitle={
              shipments.error
                ? errorText(shipments.error, t("error.generic"))
                : shipments.items.length
                  ? t("today.shipments_hint")
                  : t("wh.deliveries.empty")
            }
            right={
              shipments.items.length ? (
                <Badge tone="warn">{shipments.total ?? shipments.items.length}</Badge>
              ) : undefined
            }
            onClick={() => goTab("/warehouse")}
            chevron
          />
        </Section>
      )}

      {inboxOn && (unread > 0 || waiting > 0) && (
        <Section>
          <Row
            left={<Icon name="chat" />}
            title={t("today.unread", { count: unread })}
            subtitle={waiting ? t("today.waiting", { count: waiting }) : undefined}
            right={unread ? <Badge tone="danger">{unread}</Badge> : undefined}
            onClick={() => go("/inbox")}
            chevron
          />
        </Section>
      )}

      {pendingVisits > 0 && (
        <Section>
          <Row
            left={<Icon name="refresh" />}
            title={t("visits.pending_sync", { count: pendingVisits })}
            onClick={() => go("/more/visits")}
            chevron
          />
        </Section>
      )}

      {can("tasks.read") && (
        <>
          {tasks.isLoading && <Spinner />}
          {tasks.error && <ErrorBox error={tasks.error} onRetry={() => void tasks.refetch()} />}
          {overdue.length > 0 && (
            <Section
              title={
                <span className="danger-text">{t("today.overdue", { count: overdue.length })}</span>
              }
            >
              {overdue.map((task) => taskRow(task, true))}
            </Section>
          )}
          {tasks.data && (
            <Section title={t("today.tasks", { count: today.length })}>
              {today.length ? (
                today.map((task) => taskRow(task, false))
              ) : (
                <Empty icon="✅" text={t("today.no_tasks")} />
              )}
            </Section>
          )}
          <LoadMore
            hasNext={Boolean(tasks.hasNextPage)}
            loading={tasks.isFetchingNextPage}
            onLoad={() => void tasks.fetchNextPage()}
            shown={tasks.items.length}
            total={tasks.total}
            error={tasks.error}
          />
        </>
      )}

      {nextSteps.error && (
        <Section title={t("today.next_steps")}>
          <ErrorBox error={nextSteps.error} onRetry={() => void nextSteps.refetch()} />
        </Section>
      )}
      {(nextSteps.data?.items.length ?? 0) > 0 && (
        <Section title={t("today.next_steps")}>
          {nextSteps
            .data!.items.slice()
            .sort((a, b) => (a.next_step_at ?? "").localeCompare(b.next_step_at ?? ""))
            .map((deal) => (
              <Row
                key={deal.id}
                title={deal.next_step || deal.title}
                subtitle={`${deal.title} · ${formatDateTime(deal.next_step_at, lang)}`}
                onClick={() => go(`/deals/${deal.id}`)}
                chevron
              />
            ))}
        </Section>
      )}

      <Sheet
        open={resultFor !== null}
        onClose={() => setResultFor(null)}
        title={resultFor?.title}
        dirty={Boolean(resultText.trim())}
      >
        {resultFor?.description && <p className="muted">{resultFor.description}</p>}
        <textarea
          className="input"
          rows={3}
          placeholder={t("today.result_placeholder")}
          aria-label={t("today.result_label")}
          value={resultText}
          onChange={(e) => setResultText(e.target.value)}
        />
        <Button
          onClick={() => {
            if (!resultFor) return;
            complete.mutate({ id: resultFor.id, result: resultText.trim() });
            setResultFor(null);
          }}
        >
          {t("today.complete")}
        </Button>
      </Sheet>
    </Screen>
  );
}
