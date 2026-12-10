"use client";

import { useQuery } from "@tanstack/react-query";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  List,
  Plus,
  Trophy,
  Wallet,
  XCircle,
  Briefcase,
} from "lucide-react";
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
import { Avatar } from "@/components/ui/avatar";
import { Badge, PageHeader } from "@/components/ui/misc";
import { ErrorState, LoadMore, Spinner } from "@/components/ui/states";
import { DealAmount, DealCreateDialog, useStageMove } from "@/features/deals";
import { sumStrings } from "@/lib/decimal";
import { formatMoney } from "@/lib/money";
import { useI18n } from "@/i18n/I18nProvider";
import { cn, localized } from "@/lib/utils";

type KanbanStage = S["KanbanStage"];
type NextStepInfo = { next_step?: string | null; next_step_at?: string | null };

function parseNextStep(raw: string): NextStepInfo | undefined {
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" ? (value as NextStepInfo) : undefined;
  } catch {
    return undefined;
  }
}

/** Ochiq bosqichlar navbat bilan shu ranglarda; yutildi — yashil, yo'qotildi — qizil. */
const OPEN_TONES = [
  "--color-brand",
  "--color-tone-sky",
  "--color-tone-violet",
  "--color-tone-amber",
  "--color-tone-teal",
  "--color-tone-rose",
];
function stageTone(stage: KanbanStage, index: number): string {
  if (stage.kind === "won") return "--color-success";
  if (stage.kind === "lost") return "--color-destructive";
  return OPEN_TONES[index % OPEN_TONES.length] ?? "--color-brand";
}

