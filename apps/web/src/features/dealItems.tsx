"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { api, listResource, unwrap } from "@/api/client";
import { useResourceAll } from "@/api/hooks";
import type { Deal, DealItem, Product } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Money, Num } from "@/components/data/display";
import { ConfirmDialog, useUnsavedGuard } from "@/components/data/Form";
import { EntityPicker, RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Card, CardHeader, CardTitle, Field } from "@/components/ui/misc";
import { EmptyState, ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import {
  isDecimal,
  multiplyStrings,
  normalizeDecimalInput,
  parseDec,
  sub,
  toFixed,
} from "@/lib/decimal";
import { getUiLang } from "@/lib/uiContext";
import { localized } from "@/lib/utils";

/** Kiritilgan son → API formati (tilga mos ajratgichlar); tushunarsiz bo'lsa — o'zi (xato chiqadi). */
const norm = (v: string) => normalizeDecimalInput(v, getUiLang()) ?? v.trim();

/** Qator jami (oldindan ko'rish): miqdor × narx − chegirma. Float ishlatilmaydi. */
export function lineTotal(quantity: string, price: string, discount: string): string | null {
  const gross = multiplyStrings(norm(quantity), norm(price));
  if (gross === null) return null;
  const d = parseDec(norm(discount) || "0");
  const g = parseDec(gross);
  if (!d || !g) return gross;
  return toFixed(sub(g, d), 2);
}

interface ItemDraft {
  product_id: string | null;
  description: string;
  quantity: string;
  unit_code: string;
  unit_price: string;
  discount_amount: string;
  cost_price: string;
}

function draftFrom(item?: DealItem | null): ItemDraft {
  return {
    product_id: item?.product_id ?? null,
    description: item?.description ?? "",
    quantity: item?.quantity ?? "1",
    unit_code: item?.unit_code ?? "",
    unit_price: item?.unit_price ?? "",
    discount_amount: item?.discount_amount ?? "0",
    cost_price: item?.cost_price ?? "",
  };
}

function ProductPrices({
  productId,
  currency,
  onPick,
}: {
  productId: string;
  currency: string | null | undefined;
  onPick: (amount: string) => void;
}) {
  const { t, lang } = useI18n();
  const lists = useResourceAll("price-lists");
  const prices = useQuery({
    queryKey: ["prices", "product", productId],
    queryFn: () => listResource("prices", { product_id: productId, limit: 50 }),
  });
  if (prices.isPending)
    return <p className="text-xs text-muted-foreground">{t("common.loading")}</p>;
  const items = prices.data?.items ?? [];
  if (items.length === 0)
    return <p className="text-xs text-muted-foreground">{t("deals.items.noPrices")}</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((p) => {
        const list = lists.data?.find((l) => l.id === p.price_list_id);
        const mismatch = currency && p.currency && p.currency !== currency;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => p.amount && onPick(p.amount)}
            className="rounded-md border px-2 py-1 text-left text-xs hover:bg-muted"
            title={mismatch ? t("deals.items.currencyMismatch") : undefined}
          >
            <span className="block text-muted-foreground">
              {localized(list?.name, lang, list?.code ?? "")}
            </span>
            <span className={mismatch ? "text-warning" : "font-medium"}>
              <Money value={p.amount} currency={p.currency} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ItemDialog({
  deal,
  item,
  onClose,
}: {
  deal: Deal;
  item: DealItem | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { canViewMargin } = useAuth();
  const qc = useQueryClient();
  const [draft, setDraft] = React.useState<ItemDraft>(() => draftFrom(item));
  // Saqlanmagan o'zgarish bilan yopishda so'raladi (Esc, ×, tashqariga bosish, "Bekor qilish")
  const snapshot = JSON.stringify(draft);
  const [initialSnapshot] = React.useState(snapshot);
  const { requestClose, bar } = useUnsavedGuard(snapshot !== initialSnapshot, onClose);

  const [error, setError] = React.useState<unknown>(null);
  const [invalid, setInvalid] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const set = (patch: Partial<ItemDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const total = lineTotal(draft.quantity, draft.unit_price || "0", draft.discount_amount || "0");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const q = norm(draft.quantity);
    const price = norm(draft.unit_price);
    const disc = norm(draft.discount_amount) || "0";
    const cost = norm(draft.cost_price);
    if (!draft.product_id && !draft.description.trim())
      return setInvalid(t("deals.items.productOrDescription"));
    if (
      !isDecimal(q) ||
      (price && !isDecimal(price)) ||
      !isDecimal(disc) ||
      (cost && !isDecimal(cost))
    ) {
      return setInvalid(t("form.invalidNumber"));
    }
    setInvalid(null);
    const body = {
      product_id: draft.product_id,
      description: draft.description.trim() || null,
      quantity: q,
      unit_code: draft.unit_code || null,
      unit_price: price || null,
      discount_amount: disc,
      ...(canViewMargin && cost ? { cost_price: cost } : {}),
    };
    setBusy(true);
    try {
      if (item) {
        await unwrap(
          api.PATCH("/api/v1/deals/{deal_id}/items/{item_id}", {
            params: { path: { deal_id: deal.id, item_id: item.id } },
            body,
          }),
        );
      } else {
        await unwrap(
          api.POST("/api/v1/deals/{deal_id}/items", {
            params: { path: { deal_id: deal.id } },
            body,
          }),
        );
      }
      await qc.invalidateQueries({ queryKey: ["deal-items", deal.id] });
      await qc.invalidateQueries({ queryKey: ["deals"] });
      await qc.invalidateQueries({ queryKey: ["audit", "deal", deal.id] });
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && requestClose()}>
      <DialogContent
        title={item ? t("deals.items.edit") : t("deals.items.add")}
        closeLabel={t("common.close")}
        wide
      >
        {bar}
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label={t("field.product_id")} htmlFor="item-product" className="sm:col-span-2">
            <EntityPicker
              id="item-product"
              resource="products"
              value={draft.product_id}
              onChange={(v, row) => {
                const product = row as Product | undefined;
                set({ product_id: v, unit_code: product?.unit_code ?? draft.unit_code });
              }}
            />
          </Field>
          {/* Joy oldindan band: mahsulot tanlanganda pastdagi maydonlar siljimaydi */}
          <div className="min-h-[4.5rem] sm:col-span-2">
            <p className="mb-1 text-xs text-muted-foreground">
              {draft.product_id ? t("deals.items.pickPrice") : t("deals.items.pickProductFirst")}
            </p>
            {draft.product_id ? (
              <ProductPrices
                productId={draft.product_id}
                currency={deal.currency}
                onPick={(a) => set({ unit_price: a })}
              />
            ) : null}
          </div>
          <Field label={t("field.description")} htmlFor="item-desc" className="sm:col-span-2">
            <Textarea
              id="item-desc"
              className="min-h-12"
              value={draft.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>
          <Field label={t("field.quantity")} htmlFor="item-qty" required>
            <Input
              id="item-qty"
              inputMode="decimal"
              value={draft.quantity}
              onChange={(e) => set({ quantity: e.target.value })}
            />
          </Field>
          <Field label={t("field.unit_code")} htmlFor="item-unit">
            <EntityPicker
              id="item-unit"
              resource="units"
              valueKey="code"
              value={draft.unit_code || null}
              onChange={(v) => set({ unit_code: v ?? "" })}
            />
          </Field>
          <Field
            label={`${t("field.unit_price")} (${deal.currency ?? ""})`}
            htmlFor="item-price"
            hint={t("deals.items.priceHint")}
          >
            <Input
              id="item-price"
              inputMode="decimal"
              value={draft.unit_price}
              onChange={(e) => set({ unit_price: e.target.value })}
            />
          </Field>
          <Field label={t("field.discount_amount")} htmlFor="item-disc">
            <Input
              id="item-disc"
              inputMode="decimal"
              value={draft.discount_amount}
              onChange={(e) => set({ discount_amount: e.target.value })}
            />
          </Field>
          {canViewMargin ? (
            <Field
              label={t("field.cost_price")}
              htmlFor="item-cost"
              hint={t("deals.items.costHint")}
            >
              <Input
                id="item-cost"
                inputMode="decimal"
                value={draft.cost_price}
                onChange={(e) => set({ cost_price: e.target.value })}
              />
            </Field>
          ) : null}
          <div className="self-end text-sm sm:col-span-2">
            {t("deals.items.lineTotal")}:{" "}
            <strong>
              <Money value={total} currency={deal.currency} />
            </strong>
          </div>
          {invalid ? (
            <p className="text-sm text-destructive sm:col-span-2" role="alert">
              {invalid}
            </p>
          ) : null}
          <div className="sm:col-span-2">
            <InlineError error={error} />
            <DialogFooter>
              <Button variant="outline" onClick={requestClose}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" loading={busy}>
                {t("common.save")}
              </Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DealItemsCard({ deal }: { deal: Deal }) {
  const { t } = useI18n();
  const { can, canViewMargin } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const canManage = can("deals.manage") && deal.stage_kind === "open";
  const [editing, setEditing] = React.useState<DealItem | null | "new">(null);
  const [deleting, setDeleting] = React.useState<DealItem | null>(null);
  const items = useQuery({
    queryKey: ["deal-items", deal.id],
    queryFn: () =>
      unwrap(api.GET("/api/v1/deals/{deal_id}/items", { params: { path: { deal_id: deal.id } } })),
  });

  async function remove(item: DealItem) {
    await unwrap(
      api.DELETE("/api/v1/deals/{deal_id}/items/{item_id}", {
        params: { path: { deal_id: deal.id, item_id: item.id } },
      }),
    );
    await qc.invalidateQueries({ queryKey: ["deal-items", deal.id] });
    await qc.invalidateQueries({ queryKey: ["deals"] });
    await qc.invalidateQueries({ queryKey: ["audit", "deal", deal.id] });
    toast.success(t("common.deleted"));
  }

  const showCost = canViewMargin && (items.data ?? []).some((i) => i.cost_price !== undefined);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("deals.items.title")}</CardTitle>
        {canManage ? (
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus />
            {t("deals.items.add")}
          </Button>
        ) : null}
      </CardHeader>
      {items.isPending ? (
        <Spinner />
      ) : items.isError ? (
        <ErrorState error={items.error} onRetry={() => void items.refetch()} />
      ) : items.data.length === 0 ? (
        <EmptyState size="sm" title={t("deals.items.empty")} />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>{t("field.product_id")}</TH>
              <TH className="text-right">{t("field.quantity")}</TH>
              <TH className="text-right">{t("field.unit_price")}</TH>
              <TH className="text-right">{t("field.discount_amount")}</TH>
              <TH className="text-right">{t("field.total")}</TH>
              {showCost ? <TH className="text-right">{t("field.cost_price")}</TH> : null}
              {canManage ? <TH className="w-px" /> : null}
            </tr>
          </THead>
          <TBody>
            {items.data.map((item) => (
              <TR key={item.id}>
                <TD>
                  {item.product_id ? <RefName resource="products" id={item.product_id} /> : null}
                  {item.description ? (
                    <p className="text-xs text-muted-foreground">{item.description}</p>
                  ) : null}
                </TD>
                <TD className="whitespace-nowrap text-right">
                  <Num value={item.quantity} /> {item.unit_code}
                </TD>
                <TD className="text-right">
                  <Money value={item.unit_price} />
                </TD>
                <TD className="text-right">
                  <Money value={item.discount_amount} />
                </TD>
                <TD className="text-right font-medium">
                  <Money value={item.total} currency={deal.currency} />
                </TD>
                {showCost ? (
                  <TD className="text-right">
                    <Money value={item.cost_price} />
                  </TD>
                ) : null}
                {canManage ? (
                  <TD className="whitespace-nowrap text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("common.edit")}
                      onClick={() => setEditing(item)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("common.delete")}
                      onClick={() => setDeleting(item)}
                    >
                      <Trash2 className="text-destructive" />
                    </Button>
                  </TD>
                ) : null}
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={t("common.deleteConfirmTitle")}
        description={deleting?.description || t("common.deleteConfirmText")}
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={async () => {
          if (deleting) await remove(deleting);
        }}
      />
      {editing ? (
        <ItemDialog
          deal={deal}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Card>
  );
}
