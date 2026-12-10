"use client";

import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";

import {
  missingPriceReason,
  requestCalculation,
  vehicleLabel,
  type CalcResult,
} from "@/lib/calculator";
import { formatMoney, formatNumber, pickPrice, type Option } from "@/lib/content";
import { format, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";

import { LeadForm } from "./LeadForm";

export interface CalculatorProduct {
  sku: string;
  name: string;
  /** Mahsulotning o'z qalinligi (sm) va ishlov kodi — tanlanganda shakl shunga moslanadi. */
  thickness?: number;
  finish?: string;
}

export interface CalculatorValues {
  area: string;
  thickness: string;
  sku: string;
  finish: string;
  export: boolean;
}

interface Props {
  lang: Locale;
  intlLocale: string;
  currency: string;
  labels: Dictionary["calculator"];
  formLabels: Dictionary["form"];
  thicknesses: number[];
  finishes: Option[];
  products: CalculatorProduct[];
  /** Og'irlik birligi (lug'atdan). */
  kgLabel: string;
  /** Boshlang'ich qiymatlar (masalan, pastki konfigurator panelidan). */
  initial?: Partial<CalculatorValues>;
  /** Konfigurator allaqachon hisoblagan natija — darhol ko'rsatiladi. */
  initialResult?: CalcResult;
  /** Konfiguratorda kiritilgan maydon noto'g'ri — shakl xato bilan ochiladi. */
  initialAreaInvalid?: boolean;
  /** API kalkulyatorni bermadi (404) — bo'lim butunlay yashiriladi (`CalculatorSection`). */
  onHidden?: () => void;
  /** `split` — bo'lim (ikki ustun), `stacked` — panel ichida (bir ustun). */
  layout?: "split" | "stacked";
  /** Hisobdan oldingi o'ng panel foni (mahsulotning haqiqiy surati); bo'lmasa — granit to'qimasi */
  previewImage?: string;
}

type State =
  | { s: "idle" }
  | { s: "loading" }
  | { s: "error" }
  | { s: "invalid_area" }
  | { s: "hidden" }
  | { s: "done"; result: CalcResult; finish: string; sku: string };

/** Narx kalkulyatori: `POST /calculate` → natija → forma (`kind: calculator`). */
export function Calculator(props: Props) {
  const { labels, lang, initial } = props;
  const id = useId();
  const defaultThickness = String(props.thicknesses.includes(3) ? 3 : props.thicknesses[0]);
  const finishLabel = (code: string) => props.finishes.find((f) => f.code === code)?.label ?? code;
  const [state, setState] = useState<State>(() =>
    props.initialResult
      ? {
          s: "done",
          result: props.initialResult,
          finish: finishLabel(initial?.finish ?? props.finishes[0]?.code ?? ""),
          sku: initial?.sku ?? "",
        }
      : props.initialAreaInvalid
        ? { s: "invalid_area" }
        : { s: "idle" },
  );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const sku = String(data.get("sku") ?? "");
    const finish = finishLabel(String(data.get("finish") ?? ""));
    setState({ s: "loading" });
    const response = await requestCalculation({
      area: String(data.get("area") ?? ""),
      thickness: String(data.get("thickness") ?? ""),
      export: data.get("export") === "on",
      sku,
    });
    if (response.status === "ok") {
      setState({ s: "done", result: response.result, finish, sku });
    } else if (response.status === "invalid_area") {
      setState({ s: "invalid_area" });
      const area = form.elements.namedItem("area");
      if (area instanceof HTMLElement) area.focus();
    } else if (response.status === "hidden") {
      setState({ s: "hidden" });
      props.onHidden?.();
    } else {
      setState({ s: "error" });
    }
  }

  /** Mahsulot tanlanganda uning qalinligi va ishlovi shaklga qo'yiladi (foydalanuvchi o'zgartira oladi). */
  function onProductChange(sku: string, form: HTMLFormElement | null) {
    const product = props.products.find((p) => p.sku === sku);
    if (!product || !form) return;
    const thickness = form.elements.namedItem("thickness");
    if (thickness instanceof HTMLSelectElement && product.thickness !== undefined) {
      const value = String(product.thickness);
      if (props.thicknesses.map(String).includes(value)) thickness.value = value;
    }
    const finish = form.elements.namedItem("finish");
    if (finish instanceof HTMLSelectElement && product.finish) {
      if (props.finishes.some((f) => f.code === product.finish)) finish.value = product.finish;
    }
  }

  if (state.s === "hidden") return null;

  const done = state.s === "done" ? state : null;
  const price = done?.result.price ? pickPrice(done.result.price, props.currency) : null;
  const priceText = price ? formatMoney(price.amount, price.currency, props.intlLocale) : null;
  // Narx yo'q: mahsulot tanlanmagan (tanlashni so'raymiz) yoki mahsulot narxi so'rov bo'yicha
  const priceHint =
    done && !priceText
      ? missingPriceReason(done.sku) === "choose_product" && props.products.length
        ? labels.priceChooseProduct
        : labels.priceOnRequest
      : null;
  const vehicle = done ? vehicleLabel(done.result.vehicle, labels.vehicleNames) : null;
  const number = (value: string | number) => formatNumber(value, props.intlLocale);
  const stacked = props.layout === "stacked";
  const areaInvalid = state.s === "invalid_area";
  const areaErrorId = `${id}-area-error`;

  return (
    <div className={stacked ? "grid gap-6" : "grid gap-8 lg:grid-cols-2"}>
      <form
        onSubmit={onSubmit}
        // Brauzerning o'z (brauzer tilidagi) ogohlantirishi o'rniga — sahifa tilidagi xabar
        noValidate
        className="grid content-start gap-4 self-start rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-black/5 sm:p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-area`} className="mb-1 block text-sm font-medium">
              {labels.area}
            </label>
            <input
              id={`${id}-area`}
              name="area"
              inputMode="decimal"
              defaultValue={initial?.area ?? "100"}
              required
              aria-invalid={areaInvalid ? true : undefined}
              aria-describedby={areaInvalid ? areaErrorId : undefined}
              onInput={() => {
                if (areaInvalid) setState({ s: "idle" });
              }}
              className="field"
            />
            {areaInvalid ? (
              <p id={areaErrorId} role="alert" className="mt-1 text-sm font-medium text-danger">
                {labels.areaInvalid}
              </p>
            ) : null}
          </div>
          <div>
            <label htmlFor={`${id}-thickness`} className="mb-1 block text-sm font-medium">
              {labels.thickness}
            </label>
            <select
              id={`${id}-thickness`}
              name="thickness"
              defaultValue={initial?.thickness ?? defaultThickness}
              className="field"
            >
              {props.thicknesses.map((t) => (
                <option key={t} value={String(t)}>
                  {number(t)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-finish`} className="mb-1 block text-sm font-medium">
              {labels.finish}
            </label>
            <select
              id={`${id}-finish`}
              name="finish"
              className="field"
              defaultValue={initial?.finish ?? props.finishes[0]?.code}
            >
              {props.finishes.map((f) => (
                <option key={f.code} value={f.code}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          {props.products.length ? (
            <div>
              <label htmlFor={`${id}-sku`} className="mb-1 block text-sm font-medium">
                {labels.product}
              </label>
              <select
                id={`${id}-sku`}
                name="sku"
                className="field"
                defaultValue={initial?.sku ?? ""}
                onChange={(event) => onProductChange(event.target.value, event.target.form)}
              >
                <option value="">{labels.anyProduct}</option>
                {props.products.map((p) => (
                  <option key={p.sku} value={p.sku}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="export"
            defaultChecked={initial?.export ?? false}
            className="size-4 accent-accent-dark"
          />
          {labels.export}
        </label>
        <button type="submit" className="btn-primary" disabled={state.s === "loading"}>
          {state.s === "loading" ? labels.calculating : labels.calculate}
        </button>
        {state.s === "error" ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {labels.error}
          </p>
        ) : null}
      </form>

      <div aria-live="polite">
        {done ? (
          <div className="grid gap-5">
            <dl className="grid grid-cols-2 gap-3 rounded-3xl bg-ink p-5 text-white sm:p-6">
              <div className="col-span-2">
                <dt className="text-sm text-white/70">{labels.price}</dt>
                {priceText ? (
                  <>
                    <dd className="font-display text-4xl font-semibold text-accent-light">
                      {priceText}
                    </dd>
                    <dd className="text-xs text-white/70">{labels.priceNote}</dd>
                  </>
                ) : (
                  <dd className="mt-1 text-base leading-snug text-accent-light">{priceHint}</dd>
                )}
              </div>
              {(
                [
                  [labels.weight, `${number(done.result.weight_kg)} ${props.kgLabel}`],
                  [labels.kgPerM2, `${number(done.result.kg_per_m2)} ${props.kgLabel}`],
                  [labels.pallets, number(done.result.pallets)],
                  // Mashina turi sozlanmagan bo'lsa (API `null`) — transport qatorlari chiqmaydi
                  ...(vehicle
                    ? ([
                        [labels.vehicle, vehicle],
                        [labels.vehicles, number(done.result.vehicles_needed)],
                      ] as const)
                    : []),
                  [labels.containers, number(done.result.containers)],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-white/70">{label}</dt>
                  <dd className="text-lg font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-black/5 sm:p-6">
              <p className="mb-3 font-semibold">{labels.sendTitle}</p>
              <LeadForm
                lang={lang}
                labels={props.formLabels}
                kind="calculator"
                productSkus={done.sku ? [done.sku] : []}
                quantity={done.result.area_m2}
                extraMessage={format(labels.messageTemplate, {
                  area: done.result.area_m2,
                  thickness: done.result.thickness_cm,
                  finish: done.finish,
                  weight: done.result.weight_kg,
                  pallets: done.result.pallets,
                  vehicles: done.result.vehicles_needed,
                  vehicle: vehicle ?? "—",
                  containers: done.result.containers,
                  price: priceText ?? labels.priceMissing,
                })}
              />
            </div>
          </div>
        ) : stacked ? null : (
          // Hisobdan oldin: natijada nima chiqishi (narx, og'irlik, paddon, transport) — bo'sh qiymatlar bilan
          <div className="relative flex h-full min-h-72 flex-col justify-between gap-6 overflow-hidden rounded-3xl bg-ink p-6 text-white sm:p-7">
            {props.previewImage ? (
              // eslint-disable-next-line @next/next/no-img-element -- tayyor WebP, dekor fon
              <img
                src={props.previewImage}
                alt=""
                aria-hidden
                loading="lazy"
                decoding="async"
                className="absolute inset-0 size-full object-cover opacity-45"
              />
            ) : (
              <span aria-hidden className="granite absolute inset-0 opacity-60" />
            )}
            <span
              aria-hidden
              className="absolute inset-0 bg-gradient-to-br from-ink/95 via-ink/75 to-ink/40"
            />
            <p className="relative text-sm font-semibold uppercase tracking-[0.2em] text-accent-light">
              {labels.previewTitle}
            </p>
            <dl className="relative grid grid-cols-2 gap-x-6 gap-y-4">
              {[labels.price, labels.weight, labels.pallets, labels.vehicles].map((label) => (
                <div key={label} className="border-t border-white/15 pt-3">
                  <dt className="text-sm text-white/70">{label}</dt>
                  <dd aria-hidden className="font-display text-3xl font-semibold text-white/35">
                    —
                  </dd>
                </div>
              ))}
            </dl>
            <p className="relative max-w-sm text-sm leading-relaxed text-white/80">
              {labels.previewNote}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Bosh sahifadagi kalkulyator bo'limi (sarlavhasi bilan). API kalkulyatorni bermasa (404 — modul
 * serverda o'chirilgan) bo'lim sarlavhasi bilan birga butunlay yo'qoladi: bo'sh qobiq qolmaydi.
 * `#calculator` ga olib boradigan havolalar: menyudagisi yashiriladi, "Narxni bilish" tugmasi
 * narx so'rash formasiga (`#price-form`) o'tadi.
 */
export function CalculatorSection({ heading, ...props }: Props & { heading: ReactNode }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!hidden) return;
    const fallback = document.getElementById("price-form");
    document.querySelectorAll<HTMLAnchorElement>('a[href$="#calculator"]').forEach((link) => {
      if (link.closest("header") || !fallback) link.hidden = true;
      else link.setAttribute("href", "#price-form");
    });
  }, [hidden]);

  if (hidden) return null;
  return (
    <section id="calculator" className="bg-travertine/60" data-configurator-hide>
      <div className="section">
        {heading}
        <Calculator {...props} onHidden={() => setHidden(true)} />
      </div>
    </section>
  );
}
