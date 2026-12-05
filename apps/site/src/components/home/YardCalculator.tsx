"use client";

import { useId, useMemo, useState, type FormEvent } from "react";

import { requestCalculation, vehicleLabel, type CalcResult } from "@/lib/calculator";
import { formatMoney, formatNumber } from "@/lib/content";
import { format, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";
import { DEFAULT_WASTE_PERCENT } from "@/lib/siteDefaults";
import { calculateYard, type YardError, type YardResult } from "@/lib/yard";
import type { YardFamily, YardProduct } from "@/lib/yardOptions";

import { CountUp } from "../CountUp";
import { LeadForm } from "../LeadForm";
import { YardPlot } from "./YardPlot";

interface Props {
  lang: Locale;
  intlLocale: string;
  labels: Dictionary["yard"];
  variantLabels: Dictionary["variants"];
  calcLabels: Dictionary["calculator"];
  formLabels: Dictionary["form"];
  kgLabel: string;
  m2Label: string;
  mLabel: string;
  pavers: YardFamily[];
  curbs: YardProduct[];
  /** Kompaniya sozlamasidagi zaxira foizi (`home.calculator.waste_percent`), bo'lmasa — taxminiy standart. */
  wastePercent?: number;
}

interface Done {
  key: number;
  result: YardResult;
  paver: YardProduct;
  curb: YardProduct | null;
  weight: CalcResult | null;
}

/** Tanlangan rang/o'lchamga mos plitka (aniq yo'q bo'lsa — shu rangdagi yoki shu o'lchamdagi). */
function choose(
  family: YardFamily,
  colorKey: string | null,
  sizeKey: string | null,
  changed: "color" | "size",
): YardProduct {
  const list = family.variants;
  return (
    list.find((v) => v.colorKey === colorKey && v.sizeKey === sizeKey) ??
    list.find((v) => (changed === "color" ? v.colorKey === colorKey : v.sizeKey === sizeKey)) ??
    (list[0] as YardProduct)
  );
}

/**
 * "Mening uyim" — hovli kalkulyatori: maydon (yoki uzunlik × eni), perimetr, zaxira, bruschatka
 * (rang + o'lcham) va bordyur → m², dona, bordyur metri, og'irlik/transport (API) va katalog
 * narxi bo'yicha jami. Natija animatsiyali chizma va oddiy tildagi tushuntirish bilan; "Buyurtma
 * berish" — hisob-kitob bilan forma (`kind: calculator`). Hisob formulalari — `lib/yard.ts`.
 */
export function YardCalculator(props: Props) {
  const { labels } = props;
  const id = useId();
  const [mode, setMode] = useState<"area" | "sides">("sides");
  const [length, setLength] = useState("12");
  const [width, setWidth] = useState("8");
  const [area, setArea] = useState("100");
  const [perimeter, setPerimeter] = useState("");
  const [waste, setWaste] = useState(String(props.wastePercent ?? DEFAULT_WASTE_PERCENT));
  const [familyKey, setFamilyKey] = useState(props.pavers[0]?.key ?? "");
  const family = props.pavers.find((f) => f.key === familyKey) ?? props.pavers[0];
  const [paverSku, setPaverSku] = useState(family?.variants[0]?.sku ?? "");
  const paver = family?.variants.find((v) => v.sku === paverSku) ?? family?.variants[0];
  const [curbSku, setCurbSku] = useState(props.curbs[0]?.sku ?? "");
  const curb = props.curbs.find((c) => c.sku === curbSku) ?? null;
  const [error, setError] = useState<YardError | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const number = (value: string | number, digits = 2) =>
    formatNumber(value, props.intlLocale, digits);
  const autoPerimeter = useMemo(() => {
    if (mode !== "sides") return null;
    const out = calculateYard({
      mode,
      length,
      width,
      waste: "0",
      paver: { unit: "m2", dims: { mm: [1000, 1000], assumedUnit: false, label: "" }, price: null },
    });
    return out.ok ? out.result.perimeter : null;
  }, [mode, length, width]);

  if (!family || !paver) {
    return <p className="rounded-3xl bg-surface p-6 text-stone-mid">{labels.empty}</p>;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paver) return;
    const out = calculateYard({
      mode,
      area,
      length,
      width,
      perimeter,
      waste,
      paver: { unit: paver.unit, dims: paver.dims, price: paver.price },
      curb: curb ? { unit: curb.unit, dims: curb.dims, price: curb.price } : null,
    });
    if (!out.ok) {
      setError(out.error);
      // Xato maydoni fokuslanadi (o'lcham xatolarida — maydon yo'q, faqat xabar)
      document.getElementById(`${id}-${out.error}`)?.focus();
      return;
    }
    setError(null);
    setLoading(true);
    // Og'irlik va transport — kompaniya sozlamasi bo'yicha (API); ishlamasa natija og'irliksiz
    let weight: CalcResult | null = null;
    if (out.result.weightArea && out.result.paverThicknessCm) {
      const response = await requestCalculation({
        area: out.result.weightArea,
        thickness: out.result.paverThicknessCm,
      });
      if (response.status === "ok") weight = response.result;
    }
    setLoading(false);
    setDone((prev) => ({ key: (prev?.key ?? 0) + 1, result: out.result, paver, curb, weight }));
  }

  const errorText = error ? labels.errors[error] : null;
  const fieldError = (name: YardError) =>
    error === name ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {};
  const money = (m: { currency: string; amount: string } | null) =>
    m ? formatMoney(m.amount, m.currency, props.intlLocale) : labels.onRequest;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
      <form
        onSubmit={onSubmit}
        noValidate
        className="grid content-start gap-5 self-start rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-black/5 sm:p-6"
      >
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{labels.mode}</legend>
          <div className="inline-flex rounded-full bg-stone-soft p-1 text-sm">
            {(["sides", "area"] as const).map((m) => (
              <label
                key={m}
                className={`cursor-pointer rounded-full px-4 py-2 font-medium transition has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                  mode === m ? "bg-surface shadow-sm" : "text-stone-mid hover:text-stone-ink"
                }`}
              >
                <input
                  type="radio"
                  name="mode"
                  value={m}
                  checked={mode === m}
                  onChange={() => setMode(m)}
                  className="sr-only"
                />
                {m === "sides" ? labels.modeSides : labels.modeArea}
              </label>
            ))}
          </div>
        </fieldset>

        {mode === "sides" ? (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor={`${id}-length`} className="mb-1 block text-sm font-medium">
                {labels.length}
              </label>
              <input
                id={`${id}-length`}
                inputMode="decimal"
                value={length}
                onChange={(e) => setLength(e.target.value)}
                className="field"
                {...fieldError("length")}
              />
            </div>
            <div>
              <label htmlFor={`${id}-width`} className="mb-1 block text-sm font-medium">
                {labels.width}
              </label>
              <input
                id={`${id}-width`}
                inputMode="decimal"
                value={width}
                onChange={(e) => setWidth(e.target.value)}
                className="field"
                {...fieldError("width")}
              />
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor={`${id}-area`} className="mb-1 block text-sm font-medium">
              {labels.area}
            </label>
            <input
              id={`${id}-area`}
              inputMode="decimal"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="field"
              {...fieldError("area")}
            />
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${id}-perimeter`} className="mb-1 block text-sm font-medium">
              {labels.perimeter}
            </label>
            <input
              id={`${id}-perimeter`}
              inputMode="decimal"
              value={perimeter}
              placeholder={autoPerimeter ? number(autoPerimeter) : ""}
              onChange={(e) => setPerimeter(e.target.value)}
              aria-describedby={`${id}-perimeter-hint`}
              className="field"
              {...fieldError("perimeter")}
            />
            <p id={`${id}-perimeter-hint`} className="mt-1 text-xs text-stone-mid">
              {autoPerimeter && !perimeter.trim()
                ? format(labels.perimeterAuto, { value: number(autoPerimeter) })
                : labels.perimeterHint}
            </p>
          </div>
          <div>
            <label htmlFor={`${id}-waste`} className="mb-1 block text-sm font-medium">
              {labels.waste}
            </label>
            <input
              id={`${id}-waste`}
              inputMode="decimal"
              value={waste}
              onChange={(e) => setWaste(e.target.value)}
              aria-describedby={`${id}-waste-hint`}
              className="field"
              {...fieldError("waste")}
            />
            <p id={`${id}-waste-hint`} className="mt-1 text-xs text-stone-mid">
              {labels.wasteHint}
            </p>
          </div>
        </div>

        <div className="grid gap-3 rounded-2xl bg-stone-paper p-4 ring-1 ring-black/5">
          <div>
            {props.pavers.length > 1 ? (
              <label htmlFor={`${id}-family`} className="mb-1 block text-sm font-medium">
                {labels.paver}
              </label>
            ) : (
              <p className="mb-1 text-sm font-medium">{labels.paver}</p>
            )}
            {props.pavers.length > 1 ? (
              <select
                id={`${id}-family`}
                value={family.key}
                onChange={(e) => {
                  const next = props.pavers.find((f) => f.key === e.target.value);
                  setFamilyKey(e.target.value);
                  setPaverSku(next?.variants[0]?.sku ?? "");
                }}
                className="field"
              >
                {props.pavers.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.name}
                  </option>
                ))}
              </select>
            ) : (
              <p className="font-serif text-2xl font-medium">{family.name}</p>
            )}
          </div>
          {family.colors.length ? (
            <div role="group" aria-label={props.variantLabels.color}>
              <p className="mb-1.5 text-xs text-stone-mid">
                {props.variantLabels.color}:{" "}
                <span className="font-medium text-stone-ink">
                  {family.colors.find((c) => c.key === paver.colorKey)?.label}
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                {family.colors.map((color) => {
                  const active = color.key === paver.colorKey;
                  const available = family.variants.some(
                    (v) => v.colorKey === color.key && v.sizeKey === paver.sizeKey,
                  );
                  return (
                    <button
                      key={color.key}
                      type="button"
                      aria-pressed={active}
                      aria-label={color.label}
                      title={color.label}
                      onClick={() =>
                        setPaverSku(choose(family, color.key, paver.sizeKey, "color").sku)
                      }
                      className={`grid size-9 place-items-center rounded-full transition ${
                        active
                          ? "ring-2 ring-accent ring-offset-2 ring-offset-stone-paper"
                          : "ring-1 ring-stone-mid/30 hover:ring-stone-mid/60"
                      } ${available ? "" : "opacity-45"}`}
                    >
                      <span
                        aria-hidden
                        className="size-7 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]"
                        style={{ background: color.hex }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          {family.sizes.length ? (
            <div role="group" aria-label={props.variantLabels.sizeMm}>
              <p className="mb-1.5 text-xs text-stone-mid">{props.variantLabels.sizeMm}</p>
              <div className="flex flex-wrap gap-1.5">
                {family.sizes.map((size) => {
                  const active = size.key === paver.sizeKey;
                  const available = family.variants.some(
                    (v) => v.sizeKey === size.key && v.colorKey === paver.colorKey,
                  );
                  return (
                    <button
                      key={size.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setPaverSku(choose(family, paver.colorKey, size.key, "size").sku)
                      }
                      className={`rounded-full px-3 py-1.5 text-xs font-medium tabular-nums transition ${
                        active
                          ? "bg-stone-ink text-stone-paper"
                          : "bg-surface text-stone-ink ring-1 ring-black/5 hover:bg-stone-soft"
                      } ${available ? "" : "opacity-50 line-through"}`}
                    >
                      {size.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : family.variants.length > 1 ? (
            <select
              aria-label={labels.paver}
              value={paver.sku}
              onChange={(e) => setPaverSku(e.target.value)}
              className="field"
            >
              {family.variants.map((v) => (
                <option key={v.sku} value={v.sku}>
                  {v.label}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        <div>
          <label htmlFor={`${id}-curb`} className="mb-1 block text-sm font-medium">
            {labels.curb}
          </label>
          <select
            id={`${id}-curb`}
            value={curbSku}
            onChange={(e) => setCurbSku(e.target.value)}
            className="field"
          >
            <option value="">{labels.noCurb}</option>
            {props.curbs.map((c) => (
              <option key={c.sku} value={c.sku}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <button type="submit" className="btn-primary" disabled={loading}>
          {loading ? labels.calculating : labels.calculate}
        </button>
        {errorText ? (
          <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">
            {errorText}
          </p>
        ) : null}
      </form>

      <div aria-live="polite" className="grid content-start gap-5">
        {done ? (
          <YardOutcome done={done} props={props} number={number} money={money} />
        ) : (
          <div className="overflow-hidden rounded-3xl bg-ink p-5 text-white sm:p-6">
            <YardPlot
              key={`preview-${paver.sku}-${curbSku ? 1 : 0}`}
              width={mode === "sides" ? Number(length.replace(",", ".")) || 1 : 1}
              height={mode === "sides" ? Number(width.replace(",", ".")) || 1 : 1}
              color={paver.colorHex ?? "#b9b2a7"}
              ratio={paver.ratio}
              curb={Boolean(curb)}
              label={format(labels.plotLabel, {
                w: mode === "sides" ? length : "√" + area,
                h: mode === "sides" ? width : "√" + area,
              })}
            />
            <p className="mt-4 max-w-sm font-serif text-2xl leading-snug">{labels.title}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function YardOutcome({
  done,
  props,
  number,
  money,
}: {
  done: Done;
  props: Props;
  number: (value: string | number, digits?: number) => string;
  money: (m: { currency: string; amount: string } | null) => string;
}) {
  const { labels, calcLabels } = props;
  const { result: r, paver, curb, weight } = done;
  const vehicle = weight ? vehicleLabel(weight.vehicle, calcLabels.vehicleNames) : null;
  const transport = weight
    ? [
        `${number(weight.pallets, 0)} × ${calcLabels.pallets.toLowerCase()}`,
        vehicle ? `${number(weight.vehicles_needed, 0)} × ${vehicle}` : null,
      ]
        .filter(Boolean)
        .join(", ")
    : null;
  const totalText = r.total ? money(r.total) : null;
  const sizeText = paver.dims.label;
  const explanation = [
    format(labels.explainArea, {
      net: number(r.netArea),
      waste: number(r.wastePercent),
      order: number(r.orderArea),
    }),
    format(labels.explainPieces, {
      size: sizeText,
      perM2: number(r.piecesPerM2),
      pieces: number(r.paverPieces, 0),
    }),
    curb && r.perimeter && r.curbPieces && r.curbPieces !== "0"
      ? format(labels.explainCurb, {
          perimeter: number(r.perimeter),
          piece: number(r.curbPieceM ?? "0"),
          curbPieces: number(r.curbPieces, 0),
          curbMetres: number(r.curbMetres ?? "0"),
        })
      : null,
    weight && transport
      ? format(labels.explainWeight, { weight: number(weight.weight_kg, 0), transport })
      : null,
    totalText
      ? format(labels.explainTotal, { total: totalText })
      : r.paverCost || r.curbCost
        ? labels.explainPartial
        : null,
    paver.dims.assumedUnit || curb?.dims.assumedUnit ? labels.explainAssumed : null,
  ].filter((line): line is string => Boolean(line));

  const stats: [string, string, string?][] = [
    [labels.net, `${number(r.netArea)} ${props.m2Label}`],
    [labels.order, `${number(r.orderArea)} ${props.m2Label}`],
    [labels.perM2, `${number(r.piecesPerM2)} ${labels.pcs}`],
    [labels.pieces, `${number(r.paverPieces, 0)} ${labels.pcs}`],
    ...(curb && r.curbPieces
      ? ([
          [
            labels.curbPieces,
            `${number(r.curbPieces, 0)} ${labels.pcs}`,
            `${number(r.curbMetres ?? "0")} ${props.mLabel}`,
          ],
        ] as [string, string, string][])
      : []),
    ...(weight
      ? ([
          [
            labels.weight,
            `${number(weight.weight_kg, 0)} ${props.kgLabel}`,
            transport ?? undefined,
          ],
        ] as [string, string, string?][])
      : []),
  ];

  return (
    <>
      <div className="overflow-hidden rounded-3xl bg-ink p-5 text-white sm:p-6">
        <YardPlot
          key={done.key}
          width={r.plot.w}
          height={r.plot.h}
          color={paver.colorHex ?? "#b9b2a7"}
          ratio={paver.ratio}
          curb={Boolean(curb && r.curbPieces && r.curbPieces !== "0")}
          label={format(labels.plotLabel, { w: number(r.plot.w), h: number(r.plot.h) })}
        />
        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          {stats.map(([label, value, sub]) => (
            <div key={label}>
              <dt className="text-xs text-white/65">{label}</dt>
              <dd className="text-lg font-semibold">
                <CountUp
                  key={`${done.key}-${value}`}
                  value={value}
                  locale={props.intlLocale}
                  duration={900}
                />
              </dd>
              {sub ? <dd className="text-xs text-white/65">{sub}</dd> : null}
            </div>
          ))}
        </dl>
        <dl className="mt-5 grid gap-1.5 border-t border-white/15 pt-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-white/70">
              {labels.paverCost} · {paver.name}
            </dt>
            <dd className="shrink-0 text-right">{money(r.paverCost)}</dd>
          </div>
          {curb ? (
            <div className="flex justify-between gap-4">
              <dt className="text-white/70">
                {labels.curbCost} · {curb.name}
              </dt>
              <dd className="shrink-0 text-right">{money(r.curbCost)}</dd>
            </div>
          ) : null}
          <div className="mt-2 flex items-baseline justify-between gap-4">
            <dt className="text-white/70">{labels.total}</dt>
            <dd className="font-serif text-3xl font-semibold text-accent-light">
              {totalText ?? labels.onRequest}
            </dd>
          </div>
          <dd className="text-xs text-white/60">{labels.priceNote}</dd>
        </dl>
      </div>

      <section className="rounded-3xl bg-stone-paper p-5 ring-1 ring-black/5 sm:p-6">
        <h4 className="mb-2 font-semibold">{labels.explainTitle}</h4>
        <ol className="grid list-decimal gap-1.5 pl-5 text-sm leading-relaxed text-stone-dark">
          {explanation.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </section>

      <div className="rounded-3xl bg-surface p-5 shadow-sm ring-1 ring-black/5 sm:p-6">
        <p className="mb-3 font-semibold">{labels.orderTitle}</p>
        <LeadForm
          key={done.key}
          lang={props.lang}
          labels={props.formLabels}
          kind="calculator"
          productSkus={[paver.sku, ...(curb ? [curb.sku] : [])]}
          quantity={r.orderArea}
          submitLabel={labels.orderCta}
          fields={["city", "message"]}
          extraMessage={format(labels.messageTemplate, {
            net: r.netArea,
            waste: r.wastePercent,
            order: r.orderArea,
            paver: paver.name,
            pieces: r.paverPieces,
            curb: curb?.name ?? labels.noCurb,
            curbPieces: r.curbPieces ?? "0",
            curbMetres: r.curbMetres ?? "0",
            weight: weight?.weight_kg ?? "—",
            total: totalText ?? labels.onRequest,
          })}
        />
      </div>
    </>
  );
}
