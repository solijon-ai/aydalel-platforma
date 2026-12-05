"use client";

import { useEffect, useId, useMemo, useState } from "react";

import { FurniturePreview } from "@/components/furniture/FurniturePreview";
import { PreorderForm } from "@/components/furniture/PreorderForm";
import { publicApiUrl, publicTenantSlug } from "@/lib/config";
import {
  clampParam,
  cmToMm,
  defaultDimensions,
  DIMENSIONS,
  fill,
  formatMoney,
  mmToCm,
  previewCounts,
  requestCalculation,
  type CalcRequest,
  type CalcResult,
  type Dimension,
  type Dimensions,
  type FurnitureCatalog,
  type FurnitureError,
  type FurnitureTemplate,
  type ParamRange,
} from "@/lib/furniture";
import type { FurnitureDictionary } from "@/lib/i18n/furniture";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locales";

export interface FurnitureConfiguratorProps {
  lang: Locale;
  dict: FurnitureDictionary;
  catalog: FurnitureCatalog;
}

const DEBOUNCE_MS = 350;
const FALLBACK_DIMS: Dimensions = { L: 1200, H: 900, D: 600 };

type Calc =
  | { state: "idle" | "loading"; key: string }
  | { state: "done"; key: string; result: CalcResult }
  | { state: "error"; key: string; error: FurnitureError };

function requestKey(request: CalcRequest): string {
  return `${request.template}|${request.style ?? ""}|${request.L}|${request.H}|${request.D}`;
}

function DimensionField({
  label,
  unit,
  range,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  range: ParamRange;
  value: number;
  onChange: (mm: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = (text: string) => {
    const cm = Number(text.replace(",", "."));
    if (text.trim() && Number.isFinite(cm)) onChange(clampParam(cmToMm(cm), range));
    setDraft(null);
  };
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={`${id}-range`} className="text-sm font-medium text-stone-dark">
          {label}
        </label>
        <span className="flex items-baseline gap-1">
          <input
            aria-label={`${label}, ${unit}`}
            type="number"
            inputMode="decimal"
            min={mmToCm(range.min)}
            max={mmToCm(range.max)}
            step={mmToCm(range.step)}
            value={draft ?? String(mmToCm(value))}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit(e.currentTarget.value);
            }}
            className="w-20 rounded-md border border-stone-mid/30 bg-surface px-2 py-1 text-right text-base tabular-nums text-stone-ink focus:border-accent focus:outline-none"
          />
          <span className="text-sm text-stone-mid">{unit}</span>
        </span>
      </div>
      <input
        id={`${id}-range`}
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(e) => onChange(clampParam(Number(e.target.value), range))}
        aria-valuetext={`${mmToCm(value)} ${unit}`}
        className="mt-2 w-full accent-bronze"
      />
      <div className="flex justify-between text-xs text-stone-mid tabular-nums">
        <span>{mmToCm(range.min)}</span>
        <span>{mmToCm(range.max)}</span>
      </div>
    </div>
  );
}