function DealCard({
  deal,
  stages,
  canMove,
  onMove,
  busy,
  tone,
}: {
  deal: Deal;
  stages: readonly KanbanStage[];
  canMove: boolean;
  onMove: (stage: KanbanStage) => void;
  busy: boolean;
  tone: string;
}) {
  const { t, lang } = useI18n();
  return (
    <article
      draggable={canMove}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/deal-id", deal.id);
        e.dataTransfer.setData("text/deal-stage", deal.stage_id ?? "");
        // Keyingi qadam bormi — tashlangan ustunda tekshiriladi (yo'q bo'lsa so'raladi)
        e.dataTransfer.setData(
          "text/deal-next-step",
          JSON.stringify({ next_step: deal.next_step ?? null, next_step_at: deal.next_step_at }),
        );
        e.dataTransfer.effectAllowed = "move";
      }}
      style={{ borderLeftColor: `var(${tone})` }}
      className={cn(
        "group relative rounded-xl border border-l-4 bg-card p-3.5 text-sm shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg",
        canMove && "cursor-grab active:cursor-grabbing",
        busy && "opacity-50",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/deals/${deal.id}`}
          className="line-clamp-2 font-semibold leading-snug text-foreground hover:text-primary hover:underline"
        >
          {deal.title}
        </Link>
        {canMove ? (
          <GripVertical
            className="mt-0.5 size-4 shrink-0 text-muted-foreground/40 transition-colors group-hover:text-muted-foreground"
            aria-hidden
          />
        ) : null}
      </div>
      <p className="mt-2 font-display text-lg font-bold tabular-nums leading-none">
        <DealAmount value={deal.amount} currency={deal.currency} emptyClassName="text-xs" />
      </p>
      {deal.approval_status === "pending" ? (
        <Badge tone="warning" className="mt-2">
          {t("deals.approvalPending")}
        </Badge>
      ) : null}
      {deal.next_step ? (
        <p className="mt-2 flex items-center gap-1.5 truncate rounded-lg bg-muted/70 px-2 py-1 text-xs">
          <CalendarClock className="size-3.5 shrink-0 text-primary" aria-hidden />
          <span className="truncate">{deal.next_step}</span>
          <span className="shrink-0 text-muted-foreground">
            · <DateText value={deal.next_step_at} />
          </span>
        </p>
      ) : null}
      <div className="mt-3 flex items-center justify-between gap-2 border-t pt-2.5 text-xs">
        <span className="flex min-w-0 items-center gap-2">
          {deal.contact_name ? (
            <>
              <Avatar name={deal.contact_name} className="size-6 text-[10px] ring-1" />
              <span className="truncate font-medium">{deal.contact_name}</span>
            </>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </span>
        <span className="shrink-0 truncate text-muted-foreground">
          <MemberName id={deal.owner_id} />
        </span>
      </div>
      {canMove ? (
        <label className="mt-2.5 block">
          <span className="sr-only">{t("deals.moveTo")}</span>
          <Select
            className="h-8 rounded-lg text-xs"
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
  tone,
  share,
  index,
}: {
  stage: KanbanStage;
  stages: readonly KanbanStage[];
  canMove: boolean;
  onMove: (dealId: string, stage: KanbanStage, deal?: NextStepInfo) => void;
  movingId: string | null;
  tone: string;
  /** Bu bosqich summasining voronkadagi ulushi (0..1) */
  share: number;
  index: number;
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
        if (id && e.dataTransfer.getData("text/deal-stage") !== stage.id) {
          onMove(id, stage, parseNextStep(e.dataTransfer.getData("text/deal-next-step")));
        }
      }}
      style={{
        animationDelay: `${index * 60}ms`,
        ...(over ? { boxShadow: `0 0 0 2px var(${tone})` } : {}),
      }}
      // Hamma ustun bir xil fonda (bosqich rangi — faqat yuqoridagi chiziq va nuqtada); ekranga
      // sig'sa kengayadi, sig'masa 15rem gacha torayib gorizontal aylantiriladi.
      className="flex min-w-60 max-w-80 flex-1 basis-60 animate-fade-up flex-col overflow-hidden rounded-2xl border bg-muted/50 transition-shadow"
    >
      <span aria-hidden className="h-1 w-full" style={{ background: `var(${tone})` }} />
      <header className="flex flex-col gap-2 px-3.5 pb-3 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: `var(${tone})` }}
            />
            <span className="truncate">{localized(stage.name, lang, stage.code)}</span>
          </h2>
          <span
            className="min-w-6 rounded-full px-2 text-center text-xs font-bold leading-6 text-white"
            style={{ background: `var(${tone})` }}
          >
            {stage.count}
          </span>
        </div>
        <p className="font-display text-base font-bold tabular-nums">
          <Money value={stage.amount} />
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-card">
          <div
            className="h-full animate-grow-x rounded-full"
            style={{ width: `${Math.round(share * 100)}%`, background: `var(${tone})` }}
          />
        </div>
      </header>
      <div className="flex max-h-[calc(100vh-22rem)] min-h-40 flex-col gap-2.5 overflow-y-auto px-2.5 pb-3">
        {list.isPending ? (
          <Spinner className="py-4" />
        ) : list.isError ? (
          <ErrorState error={list.error} className="py-4" />
        ) : list.items.length === 0 ? (
          <div className="flex flex-col items-center gap-1 rounded-xl border-2 border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
            <span className="font-medium">{t("deals.emptyStage")}</span>
            {canMove ? <span>{t("deals.dropHere")}</span> : null}
          </div>
        ) : (
          list.items.map((deal) => (
            <DealCard
              key={deal.id}
              deal={deal}
              stages={stages}
              canMove={canMove}
              busy={movingId === deal.id}
              tone={tone}
              onMove={(s) => onMove(deal.id, s, deal)}
            />
          ))
        )}
        <LoadMore {...list} />
      </div>
    </section>
  );
}

/**
 * Ustunlar ekranga sig'masa: chetlarda soyali "davomi bor" belgisi va o'ng/chap tugmalar —
 * gorizontal aylantirish ko'rinmay qolmasin (sichqoncha g'ildiragi bilan ham ishlaydi).
 */
function ScrollBoard({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const ref = React.useRef<HTMLDivElement>(null);
  const [edges, setEdges] = React.useState({ left: false, right: false });
  const update = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setEdges({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [update, children]);
  const scrollBy = (dir: -1 | 1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * Math.max(240, el.clientWidth * 0.7), behavior: "smooth" });
  };
  const arrow =
    "absolute top-24 z-10 grid size-10 place-items-center rounded-full border bg-card text-foreground shadow-lg transition hover:bg-muted";
  return (
    <div className="relative -mx-3 sm:-mx-6">
      <div ref={ref} onScroll={update} className="flex gap-3 overflow-x-auto px-3 pb-4 sm:px-6">
        {children}
      </div>
      {edges.left ? (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-background to-transparent"
          />
          <button
            type="button"
            className={cn(arrow, "left-1")}
            aria-label={t("deals.scrollLeft")}
            onClick={() => scrollBy(-1)}
          >
            <ChevronLeft className="size-5" />
          </button>
        </>
      ) : null}
      {edges.right ? (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-background to-transparent"
          />
          <button
            type="button"
            className={cn(arrow, "right-1")}
            aria-label={t("deals.scrollRight")}
            onClick={() => scrollBy(1)}
          >
            <ChevronRight className="size-5" />
          </button>
        </>
      ) : null}
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  tone,
  label,
  value,
  hint,
  delay,
}: {
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
  label: string;
  value: string;
  hint?: string;
  delay: number;
}) {
  return (
    <div
      className="flex animate-fade-up items-center gap-3 rounded-2xl border bg-card p-4 shadow-card"
      style={{ animationDelay: `${delay}ms` }}
    >
      <span
        aria-hidden
        className="grid size-11 shrink-0 place-items-center rounded-xl text-white"
        style={{
          background: `linear-gradient(140deg, color-mix(in oklch, var(${tone}) 88%, white), var(${tone}))`,
          boxShadow: `0 8px 18px -10px var(${tone})`,
        }}
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">{label}</span>
        <span className="block truncate font-display text-xl font-bold tabular-nums">{value}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </div>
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
  const cur = me?.tenant.base_currency ?? "";
  const num = (v: string | number | null | undefined) => Number(v ?? 0);
  const openStages = stages.filter((s) => s.kind !== "won" && s.kind !== "lost");
  const openAmount = sumStrings(openStages.map((s) => s.amount));
  const openCount = openStages.reduce((a, s) => a + num(s.count), 0);
  const won = stages.filter((s) => s.kind === "won");
  const lost = stages.filter((s) => s.kind === "lost");
  const wonAmount = sumStrings(won.map((s) => s.amount));
  const wonCount = won.reduce((a, s) => a + num(s.count), 0);
  const lostCount = lost.reduce((a, s) => a + num(s.count), 0);
  const maxAmount = Math.max(1, ...stages.map((s) => num(s.amount)));
  // Summalar aniq o'nlik kasrda qo'shiladi (float emas)
  const money = (v: string) => formatMoney(v, cur, lang);
  let openIndex = 0;
  const tones = stages.map((s) =>
    stageTone(s, s.kind === "won" || s.kind === "lost" ? 0 : openIndex++),
  );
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
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <SummaryCard
              icon={Wallet}
              tone="--color-brand"
              label={t("deals.summary.pipeline")}
              value={money(openAmount)}
              delay={0}
            />
            <SummaryCard
              icon={Briefcase}
              tone="--color-tone-sky"
              label={t("deals.summary.open")}
              value={String(openCount)}
              delay={60}
            />
            <SummaryCard
              icon={Trophy}
              tone="--color-success"
              label={t("deals.summary.won")}
              value={money(wonAmount)}
              hint={t("deals.summary.wonCount", { n: wonCount })}
              delay={120}
            />
            <SummaryCard
              icon={XCircle}
              tone="--color-destructive"
              label={t("deals.summary.lost")}
              value={String(lostCount)}
              delay={180}
            />
          </div>
          <ScrollBoard>
            {stages.map((stage, i) => (
              <StageColumn
                key={stage.id}
                stage={stage}
                stages={stages}
                canMove={canMove}
                movingId={moving}
                tone={tones[i] ?? "--color-brand"}
                share={num(stage.amount) / maxAmount}
                index={i}
                onMove={(dealId, s, deal) => void move(dealId, s, null, deal)}
              />
            ))}
          </ScrollBoard>
        </>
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
