"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ExternalLink, Flag, Pencil, X } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import * as React from "react";
import { api, unwrap, updateResource } from "@/api/client";
import { useResourceItem } from "@/api/hooks";
import type { Tender } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { BoolText, DateText, EnumBadge, Money, Num } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { MemberName, RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
} from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { safeHref } from "@/features/reports";
import { ScoreBadge, TENDER_FIELDS } from "@/features/tenders";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

type Dialog = "participate" | "skip" | "result" | "edit" | null;

const PARTICIPATE_FIELDS: readonly FormField[] = [
  { name: "owner_id", kind: "member", hint: "page.tender.ownerHint" },
  { name: "note", kind: "textarea" },
];
const SKIP_FIELDS: readonly FormField[] = [{ name: "note", kind: "textarea" }];

function resultFields(status: string | null | undefined): readonly FormField[] {
  const options = ENUMS.tenderResult.filter((s) => status === "participating" || s !== "submitted");
  return [
    {
      name: "status",
      kind: "select",
      options,
      enumGroup: "tenderStatus",
      required: true,
    },
    { name: "our_price", kind: "decimal", hint: "page.tender.ourPriceHint" },
    { name: "reason", kind: "textarea" },
  ];
}

type Bag = Record<string, unknown>;
const text = (v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : typeof v === "string" ? v : String(v);

/** AI/qoida xulosasi: nima kerak, hajm, muddat, foyda bahosi (foyda — faqat marja ruxsati bilan). */
function SummaryCard({ tender }: { tender: Tender }) {
  const { t, tf } = useI18n();
  const { canViewMargin } = useAuth();
  const s = (tender.summary ?? {}) as Bag;
  const e = (tender.estimate ?? {}) as Bag;
  const currency = typeof e.currency === "string" ? e.currency : (tender.currency ?? undefined);
  const items = [
    { label: t("page.tender.need"), value: text(s.need) },
    { label: t("page.tender.volume"), value: text(s.volume) },
    {
      label: t("page.tender.deadlineDays"),
      value:
        s.deadline_days === null || s.deadline_days === undefined ? "—" : String(s.deadline_days),
    },
    { label: t("page.tender.estimateProduct"), value: text(e.product) },
    { label: tf("quantity"), value: <Num value={e.quantity as string | null} /> },
    {
      label: tf("unit_price"),
      value: <Money value={e.unit_price as string | null} currency={currency} />,
    },
    {
      label: t("page.tender.ourTotal"),
      value: <Money value={e.our_total as string | null} currency={currency} />,
    },
    {
      label: t("page.tender.availableStock"),
      value: <Num value={e.available_stock as string | null} />,
    },
    {
      label: t("page.tender.stockEnough"),
      value: <BoolText value={e.stock_enough as boolean | null | undefined} />,
    },
  ];
  if (canViewMargin) {
    items.push({
      label: t("page.tender.profitEstimate"),
      value: (
        <Money
          value={(e.profit_estimate ?? s.profit_estimate) as string | null | undefined}
          currency={currency}
        />
      ),
    });
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("page.tender.estimate")}</CardTitle>
        <ScoreBadge score={tender.score} />
      </CardHeader>
      <CardContent>
        <DescList items={items} />
        {tender.matched_filters && tender.matched_filters.length > 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            {t("page.tender.matched")}: {tender.matched_filters.join(", ")}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ChecklistCard({ tender, editable }: { tender: Tender; editable: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState<number | null>(null);
  const items = (tender.checklist ?? []) as { item?: unknown; done?: boolean }[];
  if (items.length === 0) return null;
  const done = items.filter((i) => i.done).length;

  async function toggle(index: number, value: boolean) {
    setBusy(index);
    setError(null);
    try {
      const updated = await unwrap(
        api.POST("/api/v1/tenders/{tender_id}/checklist", {
          params: { path: { tender_id: tender.id } },
          body: { index, done: value },
        }),
      );
      qc.setQueryData(["tenders", "item", tender.id], updated);
      await qc.invalidateQueries({ queryKey: ["tenders", "list"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("page.tender.checklist")}</CardTitle>
        <span className="text-xs tabular-nums text-muted-foreground">
          {done}/{items.length}
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <InlineError error={error} />
        {items.map((item, i) => (
          <Checkbox
            key={i}
            checked={Boolean(item.done)}
            disabled={!editable || busy !== null}
            onChange={(e) => void toggle(i, e.target.checked)}
            label={text(item.item)}
          />
        ))}
      </CardContent>
    </Card>
  );
}

export default function TenderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, tf } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const tender = useResourceItem("tenders", id);
  const [dialog, setDialog] = React.useState<Dialog>(null);
  const canManage = can("radar.manage");

  if (tender.isPending) return <Spinner />;
  if (tender.isError)
    return <ErrorState error={tender.error} onRetry={() => void tender.refetch()} />;
  const d = tender.data;
  const status = d.status ?? "new";

  async function refresh(updated: Tender) {
    qc.setQueryData(["tenders", "item", id], updated);
    await qc.invalidateQueries({ queryKey: ["tenders", "list"] });
    await qc.invalidateQueries({ queryKey: ["deals"] });
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={d.title ?? "—"}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <EnumBadge group="tenderStatus" value={status} />
            {d.customer_name ? <span>{d.customer_name}</span> : null}
            {d.lot_number ? <span className="font-mono text-xs">#{d.lot_number}</span> : null}
          </span>
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/tenders">
                <ArrowLeft />
                {t("common.back")}
              </Link>
            </Button>
            {safeHref(d.url) ? (
              <Button variant="outline" asChild>
                <a href={safeHref(d.url)} target="_blank" rel="noopener noreferrer">
                  <ExternalLink />
                  {t("page.tender.openPortal")}
                </a>
              </Button>
            ) : null}
            {canManage && status === "new" ? (
              <>
                <Button onClick={() => setDialog("participate")}>
                  <Check />
                  {t("page.tender.participate")}
                </Button>
                <Button variant="outline" onClick={() => setDialog("skip")}>
                  <X />
                  {t("page.tender.skip")}
                </Button>
              </>
            ) : null}
            {canManage && (status === "participating" || status === "submitted") ? (
              <Button onClick={() => setDialog("result")}>
                <Flag />
                {t("page.tender.result")}
              </Button>
            ) : null}
            {canManage ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("common.edit")}
                onClick={() => setDialog("edit")}
              >
                <Pencil />
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("common.details")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <DescList
              items={[
                { label: tf("amount"), value: <Money value={d.amount} currency={d.currency} /> },
                { label: tf("deadline_at"), value: <DateText value={d.deadline_at} time /> },
                { label: tf("published_at"), value: <DateText value={d.published_at} time /> },
                { label: tf("customer_inn"), value: text(d.customer_inn) },
                { label: tf("region"), value: text(d.region) },
                { label: tf("quantity_text"), value: text(d.quantity_text) },
                { label: tf("ikpu_codes"), value: d.ikpu_codes?.join(", ") || "—" },
                { label: tf("source_code"), value: text(d.source_code) },
                { label: tf("owner_id"), value: <MemberName id={d.owner_id} /> },
                { label: tf("deal_id"), value: <RefName resource="deals" id={d.deal_id} /> },
                {
                  label: tf("decided_at"),
                  value: d.decided_at ? (
                    <>
                      <DateText value={d.decided_at} time /> · <MemberName id={d.decided_by} />
                    </>
                  ) : (
                    "—"
                  ),
                },
                {
                  label: tf("our_price"),
                  value: <Money value={d.our_price} currency={d.currency} />,
                },
                { label: tf("result_reason"), value: text(d.result_reason) },
              ]}
            />
            {d.description ? (
              <p className="whitespace-pre-wrap rounded-md bg-muted/50 p-3 text-sm">
                {d.description}
              </p>
            ) : null}
          </CardContent>
        </Card>
        <div className="flex flex-col gap-4">
          <SummaryCard tender={d} />
          <ChecklistCard tender={d} editable={canManage && status === "participating"} />
        </div>
      </div>

      <FormDialog
        open={dialog === "participate"}
        onOpenChange={(v) => !v && setDialog(null)}
        title={t("page.tender.participate")}
        fields={PARTICIPATE_FIELDS}
        mode="create"
        submitLabel={t("page.tender.participate")}
        onSubmit={async (body) => {
          const updated = await unwrap(
            api.POST("/api/v1/tenders/{tender_id}/decision", {
              params: { path: { tender_id: id } },
              body: {
                participate: true,
                owner_id: (body.owner_id as string | undefined) ?? null,
                note: (body.note as string | undefined) ?? null,
              },
            }),
          );
          await refresh(updated);
          toast.success(t("page.tender.participating"));
          setDialog(null);
        }}
      />
      <FormDialog
        open={dialog === "skip"}
        onOpenChange={(v) => !v && setDialog(null)}
        title={t("page.tender.skip")}
        fields={SKIP_FIELDS}
        mode="create"
        submitLabel={t("page.tender.skip")}
        onSubmit={async (body) => {
          const updated = await unwrap(
            api.POST("/api/v1/tenders/{tender_id}/decision", {
              params: { path: { tender_id: id } },
              body: { participate: false, note: (body.note as string | undefined) ?? null },
            }),
          );
          await refresh(updated);
          toast.success(t("common.saved"));
          setDialog(null);
        }}
      />
      <FormDialog
        open={dialog === "result"}
        onOpenChange={(v) => !v && setDialog(null)}
        title={t("page.tender.result")}
        fields={resultFields(status)}
        mode="create"
        onSubmit={async (body) => {
          const updated = await unwrap(
            api.POST("/api/v1/tenders/{tender_id}/result", {
              params: { path: { tender_id: id } },
              body: {
                status: body.status as "submitted" | "won" | "lost",
                reason: (body.reason as string | undefined) ?? null,
                our_price: (body.our_price as string | undefined) ?? null,
              },
            }),
          );
          await refresh(updated);
          toast.success(t("common.saved"));
          setDialog(null);
        }}
      />
      <FormDialog
        open={dialog === "edit"}
        onOpenChange={(v) => !v && setDialog(null)}
        title={t("common.edit")}
        wide
        fields={TENDER_FIELDS}
        source={d}
        mode="patch"
        onSubmit={async (body) => {
          if (Object.keys(body).length > 0) {
            const updated = await updateResource("tenders", id, body);
            await refresh(updated);
          }
          toast.success(t("common.saved"));
          setDialog(null);
        }}
      />
    </div>
  );
}
