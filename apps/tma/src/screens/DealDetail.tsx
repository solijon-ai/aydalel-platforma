import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useParams } from "wouter";
import { api, ApiError } from "../api/client";
import {
  invalidateLists,
  keys,
  useContact,
  useItem,
  useList,
  useStages,
  useTenantSettings,
} from "../api/queries";
import type {
  Conversation,
  Deal,
  DealItem,
  DealScript,
  Product,
  Quote,
  Reservation,
  Stage,
} from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { useUnitLabel } from "../components/catalog";
import { Icon } from "../components/icons";
import { go, Screen } from "../components/nav";
import { useToast } from "../components/toast";
import {
  Badge,
  Button,
  Chip,
  Empty,
  ErrorBox,
  errorText,
  Money,
  Row,
  Section,
  Spinner,
} from "../components/ui";
import { useI18n } from "../i18n";
import { addDecimal, formatMoney, formatNumber, isPositive } from "../lib/money";
import { isPast, useNow } from "../lib/clock";
import { formatDateTime } from "../lib/time";
import { confirmAction, haptic } from "../telegram/webapp";
import {
  AddItemSheet,
  CreditRequestSheet,
  DiscountSheet,
  LostReasonSheet,
  NextStepSheet,
  ReserveSheet,
} from "./deal/sheets";

type SheetState =
  | { kind: "lost"; stage: Stage }
  | { kind: "credit"; stage: Stage; message: string }
  | { kind: "next" }
  | { kind: "item" }
  | { kind: "discount"; item: DealItem; title: string }
  | { kind: "reserve"; item: DealItem; unitCode: string | null | undefined }
  | null;

const CREDIT_CODES = new Set(["credit.overdue", "credit.limit_exceeded", "credit.blocked"]);

