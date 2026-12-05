import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { api } from "../api/client";
import { usePagedList, useStages } from "../api/queries";
import type { Deal, Kanban, Stage } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Icon } from "../components/icons";
import { go, goTab, Screen } from "../components/nav";
import { QuickDealSheet } from "../components/QuickDeal";
import {
  Badge,
  Chip,
  Empty,
  ErrorBox,
  LoadMore,
  Money,
  SearchInput,
  Section,
  Spinner,
  useDebounced,
} from "../components/ui";
import { useI18n } from "../i18n";
import { isPast, useNow } from "../lib/clock";
import { formatDate } from "../lib/time";

function DealCard({ deal }: { deal: Deal }) {
  const { lang, t } = useI18n();
  // Mijoz nomi ro'yxat javobida keladi (`contact_name`) — har qatorga alohida so'rov yo'q.
  const contactName = deal.contact_name ?? "";
  const overdue = isPast(deal.next_step_at, useNow());
  return (
    <button
      type="button"
      className="row row-button deal-card"
      onClick={() => go(`/deals/${deal.id}`)}
    >
      <span className="row-main">
        <span className="row-title">{deal.title}</span>
        <span className="row-sub">
          {contactName}
          {deal.next_step_at ? (
            <span className={overdue ? "danger-text" : ""}>
              {contactName ? " · " : ""}
              {formatDate(deal.next_step_at, lang)}
            </span>
          ) : (
            <span className="warn-text">
              {contactName ? " · " : ""}
              {t("deals.no_next_step")}
            </span>
          )}
        </span>
      </span>
      <span className="row-right">
        <Money value={deal.amount} currency={deal.currency} short />
        {deal.approval_status === "pending" && (
          <Badge tone="warn">{t("deals.approval_pending")}</Badge>
        )}
      </span>
    </button>
  );
}

export default function Deals() {
  const { t, pick } = useI18n();
  const { can, me } = useAuth();
  const [location] = useLocation();
  const creating = location === "/deals/new";
  const [q, setQ] = useState("");
  const [stageFilter, setStageFilter] = useState<string | null>(null);
  const query = useDebounced(q.trim());

  const kanban = useQuery({
    queryKey: ["kanban"],
    queryFn: () => api.get<Kanban>("/deals/kanban"),
    staleTime: 60_000,
  });
  const stages = useStages();
  // Bosqich filtri serverda: aks holda faqat yuklangan sahifa ichidan saralanardi.
  const deals = usePagedList<Deal>("deals", {
    stage_kind: "open",
    stage_id: stageFilter ?? undefined,
    q: query || undefined,
    limit: 50,
  });

  const stageMap = useMemo(() => {
    const m = new Map<string, Stage>();
    for (const s of stages.data?.items ?? []) m.set(s.id, s);
    return m;
  }, [stages.data]);

  const groups = useMemo(() => {
    const byStage = new Map<string, Deal[]>();
    for (const d of deals.items) {
      const key = d.stage_id ?? "none";
      byStage.set(key, [...(byStage.get(key) ?? []), d]);
    }
    return [...byStage.entries()].sort(
      ([a], [b]) => (stageMap.get(a)?.position ?? 999) - (stageMap.get(b)?.position ?? 999),
    );
  }, [deals.items, stageMap]);

  const openStages = (kanban.data?.stages ?? []).filter((s) => s.kind === "open");
  const closeCreate = () => goTab("/deals");

  return (
    <Screen
      title={t("tab.deals")}
      actions={
        can("deals.manage") && (
          <button
            type="button"
            className="icon-btn accent"
            aria-label={t("deals.new_aria")}
            onClick={() => go("/deals/new")}
          >
            <Icon name="plus" />
          </button>
        )
      }
    >
      {openStages.length > 0 && (
        <div className="chips scroll-x">
          <Chip active={!stageFilter} onClick={() => setStageFilter(null)}>
            {t("common.all")}
          </Chip>
          {openStages.map((s) => (
            <Chip
              key={s.id}
              active={stageFilter === s.id}
              onClick={() => setStageFilter(stageFilter === s.id ? null : s.id)}
            >
              {pick(s.name)} <span className="chip-count">{s.count}</span>
            </Chip>
          ))}
        </div>
      )}
      <SearchInput value={q} onChange={setQ} placeholder={t("deals.search")} />

      {/* Bosqichlar/kanban yuklanmasa ro'yxat "Bosqichsiz" bo'lib ko'rinardi — sababi aytiladi. */}
      {(stages.error || kanban.error) && (
        <ErrorBox
          error={stages.error ?? kanban.error}
          onRetry={() => {
            void stages.refetch();
            void kanban.refetch();
          }}
        />
      )}
      {deals.isLoading && <Spinner />}
      {deals.error && <ErrorBox error={deals.error} onRetry={() => void deals.refetch()} />}
      {deals.data && groups.length === 0 && <Empty text={t("deals.empty")} />}
      {groups.map(([stageId, items]) => {
        const kStage = kanban.data?.stages.find((s) => s.id === stageId);
        return (
          <Section
            key={stageId}
            title={
              <>
                {pick(stageMap.get(stageId)?.name) || t("deals.no_stage")}{" "}
                {/* Jami — kanbandan (yuklangan sahifa emas); qidiruvda — topilganlar. */}
                <span className="muted">· {!query && kStage ? kStage.count : items.length}</span>
              </>
            }
            action={
              kStage ? (
                <span className="muted small">
                  <Money value={kStage.amount} currency={me.tenant.base_currency} short />
                </span>
              ) : undefined
            }
          >
            {items.map((d) => (
              <DealCard key={d.id} deal={d} />
            ))}
          </Section>
        );
      })}
      <LoadMore
        hasNext={Boolean(deals.hasNextPage)}
        loading={deals.isFetchingNextPage}
        onLoad={() => void deals.fetchNextPage()}
        shown={deals.items.length}
        total={deals.total}
        error={deals.error}
      />
      {creating && <QuickDealSheet open onClose={closeCreate} replace />}
    </Screen>
  );
}
