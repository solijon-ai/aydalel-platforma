"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarClock, Hourglass, Pencil } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import * as React from "react";
import { api, unwrap, updateResource } from "@/api/client";
import { useResourceItem } from "@/api/hooks";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DateText, EnumBadge, Money, Num } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { MemberName, RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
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
import { useDealFields, useStageMove, useStages } from "@/features/deals";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { cn, localized } from "@/lib/utils";

const NEXT_STEP_FIELDS: readonly FormField[] = [
  { name: "title", kind: "text", required: true, wide: true },
  { name: "due_at", kind: "datetime", required: true },
  {
    name: "kind",
    kind: "select",
    options: ENUMS.nextStepKind,
    enumGroup: "nextStepKind",
    default: "follow_up",
  },
];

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
      <Link
        href="/deals"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        {t("nav.deals")}
      </Link>
      <PageHeader
        title={d.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <EnumBadge group="stageKind" value={d.stage_kind} />
            <RefName resource="pipeline-stages" id={d.stage_id} link={false} />
            {d.approval_status && d.approval_status !== "none" ? (
              <Badge
                tone={
                  d.approval_status === "approved"
                    ? "success"
                    : d.approval_status === "rejected"
                      ? "danger"
                      : "warning"
                }
              >
                {t("deals.approval")}: {te("approvalStatus", d.approval_status)}
              </Badge>
            ) : null}
          </span>
        }
        actions={
          canManage ? (
            <>
              <Button variant="outline" onClick={() => setNextStep(true)}>
                <CalendarClock />
                {t("deals.nextStep")}
              </Button>
              {d.stage_kind === "open" ? (
                <Button variant="outline" onClick={() => setRethink(true)}>
                  <Hourglass />
                  {t("deals.rethink")}
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil />
                {t("common.edit")}
              </Button>
            </>
          ) : null
        }
      />

      {canManage && stages.stages.length > 0 ? (
        <nav aria-label={t("deals.stages")} className="overflow-x-auto">
          <ol className="flex min-w-max gap-1">
            {stages.stages.map((s) => {
              const current = s.id === d.stage_id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={current || moving === d.id}
                    aria-current={current ? "step" : undefined}
                    onClick={() => void move(d.id, s, d.stage_id)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-sm transition-colors disabled:cursor-default",
                      current && "border-primary bg-primary text-primary-foreground",
                      !current && s.kind === "won" && "hover:bg-success/15",
                      !current && s.kind === "lost" && "hover:bg-destructive/10",
                      !current && s.kind === "open" && "hover:bg-muted",
                    )}
                  >
                    {localized(s.name, lang, s.code ?? "")}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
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
                      <strong>
                        <Money value={d.amount} currency={d.currency} />
                      </strong>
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
                            <strong className="text-success">
                              <Money value={d.profit_amount} currency={d.currency} />
                            </strong>
                          ),
                        },
                      ]
                    : []),
                  { label: t("field.quantity_total"), value: <Num value={d.quantity_total} /> },
                ]}
              />
            </CardContent>
          </Card>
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
                  { label: t("field.client_kind"), value: te("contactKind", d.client_kind) },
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
        <div className="flex flex-col gap-4 lg:col-span-2">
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
