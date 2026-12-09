"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { requestCalculation, type CalcResult } from "@/lib/calculator";
import { formatNumber, type Option } from "@/lib/content";
import type { Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";
import { useConsent } from "@/lib/useConsent";

import { Calculator, type CalculatorProduct, type CalculatorValues } from "../Calculator";

interface Props {
  lang: Locale;
  intlLocale: string;
  currency: string;
  labels: Dictionary["calculator"];
  formLabels: Dictionary["form"];
  barLabels: Dictionary["configurator"];
  closeLabel: string;
  m2Label: string;
  kgLabel: string;
  thicknesses: number[];
  finishes: Option[];
  products: CalculatorProduct[];
}

/**
 * Pastki "konfigurator" paneli: tosh, qalinlik, maydon → "Narxni bilish". Hisob — o'sha
 * `requestCalculation` (kalkulyator bo'limi bilan bir xil), natija va forma — yon panelda (dialog).
 * Hero'dan keyin chiqadi; kalkulyator/aloqa bo'limlari ustida va cookie banneri paytida yashirinadi.
 * Mobil ekranda — bitta tugma.
 */
export function ConfiguratorBar(props: Props) {
  const { labels, barLabels } = props;
  const id = useId();
  const consent = useConsent();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [heroPassed, setHeroPassed] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [disabled, setDisabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const firstProduct = props.products[0];
  const [sku, setSku] = useState(firstProduct?.sku ?? "");
  const defaultThickness = props.thicknesses.includes(3) ? 3 : (props.thicknesses[0] ?? 3);
  const [thickness, setThickness] = useState(String(firstProduct?.thickness ?? defaultThickness));
  const [area, setArea] = useState("100");
  const [sheet, setSheet] = useState<{
    key: number;
    initial: Partial<CalculatorValues>;
    result?: CalcResult;
    /** Maydon noto'g'ri kiritilgan — panel shu maydon xatosi bilan ochiladi. */
    areaInvalid?: boolean;
  } | null>(null);

  useEffect(() => {
    const hero = document.getElementById("hero");
    const zones = Array.from(document.querySelectorAll("[data-configurator-hide]"));
    const active = new Set<Element>();
    const heroObserver = new IntersectionObserver(([entry]) => {
      if (entry) setHeroPassed(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    if (hero) heroObserver.observe(hero);
    const zoneObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) active.add(entry.target);
        else active.delete(entry.target);
      }
      setHidden(active.size > 0);
    });
    zones.forEach((zone) => zoneObserver.observe(zone));
    return () => {
      heroObserver.disconnect();
      zoneObserver.disconnect();
    };
  }, []);

  useEffect(() => {
    if (sheet && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [sheet]);

  function onProduct(value: string) {
    setSku(value);
    const product = props.products.find((p) => p.sku === value);
    if (product?.thickness !== undefined && props.thicknesses.includes(product.thickness)) {
      setThickness(String(product.thickness));
    }
  }

  function initialValues(): Partial<CalculatorValues> {
    const product = props.products.find((p) => p.sku === sku);
    return {
      area,
      thickness,
      sku,
      ...(product?.finish && props.finishes.some((f) => f.code === product.finish)
        ? { finish: product.finish }
        : {}),
    };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    const response = await requestCalculation({ area, thickness, sku });
    setLoading(false);
    if (response.status === "hidden") {
      setDisabled(true);
      return;
    }
    setSheet({
      key: Date.now(),
      initial: initialValues(),
      ...(response.status === "ok" ? { result: response.result } : {}),
      ...(response.status === "invalid_area" ? { areaInvalid: true } : {}),
    });
  }

  function openEmpty() {
    setSheet({ key: Date.now(), initial: initialValues() });
  }

  function close() {
    dialogRef.current?.close();
  }

  if (disabled) return null;
  const show = heroPassed && !hidden && consent !== null && consent !== "pending";
  const number = (value: number) => formatNumber(value, props.intlLocale);

  return (
    <>
      <div
        className={`fixed inset-x-0 bottom-0 z-30 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] transition duration-500 ${show ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"}`}
        inert={!show}
        data-floating-cta
      >
        {/* Mobil: bitta tugma */}
        <button
          type="button"
          onClick={openEmpty}
          className="btn-primary shadow-[0_12px_30px_-10px_rgb(18_20_23/0.6)] md:hidden"
        >
          {barLabels.cta}
        </button>

        {/* Planshet/desktop: "pill" konfigurator */}
        <form
          onSubmit={onSubmit}
          noValidate
          aria-label={barLabels.label}
          className="hidden items-stretch gap-1 rounded-full bg-ink/92 p-1.5 text-white shadow-[0_18px_40px_-12px_rgb(0_0_0/0.6)] ring-1 ring-white/10 backdrop-blur md:flex"
        >
          <span className="hidden items-center px-4 font-display text-lg uppercase tracking-wide text-accent-light lg:flex">
            {barLabels.label}
          </span>
          {props.products.length ? (
            <div className="flex flex-col justify-center rounded-full px-4 py-1 focus-within:bg-white/10 hover:bg-white/5">
              <label
                htmlFor={`${id}-sku`}
                className="text-[0.68rem] uppercase tracking-wider text-white/70"
              >
                {barLabels.product}
              </label>
              <select
                id={`${id}-sku`}
                value={sku}
                onChange={(e) => onProduct(e.target.value)}
                className="max-w-[14rem] cursor-pointer truncate bg-transparent text-sm font-medium outline-none [&>option]:text-stone-ink"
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
          <div className="flex flex-col justify-center rounded-full px-4 py-1 focus-within:bg-white/10 hover:bg-white/5">
            <label
              htmlFor={`${id}-thickness`}
              className="text-[0.68rem] uppercase tracking-wider text-white/70"
            >
              {labels.thickness}
            </label>
            <select
              id={`${id}-thickness`}
              value={thickness}
              onChange={(e) => setThickness(e.target.value)}
              className="cursor-pointer bg-transparent text-sm font-medium outline-none [&>option]:text-stone-ink"
            >
              {props.thicknesses.map((t) => (
                <option key={t} value={String(t)}>
                  {number(t)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col justify-center rounded-full px-4 py-1 focus-within:bg-white/10 hover:bg-white/5">
            <label
              htmlFor={`${id}-area`}
              className="text-[0.68rem] uppercase tracking-wider text-white/70"
            >
              {labels.area}
            </label>
            <span className="flex items-baseline gap-1">
              <input
                id={`${id}-area`}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                inputMode="decimal"
                required
                className="w-16 bg-transparent text-sm font-medium outline-none"
              />
              <span aria-hidden className="text-xs text-white/70">
                {props.m2Label}
              </span>
            </span>
          </div>
          <button type="submit" className="btn-primary ml-1 whitespace-nowrap" disabled={loading}>
            {loading ? labels.calculating : barLabels.cta}
          </button>
        </form>
      </div>

      <dialog
        ref={dialogRef}
        className="sheet"
        aria-labelledby={`${id}-title`}
        onClose={() => setSheet(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        {sheet ? (
          <div className="p-5 sm:p-8">
            <div className="mb-6 flex items-start justify-between gap-4">
              <h2 id={`${id}-title`} className="display text-4xl">
                {barLabels.title}
              </h2>
              <button
                type="button"
                onClick={close}
                className="btn border border-stone-mid/30 px-4 py-2 text-sm"
              >
                {props.closeLabel}
              </button>
            </div>
            <Calculator
              key={sheet.key}
              layout="stacked"
              lang={props.lang}
              intlLocale={props.intlLocale}
              currency={props.currency}
              labels={labels}
              formLabels={props.formLabels}
              kgLabel={props.kgLabel}
              thicknesses={props.thicknesses}
              finishes={props.finishes}
              products={props.products}
              initial={sheet.initial}
              {...(sheet.result ? { initialResult: sheet.result } : {})}
              {...(sheet.areaInvalid ? { initialAreaInvalid: true } : {})}
              // API kalkulyatorni bermadi (404): bo'sh panel qolmaydi — yopiladi va tugma yashirinadi
              onHidden={() => {
                close();
                setDisabled(true);
              }}
            />
          </div>
        ) : null}
      </dialog>
    </>
  );
}
