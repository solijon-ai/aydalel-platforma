"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileDown, Lock, Plus, Send, Unlock } from "lucide-react";
import * as React from "react";
import { api, request, unwrap } from "@/api/client";
import { useResourceList } from "@/api/hooks";
import type { Deal, S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DataTable } from "@/components/data/CrudPage";
import { DateText } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { ConfirmDialog, FormDialog } from "@/components/data/Form";
import { MemberName } from "@/components/data/refs";
import { Timeline } from "@/components/data/Timeline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner, useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { AuditChanges } from "@/features/auditChanges";
import { PAYMENT_FIELDS } from "@/features/payments";
import { LoadMoreRow } from "@/components/data/ListState";
import { useI18n } from "@/i18n/I18nProvider";
import { downloadFile, openDocumentWindow, openHtmlDocument } from "@/lib/documents";
import { ENUMS } from "@/lib/enums";

const QUOTE_FIELDS: readonly FormField[] = [
  { name: "valid_days", kind: "int", default: "14" },
  { name: "lang", kind: "select", options: ENUMS.contentLang, enumGroup: "lang", default: "uz" },
  {
    name: "offer_codes",
    kind: "tags",
    wide: true,
    ref: { resource: "offers", valueKey: "code", params: { active: true } },
  },
  { name: "note", kind: "textarea" },
];

const quoteDocumentPath = (quoteId: string) => `/quotes/${quoteId}/document`;

/** Narx taklifi hujjatini yangi oynada ochadi (bosish paytida chaqiriladi). */
export function openQuoteDocument(quoteId: string): Promise<void> {
  return openHtmlDocument(quoteDocumentPath(quoteId));
}

/** Serverda yaratilgan PDF — mijozga fayl sifatida yuborish uchun. */
export function downloadQuotePdf(quote: { id: string; number?: string | null }): Promise<void> {
  const safe = (quote.number ?? "").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "");
  return downloadFile(`/quotes/${quote.id}/pdf`, `quote-${safe || "doc"}.pdf`);
}

export function QuotesCard({ deal }: { deal: Deal }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const qc = useQueryClient();
  const quotes = useResourceList("quotes", { deal_id: deal.id }, { limit: 20 });
  const [creating, setCreating] = React.useState(false);
  const canManage = can("deals.manage");

  async function open(id: string) {
    try {
      await openQuoteDocument(id);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function markSent(id: string) {
    try {
      await unwrap(
        api.POST("/api/v1/quotes/{quote_id}/sent", { params: { path: { quote_id: id } } }),
      );
      await qc.invalidateQueries({ queryKey: ["quotes"] });
      toast.success(t("deals.quotes.markedSent"));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("nav.quotes")}</CardTitle>
        {canManage ? (
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            <Plus />
            {t("deals.quotes.create")}
          </Button>
        ) : null}
      </CardHeader>
      {quotes.isPending ? (
        <Spinner />
      ) : quotes.isError ? (
        <ErrorState error={quotes.error} onRetry={() => void quotes.refetch()} className="py-6" />
      ) : quotes.items.length === 0 ? (
        <EmptyState className="py-6" />
      ) : (
        <DataTable
          rows={quotes.items}
          columns={[
            { key: "number", kind: "mono" },
            { key: "status", kind: "enum", enumGroup: "quoteStatus" },
            { key: "total", kind: "money", currencyKey: "currency" },
            { key: "valid_until", kind: "date" },
            { key: "created_at", kind: "date" },
          ]}
          actions={(row) => (
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("deals.quotes.open")}
                onClick={() => void open(row.id)}
              >
                <ExternalLink />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("deals.quotes.pdf")}
                title={t("deals.quotes.pdf")}
                onClick={() => downloadQuotePdf(row).catch((err) => toast.error(errorMessage(err)))}
              >
                <FileDown />
              </Button>
              {canManage && row.status === "draft" ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("deals.quotes.markSent")}
                  onClick={() => void markSent(row.id)}
                >
                  <Send />
                </Button>
              ) : null}
            </>
          )}
        />
      )}
      <LoadMoreRow list={quotes} />
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title={t("deals.quotes.create")}
        fields={QUOTE_FIELDS}
        mode="create"
        onSubmit={async (body) => {
          // Oyna "Yaratish" bosilgan zahoti ochiladi — so'rovdan keyin ochilsa brauzer bloklaydi.
          const doc = openDocumentWindow();
          let quote: S["QuoteOut"];
          try {
            quote = await unwrap(
              api.POST("/api/v1/quotes/from-deal", {
                body: { ...(body as Omit<S["QuoteCreateIn"], "deal_id">), deal_id: deal.id },
              }),
            );
          } catch (err) {
            doc.close();
            throw err;
          }
          await qc.invalidateQueries({ queryKey: ["quotes"] });
          setCreating(false);
          toast.success(t("common.created"));
          // Taklif yaratildi; hujjat ochilmasa — ro'yxatdagi tugma bilan ochiladi.
          doc.show(quoteDocumentPath(quote.id)).catch((err) => toast.error(errorMessage(err)));
        }}
      />
    </Card>
  );
}

