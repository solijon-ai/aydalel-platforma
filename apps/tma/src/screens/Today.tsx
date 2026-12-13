import { type InfiniteData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { api } from "../api/client";
import { useConversations } from "../api/inbox";
import { invalidateLists, useList, usePagedList } from "../api/queries";
import type { Contact, Deal, Kanban, KpiMe, Page, Task } from "../api/types";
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
  Money,
  Progress,
  Spinner,
} from "../components/ui";
import { useOpenDeliveries } from "../api/warehouse";
import { useI18n, type MessageKey } from "../i18n";
import { buildAgenda, elapsed, planPace, type AgendaItem } from "../lib/agenda";
import { useNow } from "../lib/clock";
import { formatMoney, formatMoneyShort } from "../lib/money";
import { addDays, endOfToday, formatDate, formatDateTime, formatTime } from "../lib/time";
import { useVisitQueue } from "../offline/useVisitQueue";
import { haptic } from "../telegram/webapp";

const TASK_ICON: Partial<Record<NonNullable<Task["kind"]>, IconName>> = {
  call: "phone",
  meeting: "contacts",
  visit: "pin",
  reply: "chat",
  follow_up: "refresh",
};

const GUIDE_KEY = "tma.today.guide_hidden";
const PREVIEW = 5;

