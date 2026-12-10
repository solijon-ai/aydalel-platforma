"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { currentAttribution, readConsent } from "@/lib/browser";
import { mediaUrl, publicApiUrl, publicTenantSlug } from "@/lib/config";
import { photoUrl } from "@/lib/content";
import { fill, formatMoney, type PaymentMethod, type PreorderValues } from "@/lib/furniture";
import {
  buildSetOrderPayload,
  defaultQuantities,
  quantitiesKey,
  quoteItems,
  requestSetQuote,
  selectedCount,
  stepQuantity,
  submitSetOrder,
  type CollectionItem,
  type Quantities,
  type SetQuote,
} from "@/lib/furnitureCatalog";
import type { FurnitureDictionary } from "@/lib/i18n/furniture";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locales";

import { PreorderForm } from "../PreorderForm";
import { FurniturePlaceholder } from "./FurniturePlaceholder";

const DEBOUNCE_MS = 300;

type QuoteState =
  | { state: "done"; key: string; quote: SetQuote }
  | { state: "loading"; key: string; last: SetQuote | null }
  | { state: "error"; key: string; last: SetQuote | null };

/**
 * To'plam tarkibi: −/+ (chegaralar ichida), jami narx — faqat serverdan (`/quote`, debounce,
 * eski so'rov bekor qilinadi). Yangilanayotganda oxirgi summa xira ko'rinadi. Buyurtma — shu
 * tanlangan miqdorlar bilan (`/order`), narxni server yana o'zi hisoblaydi.
 */