export function PaymentsCard({ deal }: { deal: Deal }) {
  const { t } = useI18n();
  const { can, hasModule } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const enabled = hasModule("finance") && can("finance.read");
  const payments = useResourceList("payments", { deal_id: deal.id }, { enabled, limit: 20 });
  const [creating, setCreating] = React.useState(false);
  if (!enabled) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("nav.payments")}</CardTitle>
        {can("finance.manage") ? (
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            <Plus />
            {t("deals.payments.add")}
          </Button>
        ) : null}
      </CardHeader>
      {payments.isPending ? (
        <Spinner />
      ) : payments.isError ? (
        <ErrorState error={payments.error} />
      ) : payments.items.length === 0 ? (
        <EmptyState className="py-6" />
      ) : (
        <DataTable
          rows={payments.items}
          columns={[
            { key: "received_at", kind: "datetime" },
            { key: "direction", kind: "enum", enumGroup: "paymentDirection" },
            { key: "method", kind: "enum", enumGroup: "paymentMethod" },
            { key: "amount", kind: "money", currencyKey: "currency" },
            { key: "amount_base", kind: "money", currencyKey: "base_currency" },
          ]}
        />
      )}
      <LoadMoreRow list={payments} />
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title={t("deals.payments.add")}
        wide
        fields={PAYMENT_FIELDS.filter((f) => f.name !== "deal_id")}
        source={{
          direction: "in",
          currency: deal.currency,
          contact_id: deal.contact_id,
          company_id: deal.company_id,
        }}
        mode="create"
        onSubmit={async (body) => {
          await unwrap(
            api.POST("/api/v1/payments", {
              body: { ...(body as S["PaymentIn"]), deal_id: deal.id },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["payments"] });
          await qc.invalidateQueries({ queryKey: ["deals"] });
          setCreating(false);
          toast.success(t("common.created"));
        }}
      />
    </Card>
  );
}

const RESERVE_FIELDS: readonly FormField[] = [
  { name: "batch_id", kind: "ref", ref: { resource: "stock-batches" }, required: true },
  { name: "quantity", kind: "decimal", required: true },
  { name: "days", kind: "int", default: "7" },
];

