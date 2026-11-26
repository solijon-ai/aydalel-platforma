import { useMemo, useState } from "react";
import { useList, usePriceLists, useProductFields, useUnits } from "../api/queries";
import type { CustomField, Price, Product, StockBatch } from "../api/types";
import { useI18n } from "../i18n";
import { addDecimal, formatNumber, isPositive, negate } from "../lib/money";
import { Badge, Empty, Money, Row, SearchInput, Spinner, useDebounced } from "./ui";

/** Birlik kodi → tarjima qilingan nom ("m2" → "m²"). */
export function useUnitLabel(): (code: string | null | undefined) => string {
  const units = useUnits();
  const { pick } = useI18n();
  return useMemo(() => {
    const map = new Map<string, string>();
    for (const u of units.data?.items ?? []) if (u.code) map.set(u.code, pick(u.name));
    return (code) => (code ? map.get(code) || (code === "m2" ? "m²" : code) : "");
  }, [units.data, pick]);
}

function optionLabel(field: CustomField, value: unknown, pick: (v: never) => string): string {
  // Variantlar shablonda `{code, label}` ko'rinishida (eski yozuvlarda `value` bo'lishi mumkin).
  const options = (field.options ?? []) as {
    code?: unknown;
    value?: unknown;
    label?: Record<string, string>;
  }[];
  const opt = options.find((o) => (o.code ?? o.value) === value);
  if (opt?.label) return pick(opt.label as never) || String(value);
  if (typeof value === "boolean") return value ? "✓" : "—";
  return String(value);
}

/** Mahsulot atributlari qisqa satrda: "Qalinlik: 3 · Nav: A" (yorliqlar custom-fields'dan). */
export function useAttributesText(): (product: Product | undefined) => string {
  const fields = useProductFields();
  const { pick } = useI18n();
  return useMemo(() => {
    const list = (fields.data?.items ?? [])
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    return (product) => {
      const attrs = product?.attributes ?? {};
      const parts: string[] = [];
      for (const f of list) {
        if (!f.key || attrs[f.key] === undefined || attrs[f.key] === null || attrs[f.key] === "")
          continue;
        parts.push(`${pick(f.label)}: ${optionLabel(f, attrs[f.key], pick as never)}`);
      }
      if (!list.length) {
        for (const [k, v] of Object.entries(attrs))
          if (v !== null && v !== "") parts.push(`${k}: ${String(v)}`);
      }
      return parts.slice(0, 4).join(" · ");
    };
  }, [fields.data, pick]);
}

/** Bitta mahsulot bo'yicha bo'sh qoldiq (miqdor − bron), aniq o'nlik hisob. */
export function availableOf(batches: StockBatch[]): string {
  return batches.reduce((total, b) => addDecimal(total, batchFree(b)), "0");
}

export function batchFree(b: StockBatch): string {
  return addDecimal(b.quantity ?? "0", negate(b.reserved ?? "0"));
}

/** Standart narx ro'yxati bo'yicha narxlar va qoldiq — bitta so'rov bilan (ro'yxatlar uchun). */
export function useCatalogIndex(enabled: boolean, withStock: boolean) {
  const lists = usePriceLists();
  const defaultList = (lists.data?.items ?? []).find((l) => l.is_default) ?? lists.data?.items[0];
  const prices = useList<Price>(
    "prices",
    { price_list_id: defaultList?.id, limit: 200 },
    { enabled: enabled && Boolean(defaultList), staleTime: 5 * 60_000 },
  );
  const stock = useList<StockBatch>(
    "stock-batches",
    { limit: 200 },
    {
      enabled: enabled && withStock,
      staleTime: 60_000,
    },
  );
  return useMemo(() => {
    const priceBy = new Map<string, Price>();
    for (const p of prices.data?.items ?? []) if (p.product_id) priceBy.set(p.product_id, p);
    const stockBy = new Map<string, StockBatch[]>();
    for (const b of stock.data?.items ?? []) {
      if (!b.product_id) continue;
      stockBy.set(b.product_id, [...(stockBy.get(b.product_id) ?? []), b]);
    }
    return { priceBy, stockBy, priceList: defaultList };
  }, [prices.data, stock.data, defaultList]);
}

/** Qidiriladigan mahsulot ro'yxati: nom, atributlar, narx va bo'sh qoldiq. */
export function ProductSearch({
  onPick,
  withStock,
  autoFocus,
}: {
  onPick: (product: Product) => void;
  withStock: boolean;
  autoFocus?: boolean;
}) {
  const { t, pick, lang } = useI18n();
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  const products = useList<Product>("products", { q: query || undefined, active: true, limit: 30 });
  const index = useCatalogIndex(true, withStock);
  const attrs = useAttributesText();
  const unit = useUnitLabel();

  return (
    <div className="picker">
      <SearchInput
        value={q}
        onChange={setQ}
        placeholder={t("catalog.search")}
        autoFocus={autoFocus}
      />
      {products.isLoading && <Spinner />}
      {products.data?.items.length === 0 && <Empty text={t("catalog.empty")} />}
      <div className="list">
        {(products.data?.items ?? []).map((p) => {
          const price = index.priceBy.get(p.id);
          const batches = index.stockBy.get(p.id);
          const free = batches ? availableOf(batches) : null;
          const out = free !== null && !isPositive(free);
          return (
            <Row
              key={p.id}
              title={pick(p.name) || p.sku}
              subtitle={[p.sku, attrs(p)].filter(Boolean).join(" · ")}
              right={
                <span className="stack-right">
                  {price ? (
                    <span>
                      <Money value={price.amount} currency={price.currency} />
                      <span className="muted small">/{unit(p.unit_code)}</span>
                    </span>
                  ) : (
                    <span className="muted small">{t("catalog.no_price")}</span>
                  )}
                  {withStock && free !== null && (
                    <Badge tone={out ? "danger" : "ok"}>
                      {formatNumber(free, lang)} {unit(p.unit_code)}
                    </Badge>
                  )}
                </span>
              }
              onClick={() => onPick(p)}
            />
          );
        })}
      </div>
    </div>
  );
}