export function SetBuilder({
  lang,
  code,
  name,
  items,
  initialQuote,
  paymentMethods,
  currency: fallbackCurrency,
  dict,
}: {
  currency: string;
  lang: Locale;
  code: string;
  name: string;
  items: CollectionItem[];
  initialQuote: SetQuote | null;
  paymentMethods: PaymentMethod[];
  dict: FurnitureDictionary;
}) {
  const t = dict.catalog;
  const id = useId();
  const [quantities, setQuantities] = useState<Quantities>(() => defaultQuantities(items));
  const initialKey = useMemo(() => quantitiesKey(items, defaultQuantities(items)), [items]);
  const key = quantitiesKey(items, quantities);
  const [quote, setQuote] = useState<QuoteState>(
    initialQuote
      ? { state: "done", key: initialKey, quote: initialQuote }
      : { state: "loading", key: "", last: null },
  );
  const [ordering, setOrdering] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  const count = selectedCount(items, quantities);

  useEffect(() => {
    if (quote.key === key && quote.state === "done") return;
    if (count <= 0) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setQuote((prev) => ({
        state: "loading",
        key,
        last: prev.state === "done" ? prev.quote : prev.last,
      }));
      requestSetQuote(
        publicApiUrl,
        publicTenantSlug,
        code,
        { items: quoteItems(items, quantities), lang },
        { signal: controller.signal },
      )
        .then((outcome) =>
          setQuote((prev) =>
            outcome.ok
              ? { state: "done", key, quote: outcome.quote }
              : {
                  state: "error",
                  key,
                  last: prev.state === "done" ? prev.quote : prev.last,
                },
          ),
        )
        .catch(() => undefined); // bekor qilindi (yangi tanlov)
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // `quote` ataylab kuzatilmaydi: faqat tanlov o'zgarganda so'rov yuboriladi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, count, code, lang]);

  useEffect(() => {
    if (ordering) formRef.current?.querySelector<HTMLElement>("input[name=name]")?.focus();
  }, [ordering]);

  const fresh = quote.state === "done" && quote.key === key ? quote.quote : null;
  const shown = fresh ?? (quote.state === "done" ? quote.quote : quote.last);
  const stale = !fresh;
  const intl = INTL_LOCALE[lang];
  const money = (amount: string, currency: string) => formatMoney(amount, currency, intl);
  const currency = shown?.currency ?? fallbackCurrency;

  async function submit(values: PreorderValues) {
    return submitSetOrder(
      publicApiUrl,
      publicTenantSlug,
      code,
      buildSetOrderPayload(quoteItems(items, quantities), lang, values, {
        attribution: currentAttribution(),
        marketingConsent: readConsent() === "granted",
      }),
    );
  }

  return (
    <div className="grid gap-6">
      <section
        aria-labelledby={`${id}-composition`}
        className="rounded-2xl bg-surface p-4 shadow-sm ring-1 ring-black/5 sm:p-5"
      >
        <h2
          id={`${id}-composition`}
          className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-stone-mid"
        >
          {t.set.composition}
        </h2>
        <ul className="grid gap-2">
          {items.map((item) => {
            const qty = quantities[item.sku] ?? item.defaultQty;
            const photo = item.photo ? photoUrl(item.photo, mediaUrl) : undefined;
            const off = qty === 0;
            return (
              <li
                key={item.sku}
                className={`flex items-center gap-3 rounded-xl border border-stone-mid/15 p-2.5 transition ${off ? "opacity-60" : ""}`}
              >
                <span className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-stone-soft">
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photo}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 size-full object-cover"
                    />
                  ) : (
                    <FurniturePlaceholder hint={`${item.sku} ${item.name}`} label="" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium leading-snug text-stone-ink">
                    {item.name}
                    {item.optional ? (
                      <span className="ml-2 rounded bg-stone-soft px-1.5 py-0.5 text-[0.7rem] font-normal text-stone-mid">
                        {t.set.optional}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-sm font-semibold text-stone-dark">
                    {item.unitPrice && currency
                      ? fill(t.set.unitPrice, { price: money(item.unitPrice, currency) })
                      : t.priceOnRequest}
                  </span>
                </span>
                <span
                  className="flex shrink-0 items-center rounded-full border border-stone-mid/30"
                  role="group"
                  aria-label={fill(t.set.qtyLabel, { name: item.name })}
                >
                  <button
                    type="button"
                    className="grid size-9 place-items-center rounded-full text-lg text-stone-ink transition hover:bg-stone-soft disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-accent"
                    onClick={() => setQuantities((q) => stepQuantity(q, item, -1))}
                    disabled={qty <= item.minQty}
                    aria-label={fill(t.set.decrease, { name: item.name })}
                  >
                    <span aria-hidden="true">−</span>
                  </button>
                  <output
                    className="w-7 text-center text-sm font-semibold tabular-nums text-stone-ink"
                    aria-live="polite"
                  >
                    {qty}
                  </output>
                  <button
                    type="button"
                    className="grid size-9 place-items-center rounded-full text-lg text-stone-ink transition hover:bg-stone-soft disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-accent"
                    onClick={() => setQuantities((q) => stepQuantity(q, item, 1))}
                    disabled={qty >= item.maxQty}
                    aria-label={fill(t.set.increase, { name: item.name })}
                  >
                    <span aria-hidden="true">+</span>
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-live="polite" aria-busy={stale && count > 0}>
        <p className="text-sm text-stone-mid">{t.set.total}</p>
        {count <= 0 ? (
          <p className="mt-1 text-base font-medium text-danger">{t.set.empty}</p>
        ) : (
          <>
            <p
              className={`mt-1 font-serif text-4xl font-medium tabular-nums text-stone-ink transition-opacity sm:text-5xl ${stale ? "opacity-50" : ""}`}
            >
              {shown?.total ? money(shown.total, shown.currency) : t.set.totalOnRequest}
            </p>
            {shown?.total && shown.installment ? (
              <p
                className={`mt-2 inline-block rounded-md bg-accent/15 px-2.5 py-1 text-sm font-semibold text-accent-dark transition-opacity ${stale ? "opacity-50" : ""}`}
              >
                {fill(t.set.installment, {
                  monthly: money(shown.installment.monthlyPayment, shown.currency),
                  months: shown.installment.months,
                })}
              </p>
            ) : null}
            <p className="mt-1 min-h-5 text-xs text-stone-mid">
              {quote.state === "error" && quote.key === key
                ? t.set.quoteError
                : stale
                  ? t.set.updating
                  : fill(t.set.selected, { count })}
            </p>
          </>
        )}
      </section>

      {ordering ? (
        <section
          ref={formRef}
          aria-labelledby={`${id}-order`}
          className="rounded-2xl bg-surface p-4 shadow-sm ring-1 ring-black/5 sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id={`${id}-order`} className="text-lg font-semibold text-stone-ink">
              {t.set.orderHeading}
            </h2>
            <button
              type="button"
              onClick={() => setOrdering(false)}
              className="text-sm text-stone-mid underline underline-offset-4"
            >
              {t.set.close}
            </button>
          </div>
          <p className="mb-3 text-sm text-stone-mid">{name}</p>
          <PreorderForm
            lang={lang}
            labels={dict.form}
            paymentMethods={paymentMethods}
            submit={submit}
            trackKind="furniture_set"
            submitLabel={t.set.order}
            disabled={count <= 0}
          />
          {paymentMethods.some((m) => m !== "cash") ? (
            <p className="mt-3 text-xs text-stone-mid">{t.set.installmentNote}</p>
          ) : null}
        </section>
      ) : (
        <button
          type="button"
          className="btn-primary w-full"
          onClick={() => setOrdering(true)}
          disabled={count <= 0}
          aria-expanded={false}
        >
          {t.set.order}
        </button>
      )}
    </div>
  );
}
