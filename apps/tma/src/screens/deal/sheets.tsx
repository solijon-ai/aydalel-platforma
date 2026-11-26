// Bitim kartasidagi pastki oynalar: yo'qotish sababi, qarz so'rovi, chegirma (tasdiq so'rovi),
// keyingi qadam, mahsulot qo'shish, bron.

import { useMemo, useState } from "react";
import { useList, useLostReasons } from "../../api/queries";
import type { DealItem, Product, StockBatch } from "../../api/types";
import {
  batchFree,
  ProductSearch,
  useAttributesText,
  useUnitLabel,
} from "../../components/catalog";
import { Button, Chip, Empty, ErrorBox, Field, Money, Sheet, Spinner } from "../../components/ui";
import { useI18n, type MessageKey } from "../../i18n";
import {
  addDecimal,
  compareDecimal,
  formatNumber,
  isPositive,
  mulDecimal,
  negate,
  normalizeDecimalInput,
  percentOf,
  shareOf,
} from "../../lib/money";
import { addDays, fromLocalInput, toLocalInput, tomorrowAt10 } from "../../lib/time";

const CATEGORY_LABEL: Record<string, MessageKey> = {
  time: "lost.category.time",
  money: "lost.category.money",
  fit: "lost.category.fit",
  authority: "lost.category.authority",
  other: "lost.category.other",
};

export function LostReasonSheet({
  open,
  onClose,
  onSubmit,
  busy,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (reasonId: string, note: string) => void;
  busy?: boolean;
}) {
  const { t, pick } = useI18n();
  const reasons = useLostReasons();
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const grouped = useMemo(() => {
    const m = new Map<string, { id: string; label: string }[]>();
    for (const r of reasons.data?.items ?? []) {
      if (r.active === false) continue;
      const cat = r.category ?? "other";
      m.set(cat, [...(m.get(cat) ?? []), { id: r.id, label: pick(r.name) || r.code || "" }]);
    }
    return [...m.entries()];
  }, [reasons.data, pick]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("deals.lost_reason")}
      dirty={Boolean(reason || note.trim())}
    >
      {reasons.isLoading && <Spinner />}
      {/* Sabablar bo'lmasa tugma abadiy o'chiq qolardi — nega ekani va chiqish yo'li aytiladi. */}
      {reasons.error && (
        <>
          <p className="warn-text">{t("deals.lost_reasons_error")}</p>
          <ErrorBox error={reasons.error} onRetry={() => void reasons.refetch()} />
        </>
      )}
      {reasons.data && grouped.length === 0 && (
        <p className="warn-text" role="status">
          {t("deals.lost_reasons_empty")}
        </p>
      )}
      {grouped.map(([cat, items]) => (
        <div key={cat} className="group">
          <div className="group-label">{t(CATEGORY_LABEL[cat] ?? "lost.category.other")}</div>
          <div className="chips wrap">
            {items.map((r) => (
              <Chip key={r.id} active={reason === r.id} onClick={() => setReason(r.id)}>
                {r.label}
              </Chip>
            ))}
          </div>
        </div>
      ))}
      <textarea
        className="input"
        rows={2}
        placeholder={t("deals.lost_note")}
        aria-label={t("deals.lost_note")}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Button
        variant="danger"
        disabled={!reason}
        busy={busy}
        onClick={() => reason && onSubmit(reason, note.trim())}
      >
        {t("deals.mark_lost")}
      </Button>
      {!reason && grouped.length > 0 && (
        <p className="muted small">{t("deals.lost_pick_reason")}</p>
      )}
    </Sheet>
  );
}

