"use client";

import { useId, useState, type FormEvent } from "react";

import { publicApiUrl, publicTenantSlug } from "@/lib/config";
import { formatMoney, formatNumber, pickPrice, type Option } from "@/lib/content";
import { format, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";

import { LeadForm } from "./LeadForm";

interface CalcResult {
  area_m2: string;
  thickness_cm: string;
  kg_per_m2: string;
  weight_kg: string;
  pallets: number;
  vehicle: string | null;
  vehicles_needed: number;
  containers: number;
  price?: Record<string, string>;
}

interface Props {
  lang: Locale;
  intlLocale: string;
  currency: string;
  labels: Dictionary["calculator"];
  formLabels: Dictionary["form"];
  thicknesses: number[];
  finishes: Option[];
  products: { sku: string; name: string }[];
  /** Og'irlik birligi (lug'atdan). */
  kgLabel: string;
}

/** Narx kalkulyatori: `POST /calculate` → natija → forma (`kind: calculator`). */
export function Calculator(props: Props) {
  const { labels, lang } = props;
  const id = useId();
  const [state, setState] = useState<
    | { s: "idle" }
    | { s: "loading" }
    | { s: "error" }
    | { s: "hidden" }
    | { s: "done"; result: CalcResult; finish: string; sku: string }
  >({ s: "idle" });

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const area = String(data.get("area") ?? "")
      .replace(",", ".")
      .trim();
    const thickness = String(data.get("thickness") ?? "");
    const sku = String(data.get("sku") ?? "");
    const finishCode = String(data.get("finish") ?? "");
    const finish = props.finishes.find((f) => f.code === finishCode)?.label ?? finishCode;
    if (!/^\d+(\.\d+)?$/.test(area) || Number(area) <= 0) {
      setState({ s: "error" });
      return;
    }
    setState({ s: "loading" });
    try {
      const response = await fetch(
        `${publicApiUrl}/api/v1/public/${encodeURIComponent(publicTenantSlug)}/calculate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "omit",
          // Summalar satr ko'rinishida (API Decimal'ga o'giradi)
          body: JSON.stringify({
            area_m2: area,
            thickness_cm: thickness,
            export: data.get("export") === "on",
            ...(sku ? { sku } : {}),
          }),
        },
      );
      if (response.status === 404) {
        setState({ s: "hidden" });
        return;
      }
      if (!response.ok) {
        setState({ s: "error" });
        return;
      }
      const result = (await response.json()) as CalcResult;
      setState({ s: "done", result, finish, sku });
    } catch {
      setState({ s: "error" });
    }
  }

  if (state.s === "hidden") return null;

  const done = state.s === "done" ? state : null;
  const price = done?.result.price ? pickPrice(done.result.price, props.currency) : null;
  const priceText = price ? formatMoney(price.amount, price.currency, props.intlLocale) : "—";
  const number = (value: string | number) => formatNumber(value, props.intlLocale);

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <form
        onSubmit={onSubmit}
        className="grid content-start gap-4 self-start rounded-2xl bg-white p-5 shadow-sm sm:p-6"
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
              defaultValue="100"
              required
              className="field"
            />
          </div>
          <div>
            <label htmlFor={`${id}-thickness`} className="mb-1 block text-sm font-medium">
              {labels.thickness}
            </label>
            <select
              id={`${id}-thickness`}
              name="thickness"
              defaultValue={String(props.thicknesses.includes(3) ? 3 : props.thicknesses[0])}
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
            <select id={`${id}-finish`} name="finish" className="field">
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
              <select id={`${id}-sku`} name="sku" className="field" defaultValue="">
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
          <input type="checkbox" name="export" className="size-4 accent-accent" />
          {labels.export}
        </label>
        <button type="submit" className="btn-primary" disabled={state.s === "loading"}>
          {state.s === "loading" ? labels.calculating : labels.calculate}
        </button>
        {state.s === "error" ? (
          <p role="alert" className="text-sm text-red-600">
            {labels.error}
          </p>
        ) : null}
      </form>

      <div aria-live="polite">
        {done ? (
          <div className="grid gap-5">
            <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-stone-ink p-5 text-white sm:p-6">
              <div className="col-span-2">
                <dt className="text-sm text-white/60">{labels.price}</dt>
                <dd className="text-3xl font-bold text-accent">{priceText}</dd>
                <dd className="text-xs text-white/60">{labels.priceNote}</dd>
              </div>
              {(
                [
                  [labels.weight, `${number(done.result.weight_kg)} ${props.kgLabel}`],
                  [labels.kgPerM2, `${number(done.result.kg_per_m2)} ${props.kgLabel}`],
                  [labels.pallets, number(done.result.pallets)],
                  [labels.vehicle, done.result.vehicle ?? "—"],
                  [labels.vehicles, number(done.result.vehicles_needed)],
                  [labels.containers, number(done.result.containers)],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-white/60">{label}</dt>
                  <dd className="text-lg font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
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
                  vehicle: done.result.vehicle ?? "—",
                  containers: done.result.containers,
                  price: priceText,
                })}
              />
            </div>
          </div>
        ) : (
          <div className="granite flex h-full min-h-48 items-end rounded-2xl p-6 text-white">
            <p className="max-w-sm text-lg font-semibold drop-shadow">{labels.subtitle}</p>
          </div>
        )}
      </div>
    </div>
  );
}