export function ReservationsCard({ deal }: { deal: Deal }) {
  const { t } = useI18n();
  const { can, hasModule } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const enabled = hasModule("warehouse") && can("stock.read");
  const list = useResourceList("reservations", { deal_id: deal.id }, { enabled, limit: 20 });
  const [creating, setCreating] = React.useState(false);
  const [releasing, setReleasing] = React.useState<string | null>(null);
  if (!enabled) return null;
  const canReserve = can("stock.reserve");

  async function release(id: string) {
    await unwrap(
      api.POST("/api/v1/reservations/{reservation_id}/release", {
        params: { path: { reservation_id: id } },
      }),
    );
    await qc.invalidateQueries({ queryKey: ["reservations"] });
    await qc.invalidateQueries({ queryKey: ["stock-batches"] });
    toast.success(t("page.reservations.released"));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("nav.reservations")}</CardTitle>
        {canReserve && deal.stage_kind === "open" ? (
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            <Lock />
            {t("deals.reserve")}
          </Button>
        ) : null}
      </CardHeader>
      {list.isPending ? (
        <Spinner />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} className="py-6" />
      ) : list.items.length === 0 ? (
        <EmptyState className="py-6" />
      ) : (
        <DataTable
          rows={list.items}
          columns={[
            { key: "batch_id", kind: "ref", ref: "stock-batches" },
            { key: "product_id", kind: "ref", ref: "products" },
            { key: "quantity", kind: "decimal" },
            { key: "status", kind: "enum", enumGroup: "reservationStatus" },
            { key: "expires_at", kind: "datetime" },
          ]}
          actions={(row) =>
            canReserve && row.status === "active" ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("page.reservations.release")}
                onClick={() => setReleasing(row.id)}
              >
                <Unlock />
              </Button>
            ) : null
          }
        />
      )}
      <LoadMoreRow list={list} />
      <ConfirmDialog
        open={Boolean(releasing)}
        onOpenChange={(v) => !v && setReleasing(null)}
        title={t("page.reservations.release")}
        description={t("page.reservations.releaseConfirm")}
        confirmLabel={t("page.reservations.release")}
        destructive
        onConfirm={async () => {
          if (releasing) await release(releasing);
        }}
      />
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title={t("deals.reserve")}
        fields={RESERVE_FIELDS}
        mode="create"
        onSubmit={async (body) => {
          await unwrap(
            api.POST("/api/v1/stock/reserve", {
              body: { ...(body as Omit<S["ReserveIn"], "deal_id">), deal_id: deal.id },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["reservations"] });
          await qc.invalidateQueries({ queryKey: ["stock-batches"] });
          setCreating(false);
          toast.success(t("deals.reserved"));
        }}
      />
    </Card>
  );
}

interface AuditRow {
  id: string;
  created_at: string;
  actor_membership_id: string | null;
  action: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
}

/** Bitim tarixi: audit (ruxsat bo'lsa) yoki mijoz vaqt chizig'idan shu bitimga oid yozuvlar. */
export function DealHistoryCard({ deal }: { deal: Deal }) {
  const { t, tx } = useI18n();
  const { can } = useAuth();
  const canAudit = can("audit.read", "all");
  const audit = useQuery({
    queryKey: ["audit", "deal", deal.id],
    queryFn: () =>
      request<{ items: AuditRow[] }>("GET", "/audit", {
        query: { object_type: "deal", object_id: deal.id, limit: 50 },
      }),
    enabled: canAudit,
  });
  const timeline = useQuery({
    queryKey: ["contacts", "timeline", deal.contact_id],
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/contacts/{contact_id}/timeline", {
          params: { path: { contact_id: deal.contact_id as string }, query: { limit: 100 } },
        }),
      ),
    enabled: !canAudit && Boolean(deal.contact_id),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("deals.history")}</CardTitle>
      </CardHeader>
      <CardContent>
        {canAudit ? (
          audit.isPending ? (
            <Spinner />
          ) : audit.isError ? (
            <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />
          ) : audit.data.items.length === 0 ? (
            <EmptyState />
          ) : (
            <ol className="flex flex-col gap-3 text-sm">
              {audit.data.items.map((row) => (
                <li key={row.id} className="border-l-2 pl-3">
                  <p className="font-medium">{tx(`audit.${row.action}`, undefined, row.action)}</p>
                  <p className="text-xs text-muted-foreground">
                    <DateText value={row.created_at} time /> ·{" "}
                    <MemberName id={row.actor_membership_id} />
                  </p>
                  <AuditChanges oldValues={row.old_values} newValues={row.new_values} />
                </li>
              ))}
            </ol>
          )
        ) : !deal.contact_id ? (
          <EmptyState />
        ) : timeline.isPending ? (
          <Spinner />
        ) : timeline.isError ? (
          <ErrorState error={timeline.error} onRetry={() => void timeline.refetch()} />
        ) : (
          <Timeline
            entries={(timeline.data ?? []).filter(
              (e) =>
                e.object_id === deal.id ||
                (e.data && (e.data as Record<string, unknown>).deal_id === deal.id),
            )}
          />
        )}
      </CardContent>
    </Card>
  );
}
