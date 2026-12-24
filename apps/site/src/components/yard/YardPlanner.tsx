"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";

import { currentAttribution, readConsent, trackLead } from "@/lib/browser";
import { publicApiUrl, publicTenantSlug } from "@/lib/config";
import { formatNumber } from "@/lib/content";
import { fill, formatMoney, shortRef } from "@/lib/furniture";
import type { YardDictionary } from "@/lib/i18n/yard";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locales";
import {
  EMPTY_DRAFT,
  buildSubmitPayload,
  displayCurrency,
  estimateKey,
  hasSize,
  requestEstimate,
  submitYard,
  telegramLaunch,
  validateContact,
  zonePayload,
  type TelegramLaunch,
  type YardConfig,
  type YardError,
  type YardEstimate,
  type YardZone,
  type ZoneDraft,
} from "@/lib/yard";

import { ZoneIcon } from "./ZoneIcon";

interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
  close: () => void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

const TELEGRAM_SDK = "https://telegram.org/js/telegram-web-app.js";

/**
 * Ochilish manzili (query + hash) birinchi o'qilganda eslab qolinadi: Telegram SDK keyin hash'ni
 * o'zgartirsa ham imzolangan `initData` yo'qolmaydi. Serverda — bo'sh (oddiy tashrif).
 */
let launchSnapshot: string | null = null;
function readLaunch(): string {
  launchSnapshot ??= `${window.location.search}\n${window.location.hash}`;
  return launchSnapshot;
}
const noopSubscribe = () => () => {};

type Step = "zones" | "sizes" | "send";
type EstimateState =
  | { state: "idle" }
  | { state: "loading"; estimate: YardEstimate | null }
  | { state: "ready"; estimate: YardEstimate }
  | { state: "error"; error: YardError; estimate: YardEstimate | null };

export interface YardPlannerProps {
  lang: Locale;
  config: YardConfig;
  dict: YardDictionary;
}

/**
 * «Mening hovlim»: 3 qadam — joy → o'lcham va tosh (jonli smeta) → smeta va yuborish.
 * Bot ichida (Mini App) ochilganda imzolangan `initData` yuboriladi va smeta PDF chatga keladi.
 */