function ItemRow({
  item,
  currency,
  canReserve,
  reserved,
  onReserve,
  onDiscount,
  onDelete,
}: {
  item: DealItem;
  currency: string | null | undefined;
  canReserve: boolean;
  reserved: string | null;
  onReserve: (unitCode: string | null | undefined) => void;
  onDiscount?: (title: string) => void;
  onDelete?: () => void;
}) {
  const { pick, lang, t } = useI18n();
  const product = useItem<Product>("products", item.product_id);
  const unit = useUnitLabel();
  const title = pick(product.data?.name) || item.description || "—";
  const hasDiscount = isPositive(item.discount_amount);
  const showReserve = !reserved && canReserve && Boolean(item.product_id);
  const hasActions = showReserve || Boolean(onDiscount) || Boolean(onDelete);
  return (
    <div className="row item-row">
      <div className="item-line">
        <span className="row-main">
          <span className="row-title">{title}</span>
          <span className="row-sub">
            {formatNumber(item.quantity, lang)} {unit(item.unit_code)} ×{" "}
            <Money value={item.unit_price} currency={currency} />
          </span>
          {hasDiscount && (
            <span className="row-sub warn-text">
              {t("deals.discount_sub", {
                amount: formatMoney(item.discount_amount, currency, lang),
              })}
            </span>
          )}
          {reserved && (
            <span className="row-sub">
              {t("deals.reserved_qty", {
                qty: `${formatNumber(reserved, lang)} ${unit(item.unit_code)}`,
              })}
            </span>
          )}
        </span>
        <span className="row-right">
          <Money value={item.total} currency={currency} />
        </span>
      </div>
      {hasActions && (
        // Har amal alohida, 44 px bosish maydoni bilan (bitta qatorga siqilmaydi).
        <div className="item-actions">
          {showReserve && (
            <button
              type="button"
              className="link-btn"
              onClick={() => onReserve(product.data?.unit_code ?? item.unit_code)}
            >
              {t("deals.reserve")}
            </button>
          )}
          {onDiscount && (
            <button type="button" className="link-btn" onClick={() => onDiscount(title)}>
              {t("deals.discount")}
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="icon-btn danger"
              aria-label={t("deals.delete_item")}
              onClick={onDelete}
            >
              ×
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ScriptChecklist({ dealId, canEdit }: { dealId: string; canEdit: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const key = keys.sub("deals", dealId, "script");
  const script = useQuery({
    queryKey: key,
    queryFn: () => api.get<DealScript>(`/deals/${dealId}/script`),
    retry: false,
  });
  const toggle = useMutation({
    mutationFn: (v: { step_code: string; done: boolean }) => api.post(`/deals/${dealId}/script`, v),
    onMutate: (v) => {
      haptic.select();
      qc.setQueryData<DealScript>(key, (old) =>
        old
          ? {
              ...old,
              steps: old.steps.map((s) => (s.code === v.step_code ? { ...s, done: v.done } : s)),
            }
          : old,
      );
    },
    onError: (e) => {
      toast.show(errorText(e, t("error.generic")), "error");
      void qc.invalidateQueries({ queryKey: key });
    },
  });
  if (script.error instanceof ApiError && script.error.isNotFound) return null;
  if (script.isLoading) return <Spinner />;
  if (!script.data?.steps.length) return null;
  const done = script.data.steps.filter((s) => s.done).length;
  return (
    <Section
      title={t("deals.script")}
      action={
        <span className="muted small">
          {done}/{script.data.steps.length}
        </span>
      }
    >
      {script.data.steps.map((s) => (
        <button
          key={s.code}
          type="button"
          className="row row-button"
          disabled={!canEdit}
          onClick={() => toggle.mutate({ step_code: s.code, done: !s.done })}
        >
          <span className={`checkbox${s.done ? " checkbox-on" : ""}`}>
            {s.done && <Icon name="check" size={14} />}
          </span>
          <span className="row-main">
            <span className={`row-title${s.done ? " done-text" : ""}`}>{s.title}</span>
            {s.hint && <span className="row-sub">{s.hint}</span>}
          </span>
        </button>
      ))}
    </Section>
  );
}

/** Sozlamadagi son (10, "10", "7.5") → o'nlik satr; yaroqsiz bo'lsa null. */
function decimalSetting(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return String(value);
  if (typeof value === "string" && /^\d+(\.\d+)?$/.test(value.trim())) return value.trim();
  return null;
}

export default function DealDetail() {
  const { id = "" } = useParams<{ id: string }>();
  const { t, pick, lang } = useI18n();
  const { can, hasModule } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [sheet, setSheet] = useState<SheetState>(null);
  const now = useNow();

  const deal = useItem<Deal>("deals", id);
  const d = deal.data;
  const contact = useContact(d?.contact_id);
  const stages = useStages(d?.pipeline_id);
  const itemsKey = keys.sub("deals", id, "items");
  const items = useQuery({
    queryKey: itemsKey,
    queryFn: () => api.get<DealItem[]>(`/deals/${id}/items`),
    enabled: Boolean(id),
  });
  const inboxOn = hasModule("inbox") && can("inbox.read");
  const convs = useList<Conversation>(
    "conversations",
    { contact_id: d?.contact_id ?? undefined, limit: 1 },
    { enabled: inboxOn && Boolean(d?.contact_id) },
  );

  const canManage = can("deals.manage");
  const isOpen = d?.stage_kind === "open";
  const warehouse = hasModule("warehouse") && can("stock.read");
  const canReserve = hasModule("warehouse") && can("stock.reserve") && isOpen;

  const sortedStages = useMemo(
    () => (stages.data?.items ?? []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
    [stages.data],
  );

  const refreshDeal = (next?: Deal) => {
    if (next) qc.setQueryData(keys.item("deals", id), next);
    else void qc.invalidateQueries({ queryKey: keys.item("deals", id) });
    void invalidateLists(qc, "deals", "tasks");
    void qc.invalidateQueries({ queryKey: ["kanban"] });
  };

  const onError = (e: unknown) => toast.show(errorText(e, t("error.generic")), "error");

  const move = useMutation({
    mutationFn: (v: { stage: Stage; lost_reason_id?: string; lost_note?: string }) =>
      api.post<Deal>(`/deals/${id}/stage`, {
        stage_id: v.stage.id,
        lost_reason_id: v.lost_reason_id ?? null,
        lost_note: v.lost_note || null,
      }),
    onSuccess: (next) => {
      setSheet(null);
      refreshDeal(next);
      toast.show(t("deals.stage_changed"));
    },
    onError: (e, v) => {
      if (e instanceof ApiError) {
        if (e.code === "deals.lost_reason_required")
          return setSheet({ kind: "lost", stage: v.stage });
        if (CREDIT_CODES.has(e.code)) {
          haptic.warning();
          return setSheet({ kind: "credit", stage: v.stage, message: e.message });
        }
      }
      onError(e);
    },
  });

  const credit = useMutation({
    mutationFn: (reason: string) =>
      api.post(`/deals/${id}/credit-request`, { reason: reason || null }),
    onSuccess: () => {
      setSheet(null);
      refreshDeal();
      toast.show(t("deals.credit_requested"));
    },
    onError,
  });

  const nextStep = useMutation({
    mutationFn: (v: { title: string; due_at: string; kind: string }) =>
      api.post<Deal>(`/deals/${id}/next-step`, v),
    onSuccess: (next) => {
      setSheet(null);
      refreshDeal(next);
      toast.show(t("deals.next_step_saved"));
    },
    onError,
  });

  const rethink = useMutation({
    mutationFn: () => api.post<Deal>(`/deals/${id}/rethink`, {}),
    onSuccess: (next) => {
      refreshDeal(next);
      toast.show(t("deals.rethink_saved", { date: formatDateTime(next.next_step_at, lang) }));
    },
    onError,
  });

  const addItem = useMutation({
    mutationFn: (v: { product: Product; quantity: string }) =>
      api.post<DealItem>(`/deals/${id}/items`, { product_id: v.product.id, quantity: v.quantity }),
    onSuccess: () => {
      setSheet(null);
      void qc.invalidateQueries({ queryKey: itemsKey });
      refreshDeal();
      toast.show(t("deals.item_added"));
    },
    onError: (e) =>
      toast.show(
        e instanceof ApiError && e.code === "deals.no_price"
          ? t("deals.no_price")
          : errorText(e, t("error.generic")),
        "error",
      ),
  });

  // Chegirma: alohida so'rov endpointi yo'q — pozitsiya chegirmasi saqlanadi, chegaradan oshsa
  // backend o'zi rahbarga tasdiq so'rovi ochadi (bitim `approval_status = pending`).
  const settings = useTenantSettings(can("tenant.read") && canManage);
  const maxDiscountPct = decimalSetting(settings.data?.max_discount_pct);
  const discount = useMutation({
    mutationFn: async (v: { itemId: string; amount: string }) => {
      await api.patch<DealItem>(`/deals/${id}/items/${v.itemId}`, { discount_amount: v.amount });
      // Tasdiq kerak bo'lgan-bo'lmaganini bitimning yangi holatidan bilamiz.
      return api.get<Deal>(`/deals/${id}`).catch(() => null);
    },
    onSuccess: (next) => {
      setSheet(null);
      void qc.invalidateQueries({ queryKey: itemsKey });
      void invalidateLists(qc, "approvals");
      refreshDeal(next ?? undefined);
      const pending = next?.approval_status === "pending";
      toast.show(
        t(pending ? "deals.discount_sent" : "deals.discount_saved"),
        pending ? "info" : "ok",
      );
    },
    onError,
  });

  const deleteItem = useMutation({
    mutationFn: (itemId: string) => api.del(`/deals/${id}/items/${itemId}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: itemsKey });
      refreshDeal();
    },
    onError,
  });

  const reservations = useList<Reservation>(
    "reservations",
    { deal_id: id, status: "active", limit: 100 },
    { enabled: canReserve },
  );
  const reservedByProduct = new Map<string, string>();
  for (const r of reservations.data?.items ?? []) {
    if (!r.product_id) continue;
    const prev = reservedByProduct.get(r.product_id);
    reservedByProduct.set(r.product_id, addDecimal(prev ?? "0", r.quantity ?? "0"));
  }

  const reserve = useMutation({
    mutationFn: (v: { batch_id: string; quantity: string; days: number }) =>
      api.post<Reservation>("/stock/reserve", { deal_id: id, ...v }),
    onSuccess: () => {
      setSheet(null);
      void invalidateLists(qc, "stock-batches");
      void invalidateLists(qc, "reservations");
      toast.show(t("deals.reserved"));
    },
    onError,
  });

  // Mavjud narx takliflari (qayta ochish uchun). Yangisi faqat aniq tasdiq bilan yaratiladi.
  const quotes = useList<Quote>("quotes", { deal_id: id, limit: 50 }, { enabled: Boolean(id) });
  const quoteList = useMemo(
    () =>
      (quotes.data?.items ?? []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [quotes.data],
  );
  const quote = useMutation({
    mutationFn: () => api.post<Quote>("/quotes/from-deal", { deal_id: id, lang }),
    onSuccess: (q) => {
      void invalidateLists(qc, "quotes");
      toast.show(t("deals.quote_created"));
      go(`/quotes/${q.id}`);
    },
    onError,
  });
  const newQuote = async () => {
    if (quote.isPending) return;
    const message = quoteList.length
      ? t("deals.quote_new_confirm_more", { count: quoteList.length })
      : t("deals.quote_new_confirm");
    if (await confirmAction(message)) quote.mutate();
  };

  const pickStage = async (stage: Stage) => {
    if (!d || stage.id === d.stage_id || !canManage || move.isPending) return;
    if (stage.kind === "lost") return setSheet({ kind: "lost", stage });
    if (stage.kind === "won" && !(await confirmAction(t("deals.confirm_won")))) return;
    move.mutate({ stage });
  };

  const openConversation = () => {
    const conv = convs.data?.items[0];
    if (conv) go(`/inbox/${conv.id}`);
    else toast.show(t("deals.no_conversation"), "info");
  };

  if (deal.isLoading)
    return (
      <Screen title={t("tab.deals")} back="/deals">
        <Spinner />
      </Screen>
    );
  if (deal.error || !d) {
    return (
      <Screen title={t("tab.deals")} back="/deals">
        <ErrorBox error={deal.error} onRetry={() => void deal.refetch()} />
      </Screen>
    );
  }

  const phone = contact.data?.phone;
  const hasItems = (items.data?.length ?? 0) > 0;

  return (
    <Screen title={d.title} back="/deals">
      <div className="hero">
        <div className="hero-amount">
          <Money value={d.amount} currency={d.currency} />
        </div>
        {d.contact_id && (
          <button
            type="button"
            className="link-btn"
            onClick={() => go(`/contacts/${d.contact_id}`)}
          >
            {contact.data?.full_name ?? "…"}
          </button>
        )}
        <div className="hero-badges">
          {d.stage_kind === "won" && <Badge tone="ok">{t("deals.won")}</Badge>}
          {d.stage_kind === "lost" && <Badge tone="danger">{t("deals.lost")}</Badge>}
          {d.approval_status === "pending" && (
            <Badge tone="warn">{t("deals.approval_pending")}</Badge>
          )}
          {d.approval_status === "rejected" && (
            <Badge tone="danger">{t("deals.approval_rejected")}</Badge>
          )}
        </div>
      </div>

      <div className="action-bar">
        {phone && (
          <a className="action" href={`tel:${phone}`} onClick={() => haptic.tap()}>
            <Icon name="phone" />
            <span>{t("action.call")}</span>
          </a>
        )}
        {inboxOn && d.contact_id && (
          <button type="button" className="action" onClick={openConversation}>
            <Icon name="chat" />
            <span>{t("action.message")}</span>
          </button>
        )}
        {canManage && isOpen && (
          <button type="button" className="action" onClick={() => setSheet({ kind: "next" })}>
            <Icon name="clock" />
            <span>{t("deals.next_step")}</span>
          </button>
        )}
        {canManage && isOpen && (
          <button
            type="button"
            className="action"
            disabled={rethink.isPending}
            onClick={() => rethink.mutate()}
          >
            <Icon name="refresh" />
            <span>{t("deals.rethink")}</span>
          </button>
        )}
        {hasModule("field_sales") && can("visits.manage") && (
          <button
            type="button"
            className="action"
            onClick={() =>
              go("/more/visits/new", { deal_id: d.id, contact_id: d.contact_id ?? null })
            }
          >
            <Icon name="pin" />
            <span>{t("action.visit")}</span>
          </button>
        )}
      </div>

      {sortedStages.length > 0 && (
        <div className="chips scroll-x stage-chips">
          {sortedStages.map((s) => (
            <Chip
              key={s.id}
              active={s.id === d.stage_id}
              tone={s.kind === "won" ? "won" : s.kind === "lost" ? "lost" : "open"}
              // Bosqich almashayotganda ikkinchi bosish ikkinchi so'rov yubormasin.
              disabled={move.isPending || (!canManage && s.id !== d.stage_id)}
              onClick={() => void pickStage(s)}
            >
              {pick(s.name)}
            </Chip>
          ))}
        </div>
      )}

      {(d.next_step || d.next_step_at) && (
        <Section>
          <Row
            left={<Icon name="clock" />}
            title={d.next_step || t("deals.next_step")}
            subtitle={formatDateTime(d.next_step_at, lang)}
            right={
              isPast(d.next_step_at, now) ? (
                <Badge tone="danger">{t("today.overdue_short")}</Badge>
              ) : undefined
            }
          />
        </Section>
      )}
      {isOpen && !d.next_step_at && canManage && (
        <div className="hint warn-text">{t("deals.next_step_required")}</div>
      )}

      <Section
        title={t("deals.items")}
        action={
          canManage && isOpen ? (
            <button type="button" className="link-btn" onClick={() => setSheet({ kind: "item" })}>
              + {t("common.add")}
            </button>
          ) : undefined
        }
      >
        {items.isLoading && <Spinner />}
        {items.error && <ErrorBox error={items.error} onRetry={() => void items.refetch()} />}
        {items.data?.length === 0 && <Empty icon="🧱" text={t("deals.no_items")} />}
        {(items.data ?? []).map((it) => (
          <ItemRow
            key={it.id}
            item={it}
            currency={d.currency}
            canReserve={canReserve}
            reserved={it.product_id ? (reservedByProduct.get(it.product_id) ?? null) : null}
            onReserve={(unitCode) => setSheet({ kind: "reserve", item: it, unitCode })}
            onDiscount={
              canManage && isOpen
                ? (title) => setSheet({ kind: "discount", item: it, title })
                : undefined
            }
            onDelete={
              canManage && isOpen
                ? () =>
                    void confirmAction(t("deals.delete_item_confirm")).then(
                      (ok) => ok && deleteItem.mutate(it.id),
                    )
                : undefined
            }
          />
        ))}
        {(items.data?.length ?? 0) > 0 && (
          <div className="row total-row">
            <span className="row-main">{t("deals.total")}</span>
            <span className="row-right">
              <Money value={d.amount} currency={d.currency} />
            </span>
          </div>
        )}
      </Section>

      {hasModule("sales_method") && can("sales_method.read") && (
        <>
          <ScriptChecklist dealId={d.id} canEdit={canManage} />
          <Section>
            <Row
              left={<Icon name="help" />}
              title={t("more.objections")}
              onClick={() => go("/more/objections")}
              chevron
            />
          </Section>
        </>
      )}

      <Section title={t("deals.quotes")}>
        {quotes.isLoading && <Spinner />}
        {quotes.error && <ErrorBox error={quotes.error} onRetry={() => void quotes.refetch()} />}
        {quotes.data && quoteList.length === 0 && (
          <Empty
            icon="📄"
            text={hasItems ? t("deals.quotes_empty") : t("deals.quote_needs_items")}
          />
        )}
        {quoteList.map((q) => (
          <Row
            key={q.id}
            left={<Icon name="doc" size={18} />}
            title={q.number ? t("deals.quote_number", { number: q.number }) : t("quote.title")}
            subtitle={[
              formatDateTime(q.created_at, lang),
              t(`quote.status.${q.status ?? "draft"}`),
            ].join(" · ")}
            right={<Money value={q.total} currency={q.currency} />}
            onClick={() => go(`/quotes/${q.id}`)}
            chevron
          />
        ))}
      </Section>
      {canManage && hasItems && (
        <div className="stack">
          <Button variant="secondary" busy={quote.isPending} onClick={() => void newQuote()}>
            <Icon name="doc" size={18} /> {t("deals.quote_new")}
          </Button>
        </div>
      )}

      {sheet?.kind === "lost" && (
        <LostReasonSheet
          open
          onClose={() => setSheet(null)}
          busy={move.isPending}
          onSubmit={(reasonId, note) =>
            move.mutate({ stage: sheet.stage, lost_reason_id: reasonId, lost_note: note })
          }
        />
      )}
      {sheet?.kind === "credit" && (
        <CreditRequestSheet
          open
          message={sheet.message}
          onClose={() => setSheet(null)}
          busy={credit.isPending}
          onSubmit={(reason) => credit.mutate(reason)}
        />
      )}
      {sheet?.kind === "discount" && (
        <DiscountSheet
          open
          onClose={() => setSheet(null)}
          item={sheet.item}
          title={sheet.title}
          currency={d.currency}
          dealGross={d.gross_amount}
          dealDiscount={d.discount_amount}
          maxPct={maxDiscountPct}
          busy={discount.isPending}
          onSubmit={(amount) => discount.mutate({ itemId: sheet.item.id, amount })}
        />
      )}
      {sheet?.kind === "next" && (
        <NextStepSheet
          open
          onClose={() => setSheet(null)}
          busy={nextStep.isPending}
          onSubmit={(v) => nextStep.mutate(v)}
        />
      )}
      {sheet?.kind === "item" && (
        <AddItemSheet
          open
          withStock={warehouse}
          onClose={() => setSheet(null)}
          busy={addItem.isPending}
          onSubmit={(product, quantity) => addItem.mutate({ product, quantity })}
        />
      )}
      {sheet?.kind === "reserve" && (
        <ReserveSheet
          open
          onClose={() => setSheet(null)}
          productId={sheet.item.product_id ?? null}
          defaultQty={sheet.item.quantity}
          unitCode={sheet.unitCode}
          busy={reserve.isPending}
          onSubmit={(v) => reserve.mutate(v)}
        />
      )}
    </Screen>
  );
}
