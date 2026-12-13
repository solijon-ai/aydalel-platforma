import { type InfiniteData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { api } from "../api/client";
import { useConversations } from "../api/inbox";
import { invalidateLists, useList, usePagedList } from "../api/queries";
import type { Contact, Deal, Kanban, KpiMe, Page, Task } from "../api/types";
import { useOpenDeliveries } from "../api/warehouse";
import { useAuth } from "../auth/AuthProvider";
import { Icon, type IconName } from "../components/icons";
import { Screen, go, goTab, warehouseVisible } from "../components/nav";
import { useToast } from "../components/toast";
import {
  Badge,
  Button,
  ErrorBox,
  errorText,
  LoadMore,
  Row,
  Section,
  Sheet,
  Spinner,
} from "../components/ui";
import { useI18n, type MessageKey } from "../i18n";
import { buildAgenda, elapsed, planPace, type AgendaItem, type PlanPace } from "../lib/agenda";
import { useNow } from "../lib/clock";
import { formatMoney, formatMoneyShort } from "../lib/money";
import {
  addDays,
  endOfToday,
  formatDate,
  formatDateTime,
  formatTime,
  formatWeekdayDate,
} from "../lib/time";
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
const TILES = 10;

type Tone = "danger" | "warn" | "accent" | "ok";
type SectionKey = "urgent" | "late" | "today" | "no_step" | "risk";

/** Ekrandagi bitta ish: qator ham, "Keyingi ish" kartasi ham shundan chiziladi. */
interface WorkItem {
  key: string;
  icon: IconName;
  tone: Tone;
  kind: MessageKey;
  title: string;
  sub: ReactNode;
  action: { label: MessageKey; run: () => void; href?: string };
  open: () => void;
  task?: Task;
}

/** Oylik reja — brusçatka plitkalari: har biri rejaning 10%, sotuv qancha bo'lsa shuncha yotqiziladi. */
function PlanTiles({ pace }: { pace: PlanPace }) {
  const filled = Math.min(TILES, (pace.percent / 100) * TILES);
  return (
    <div className="tiles" role="img" aria-label={`${pace.percent}%`}>
      {Array.from({ length: TILES }, (_, i) => {
        const part = Math.max(0, Math.min(1, filled - i));
        return (
          <span key={i} className={`tile${pace.done ? " tile-done" : ""}`}>
            {part > 0 && <span className="tile-fill" style={{ width: `${part * 100}%` }} />}
          </span>
        );
      })}
    </div>
  );
}

function Block({
  id,
  title,
  count,
  hint,
  tone,
  children,
}: {
  id: SectionKey;
  title: string;
  count: number;
  hint?: string;
  tone?: Tone;
  children: ReactNode[];
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!children.length) return null;
  return (
    <section className="block" id={`today-${id}`}>
      <div className="block-head">
        <h2 className="block-title">
          {title}
          <span className={`block-count${tone ? ` tone-${tone}` : ""}`}>{count}</span>
        </h2>
        {children.length > PREVIEW && (
          <button type="button" className="link-btn" onClick={() => setOpen(!open)}>
            {open ? t("common.collapse") : t("today.show_all", { count: children.length })}
          </button>
        )}
      </div>
      {hint && <p className="block-hint">{hint}</p>}
      <div className="list">{open ? children : children.slice(0, PREVIEW)}</div>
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
  const [guideOpen, setGuideOpen] = useState(false);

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
  // Ochiq bitimlar (menejerga — faqat o'zinikilar, server doirasi bo'yicha).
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

  const sorted = [...tasks.items].sort((a, b) => (a.due_at ?? "").localeCompare(b.due_at ?? ""));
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

  const ago = (iso: string | null | undefined) => {
    const e = elapsed(iso, now);
    return e ? t(`today.ago.${e.unit}`, { n: e.n }) : "";
  };
  const openTask = (task: Task) => {
    if (task.deal_id) go(`/deals/${task.deal_id}`);
    else if (task.contact_id) go(`/contacts/${task.contact_id}`);
    else {
      setResultFor(task);
      setResultText("");
    }
  };

  // --- Ishlar: muhimlik tartibida ---
  const fromAgenda = (item: AgendaItem): WorkItem => {
    const to = () => go(item.to);
    switch (item.kind) {
      case "reply": {
        const c = item.conversation!;
        const late = elapsed(c.awaiting_since, now);
        return {
          key: item.key,
          icon: "chat",
          tone: late && (late.unit !== "min" || late.n >= 15) ? "danger" : "warn",
          kind: "today.kind.reply",
          title: c.contact_name || t("today.item.client"),
          sub: t("today.item.reply_sub", {
            ago: ago(c.awaiting_since),
            channel: c.channel_name || c.channel_kind || "",
          }),
          action: { label: "today.act.reply", run: to },
          open: to,
        };
      }
      case "new_lead": {
        const d = item.deal!;
        return {
          key: item.key,
          icon: "phone",
          tone: "danger",
          kind: "today.kind.new_lead",
          title: d.contact_name || d.title || t("today.item.client"),
          sub: t("today.item.new_lead_sub", { ago: ago(d.created_at) }),
          action: { label: "today.act.contact", run: to },
          open: to,
        };
      }
      case "late_step": {
        const d = item.deal!;
        return {
          key: item.key,
          icon: "clock",
          tone: "danger",
          kind: "today.kind.late_step",
          title: d.next_step || d.title || "",
          sub: t("today.item.late_sub", { title: d.title ?? "", ago: ago(item.since) }),
          action: { label: "today.act.open", run: to },
          open: to,
        };
      }
      case "no_step": {
        const d = item.deal!;
        return {
          key: item.key,
          icon: "edit",
          tone: "warn",
          kind: "today.kind.no_step",
          title: d.title || "",
          sub: d.contact_name
            ? `${d.contact_name} · ${t("today.item.no_step_sub")}`
            : t("today.item.no_step_sub"),
          action: { label: "today.act.plan", run: to },
          open: to,
        };
      }
      case "at_risk": {
        const c = item.contact!;
        return {
          key: item.key,
          icon: "refresh",
          tone: "accent",
          kind: "today.kind.at_risk",
          title: c.full_name || t("today.item.client"),
          sub: t("today.item.risk_sub", { date: formatDate(c.last_purchase_at, lang) || "—" }),
          action: c.phone
            ? { label: "today.act.call", run: () => undefined, href: `tel:${c.phone}` }
            : { label: "today.act.open", run: to },
          open: to,
        };
      }
    }
  };
  const fromTask = (task: Task): WorkItem => ({
    key: `t:${task.id}`,
    icon: (task.kind && TASK_ICON[task.kind]) || "check",
    tone: "danger",
    kind: "today.kind.task",
    title: task.title ?? "",
    sub: t("today.item.task_sub", { when: formatDateTime(task.due_at, lang) }),
    action: { label: "today.complete", run: () => complete.mutate({ id: task.id }) },
    open: () => openTask(task),
    task,
  });

  const urgent = agenda.urgent.map(fromAgenda);
  const late = [...overdue.map(fromTask), ...agenda.lateSteps.map(fromAgenda)];
  const noStep = agenda.noStep.map(fromAgenda);
  const risk = agenda.atRisk.map(fromAgenda);
  // "Keyingi ish": eng shoshilinchi kartaga chiqadi va ro'yxatda takrorlanmaydi.
  const next = urgent[0] ?? late[0] ?? noStep[0] ?? risk[0] ?? null;
  const without = (list: WorkItem[]) => list.filter((w) => w.key !== next?.key);
  const focusCount = urgent.length + late.length + today.length;

  const actionButton = (w: WorkItem, big?: boolean) => {
    const cls = big ? "btn btn-primary next-btn" : "btn btn-small btn-soft";
    if (w.action.href)
      return (
        <a
          className={cls}
          href={w.action.href}
          onClick={(e) => {
            e.stopPropagation();
            haptic.tap();
          }}
        >
          <Icon name="phone" size={big ? 18 : 15} />
          {t(w.action.label)}
        </a>
      );
    return (
      <button
        type="button"
        className={cls}
        onClick={(e) => {
          e.stopPropagation();
          haptic.tap();
          w.action.run();
        }}
      >
        {t(w.action.label)}
      </button>
    );
  };

  const workRow = (w: WorkItem) => (
    <div
      key={w.key}
      className="work-row"
      role="button"
      tabIndex={0}
      onClick={() => {
        haptic.select();
        w.open();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") w.open();
      }}
    >
      <span className={`work-icon tone-${w.tone}`}>
        <Icon name={w.icon} size={18} />
      </span>
      <span className="work-main">
        <span className="work-title">{w.title}</span>
        <span className="work-sub">{w.sub}</span>
      </span>
      {actionButton(w)}
    </div>
  );

  const taskRow = (task: Task) => (
    <div className="work-row" key={task.id}>
      <button
        type="button"
        className="check"
        aria-label={t("today.complete")}
        onClick={() => complete.mutate({ id: task.id })}
      >
        <Icon name="check" size={18} />
      </button>
      <button type="button" className="work-main row-main-button" onClick={() => openTask(task)}>
        <span className="work-title">
          {task.kind && TASK_ICON[task.kind] && (
            <span className="inline-icon">
              <Icon name={TASK_ICON[task.kind]!} size={15} />
            </span>
          )}
          {task.title}
        </span>
        <span className="work-sub">{formatTime(task.due_at)}</span>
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
        <Icon name="edit" size={18} />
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

  const loading = openDeals.isLoading || tasks.isLoading;
  const counters: { key: SectionKey; label: MessageKey; n: number; tone: Tone }[] = [
    { key: "urgent", label: "today.chip.urgent", n: urgent.length, tone: "danger" },
    { key: "late", label: "today.chip.late", n: late.length, tone: "danger" },
    { key: "today", label: "today.chip.today", n: today.length, tone: "accent" },
    { key: "no_step", label: "today.chip.no_step", n: noStep.length, tone: "warn" },
    { key: "risk", label: "today.chip.risk", n: risk.length, tone: "accent" },
  ];
  const jump = (key: SectionKey) => {
    haptic.select();
    document.getElementById(`today-${key}`)?.scrollIntoView({ block: "start" });
  };

  return (
    <Screen title={t("today.greeting", { name: me.display_name.split(" ")[0] ?? "" })}>
      <div className="day-line">
        <span>{formatWeekdayDate(new Date(now), lang)}</span>
        {salesRole && guideHidden && (
          <button
            type="button"
            className="day-help"
            aria-label={t("today.guide.show")}
            onClick={() => setGuideOpen(true)}
          >
            <Icon name="help" size={18} />
          </button>
        )}
      </div>

      {salesRole && !guideHidden && (
        <button type="button" className="guide-strip" onClick={() => setGuideOpen(true)}>
          <Icon name="help" size={18} />
          <span>{t("today.guide.banner")}</span>
          <span className="chevron">›</span>
        </button>
      )}

      {salesRole && loading && <Spinner />}
      {openDeals.error && (
        <ErrorBox error={openDeals.error} onRetry={() => void openDeals.refetch()} />
      )}

      {salesRole && !loading && (
        <section className={`next-card${next ? ` next-${next.tone}` : " next-clear"}`}>
          {next ? (
            <>
              <div className="next-eyebrow">
                <span>{t("today.next.title")}</span>
                <span className={`next-kind tone-${next.tone}`}>
                  <Icon name={next.icon} size={14} />
                  {t(next.kind)}
                </span>
              </div>
              <button type="button" className="next-body" onClick={next.open}>
                <span className="next-title">{next.title}</span>
                <span className="next-sub">{next.sub}</span>
              </button>
              <div className="next-actions">
                {actionButton(next, true)}
                {next.task && (
                  <Button variant="plain" small onClick={next.open}>
                    {t("today.act.open")}
                  </Button>
                )}
              </div>
              {focusCount > 1 && (
                <div className="next-more">{t("today.next.more", { count: focusCount - 1 })}</div>
              )}
            </>
          ) : (
            <>
              <div className="next-eyebrow">
                <span>{t("today.focus_clear")}</span>
              </div>
              <div className="next-title">{t("today.all_clear")}</div>
              <div className="next-sub">{t("today.all_clear_hint")}</div>
              {can("deals.manage") && (
                <div className="next-actions">
                  <Button small onClick={() => go("/deals/new")}>
                    {t("today.new_deal")}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {salesRole && !loading && counters.some((c) => c.n > 0) && (
        <div className="counters scroll-x">
          {counters
            .filter((c) => c.n > 0)
            .map((c) => (
              <button
                key={c.key}
                type="button"
                className={`counter tone-${c.tone}`}
                onClick={() => jump(c.key)}
              >
                <b>{c.n}</b>
                <span>{t(c.label)}</span>
              </button>
            ))}
        </div>
      )}

      {pace && kpi.data && (
        <button type="button" className="plan-card" onClick={() => go("/more/kpi")}>
          <div className="plan-head">
            <span className="plan-title">{t("today.plan.title")}</span>
            <span className={`plan-pct${pace.done ? " ok-text" : ""}`}>{pace.percent}%</span>
          </div>
          <PlanTiles pace={pace} />
          <div className="plan-amounts">
            <b>{formatMoney(String(pace.fact), currency, lang)}</b>
            <span className="muted"> / {formatMoney(String(pace.plan), currency, lang)}</span>
          </div>
          {pace.done ? (
            <div className="ok-text small">{t("today.plan.done")}</div>
          ) : (
            <div className="plan-need">
              {t("today.plan.per_day", {
                amount: formatMoneyShort(String(pace.perDay), currency, lang),
                days: pace.daysLeft,
              })}
              {pace.forecast !== null && (
                <span className="muted">
                  {" · "}
                  {t("today.plan.forecast", {
                    amount: formatMoneyShort(String(pace.forecast), currency, lang),
                  })}
                </span>
              )}
            </div>
          )}
          {(can("bonus.read") || kpi.data.rank !== null) && (
            <div className="plan-foot">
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

      <div className="quick-row scroll-x">
        {quick
          .filter((q) => q.show)
          .map((q) => (
            <button
              key={q.to}
              type="button"
              className="quick-pill"
              onClick={() => {
                haptic.tap();
                go(q.to);
              }}
            >
              <span className="quick-pill-icon">
                <Icon name={q.icon} size={18} />
              </span>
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

      {inboxOn && unread > 0 && !urgent.some((w) => w.icon === "chat") && (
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

      <Block
        id="urgent"
        title={t("today.sec.urgent")}
        count={urgent.length}
        hint={t("today.sec.urgent_hint")}
        tone="danger"
      >
        {without(urgent).map(workRow)}
      </Block>

      {can("tasks.read") && tasks.error && (
        <ErrorBox error={tasks.error} onRetry={() => void tasks.refetch()} />
      )}

      <Block
        id="late"
        title={t("today.sec.late")}
        count={late.length}
        hint={t("today.sec.late_hint")}
        tone="danger"
      >
        {without(late).map(workRow)}
      </Block>

      <Block id="today" title={t("today.sec.today")} count={today.length} tone="accent">
        {today.map(taskRow)}
      </Block>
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

      <Block
        id="no_step"
        title={t("today.sec.no_step")}
        count={noStep.length}
        hint={t("today.sec.no_step_hint")}
        tone="warn"
      >
        {without(noStep).map(workRow)}
      </Block>

      <Block
        id="risk"
        title={t("today.sec.risk")}
        count={risk.length}
        hint={t("today.sec.risk_hint")}
        tone="accent"
      >
        {without(risk).map(workRow)}
      </Block>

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
        <button type="button" className="pipeline-card" onClick={() => goTab("/deals")}>
          <span className="pipeline-label">{t("today.pipeline", { count: openCount })}</span>
          <span className="pipeline-amount">
            {formatMoneyShort(String(openAmount), currency, lang)}
          </span>
          <span className="pipeline-stages" aria-hidden>
            {openStages.map((s) => (
              <span
                key={s.id}
                className="pipeline-stage"
                style={{ flexGrow: Math.max(s.count, 0.3) }}
              />
            ))}
          </span>
          <span className="pipeline-sub">{t("today.pipeline_sub")}</span>
        </button>
      )}

      <Sheet open={guideOpen} onClose={() => setGuideOpen(false)} title={t("today.guide.title")}>
        <ol className="guide-steps">
          <li>{t("today.guide.step1")}</li>
          <li>{t("today.guide.step2")}</li>
          <li>{t("today.guide.step3")}</li>
          <li>{t("today.guide.step4")}</li>
        </ol>
        <Button
          onClick={() => {
            localStorage.setItem(GUIDE_KEY, "1");
            setGuideHidden(true);
            setGuideOpen(false);
          }}
        >
          {t("today.guide.ok")}
        </Button>
      </Sheet>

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