export function YardPlanner({ lang, config, dict }: YardPlannerProps) {
  const id = useId();
  const intl = INTL_LOCALE[lang];
  const [step, setStep] = useState<Step>("zones");
  const [selected, setSelected] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, ZoneDraft>>({});
  const [estimate, setEstimate] = useState<EstimateState>({ state: "idle" });
  const launch = useSyncExternalStore(noopSubscribe, readLaunch, () => "");
  const telegram = useMemo<TelegramLaunch | null>(() => {
    const [search = "", hash = ""] = launch.split("\n");
    return telegramLaunch(search, hash);
  }, [launch]);
  const [zonesError, setZonesError] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Bot ichida ochilganmi: Telegram SDK faqat shu holda yuklanadi (oddiy tashrifchiga keraksiz).
  useEffect(() => {
    if (!telegram) return;
    document.documentElement.dataset.tg = "1";
    const script = document.createElement("script");
    script.src = TELEGRAM_SDK;
    script.async = true;
    script.onload = () => {
      window.Telegram?.WebApp?.ready();
      window.Telegram?.WebApp?.expand();
    };
    document.head.appendChild(script);
  }, [telegram]);

  const zones = useMemo(
    () => config.zones.filter((zone) => selected.includes(zone.code)),
    [config.zones, selected],
  );
  const payload = useMemo(
    () => zones.map((zone) => zonePayload(zone.code, zone.kind, drafts[zone.code] ?? EMPTY_DRAFT)),
    [zones, drafts],
  );
  const key = estimateKey(payload);

  // Jonli smeta: o'lcham yoki tosh o'zgarsa 400 ms dan keyin qayta hisoblanadi.
  useEffect(() => {
    if (step === "zones" || payload.length === 0) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setEstimate((prev) => ({
        state: "loading",
        estimate: "estimate" in prev ? prev.estimate : null,
      }));
      try {
        const result = await requestEstimate(publicApiUrl, publicTenantSlug, lang, payload, {
          signal: controller.signal,
        });
        setEstimate((prev) =>
          result.ok
            ? { state: "ready", estimate: result.estimate }
            : {
                state: "error",
                error: result.error,
                estimate: "estimate" in prev ? prev.estimate : null,
              },
        );
      } catch {
        // bekor qilingan so'rov — yangisi yuborilgan
      }
    }, 400);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
    // `key` — payload'ning barqaror ko'rinishi (har renderda yangi massiv emas).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, step, lang]);

  function go(next: Step) {
    setStep(next);
    window.requestAnimationFrame(() => {
      headingRef.current?.focus();
      headingRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }

  function toggle(code: string) {
    setZonesError(false);
    setSelected((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  }

  function update(code: string, patch: Partial<ZoneDraft>) {
    setDrafts((prev) => ({ ...prev, [code]: { ...(prev[code] ?? EMPTY_DRAFT), ...patch } }));
  }

  const current = "estimate" in estimate ? estimate.estimate : null;
  const stepIndex = step === "zones" ? 0 : step === "sizes" ? 1 : 2;
  const stepNames = [dict.steps.zones, dict.steps.sizes, dict.steps.send];

  return (
    <div className="yard grid gap-6">
      <ol className="flex gap-2 text-sm" data-print-hide aria-label={dict.eyebrow}>
        {stepNames.map((name, i) => (
          <li
            key={name}
            aria-current={i === stepIndex ? "step" : undefined}
            className={`flex flex-1 items-center gap-2 rounded-full border px-3 py-2 ${
              i === stepIndex
                ? "border-bronze bg-bronze text-white"
                : i < stepIndex
                  ? "border-bronze/40 text-stone-ink"
                  : "border-stone-mid/25 text-stone-mid"
            }`}
          >
            <span className="font-display font-bold tabular-nums">{i + 1}</span>
            <span className="truncate">{name}</span>
          </li>
        ))}
      </ol>

      {step === "zones" ? (
        <section aria-labelledby={`${id}-zones`} className="grid gap-4">
          <div>
            <h2
              id={`${id}-zones`}
              ref={headingRef}
              tabIndex={-1}
              className="display text-3xl outline-none sm:text-4xl"
            >
              {dict.zones.heading}
            </h2>
            <p className="mt-2 text-stone-mid">{dict.zones.hint}</p>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {config.zones.map((zone) => {
              const on = selected.includes(zone.code);
              return (
                <li key={zone.code}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(zone.code)}
                    className={`group flex h-full w-full flex-col items-start gap-3 rounded-2xl border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      on
                        ? "border-bronze bg-bronze/10 ring-2 ring-bronze"
                        : "border-stone-mid/20 bg-surface hover:border-bronze/50"
                    }`}
                  >
                    <span className="flex w-full items-start justify-between">
                      <ZoneIcon code={zone.code} kind={zone.kind} />
                      <span
                        aria-hidden="true"
                        className={`grid size-6 place-items-center rounded-full border text-xs ${
                          on ? "border-bronze bg-bronze text-white" : "border-stone-mid/40"
                        }`}
                      >
                        {on ? "✓" : ""}
                      </span>
                    </span>
                    <span className="font-semibold leading-snug text-stone-ink">{zone.name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {zonesError ? (
            <p role="alert" className="text-sm font-medium text-danger">
              {dict.zones.none}
            </p>
          ) : null}
          <div className="sticky bottom-3 z-10 flex justify-end">
            <button
              type="button"
              className="btn-primary w-full shadow-lg sm:w-auto"
              onClick={() => (selected.length ? go("sizes") : setZonesError(true))}
            >
              {fill(dict.zones.next, { count: selected.length })}
            </button>
          </div>
        </section>
      ) : null}

      {step === "sizes" ? (
        <section aria-labelledby={`${id}-sizes`} className="grid gap-4">
          <div>
            <h2
              id={`${id}-sizes`}
              ref={headingRef}
              tabIndex={-1}
              className="display text-3xl outline-none sm:text-4xl"
            >
              {dict.sizes.heading}
            </h2>
            <p className="mt-2 text-stone-mid">{dict.sizes.hint}</p>
          </div>
          {zones.map((zone) => (
            <ZoneCard
              key={zone.code}
              zone={zone}
              draft={drafts[zone.code] ?? EMPTY_DRAFT}
              onChange={(patch) => update(zone.code, patch)}
              result={current?.zones.find((z) => z.code === zone.code) ?? null}
              dict={dict}
              intl={intl}
            />
          ))}
          <p className="text-sm text-stone-mid">{dict.sizes.unknownSize}</p>
          <div className="sticky bottom-3 z-10 grid gap-3 rounded-2xl border border-stone-mid/15 bg-surface/95 p-3 shadow-lg backdrop-blur sm:flex sm:items-center sm:justify-between">
            <TotalLine estimate={estimate} dict={dict} intl={intl} />
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-ghost text-stone-ink"
                onClick={() => go("zones")}
              >
                {dict.sizes.back}
              </button>
              <button type="button" className="btn-primary flex-1" onClick={() => go("send")}>
                {dict.sizes.next}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {step === "send" ? (
        <SendStep
          lang={lang}
          zones={zones}
          payload={payload}
          estimate={estimate}
          config={config}
          dict={dict}
          intl={intl}
          telegram={telegram}
          headingRef={headingRef}
          onBack={() => go("sizes")}
        />
      ) : null}
    </div>
  );
}

// --- O'lcham va tosh -----------------------------------------------------------------------------

/** Raqam tilga mos: o'zbekchada "7 776,5" (brauzer ICU'siga bog'liq emas). */
function number(value: string | null, intl: string): string {
  return value === null ? "—" : formatNumber(value, intl, 2);
}

/** Zona o'lchami: miqdor (tosh tanlangan bo'lsa) yoki o'lchangan maydon / uzunlik. */
function sizeText(row: YardEstimate["zones"][number] | null | undefined, intl: string) {
  if (!row) return null;
  if (row.quantity) return `${number(row.quantity, intl)} ${row.unit ?? ""}`.trim();
  if (row.areaM2) return `${number(row.areaM2, intl)} m²`;
  if (row.lengthM) return `${number(row.lengthM, intl)} m`;
  return null;
}

/** Ro'yxatda birdaniga ko'rsatiladigan mahsulotlar soni (qolgani — "Yana N ta"). */
const PRODUCTS_SHOWN = 6;

function priceText(prices: Record<string, string>, intl: string): string | null {
  const currency = displayCurrency(prices);
  return currency ? formatMoney(prices[currency] ?? "0", currency, intl) : null;
}

function ZoneCard({
  zone,
  draft,
  onChange,
  result,
  dict,
  intl,
}: {
  zone: YardZone;
  draft: ZoneDraft;
  onChange: (patch: Partial<ZoneDraft>) => void;
  result: YardEstimate["zones"][number] | null;
  dict: YardDictionary;
  intl: string;
}) {
  const id = useId();
  const t = dict.sizes;
  const [allProducts, setAllProducts] = useState(false);
  const products = allProducts
    ? zone.products
    : zone.products.filter((p, i) => i < PRODUCTS_SHOWN || p.sku === draft.sku);
  const hiddenProducts = zone.products.length - products.length;
  const size = sizeText(result, intl);
  const input = (name: keyof ZoneDraft, label: string, mode: "decimal" | "numeric" = "decimal") => (
    <label className="grid gap-1 text-sm font-medium text-stone-dark">
      {label}
      <input
        className="field"
        inputMode={mode}
        autoComplete="off"
        maxLength={10}
        value={String(draft[name] ?? "")}
        onChange={(event) => onChange({ [name]: event.target.value })}
      />
    </label>
  );

  return (
    <fieldset className="grid gap-4 rounded-2xl border border-stone-mid/15 bg-surface p-4 sm:p-5">
      <legend className="sr-only">{zone.name}</legend>
      <div className="flex items-center gap-3">
        <ZoneIcon code={zone.code} kind={zone.kind} />
        <h3 className="text-lg font-semibold text-stone-ink">{zone.name}</h3>
      </div>

      {zone.kind === "area" ? (
        <div className="grid gap-3">
          <div role="radiogroup" aria-label={zone.name} className="flex gap-2 text-sm">
            {(["dims", "m2"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={draft.areaMode === mode}
                onClick={() => onChange({ areaMode: mode })}
                className={`rounded-full border px-3 py-1.5 ${
                  draft.areaMode === mode
                    ? "border-stone-ink bg-stone-ink text-surface"
                    : "border-stone-mid/30 text-stone-dark"
                }`}
              >
                {mode === "m2" ? t.m2 : t.dims}
              </button>
            ))}
          </div>
          {draft.areaMode === "m2" ? (
            <div className="grid grid-cols-2 gap-3">{input("area", t.area)}</div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {input("length", t.length)}
              {input("width", t.width)}
            </div>
          )}
        </div>
      ) : zone.kind === "length" ? (
        <div className="grid grid-cols-2 gap-3">{input("length", t.lengthOnly)}</div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {input("count", t.count, "numeric")}
          {input("width", t.stepWidth)}
          {input("depth", t.depth)}
        </div>
      )}

      <div className="grid gap-2">
        <p className="text-sm font-medium text-stone-dark">{t.stone}</p>
        {zone.products.length === 0 ? (
          <p className="text-sm text-stone-mid">{t.noProducts}</p>
        ) : (
          <div
            role="radiogroup"
            aria-label={`${zone.name}: ${t.stone}`}
            className="grid gap-2 sm:grid-cols-2"
          >
            {products.map((product) => {
              const on = draft.sku === product.sku;
              const price = priceText(product.priceFrom, intl);
              return (
                <label
                  key={product.sku}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition ${
                    on ? "border-bronze bg-bronze/10" : "border-stone-mid/20 hover:border-bronze/50"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${id}-sku`}
                    className="size-4 accent-[var(--color-bronze)]"
                    checked={on}
                    onChange={() => onChange({ sku: product.sku })}
                  />
                  {product.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.photo}
                      alt=""
                      loading="lazy"
                      className="size-11 shrink-0 rounded-lg object-cover"
                    />
                  ) : null}
                  <span className="grid min-w-0 gap-0.5">
                    <span className="truncate font-medium text-stone-ink">{product.name}</span>
                    <span className="text-xs text-stone-mid">
                      {[
                        product.thicknessCm
                          ? fill(t.thickness, { value: formatNumber(product.thicknessCm, intl) })
                          : null,
                        price ? `${fill(t.from, { price })} / ${product.unit}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </label>
              );
            })}
            <label
              className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 ${
                draft.sku === null ? "border-bronze bg-bronze/10" : "border-stone-mid/20"
              }`}
            >
              <input
                type="radio"
                name={`${id}-sku`}
                className="size-4 accent-[var(--color-bronze)]"
                checked={draft.sku === null}
                onChange={() => onChange({ sku: null })}
              />
              <span className="font-medium text-stone-dark">{t.managerPicks}</span>
            </label>
            {hiddenProducts > 0 ? (
              <button
                type="button"
                className="rounded-xl border border-dashed border-stone-mid/40 p-3 text-sm font-medium text-stone-dark hover:border-bronze/60"
                onClick={() => setAllProducts(true)}
              >
                {fill(t.more, { count: hiddenProducts })}
              </button>
            ) : null}
          </div>
        )}
      </div>

      {size ? (
        <p
          className="rounded-xl bg-stone-paper px-3 py-2 text-sm text-stone-ink"
          aria-live="polite"
        >
          {size}
          {result && priceText(result.total, intl)
            ? ` ≈ ${priceText(result.total, intl)}`
            : ` — ${dict.result.onRequest}`}
        </p>
      ) : null}
    </fieldset>
  );
}

function TotalLine({
  estimate,
  dict,
  intl,
}: {
  estimate: EstimateState;
  dict: YardDictionary;
  intl: string;
}) {
  const current = "estimate" in estimate ? estimate.estimate : null;
  const total = current ? priceText(current.totals, intl) : null;
  return (
    <div aria-live="polite" className="text-sm">
      {estimate.state === "loading" && !current ? (
        <span className="text-stone-mid">{dict.result.calculating}</span>
      ) : estimate.state === "error" && !current ? (
        <span className="text-danger">
          {estimate.error === "rate_limited" ? dict.result.rateLimited : dict.result.error}
        </span>
      ) : total ? (
        <span>
          <span className="text-stone-mid">{dict.result.grandTotal}: </span>
          <strong className="font-display text-xl text-stone-ink">{total}</strong>
        </span>
      ) : null}
    </div>
  );
}

// --- Smeta va yuborish ---------------------------------------------------------------------------

type SendStatus =
  | { state: "idle" | "sending" }
  | { state: "done"; reference: string; pdfSent: boolean }
  | { state: "error"; error: YardError };

function SendStep({
  lang,
  zones,
  payload,
  estimate,
  config,
  dict,
  intl,
  telegram,
  headingRef,
  onBack,
}: {
  lang: Locale;
  zones: YardZone[];
  payload: ReturnType<typeof zonePayload>[];
  estimate: EstimateState;
  config: YardConfig;
  dict: YardDictionary;
  intl: string;
  telegram: TelegramLaunch | null;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onBack: () => void;
}) {
  const id = useId();
  const [errors, setErrors] = useState<YardError[]>([]);
  const [status, setStatus] = useState<SendStatus>({ state: "idle" });
  const [measure, setMeasure] = useState(false);
  const current = "estimate" in estimate ? estimate.estimate : null;
  const currency = current ? displayCurrency(current.totals) : null;
  const missingSize = zones.some(
    (zone, i) => !hasSize(zone.kind, payload[i] ?? { code: zone.code }),
  );

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => {
      const v = data.get(name);
      return typeof v === "string" ? v : "";
    };
    if (value("website")) {
      setStatus({ state: "done", reference: "", pdfSent: false }); // bot tuzog'i
      return;
    }
    const values = {
      name: value("name"),
      phone: value("phone"),
      city: value("city"),
      message: value("message"),
      measureVisit: measure,
      consent: data.get("consent") === "on",
    };
    const invalid = validateContact(values);
    if (missingSize && !measure) invalid.push("size_required");
    setErrors(invalid);
    if (invalid.length) {
      const field = { name_required: "name", phone_invalid: "phone", consent_required: "consent" }[
        invalid[0] as "name_required"
      ];
      const element = field ? event.currentTarget.elements.namedItem(field) : null;
      if (element instanceof HTMLElement) element.focus();
      return;
    }
    setStatus({ state: "sending" });
    const result = await submitYard(
      publicApiUrl,
      publicTenantSlug,
      buildSubmitPayload(lang, payload, values, {
        attribution: currentAttribution(),
        marketingConsent: readConsent() === "granted",
        telegram,
      }),
    );
    if (result.ok) {
      trackLead(result.reference, "yard_project");
      setStatus({ state: "done", reference: result.reference, pdfSent: result.pdfSent });
    } else {
      setStatus({ state: "error", error: result.error });
    }
  }

  const has = (error: YardError) => errors.includes(error);
  const labelClass = "mb-1 block text-sm font-medium text-stone-dark";
  const errorClass = "mt-1 text-sm font-medium text-danger";
  const required = (
    <>
      <span aria-hidden="true"> *</span>
      <span className="sr-only"> ({dict.form.required})</span>
    </>
  );

  return (
    <section aria-labelledby={`${id}-result`} className="grid gap-6">
      <div>
        <h2
          id={`${id}-result`}
          ref={headingRef}
          tabIndex={-1}
          className="display text-3xl outline-none sm:text-4xl"
        >
          {dict.result.heading}
        </h2>
        <p className="mt-2 text-sm text-stone-mid">{dict.result.disclaimer}</p>
      </div>

      {/* Telefonda — kartochkalar (jadval sig'maydi); kengroq ekranda va chop etishda — jadval */}
      <ul className="grid gap-2 sm:hidden print:hidden">
        {zones.map((zone) => {
          const row = current?.zones.find((z) => z.code === zone.code);
          const amount = row && currency ? row.total[currency] : undefined;
          return (
            <li key={zone.code} className="rounded-2xl border border-stone-mid/15 bg-surface p-4">
              <p className="font-semibold text-stone-ink">{zone.name}</p>
              <p className="mt-0.5 text-sm text-stone-dark">
                {row?.product ?? dict.sizes.managerPicks}
              </p>
              <p className="mt-2 flex items-baseline justify-between gap-3 text-sm tabular-nums">
                <span className="text-stone-mid">{sizeText(row, intl) ?? dict.result.noSize}</span>
                <span className="font-semibold text-stone-ink">
                  {amount && currency ? formatMoney(amount, currency, intl) : dict.result.onRequest}
                </span>
              </p>
            </li>
          );
        })}
        {current && currency ? (
          <li className="flex items-baseline justify-between gap-3 rounded-2xl bg-stone-ink px-4 py-3 text-surface">
            <span className="text-sm">{dict.result.grandTotal}</span>
            <strong className="font-display text-xl tabular-nums">
              {formatMoney(current.totals[currency] ?? "0", currency, intl)}
            </strong>
          </li>
        ) : null}
      </ul>

      <div className="hidden overflow-x-auto rounded-2xl border border-stone-mid/15 bg-surface sm:block print:block">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-stone-mid">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">
                {dict.steps.zones}
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                {dict.result.product}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                {dict.result.quantity}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                {dict.result.total}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-mid/10">
            {zones.map((zone) => {
              const row = current?.zones.find((z) => z.code === zone.code);
              const amount = row && currency ? row.total[currency] : undefined;
              return (
                <tr key={zone.code}>
                  <td className="px-4 py-3 font-medium text-stone-ink">{zone.name}</td>
                  <td className="px-4 py-3 text-stone-dark">
                    {row?.product ?? dict.sizes.managerPicks}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {sizeText(row, intl) ?? dict.result.noSize}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {amount && currency
                      ? formatMoney(amount, currency, intl)
                      : dict.result.onRequest}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {current && currency ? (
            <tfoot>
              <tr className="border-t-2 border-stone-ink/80">
                <th scope="row" colSpan={3} className="px-4 py-3 text-right font-semibold">
                  {dict.result.grandTotal}
                </th>
                <td className="px-4 py-3 text-right font-display text-lg font-bold tabular-nums">
                  {formatMoney(current.totals[currency] ?? "0", currency, intl)}
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      {current ? (
        <ul className="grid gap-1 text-sm text-stone-dark">
          {current.pricePartial ? <li>• {dict.result.partial}</li> : null}
          {current.weightKg ? (
            <li>
              •{" "}
              {[
                fill(dict.result.weight, { weight: number(current.weightKg, intl) }),
                fill(dict.result.pallets, { count: current.pallets }),
                current.vehicle
                  ? fill(dict.result.vehicle, {
                      name: dict.vehicles[current.vehicle] ?? current.vehicle,
                    }) +
                    (current.vehiclesNeeded > 1
                      ? ` × ${fill(dict.result.vehicles, { count: current.vehiclesNeeded })}`
                      : "")
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </li>
          ) : null}
          {current.weightKg && current.weightPartial ? (
            <li>• {dict.result.weightPartial}</li>
          ) : null}
          {Number(current.wastePct) > 0 ? (
            <li>• {fill(dict.result.waste, { pct: current.wastePct })}</li>
          ) : null}
        </ul>
      ) : estimate.state === "error" ? (
        <p className="text-sm text-danger">{dict.result.error}</p>
      ) : (
        <p className="text-sm text-stone-mid">{dict.result.calculating}</p>
      )}

      {status.state === "done" ? (
        <div role="status" className="grid gap-3 rounded-2xl bg-bronze/10 p-5 text-stone-ink">
          <p className="font-display text-2xl font-bold">{dict.done.title}</p>
          <p>{dict.done.text}</p>
          {status.reference ? (
            <p className="text-sm text-stone-mid">
              {fill(dict.done.reference, { ref: shortRef(status.reference) })}
            </p>
          ) : null}
          {status.pdfSent ? <p className="font-medium">{dict.done.pdfSent}</p> : null}
          <div className="flex flex-wrap gap-2" data-print-hide>
            {telegram ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => window.Telegram?.WebApp?.close()}
              >
                {dict.done.close}
              </button>
            ) : (
              <button
                type="button"
                className="btn-ghost text-stone-ink"
                onClick={() => window.print()}
              >
                {dict.done.print}
              </button>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="grid gap-4" data-print-hide>
          <h3 className="text-xl font-semibold text-stone-ink">{dict.form.heading}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-name`} className={labelClass}>
                {dict.form.name}
                {required}
              </label>
              <input
                id={`${id}-name`}
                name="name"
                autoComplete="name"
                maxLength={300}
                required
                className="field"
                aria-invalid={has("name_required") || undefined}
                aria-describedby={has("name_required") ? `${id}-name-error` : undefined}
              />
              {has("name_required") ? (
                <p id={`${id}-name-error`} className={errorClass}>
                  {dict.form.errors.name_required}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor={`${id}-phone`} className={labelClass}>
                {dict.form.phone}
                {required}
              </label>
              <input
                id={`${id}-phone`}
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={40}
                required
                className="field"
                aria-invalid={has("phone_invalid") || undefined}
                aria-describedby={`${id}-phone-hint${has("phone_invalid") ? ` ${id}-phone-error` : ""}`}
              />
              <p id={`${id}-phone-hint`} className="mt-1 text-xs text-stone-mid">
                {dict.form.phoneHint}
              </p>
              {has("phone_invalid") ? (
                <p id={`${id}-phone-error`} className={errorClass}>
                  {dict.form.errors.phone_invalid}
                </p>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={`${id}-city`} className={labelClass}>
                {dict.form.city}
              </label>
              <input
                id={`${id}-city`}
                name="city"
                autoComplete="address-level2"
                maxLength={300}
                className="field"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor={`${id}-message`} className={labelClass}>
                {dict.form.message}
              </label>
              <textarea
                id={`${id}-message`}
                name="message"
                rows={2}
                maxLength={2000}
                className="field"
              />
            </div>
          </div>

          {config.measureVisit ? (
            <label className="flex items-start gap-3 rounded-xl border border-stone-mid/20 p-3">
              <input
                type="checkbox"
                name="measure"
                className="mt-1 size-4 accent-[var(--color-bronze)]"
                checked={measure}
                onChange={(event) => {
                  setMeasure(event.target.checked);
                  setErrors((prev) => prev.filter((e) => e !== "size_required"));
                }}
              />
              <span>
                <span className="block font-medium text-stone-ink">{dict.form.measure}</span>
                <span className="block text-sm text-stone-mid">{dict.form.measureHint}</span>
              </span>
            </label>
          ) : null}
          {has("size_required") ? (
            <p role="alert" className={errorClass}>
              {dict.form.errors.size_required}
            </p>
          ) : null}

          <div>
            <label className="flex items-start gap-3 text-sm text-stone-dark">
              <input
                type="checkbox"
                name="consent"
                className="mt-0.5 size-4 accent-[var(--color-bronze)]"
                aria-invalid={has("consent_required") || undefined}
              />
              <span>
                {dict.form.consent} —{" "}
                <Link
                  href={`/${lang}/privacy`}
                  target="_blank"
                  rel="noopener"
                  className="underline"
                >
                  {dict.form.privacy}
                </Link>
              </span>
            </label>
            {has("consent_required") ? (
              <p className={errorClass}>{dict.form.errors.consent_required}</p>
            ) : null}
          </div>

          <div className="hp" aria-hidden="true">
            <label>
              Website
              <input name="website" tabIndex={-1} autoComplete="off" />
            </label>
          </div>

          {status.state === "error" ? (
            <p role="alert" className={errorClass}>
              {dict.form.errors[status.error]}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost text-stone-ink" onClick={onBack}>
              {dict.form.back}
            </button>
            <button
              type="submit"
              className="btn-primary flex-1 sm:flex-none"
              disabled={status.state === "sending"}
            >
              {status.state === "sending" ? dict.form.sending : dict.form.submit}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