export function FurnitureConfigurator({ lang, dict, catalog }: FurnitureConfiguratorProps) {
  const first = catalog.templates[0];
  const [code, setCode] = useState(first?.code ?? "");
  const [dimsByTemplate, setDimsByTemplate] = useState<Record<string, Dimensions>>({});
  const [styleByTemplate, setStyleByTemplate] = useState<Record<string, string>>({});
  const [calc, setCalc] = useState<Calc>({ state: "idle", key: "" });

  const template: FurnitureTemplate | undefined =
    catalog.templates.find((t) => t.code === code) ?? first;
  const dims: Dimensions =
    (template && (dimsByTemplate[template.code] ?? defaultDimensions(template))) ?? FALLBACK_DIMS;
  const style = template
    ? (styleByTemplate[template.code] ?? template.styles[0]?.code ?? null)
    : null;

  const request = useMemo<CalcRequest | null>(
    () =>
      template && template.calcMode === "sheet"
        ? { template: template.code, style, lang, L: dims.L, H: dims.H, D: dims.D }
        : null,
    [template, style, lang, dims.L, dims.H, dims.D],
  );
  const key = request ? requestKey(request) : "";

  // Hisob serverda: o'lcham o'zgarishi to'xtagach (debounce) so'rov, eskisi bekor qilinadi.
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setCalc({ state: "loading", key });
      requestCalculation(publicApiUrl, publicTenantSlug, request, { signal: controller.signal })
        .then((outcome) => {
          setCalc(
            outcome.ok
              ? { state: "done", key, result: outcome.result }
              : { state: "error", key, error: outcome.error },
          );
        })
        .catch(() => undefined); // bekor qilindi (yangi o'lcham)
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [request, key]);

  if (!template) return <p className="text-stone-mid">{dict.empty}</p>;

  const result = calc.key === key && calc.state === "done" ? calc.result : null;
  const loading = calc.key !== key || calc.state === "loading";
  const counts = previewCounts(template.kind, dims, result);
  const kindName = dict.kinds[template.kind] ?? dict.kinds.other ?? template.kind;
  const setDim = (dimension: Dimension, mm: number) =>
    setDimsByTemplate((prev) => ({ ...prev, [template.code]: { ...dims, [dimension]: mm } }));
  const previewLabel = fill(dict.preview.label, {
    name: template.name,
    L: mmToCm(dims.L),
    H: mmToCm(dims.H),
    D: mmToCm(dims.D),
  });
  const calcError =
    calc.key === key && calc.state === "error"
      ? calc.error === "range"
        ? dict.result.range
        : calc.error === "rate_limited"
          ? dict.result.rateLimited
          : dict.result.error
      : null;

  return (
    <div className="grid gap-10">
      {/* 1. Shablonlar galereyasi */}
      <section aria-labelledby="mebel-step-1">
        <h2 id="mebel-step-1" className="eyebrow">
          {dict.steps.choose}
        </h2>
        <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {catalog.templates.map((item) => {
            const selected = item.code === template.code;
            return (
              <li key={item.code} className="w-44 shrink-0 snap-start sm:w-auto">
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setCode(item.code)}
                  className={`flex h-full w-full flex-col rounded-2xl border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${selected ? "border-bronze bg-surface shadow-md" : "border-stone-mid/20 bg-surface/60 hover:border-stone-mid/50"}`}
                >
                  <span className="pointer-events-none mx-auto block w-28" aria-hidden="true">
                    <FurniturePreview
                      kind={item.kind}
                      style={item.styles[0]?.code ?? null}
                      dims={defaultDimensions(item) ?? FALLBACK_DIMS}
                      doors={item.kind === "wardrobe" ? 2 : item.kind === "kitchen" ? 2 : 0}
                      shelves={0}
                      label=""
                    />
                  </span>
                  <span className="mt-2 text-xs uppercase tracking-wider text-stone-mid">
                    {dict.kinds[item.kind] ?? dict.kinds.other}
                  </span>
                  <span className="font-semibold text-stone-ink">{item.name}</span>
                  <span
                    className={`mt-2 inline-block self-start rounded-full px-2 py-0.5 text-xs ${item.calcMode === "sheet" ? "bg-kok/15 text-kok-deep" : "bg-accent/15 text-accent-dark"}`}
                  >
                    {item.calcMode === "sheet"
                      ? dict.gallery.sheetBadge
                      : dict.gallery.consultBadge}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        {/* 2. O'lcham, uslub va jonli natija */}
        <section aria-labelledby="mebel-step-2" className="grid gap-6">
          <h2 id="mebel-step-2" className="eyebrow">
            {dict.steps.size}
          </h2>
          <div className="grid items-start gap-6 sm:grid-cols-2">
            <div className="rounded-2xl bg-surface p-4">
              <FurniturePreview
                kind={template.kind}
                style={style}
                dims={dims}
                doors={counts.doors}
                shelves={counts.shelves}
                label={previewLabel}
              />
              <p className="mt-2 text-center text-sm text-stone-mid">
                {kindName} · {template.name}
              </p>
            </div>
            {template.params ? (
              <div className="grid gap-5">
                {DIMENSIONS.map((d) => (
                  <DimensionField
                    key={d}
                    label={dict.params[d]}
                    unit={dict.params.unit}
                    range={template.params![d]}
                    value={dims[d]}
                    onChange={(mm) => setDim(d, mm)}
                  />
                ))}
                {template.styles.length > 1 ? (
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium text-stone-dark">
                      {dict.params.style}
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {template.styles.map((s) => (
                        <label
                          key={s.code}
                          className="cursor-pointer rounded-full border border-stone-mid/30 px-3 py-1.5 text-sm has-[:checked]:border-bronze has-[:checked]:bg-bronze has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
                        >
                          <input
                            type="radio"
                            name="mebel-style"
                            value={s.code}
                            checked={style === s.code}
                            onChange={() =>
                              setStyleByTemplate((prev) => ({ ...prev, [template.code]: s.code }))
                            }
                            className="sr-only"
                          />
                          {s.name}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ) : null}
              </div>
            ) : (
              <div className="rounded-2xl border border-accent/30 bg-accent/5 p-5">
                <h3 className="font-semibold text-stone-ink">{dict.consult.heading}</h3>
                <p className="mt-2 text-sm text-stone-dark">
                  {template.description || dict.consult.text}
                </p>
                {template.description ? (
                  <p className="mt-2 text-sm text-stone-mid">{dict.consult.text}</p>
                ) : null}
              </div>
            )}
          </div>

          {template.calcMode === "sheet" ? (
            <div className="rounded-2xl bg-surface p-5" aria-live="polite" aria-busy={loading}>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-lg font-semibold text-stone-ink">{dict.result.heading}</h3>
                <span className="text-xs uppercase tracking-wider text-stone-mid">
                  {loading ? dict.result.calculating : dict.result.approx}
                </span>
              </div>
              {calcError ? (
                <p role="alert" className="mt-3 text-sm font-medium text-danger">
                  {calcError}
                </p>
              ) : (
                <dl
                  className={`mt-4 grid grid-cols-2 gap-x-4 gap-y-3 transition-opacity sm:grid-cols-3 ${loading && result === null ? "opacity-50" : ""}`}
                >
                  <div>
                    <dt className="text-xs text-stone-mid">{dict.result.parts}</dt>
                    <dd className="text-2xl font-semibold tabular-nums">
                      {result ? result.partsCount : "—"}
                    </dd>
                  </div>
                  {(result
                    ? Object.entries(result.sheetsByKind)
                    : ([["ldsp", null]] as [string, number | null][])
                  ).map(([kind, count]) => (
                    <div key={kind}>
                      <dt className="text-xs text-stone-mid">
                        {dict.result.sheets}: {dict.result.kinds[kind] ?? dict.result.kinds.other}
                      </dt>
                      <dd className="text-2xl font-semibold tabular-nums">
                        {count ?? "—"}{" "}
                        <span className="text-sm font-normal text-stone-mid">
                          {dict.result.sheetsUnit}
                        </span>
                      </dd>
                    </div>
                  ))}
                  <div className="col-span-2 sm:col-span-3">
                    <dt className="text-xs text-stone-mid">{dict.result.price}</dt>
                    <dd className="text-3xl font-semibold tabular-nums text-accent-dark">
                      {result
                        ? result.total
                          ? `≈ ${formatMoney(result.total, result.currency, INTL_LOCALE[lang])}`
                          : dict.result.priceOnRequest
                        : "—"}
                    </dd>
                  </div>
                </dl>
              )}
              {result?.warnings.includes("part_too_large") ? (
                <p className="mt-3 text-sm text-stone-dark">{dict.result.partTooLarge}</p>
              ) : null}
              <p className="mt-4 text-xs text-stone-mid">{dict.result.disclaimer}</p>
            </div>
          ) : null}
        </section>

        {/* 3. Oldindan buyurtma */}
        <section aria-labelledby="mebel-step-3" className="lg:sticky lg:top-24 lg:self-start">
          <h2 id="mebel-step-3" className="eyebrow">
            {dict.steps.order}
          </h2>
          <div className="rounded-2xl bg-stone-soft p-5">
            <h3 className="mb-3 text-lg font-semibold text-stone-ink">{dict.form.heading}</h3>
            <PreorderForm
              key={template.code}
              lang={lang}
              labels={dict.form}
              request={
                request ?? {
                  template: template.code,
                  style,
                  lang,
                  ...(defaultDimensions(template) ?? FALLBACK_DIMS),
                }
              }
              paymentMethods={catalog.paymentMethods}
            />
          </div>
        </section>
      </div>
    </div>
  );
}