/** Bo'lim: sarlavha, nega muhimligi (bir qator) va birinchi 5 ta qator; qolgani "Hammasi" bilan. */
function AgendaSection({
  title,
  hint,
  tone,
  rows,
}: {
  title: ReactNode;
  hint?: string;
  tone?: "danger" | "warn";
  rows: ReactNode[];
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  const shown = open ? rows : rows.slice(0, PREVIEW);
  return (
    <section className={`section agenda${tone ? ` agenda-${tone}` : ""}`}>
      <div className="section-head">
        <span>{title}</span>
        {rows.length > PREVIEW && (
          <button type="button" className="link-btn" onClick={() => setOpen(!open)}>
            {open ? t("common.collapse") : t("today.show_all", { count: rows.length })}
          </button>
        )}
      </div>
      {hint && <p className="agenda-hint">{hint}</p>}
      <div className="list">{shown}</div>
    </section>
  );
}

export function Today() {
  const { t, lang } = useI18n();
  const { me, can, hasModule } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [resultFor, setResultFor] = useState<Task | null>(null);
  const [resultText, setResultText] = useState("");
  const [guideHidden, setGuideHidden] = useState(() => localStorage.getItem(GUIDE_KEY) === "1");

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
  const dealsOn = can("deals.read");
  // Savdo ish rejasi (yangi so'rov, kechikkan qadam, xavf ostidagi mijoz) — faqat bitim yurituvchiga;
  // omborchi bitimni ko'ra oladi, lekin bu uning ishi emas.
  const salesRole = dealsOn && can("deals.manage");
  const nextSteps = useList<Deal>(
    "deals",
    { stage_kind: "open", next_step_at__gte: dayEnd, next_step_at__lte: weekEnd, limit: 20 },
    { enabled: dealsOn },
  );
  // Ochiq bitimlar (menejerga — faqat o'zinikilar, server doirasi bo'yicha): yangi so'rov,
  // kechikkan va keyingi qadamsiz bitimlarni ajratish uchun.
  const openDeals = useList<Deal>(
    "deals",
    { stage_kind: "open", limit: 100 },
    { enabled: salesRole, refetchInterval: 60_000 },
  );
  const kanban = useQuery({
    queryKey: ["kanban"],
    queryFn: () => api.get<Kanban>("/deals/kanban"),
    staleTime: 60_000,
    enabled: salesRole,
  });
  const riskOn = salesRole && can("crm.read");
  const atRisk = useList<Contact>(
    "contacts",
    { retention_status: "at_risk", limit: 50 },
    { enabled: riskOn },
  );
  const kpiOn = hasModule("kpi") && can("kpi.read");
  const kpi = useQuery({
    queryKey: ["kpi", "me"],
    queryFn: () => api.get<KpiMe>("/kpi/me"),
    retry: false,
    enabled: kpiOn,
  });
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
  const pendingVisits = queue.items.length + queue.unknown.length;

  const agenda = buildAgenda({
    conversations: inboxOn ? (convs.data?.items ?? []) : [],
    deals: openDeals.data?.items ?? [],
    atRisk: atRisk.data?.items ?? [],
    now,
  });
  const pace = kpi.data ? planPace(kpi.data, new Date(now)) : null;
  const currency = me.tenant.base_currency;
  const openStages = (kanban.data?.stages ?? []).filter((s) => s.kind === "open");
  const openCount = openStages.reduce((n, s) => n + s.count, 0);
  const openAmount = openStages.reduce((n, s) => n + Number(s.amount || 0), 0);
  const focusCount = agenda.urgent.length + overdue.length + agenda.lateSteps.length + today.length;

  const ago = (iso: string | null | undefined) => {
    const e = elapsed(iso, now);
    return e ? t(`today.ago.${e.unit}`, { n: e.n }) : "";
  };

  const action = (label: MessageKey, onClick: () => void, primary?: boolean) => (
    <button
      type="button"
      className={`btn btn-small ${primary ? "btn-primary" : "btn-secondary"}`}
      onClick={(e) => {
        e.stopPropagation();
        haptic.tap();
        onClick();
      }}
    >
      {t(label)}
    </button>
  );

  const agendaRow = (item: AgendaItem, title: ReactNode, sub: ReactNode, right: ReactNode) => (
    <div
      className="row row-button agenda-row"
      key={item.key}
      role="button"
      tabIndex={0}
      onClick={() => {
        haptic.select();
        go(item.to);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") go(item.to);
      }}
    >
      <span className="row-main">
        <span className="row-title">{title}</span>
        <span className="row-sub">{sub}</span>
      </span>
      <span className="row-right">{right}</span>
    </div>
  );

  const urgentRows = agenda.urgent.map((item) => {
    if (item.kind === "reply") {
      const c = item.conversation!;
      const late = elapsed(c.awaiting_since, now);
      const tooLong = late !== null && (late.unit !== "min" || late.n >= 15);
      return agendaRow(
        item,
        t("today.item.reply", { name: c.contact_name || t("today.item.client") }),
        <span className={tooLong ? "danger-text" : "warn-text"}>
          {t("today.item.reply_sub", {
            ago: ago(c.awaiting_since),
            channel: c.channel_name || c.channel_kind || "",
          })}
        </span>,
        action("today.act.reply", () => go(item.to), true),
      );
    }
    const d = item.deal!;
    return agendaRow(
      item,
      t("today.item.new_lead", { title: d.contact_name || d.title || "" }),
      <span className="danger-text">
        {t("today.item.new_lead_sub", { ago: ago(d.created_at) })}
      </span>,
      action("today.act.contact", () => go(item.to), true),
    );
  });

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

  const lateRows = [
    ...overdue.map((task) => taskRow(task, true)),
    ...agenda.lateSteps.map((item) =>
      agendaRow(
        item,
        item.deal!.next_step || item.deal!.title,
        <span className="danger-text">
          {t("today.item.late_sub", { title: item.deal!.title ?? "", ago: ago(item.since) })}
        </span>,
        action("today.act.open", () => go(item.to)),
      ),
    ),
  ];

  const noStepRows = agenda.noStep.map((item) =>
    agendaRow(
      item,
      item.deal!.title,
      <span className="warn-text">
        {item.deal!.contact_name ? `${item.deal!.contact_name} · ` : ""}
        {t("today.item.no_step_sub")}
      </span>,
      action("today.act.plan", () => go(item.to)),
    ),
  );

  const riskRows = agenda.atRisk.map((item) => {
    const c = item.contact!;
    return agendaRow(
      item,
      c.full_name || t("today.item.client"),
      t("today.item.risk_sub", { date: formatDate(c.last_purchase_at, lang) || "—" }),
      c.phone ? (
        <a
          className="btn btn-small btn-secondary"
          href={`tel:${c.phone}`}
          onClick={(e) => {
            e.stopPropagation();
            haptic.tap();
          }}
        >
          {t("today.act.call")}
        </a>
      ) : (
        action("today.act.open", () => go(item.to))
      ),
    );
  });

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

  const loadingAgenda = openDeals.isLoading || tasks.isLoading;
  const nothingToDo =
    !loadingAgenda &&
    !urgentRows.length &&
    !lateRows.length &&
    !today.length &&
    !noStepRows.length &&
    !riskRows.length;

  return (
    <Screen title={t("today.greeting", { name: me.display_name.split(" ")[0] ?? "" })}>
      {salesRole && !loadingAgenda && (
        <div className="today-focus">
          <span className={focusCount ? "today-focus-count" : "today-focus-clear"}>
            {focusCount ? t("today.focus", { count: focusCount }) : t("today.focus_clear")}
          </span>
          {guideHidden && (
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                localStorage.removeItem(GUIDE_KEY);
                setGuideHidden(false);
              }}
            >
              {t("today.guide.show")}
            </button>
          )}
        </div>
      )}

      {salesRole && !guideHidden && (
        <div className="guide-card">
          <div className="guide-title">{t("today.guide.title")}</div>
          <ol className="guide-steps">
            <li>{t("today.guide.step1")}</li>
            <li>{t("today.guide.step2")}</li>
            <li>{t("today.guide.step3")}</li>
            <li>{t("today.guide.step4")}</li>
          </ol>
          <Button
            small
            variant="secondary"
            onClick={() => {
              localStorage.setItem(GUIDE_KEY, "1");
              setGuideHidden(true);
            }}
          >
            {t("today.guide.ok")}
          </Button>
        </div>
      )}

      {pace && kpi.data && (
        <button type="button" className="plan-card" onClick={() => go("/more/kpi")}>
          <div className="plan-head">
            <span className="plan-title">{t("today.plan.title")}</span>
            <span className="plan-pct">{pace.percent}%</span>
          </div>
          <div className="plan-amounts">
            <b>{formatMoney(String(pace.fact), currency, lang)}</b>
            <span className="muted"> / {formatMoney(String(pace.plan), currency, lang)}</span>
          </div>
          <Progress value={pace.percent} />
          {pace.done ? (
            <div className="ok-text small">{t("today.plan.done")}</div>
          ) : (
            <>
              <div className="small">
                {t("today.plan.left", {
                  amount: formatMoney(String(pace.remaining), currency, lang),
                })}
              </div>
              <div className="muted small">
                {t("today.plan.per_day", {
                  amount: formatMoneyShort(String(pace.perDay), currency, lang),
                  days: pace.daysLeft,
                })}
                {pace.forecast !== null &&
                  ` · ${t("today.plan.forecast", { amount: formatMoneyShort(String(pace.forecast), currency, lang) })}`}
              </div>
            </>
          )}
          {(can("bonus.read") || kpi.data.rank !== null) && (
            <div className="plan-foot small">
              {can("bonus.read") && (
                <span>
                  {t("today.plan.bonus", {
                    amount: formatMoney(kpi.data.bonus.amount, kpi.data.bonus.currency, lang),
                  })}
                </span>
              )}
              {kpi.data.rank !== null && (
                <span className="muted">{t("today.plan.rank", { rank: kpi.data.rank })}</span>
              )}
            </div>
          )}
        </button>
      )}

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

      {openDeals.error && (
        <ErrorBox error={openDeals.error} onRetry={() => void openDeals.refetch()} />
      )}
      {loadingAgenda && <Spinner />}

      <AgendaSection
        tone="danger"
        title={t("today.sec.urgent", { count: urgentRows.length })}
        hint={t("today.sec.urgent_hint")}
        rows={urgentRows}
      />

      {inboxOn && unread > 0 && !agenda.urgent.some((i) => i.kind === "reply") && (
        <Section>
          <Row
            left={<Icon name="chat" />}
            title={t("today.unread", { count: unread })}
            right={<Badge tone="danger">{unread}</Badge>}
            onClick={() => go("/inbox")}
            chevron
          />
        </Section>
      )}

      {can("tasks.read") && tasks.error && (
        <ErrorBox error={tasks.error} onRetry={() => void tasks.refetch()} />
      )}

      <AgendaSection
        tone="danger"
        title={t("today.sec.late", { count: lateRows.length })}
        hint={t("today.sec.late_hint")}
        rows={lateRows}
      />

      <AgendaSection
        title={t("today.sec.today", { count: today.length })}
        rows={today.map((task) => taskRow(task, false))}
      />
      {can("tasks.read") && (
        <LoadMore
          hasNext={Boolean(tasks.hasNextPage)}
          loading={tasks.isFetchingNextPage}
          onLoad={() => void tasks.fetchNextPage()}
          shown={tasks.items.length}
          total={tasks.total}
          error={tasks.error}
        />
      )}

      <AgendaSection
        tone="warn"
        title={t("today.sec.no_step", { count: noStepRows.length })}
        hint={t("today.sec.no_step_hint")}
        rows={noStepRows}
      />

      <AgendaSection
        title={t("today.sec.risk", { count: riskRows.length })}
        hint={t("today.sec.risk_hint")}
        rows={riskRows}
      />

      {nothingToDo && (
        <Section>
          <Empty icon="🎉" text={t("today.all_clear")} />
          {salesRole && <p className="agenda-hint pad">{t("today.all_clear_hint")}</p>}
        </Section>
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

      {salesRole && openCount > 0 && (
        <Section>
          <Row
            left={<Icon name="deals" />}
            title={t("today.pipeline", { count: openCount })}
            subtitle={t("today.pipeline_sub", {
              amount: formatMoneyShort(String(openAmount), currency, lang),
            })}
            right={<Money value={String(openAmount)} currency={currency} short />}
            onClick={() => goTab("/deals")}
            chevron
          />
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
