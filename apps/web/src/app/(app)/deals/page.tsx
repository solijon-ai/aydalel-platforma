"use client";

import { useQuery } from "@tanstack/react-query";
import { List, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useResourceAll, useResourceList } from "@/api/hooks";
import type { Deal, S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DateText, Money } from "@/components/data/display";
import { MemberName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Badge, PageHeader } from "@/components/ui/misc";
import { ErrorState, LoadMore, Spinner } from "@/components/ui/states";
import { DealCreateDialog, useStageMove } from "@/features/deals";
import { useI18n } from "@/i18n/I18nProvider";
import { cn, localized } from "@/lib/utils";

type KanbanStage = S["KanbanStage"];

function DealCard({
  deal,
  stages,
  canMove,
  onMove,
  busy,
}: {
  deal: Deal;
  stages: readonly KanbanStage[];
  canMove: boolean;
  onMove: (stage: KanbanStage) => void;
  busy: boolean;
}) {
  const { t, lang } = useI18n();
  return (
    <article
      draggable={canMove}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/deal-id", deal.id);
        e.dataTransfer.setData("text/deal-stage", deal.stage_id ?? "");
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cn(
        "rounded-md border bg-card p-3 text-sm shadow-xs",
        canMove && "cursor-grab active:cursor-grabbing",
        busy && "opacity-50",
      )}
    >
      <Link href={`/deals/${deal.id}`} className="font-medium text-primary hover:underline">
        {deal.title}
      </Link>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <Money value={deal.amount} currency={deal.currency} />
        {deal.approval_status === "pending" ? (
          <Badge tone="warning">{t("deals.approvalPending")}</Badge>
        ) : null}
      </div>
      {deal.contact_name ? <p className="mt-1 truncate text-xs">{deal.contact_name}</p> : null}
      <p className="mt-1 truncate text-xs text-muted-foreground">
        <MemberName id={deal.owner_id} />
      </p>
      {deal.next_step ? (
        <p className="mt-1 truncate text-xs">
          → {deal.next_step} · <DateText value={deal.next_step_at} />
        </p>
      ) : null}
      {canMove ? (
        <label className="mt-2 block">
          <span className="sr-only">{t("deals.moveTo")}</span>
          <Select
            className="h-7 text-xs"
            value=""
            disabled={busy}
            onChange={(e) => {
              const stage = stages.find((s) => s.id === e.target.value);
              if (stage) onMove(stage);
            }}
          >
            <option value="">{t("deals.moveTo")}</option>
            {stages
              .filter((s) => s.id !== deal.stage_id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {localized(s.name, lang, s.code)}
                </option>
              ))}
          </Select>
        </label>
      ) : null}
    </article>
  );
}

function StageColumn({
  stage,
  stages,
  canMove,
  onMove,
  movingId,
}: {
  stage: KanbanStage;
  stages: readonly KanbanStage[];
  canMove: boolean;
  onMove: (dealId: string, stage: KanbanStage) => void;
  movingId: string | null;
}) {
  const { lang, t } = useI18n();
  const [over, setOver] = React.useState(false);
  const list = useResourceList("deals", { stage_id: stage.id }, { limit: 20 });
  return (
    <section
      aria-label={localized(stage.name, lang, stage.code)}
      onDragOver={(e) => {
        if (!canMove) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const id = e.dataTransfer.getData("text/deal-id");
        // Karta o'z ustuniga tashlansa — hech narsa o'zgarmaydi
        if (id && e.dataTransfer.getData("text/deal-stage") !== stage.id) onMove(id, stage);
      }}
      className={cn(
        "flex w-72 shrink-0 flex-col rounded-lg border bg-muted/50",
        over && "ring-2 ring-primary",
      )}
    >
      <header
        className={cn(
          "flex items-start justify-between gap-2 rounded-t-lg border-b px-3 py-2",
          stage.kind === "won" && "bg-success/10",
          stage.kind === "lost" && "bg-destructive/10",
        )}
      >
        <div>
          <h2 className="text-sm font-semibold">{localized(stage.name, lang, stage.code)}</h2>
          <p className="text-xs text-muted-foreground">
            <Money value={stage.amount} />
          </p>
        </div>
        <Badge>{stage.count}</Badge>
      </header>
      <div className="flex max-h-[calc(100vh-16rem)] flex-col gap-2 overflow-y-auto p-2">
        {list.isPending ? (
          <Spinner className="py-4" />
        ) : list.isError ? (
          <ErrorState error={list.error} className="py-4" />
        ) : list.items.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">{t("common.empty")}</p>
        ) : (
          list.items.map((deal) => (
            <DealCard
              key={deal.id}
              deal={deal}
              stages={stages}
              canMove={canMove}
              busy={movingId === deal.id}
              onMove={(s) => onMove(deal.id, s)}
            />
          ))
        )}
        <LoadMore {...list} />
      </div>
    </section>
  );
}

export default function DealsKanbanPage() {
  const { t, lang } = useI18n();
  const { can, me } = useAuth();
  const router = useRouter();
  const pipelines = useResourceAll("pipelines");
  const [chosenPipeline, setPipelineId] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const kanban = useQuery({
    queryKey: ["kanban", chosenPipeline],
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/deals/kanban", {
          params: { query: chosenPipeline ? { pipeline_id: chosenPipeline } : {} },
        }),
      ),
  });
  // Tanlanmagan bo'lsa — server qaytargan standart voronka.
  const pipelineId = chosenPipeline ?? kanban.data?.pipeline_id ?? null;
  const { move, moving, dialogs } = useStageMove(() => void kanban.refetch());
  const canMove = can("deals.manage");

  const stages = kanban.data?.stages ?? [];
  return (
    <div>
      <PageHeader
        title={t("nav.deals")}
        actions={
          <>
            <label className="flex items-center gap-2 text-sm">
              <span className="sr-only">{t("field.pipeline_id")}</span>
              <Select
                value={pipelineId ?? ""}
                onChange={(e) => setPipelineId(e.target.value || null)}
                className="w-56"
              >
                {(pipelines.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {localized(p.name, lang, p.code ?? "")}
                  </option>
                ))}
              </Select>
            </label>
            <Button variant="outline" asChild>
              <Link href="/deals/list">
                <List />
                {t("deals.listView")}
              </Link>
            </Button>
            {canMove ? (
              <Button onClick={() => setCreating(true)}>
                <Plus />
                {t("deals.new")}
              </Button>
            ) : null}
          </>
        }
      />
      {kanban.isPending ? (
        <Spinner />
      ) : kanban.isError ? (
        <ErrorState error={kanban.error} onRetry={() => void kanban.refetch()} />
      ) : (
        <div className="relative -mx-3 flex gap-3 overflow-x-auto px-3 pb-4 sm:-mx-6 sm:px-6">
          {stages.map((stage) => (
            <StageColumn
              key={stage.id}
              stage={stage}
              stages={stages}
              canMove={canMove}
              movingId={moving}
              onMove={(dealId, s) => void move(dealId, s)}
            />
          ))}
        </div>
      )}
      {dialogs}
      <DealCreateDialog
        open={creating}
        onOpenChange={setCreating}
        defaults={{ pipeline_id: pipelineId, owner_id: me?.membership_id }}
        onCreated={(id) => router.push(`/deals/${id}`)}
      />
    </div>
  );
}
