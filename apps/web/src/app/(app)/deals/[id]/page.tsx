"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  Check,
  CircleDollarSign,
  Hourglass,
  Pencil,
  PiggyBank,
  Trophy,
  Wallet,
  XCircle,
} from "lucide-react";
import { useParams } from "next/navigation";
import * as React from "react";
import { api, unwrap, updateResource } from "@/api/client";
import { useResourceItem } from "@/api/hooks";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DateText, Money, Num } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { MemberName, RefName } from "@/components/data/refs";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  BackLink,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  useDocumentTitle,
} from "@/components/ui/misc";
import { ErrorState, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { collectCustom, CF_PREFIX, spreadCustom } from "@/features/customFields";
import { DealItemsCard } from "@/features/dealItems";
import {
  DealHistoryCard,
  PaymentsCard,
  QuotesCard,
  ReservationsCard,
} from "@/features/dealSections";
import {
  DealAmount,
  NEXT_STEP_FIELDS,
  useDealFields,
  useStageMove,
  useStages,
} from "@/features/deals";
import { DealMethodCard, DealWarnings } from "@/features/dealMethod";
import { HeroStat } from "@/features/detailHero";
import { useI18n } from "@/i18n/I18nProvider";
import { formatRatio } from "@/lib/money";
import { cn, localized } from "@/lib/utils";
import { ContactKindName } from "@/features/contactKinds";

const RETHINK_FIELDS: readonly FormField[] = [
  { name: "days", kind: "int", hint: "deals.rethinkHint" },
  { name: "note", kind: "textarea" },
];

export default function DealDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, lang, te } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const deal = useResourceItem("deals", id);
  const stages = useStages(deal.data?.pipeline_id);
  const fields = useDealFields({ withStage: false });
  const { move, moving, dialogs } = useStageMove();
  const [editing, setEditing] = React.useState(false);
  const [nextStep, setNextStep] = React.useState(false);
  const [rethink, setRethink] = React.useState(false);

  useDocumentTitle(deal.data?.title ?? null);
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["deals"] });
  };

  if (deal.isPending) return <Spinner />;
  if (deal.isError) return <ErrorState error={deal.error} onRetry={() => void deal.refetch()} />;
  const d = deal.data;
  const canManage = can("deals.manage");
  const showMargin = d.profit_amount !== undefined || d.cost_amount !== undefined;

  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/deals" label={t("nav.deals")} />

      <DealWarnings
        deal={d}
        canManage={canManage}
        onAssign={() => setEditing(true)}
        onNextStep={() => setNextStep(true)}
      />

      <section className="relative animate-fade-up overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--color-ink-2)] via-[var(--color-ink)] to-[var(--color-ink-deep)] p-6 text-white shadow-xl sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -left-20 -top-24 size-80 rounded-full bg-[var(--color-brand)]/40 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-28 right-0 size-80 rounded-full bg-[var(--color-tone-teal)]/25 blur-3xl"
        />
        <div className="relative flex flex-col gap-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 font-semibold",
                    d.stage_kind === "won" && "bg-[var(--color-success)] text-white",
                    d.stage_kind === "lost" && "bg-[var(--color-destructive)] text-white",
                    d.stage_kind !== "won" &&
                      d.stage_kind !== "lost" &&
                      "bg-white/15 ring-1 ring-white/25",
                  )}
                >
                  <RefName resource="pipeline-stages" id={d.stage_id} link={false} />
                </span>
                {d.approval_status && d.approval_status !== "none" ? (
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-1 font-semibold",
                      d.approval_status === "approved" && "bg-[var(--color-success)] text-white",
                      d.approval_status === "rejected" &&
                        "bg-[var(--color-destructive)] text-white",
                      d.approval_status === "pending" &&
                        "bg-[var(--color-tone-amber)] text-[var(--color-ink-deep)]",
                    )}
                  >
                    {t("deals.approval")}: {te("approvalStatus", d.approval_status)}
                  </span>
                ) : null}
                {d.market ? (
                  <span className="rounded-full bg-white/10 px-2.5 py-1">
                    {te("market", d.market)}
                  </span>
                ) : null}
              </div>
              <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">{d.title}</h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-white/80 [&_a]:font-medium [&_a]:text-white [&_a:hover]:text-white [&_a]:decoration-white/40">
                {d.contact_id ? (
                  <span className="flex items-center gap-2">
                    <Avatar
                      name={d.contact_name ?? "?"}
                      className="size-7 text-[10px] ring-white/20"
                    />
                    <RefName resource="contacts" id={d.contact_id} />
                  </span>
                ) : null}
                <span className="flex items-center gap-1.5">
                  <span className="text-white/50">{t("field.owner_id")}:</span>
                  <MemberName id={d.owner_id} />
                </span>
                {d.next_step ? (
                  <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1">
                    <CalendarClock className="size-4 text-[var(--color-tone-amber)]" aria-hidden />
                    {d.next_step} · <DateText value={d.next_step_at} time />
                  </span>
                ) : null}
              </div>
            </div>
            {canManage ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  className="border-0 bg-white text-[var(--color-ink-deep)] hover:bg-white/90"
                  onClick={() => setNextStep(true)}
                >
                  <CalendarClock />
                  {t("deals.nextStep")}
                </Button>
                {d.stage_kind === "open" ? (
                  <Button
                    variant="outline"
                    className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                    onClick={() => setRethink(true)}
                  >
                    <Hourglass />
                    {t("deals.rethink")}
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  onClick={() => setEditing(true)}
                >
                  <Pencil />
                  {t("common.edit")}
                </Button>
              </div>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <HeroStat icon={Wallet} label={t("field.amount")} accent="var(--color-brand-soft)">
              <DealAmount
                value={d.amount}
                currency={d.currency}
                emptyClassName="text-base text-white/70"
              />
            </HeroStat>
            <HeroStat
              icon={CircleDollarSign}
              label={t("field.paid_amount")}
              accent="var(--color-tone-teal)"
              progress={Number(d.amount) > 0 ? Number(d.paid_amount ?? 0) / Number(d.amount) : 0}
            >
              <Money value={d.paid_amount} currency={d.currency} />
            </HeroStat>
            {showMargin ? (
              <HeroStat
                icon={PiggyBank}
                label={t("field.profit_amount")}
                accent="var(--color-tone-violet)"
                progress={
                  Number(d.amount) > 0 ? Number(d.profit_amount ?? 0) / Number(d.amount) : 0
                }
              >
                <Money value={d.profit_amount} currency={d.currency} />
                {Number(d.amount) > 0 ? (
                  <span className="ml-2 text-xs font-medium text-white/60">
                    {formatRatio(String(Number(d.profit_amount ?? 0) / Number(d.amount)), lang, 1)}
                  </span>
                ) : null}
              </HeroStat>
            ) : (
              <HeroStat
                icon={PiggyBank}
                label={t("field.discount_amount")}
                accent="var(--color-tone-violet)"
              >
                <Money value={d.discount_amount} currency={d.currency} />
              </HeroStat>
            )}
            <HeroStat
              icon={CalendarClock}
              label={t("field.expected_close_on")}
              accent="var(--color-tone-amber)"
            >
              <DateText value={d.expected_close_on} />
            </HeroStat>
          </div>
        </div>
      </section>

      {stages.stages.length > 0 ? (
        <nav aria-label={t("deals.stages")} className="-mx-1 overflow-x-auto px-1 pb-1">
          <ol className="flex min-w-max items-stretch gap-1.5">
            {(() => {
              const openList = stages.stages.filter((s) => s.kind !== "won" && s.kind !== "lost");
              const currentIdx = openList.findIndex((s) => s.id === d.stage_id);
              const closed = d.stage_kind === "won" || d.stage_kind === "lost";
              return stages.stages.map((s) => {
                const current = s.id === d.stage_id;
                const openIdx = openList.findIndex((x) => x.id === s.id);
                const done = !current && openIdx >= 0 && (closed || openIdx < currentIdx);
                const won = s.kind === "won";
                const lost = s.kind === "lost";
                return (
                  <li key={s.id} className="flex">
                    <button
                      type="button"
                      disabled={!canManage || current || moving === d.id}
                      aria-current={current ? "step" : undefined}
                      onClick={() => void move(d.id, s, d.stage_id, d)}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-all disabled:cursor-default",
                        current &&
                          !won &&
                          !lost &&
                          "border-transparent bg-gradient-to-r from-[var(--color-brand)] to-[var(--color-brand-deep)] text-white shadow-lg shadow-[var(--color-brand)]/30",
                        current &&
                          won &&
                          "border-transparent bg-[var(--color-success)] text-white shadow-lg",
                        current &&
                          lost &&
                          "border-transparent bg-[var(--color-destructive)] text-white shadow-lg",
                        done &&
                          "border-[var(--color-brand)]/30 bg-[var(--color-brand)]/10 text-foreground",
                        !current &&
                          !done &&
                          !won &&
                          !lost &&
                          "bg-card text-muted-foreground hover:bg-muted",
                        !current && won && "bg-card text-success hover:bg-success/10",
                        !current && lost && "bg-card text-destructive hover:bg-destructive/10",
                      )}
                    >
                      {done ? (
                        <span className="grid size-5 place-items-center rounded-full bg-[var(--color-brand)] text-white">
                          <Check className="size-3" aria-hidden />
                        </span>
                      ) : won ? (
                        <Trophy className="size-4" aria-hidden />
                      ) : lost ? (
                        <XCircle className="size-4" aria-hidden />
                      ) : (
                        <span
                          aria-hidden
                          className={cn(
                            "grid size-5 place-items-center rounded-full text-[10px] font-bold",
                            current ? "bg-white/25" : "bg-muted",
                          )}
                        >
                          {openIdx + 1}
                        </span>
                      )}
                      {localized(s.name, lang, s.code ?? "")}
                    </button>
                  </li>
                );
              });
            })()}
          </ol>
        </nav>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("deals.summary")}</CardTitle>
            </CardHeader>
            <CardContent>
              <DescList
                items={[
                  {
                    label: t("field.gross_amount"),
                    value: <Money value={d.gross_amount} currency={d.currency} />,
                  },
                  {
                    label: t("field.discount_amount"),
                    value: <Money value={d.discount_amount} currency={d.currency} />,
                  },
                  {
                    label: t("field.amount"),
                    value: (
                      <DealAmount
                        value={d.amount}
                        currency={d.currency}
                        className="font-display text-base font-bold"
                      />
                    ),
                  },
                  {
                    label: t("field.paid_amount"),
                    value: <Money value={d.paid_amount} currency={d.currency} />,
                  },
                  {
                    label: t("field.delivery_cost"),
                    value: <Money value={d.delivery_cost} currency={d.currency} />,
                  },
                  {
                    label: t("field.cashback_amount"),
                    value: <Money value={d.cashback_amount} currency={d.currency} />,
                  },
                  ...(showMargin
                    ? [
                        {
                          label: t("field.cost_amount"),
                          value: <Money value={d.cost_amount} currency={d.currency} />,
                        },
                        {
                          label: t("field.profit_amount"),
                          value: (
                            <Money
                              value={d.profit_amount}
                              currency={d.currency}
                              className="rounded-md bg-success/12 px-2 py-0.5 font-display font-bold text-success"
                            />
                          ),
                        },
                      ]
                    : []),
                  { label: t("field.quantity_total"), value: <Num value={d.quantity_total} /> },
                ]}
              />
            </CardContent>
          </Card>
          <DealMethodCard deal={d} canManage={canManage} />
          <Card>
            <CardHeader>
              <CardTitle>{t("common.details")}</CardTitle>
            </CardHeader>
            <CardContent>
              <DescList
                items={[
                  {
                    label: t("field.contact_id"),
                    value: <RefName resource="contacts" id={d.contact_id} />,
                  },
                  {
                    label: t("field.company_id"),
                    value: <RefName resource="companies" id={d.company_id} />,
                  },
                  { label: t("field.owner_id"), value: <MemberName id={d.owner_id} /> },
                  {
                    label: t("field.source_id"),
                    value: <RefName resource="lead-sources" id={d.source_id} link={false} />,
                  },
                  { label: t("field.market"), value: te("market", d.market) },
                  {
                    label: t("field.client_kind"),
                    value: <ContactKindName code={d.client_kind} />,
                  },
                  {
                    label: t("field.expected_close_on"),
                    value: <DateText value={d.expected_close_on} />,
                  },
                  {
                    label: t("field.next_step"),
                    value: d.next_step ? (
                      <>
                        {d.next_step} · <DateText value={d.next_step_at} time />
                      </>
                    ) : (
                      "—"
                    ),
                  },
                  ...(d.stage_kind === "lost"
                    ? [
                        {
                          label: t("field.lost_reason_id"),
                          value: (
                            <RefName resource="lost-reasons" id={d.lost_reason_id} link={false} />
                          ),
                        },
                        { label: t("field.lost_note"), value: d.lost_note ?? "—" },
                      ]
                    : []),
                  ...Object.entries(d.custom_fields ?? {}).map(([k, v]) => ({
                    label: fields.find((f) => f.name === `${CF_PREFIX}${k}`)?.labelText ?? k,
                    value: Array.isArray(v) ? v.join(", ") : String(v ?? "—"),
                  })),
                  { label: t("field.tags"), value: d.tags?.join(", ") || "—" },
                  { label: t("field.created_at"), value: <DateText value={d.created_at} time /> },
                ]}
              />
            </CardContent>
          </Card>
        </div>
        <div className="flex flex-col gap-4 xl:col-span-2">
          <DealItemsCard deal={d} />
          <QuotesCard deal={d} />
          <PaymentsCard deal={d} />
          <ReservationsCard deal={d} />
          <DealHistoryCard deal={d} />
        </div>
      </div>

      {dialogs}
      {editing ? (
        <FormDialog
          open
          onOpenChange={(v) => !v && setEditing(false)}
          title={t("common.edit")}
          wide
          fields={fields}
          source={spreadCustom(d, "custom_fields")}
          mode="patch"
          onSubmit={async (body) => {
            const prepared = collectCustom(body, "custom_fields", d.custom_fields);
            if (Object.keys(prepared).length)
              await updateResource("deals", id, prepared as S["DealInPatch"]);
            await refresh();
            toast.success(t("common.saved"));
            setEditing(false);
          }}
        />
      ) : null}
      <FormDialog
        open={nextStep}
        onOpenChange={setNextStep}
        title={t("deals.nextStep")}
        fields={NEXT_STEP_FIELDS}
        mode="create"
        onSubmit={async (body) => {
          await unwrap(
            api.POST("/api/v1/deals/{deal_id}/next-step", {
              params: { path: { deal_id: id } },
              body: body as S["NextStepIn"],
            }),
          );
          await refresh();
          await qc.invalidateQueries({ queryKey: ["tasks"] });
          toast.success(t("deals.nextStepSaved"));
          setNextStep(false);
        }}
      />
      <FormDialog
        open={rethink}
        onOpenChange={setRethink}
        title={t("deals.rethink")}
        fields={RETHINK_FIELDS}
        mode="create"
        onSubmit={async (body) => {
          await unwrap(
            api.POST("/api/v1/deals/{deal_id}/rethink", {
              params: { path: { deal_id: id } },
              body: body as S["RethinkIn"],
            }),
          );
          await refresh();
          await qc.invalidateQueries({ queryKey: ["tasks"] });
          toast.success(t("deals.rethinkSaved"));
          setRethink(false);
        }}
      />
    </div>
  );
}