export function CreditRequestSheet({
  open,
  message,
  onClose,
  onSubmit,
  busy,
}: {
  open: boolean;
  message: string;
  onClose: () => void;
  onSubmit: (reason: string) => void;
  busy?: boolean;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState("");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("deals.credit_blocked")}
      dirty={Boolean(reason.trim())}
    >
      <p className="muted">{message}</p>
      <textarea
        className="input"
        rows={3}
        placeholder={t("deals.credit_reason")}
        aria-label={t("deals.credit_reason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button busy={busy} onClick={() => onSubmit(reason.trim())}>
        {t("deals.credit_request")}
      </Button>
    </Sheet>
  );
}

type StepKind = "call" | "meeting" | "visit" | "follow_up";

function quickDateOptions(): [MessageKey, string][] {
  const evening = new Date();
  evening.setHours(17, 0, 0, 0);
  const todayEvening = evening.getTime() > new Date().getTime() ? evening : addDays(evening, 1);
  return [
    ["date.today_evening", toLocalInput(todayEvening)],
    ["date.tomorrow", toLocalInput(tomorrowAt10())],
    ["date.in_3_days", toLocalInput(addDays(tomorrowAt10(), 2))],
    ["date.next_week", toLocalInput(addDays(tomorrowAt10(), 6))],
  ];
}
const STEP_KINDS: StepKind[] = ["call", "meeting", "visit", "follow_up"];

export function NextStepSheet({
  open,
  onClose,
  onSubmit,
  busy,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (v: { title: string; due_at: string; kind: StepKind }) => void;
  busy?: boolean;
}) {
  const { t } = useI18n();
  const [kind, setKind] = useState<StepKind>("call");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(() => toLocalInput(tomorrowAt10()));
  const [quickDates] = useState(quickDateOptions);
  const kindTitle = (k: StepKind) => t(`step.${k}` as MessageKey);
  return (
    <Sheet open={open} onClose={onClose} title={t("deals.next_step")} dirty={Boolean(title.trim())}>
      <div className="chips wrap">
        {STEP_KINDS.map((k) => (
          <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
            {kindTitle(k)}
          </Chip>
        ))}
      </div>
      <input
        className="input"
        placeholder={kindTitle(kind)}
        aria-label={t("deals.next_step_title")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="chips wrap">
        {quickDates.map(([label, value]) => (
          <Chip key={label} active={due === value} onClick={() => setDue(value)}>
            {t(label)}
          </Chip>
        ))}
      </div>
      <input
        className="input"
        type="datetime-local"
        aria-label={t("deals.next_step_at")}
        value={due}
        onChange={(e) => setDue(e.target.value)}
      />
      <Button
        busy={busy}
        disabled={!due}
        onClick={() =>
          onSubmit({ title: title.trim() || kindTitle(kind), due_at: fromLocalInput(due), kind })
        }
      >
        {t("common.save")}
      </Button>
    </Sheet>
  );
}

export function AddItemSheet({
  open,
  onClose,
  onSubmit,
  busy,
  withStock,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (product: Product, quantity: string) => void;
  busy?: boolean;
  withStock: boolean;
}) {
  const { t, pick } = useI18n();
  const [product, setProduct] = useState<Product | null>(null);
  const [qty, setQty] = useState("");
  const unit = useUnitLabel();
  const attrs = useAttributesText();
  const normalized = normalizeDecimalInput(qty);
  const close = () => {
    setProduct(null);
    setQty("");
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={product ? pick(product.name) : t("deals.add_item")}>
      {!product ? (
        <ProductSearch withStock={withStock} onPick={setProduct} autoFocus />
      ) : (
        <>
          <p className="muted small">{[product.sku, attrs(product)].filter(Boolean).join(" · ")}</p>
          <ProductOffer productId={product.id} unitCode={product.unit_code} withStock={withStock} />
          <Field label={`${t("deals.quantity")} (${unit(product.unit_code)})`}>
            <input
              className="input"
              inputMode="decimal"
              autoFocus
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </Field>
          <div className="row-actions">
            <Button variant="secondary" onClick={() => setProduct(null)}>
              {t("common.back")}
            </Button>
            <Button
              busy={busy}
              disabled={!normalized || !isPositive(normalized)}
              onClick={() => normalized && onSubmit(product, normalized)}
            >
              {t("common.add")}
            </Button>
          </div>
        </>
      )}
    </Sheet>
  );
}

/** Tanlangan mahsulotning barcha narx turlari va partiyalari (aniq, product_id bo'yicha). */
export function ProductOffer({
  productId,
  unitCode,
  withStock,
}: {
  productId: string;
  unitCode: string | null | undefined;
  withStock: boolean;
}) {
  const { t, pick, lang } = useI18n();
  const unit = useUnitLabel();
  const prices = useList<{
    id: string;
    amount?: string | null;
    currency?: string | null;
    price_list_id?: string | null;
  }>("prices", { product_id: productId, limit: 20 });
  const lists = useList<{ id: string; name?: Record<string, string> | null }>(
    "price-lists",
    { limit: 50 },
    {
      staleTime: 10 * 60_000,
    },
  );
  const batches = useList<StockBatch>(
    "stock-batches",
    { product_id: productId, limit: 50 },
    {
      enabled: withStock,
    },
  );
  const listName = (id: string | null | undefined) =>
    pick(lists.data?.items.find((l) => l.id === id)?.name) || "";
  return (
    <div className="offer">
      {prices.isLoading && <Spinner />}
      {prices.data?.items.length === 0 && <p className="muted small">{t("catalog.no_price")}</p>}
      {(prices.data?.items ?? []).map((p) => (
        <div key={p.id} className="kv">
          <span className="muted">{listName(p.price_list_id)}</span>
          <span>
            <Money value={p.amount} currency={p.currency} />
            <span className="muted small">/{unit(unitCode)}</span>
          </span>
        </div>
      ))}
      {withStock && batches.data && (
        <div className="group">
          <div className="group-label">{t("catalog.stock")}</div>
          {batches.data.items.length === 0 && <Empty icon="📦" text={t("catalog.no_stock")} />}
          {batches.data.items.map((b) => (
            <div key={b.id} className="kv">
              <span>
                {b.batch_code || "—"}
                {b.grade ? ` · ${b.grade}` : ""}
                {b.location ? <span className="muted small"> · {b.location}</span> : null}
              </span>
              <span>
                {formatNumber(batchFree(b), lang)} {unit(b.unit_code ?? unitCode)}
                {isPositive(b.reserved) && (
                  <span className="muted small">
                    {" "}
                    ({t("catalog.reserved")} {formatNumber(b.reserved, lang)})
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReserveSheet({
  open,
  onClose,
  productId,
  defaultQty,
  unitCode,
  onSubmit,
  busy,
}: {
  open: boolean;
  onClose: () => void;
  productId: string | null;
  defaultQty: string;
  unitCode: string | null | undefined;
  onSubmit: (v: { batch_id: string; quantity: string; days: number }) => void;
  busy?: boolean;
}) {
  const { t, lang } = useI18n();
  const unit = useUnitLabel();
  const batches = useList<StockBatch>(
    "stock-batches",
    { product_id: productId ?? undefined, limit: 50 },
    { enabled: open && Boolean(productId) },
  );
  const [picked, setBatch] = useState<string | null>(null);
  // "85.000" emas, "85" — menejer o'zgartiradigan qiymat.
  const [qty, setQty] = useState(() => trimDecimal(defaultQty));
  const [days, setDays] = useState(3);
  const normalized = normalizeDecimalInput(qty);
  const free = (batches.data?.items ?? []).filter((b) => isPositive(batchFree(b)));
  // Bitta partiya bo'lsa — tanlangan hisoblanadi (ortiqcha bosish yo'q).
  const batch = picked ?? (free.length === 1 ? (free[0]?.id ?? null) : null);
  return (
    <Sheet open={open} onClose={onClose} title={t("deals.reserve")}>
      {batches.isLoading && <Spinner />}
      {batches.data && free.length === 0 && <Empty icon="📦" text={t("catalog.no_stock")} />}
      <div className="list">
        {free.map((b) => (
          <button
            key={b.id}
            type="button"
            className={`row row-button${batch === b.id ? " row-selected" : ""}`}
            onClick={() => setBatch(b.id)}
          >
            <span className="row-main">
              <span className="row-title">
                {b.batch_code || "—"}
                {b.grade ? ` · ${b.grade}` : ""}
              </span>
              <span className="row-sub">{b.location}</span>
            </span>
            <span className="row-right">
              {formatNumber(batchFree(b), lang)} {unit(b.unit_code ?? unitCode)}
            </span>
          </button>
        ))}
      </div>
      <Field label={`${t("deals.quantity")} (${unit(unitCode)})`}>
        <input
          className="input"
          inputMode="decimal"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
      </Field>
      <div className="chips wrap">
        {[1, 3, 7, 14].map((d) => (
          <Chip key={d} active={days === d} onClick={() => setDays(d)}>
            {t("deals.reserve_days", { days: d })}
          </Chip>
        ))}
      </div>
      <Button
        busy={busy}
        disabled={!batch || !normalized || !isPositive(normalized)}
        onClick={() =>
          batch && normalized && onSubmit({ batch_id: batch, quantity: normalized, days })
        }
      >
        {t("deals.reserve")}
      </Button>
    </Sheet>
  );
}

function trimDecimal(value: string): string {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}

const DISCOUNT_PERCENTS = [3, 5, 10, 15];

/**
 * Pozitsiyaga chegirma. Alohida "so'rov" endpointi yo'q: chegirma saqlanadi, bitim bo'yicha
 * chegirma kompaniya chegarasidan (`max_discount_pct`) oshsa yoki narx minimaldan past bo'lsa,
 * backend o'zi rahbarga tasdiq so'rovi ochadi (bitim "Tasdiq kutilmoqda" holatiga o'tadi).
 */
export function DiscountSheet({
  open,
  onClose,
  item,
  title,
  currency,
  dealGross,
  dealDiscount,
  maxPct,
  busy,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  item: DealItem;
  title: string;
  currency: string | null | undefined;
  /** Bitimning chegirmasiz summasi va joriy chegirmasi — chegara bitim bo'yicha hisoblanadi. */
  dealGross: string | null | undefined;
  dealDiscount: string | null | undefined;
  /** Kompaniya chegarasi (%); sozlamani o'qishga ruxsat bo'lmasa null. */
  maxPct: string | null;
  busy?: boolean;
  onSubmit: (discountAmount: string) => void;
}) {
  const { t, lang } = useI18n();
  const gross = mulDecimal(item.quantity, item.unit_price, 2);
  const [value, setValue] = useState(() =>
    isPositive(item.discount_amount) ? trimDecimal(item.discount_amount) : "",
  );
  const normalized = value.trim() === "" ? "0" : normalizeDecimalInput(value);
  const tooBig = normalized !== null && compareDecimal(normalized, gross) > 0;
  const valid = normalized !== null && !tooBig;
  const unchanged = valid && compareDecimal(normalized, item.discount_amount) === 0;
  const itemShare = valid ? shareOf(normalized, gross) : null;
  // Bitim bo'yicha jami chegirma ulushi: boshqa pozitsiyalar chegirmasi + shu pozitsiyaniki.
  const dealShare = valid
    ? shareOf(
        addDecimal(addDecimal(dealDiscount ?? "0", negate(item.discount_amount)), normalized),
        dealGross,
      )
    : null;
  const overLimit = maxPct !== null && dealShare !== null && compareDecimal(dealShare, maxPct) > 0;
  return (
    <Sheet open={open} onClose={onClose} title={t("deals.discount")} dirty={!unchanged}>
      <p className="muted">{title}</p>
      <div className="offer">
        <div className="kv">
          <span className="muted">{t("deals.discount_gross")}</span>
          <Money value={gross} currency={currency} />
        </div>
        <div className="kv">
          <span className="muted">{t("deals.discount_after")}</span>
          <span className="bold">
            <Money
              value={valid ? addDecimal(gross, negate(normalized)) : gross}
              currency={currency}
            />
            {itemShare && isPositive(itemShare) && (
              <span className="muted small"> · −{formatNumber(itemShare, lang, 1)}%</span>
            )}
          </span>
        </div>
      </div>
      <div className="chips wrap">
        <Chip active={normalized === "0"} onClick={() => setValue("")}>
          {t("deals.discount_none")}
        </Chip>
        {DISCOUNT_PERCENTS.map((pct) => {
          const amount = percentOf(gross, pct);
          return (
            <Chip
              key={pct}
              active={valid && isPositive(normalized) && compareDecimal(normalized, amount) === 0}
              onClick={() => setValue(trimDecimal(amount))}
            >
              {pct}%
            </Chip>
          );
        })}
      </div>
      <Field label={t("deals.discount_amount", { currency: currency ?? "" })}>
        <input
          className="input"
          inputMode="decimal"
          placeholder="0"
          value={value}
          aria-invalid={!valid ? true : undefined}
          onChange={(e) => setValue(e.target.value)}
        />
      </Field>
      {!valid && (
        <p className="field-error" role="alert">
          {t(tooBig ? "deals.discount_too_big" : "deals.discount_invalid")}
        </p>
      )}
      {valid && overLimit && dealShare && maxPct ? (
        <p className="hint warn-text" role="status">
          {t("deals.discount_over_limit", {
            pct: formatNumber(dealShare, lang, 1),
            max: formatNumber(maxPct, lang, 1),
          })}
        </p>
      ) : (
        <p className="hint muted">
          {maxPct !== null
            ? t("deals.discount_hint_limit", { max: formatNumber(maxPct, lang, 1) })
            : t("deals.discount_hint")}
        </p>
      )}
      <Button
        busy={busy}
        disabled={!valid || unchanged}
        onClick={() => valid && onSubmit(normalized)}
      >
        {overLimit ? t("deals.discount_request") : t("common.save")}
      </Button>
    </Sheet>
  );
}
