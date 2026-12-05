"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";

import type { FamilyView, VariantView } from "@/lib/catalogView";
import { format, type Dictionary } from "@/lib/i18n";

import { PaverPattern } from "./PaverPattern";

export interface FamilyCardLabels {
  variants: Dictionary["variants"];
  inStock: string;
  onOrder: string;
  details: string;
}

/** Tanlangan rang/o'lchamga mos variant (aniq mos bo'lmasa — shu rangdagi, so'ng shu o'lchamdagi). */
export function chooseVariant(
  family: FamilyView,
  current: VariantView,
  change: { colorKey?: string | null; sizeKey?: string | null },
): VariantView {
  const colorKey = change.colorKey !== undefined ? change.colorKey : current.colorKey;
  const sizeKey = change.sizeKey !== undefined ? change.sizeKey : current.sizeKey;
  const list = family.variants;
  return (
    list.find((v) => v.colorKey === colorKey && v.sizeKey === sizeKey) ??
    (change.colorKey !== undefined ? list.find((v) => v.colorKey === colorKey) : undefined) ??
    (change.sizeKey !== undefined ? list.find((v) => v.sizeKey === sizeKey) : undefined) ??
    current
  );
}

/** Variant surati yoki (surat yo'q) kategoriya surati + tanlangan rangdagi terish sxemasi. */
export function VariantMedia({
  variant,
  labels,
}: {
  variant: VariantView;
  labels: Dictionary["variants"];
}) {
  const photo = variant.photos[0];
  const patternLabel = format(labels.patternAlt, { name: variant.name, variant: variant.label });
  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={photo}
        src={photo}
        alt={variant.name}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 size-full object-cover transition duration-500 group-hover:scale-105"
      />
    );
  }
  return (
    <>
      {variant.fallback ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={variant.fallback.src}
          alt={variant.colorHex ? "" : variant.name}
          width={variant.fallback.width}
          height={variant.fallback.height}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full object-cover object-[50%_62%] transition duration-500 group-hover:scale-105"
        />
      ) : variant.colorHex ? null : (
        <span aria-hidden className="granite absolute inset-0" />
      )}
      {variant.colorHex ? (
        variant.fallback ? (
          <span className="absolute bottom-3 right-3 block size-[38%] overflow-hidden rounded-xl shadow-lg ring-2 ring-surface/90">
            <PaverPattern
              key={variant.sku}
              color={variant.colorHex}
              ratio={variant.ratio ?? 2}
              label={patternLabel}
              className="size-full animate-[fade-in_0.4s_ease-out]"
            />
          </span>
        ) : (
          <PaverPattern
            key={variant.sku}
            color={variant.colorHex}
            ratio={variant.ratio ?? 2}
            label={patternLabel}
            className="absolute inset-0 size-full"
          />
        )
      ) : null}
    </>
  );
}

/** Rang namunalari va o'lcham tugmalari (tanlov holati — ota komponentda). */
export function VariantPicker({
  family,
  selected,
  onSelect,
  labels,
  compact = false,
}: {
  family: FamilyView;
  selected: VariantView;
  onSelect: (variant: VariantView) => void;
  labels: Dictionary["variants"];
  compact?: boolean;
}) {
  const exists = (colorKey: string | null, sizeKey: string | null) =>
    family.variants.some(
      (v) =>
        (colorKey === null || v.colorKey === colorKey) &&
        (sizeKey === null || v.sizeKey === sizeKey),
    );
  const colorName = family.colors.find((c) => c.key === selected.colorKey)?.label;
  // Rang ham, o'lcham ham yo'q oila (masalan, qalinlik bo'yicha) — oddiy variant tugmalari
  const plain = !family.colors.length && !family.sizes.length;
  return (
    <div className={compact ? "grid gap-2.5" : "grid gap-4"}>
      {family.colors.length ? (
        <div role="group" aria-label={labels.color}>
          <p className="mb-1.5 text-xs text-stone-mid">
            {labels.color}: <span className="font-medium text-stone-ink">{colorName}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {family.colors.map((color) => {
              const active = color.key === selected.colorKey;
              const available = exists(color.key, selected.sizeKey);
              return (
                <button
                  key={color.key}
                  type="button"
                  aria-pressed={active}
                  aria-label={color.label}
                  title={color.label}
                  onClick={() => onSelect(chooseVariant(family, selected, { colorKey: color.key }))}
                  className={`relative grid size-8 place-items-center rounded-full transition ${
                    active
                      ? "ring-2 ring-accent ring-offset-2 ring-offset-surface"
                      : "ring-1 ring-stone-mid/30 hover:ring-stone-mid/60"
                  } ${available ? "" : "opacity-45"}`}
                >
                  <span
                    aria-hidden
                    className="size-6 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]"
                    style={{ background: color.hex } as CSSProperties}
                  />
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {family.sizes.length || plain ? (
        <div role="group" aria-label={labels.size}>
          {family.sizes.length ? (
            <p className="mb-1.5 text-xs text-stone-mid">{labels.sizeMm}</p>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {(plain
              ? family.variants.map((v) => ({ key: v.sku, label: v.label, variant: v }))
              : family.sizes.map((s) => ({ key: s.key, label: s.label, variant: null }))
            ).map((chip) => {
              const active = chip.variant
                ? chip.variant.sku === selected.sku
                : chip.key === selected.sizeKey;
              const available = chip.variant ? true : exists(selected.colorKey, chip.key);
              return (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onSelect(chip.variant ?? chooseVariant(family, selected, { sizeKey: chip.key }))
                  }
                  className={`rounded-full px-3 py-1.5 text-xs font-medium tabular-nums transition ${
                    active
                      ? "bg-stone-ink text-stone-paper"
                      : "bg-stone-soft text-stone-ink hover:bg-stone-mid/20"
                  } ${available ? "" : "opacity-50 line-through decoration-stone-mid/60"}`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Katalog kartasi: bir mahsulotning barcha rang va o'lcham variantlari bitta kartada. Tanlov
 * surat (yoki terish sxemasi), narx va havolani almashtiradi. JS'siz — birinchi variant.
 */
export function ProductFamilyCard({
  family,
  labels,
  order = 0,
}: {
  family: FamilyView;
  labels: FamilyCardLabels;
  order?: number;
}) {
  const [selected, setSelected] = useState<VariantView>(() => family.variants[0] as VariantView);
  return (
    <article
      data-reveal
      style={{ "--d": order % 3 } as CSSProperties}
      className="group flex flex-col overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-black/5 transition hover:shadow-md"
    >
      <Link
        href={selected.href}
        className="relative block aspect-[4/3] overflow-hidden bg-stone-soft"
      >
        <VariantMedia variant={selected} labels={labels.variants} />
        {selected.availability ? (
          <span className="absolute left-3 top-3 rounded-full bg-surface/90 px-2.5 py-1 text-xs font-medium">
            {selected.availability === "in_stock" ? labels.inStock : labels.onOrder}
          </span>
        ) : null}
        <span className="absolute right-3 top-3 rounded-full bg-ink/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
          {format(labels.variants.count, { n: family.variants.length })}
        </span>
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="text-lg font-semibold leading-snug">
            <Link href={selected.href}>{family.name}</Link>
          </h3>
          <p className="mt-0.5 text-sm text-stone-mid" aria-live="polite">
            {selected.label}
            {selected.note ? ` · ${selected.note}` : ""}
          </p>
        </div>
        <VariantPicker
          family={family}
          selected={selected}
          onSelect={setSelected}
          labels={labels.variants}
          compact
        />
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <p className="font-semibold text-accent-dark" aria-live="polite">
            {selected.priceText ?? labels.variants.onRequest}
          </p>
          <Link href={selected.href} className="shrink-0 text-sm font-medium underline">
            {labels.details}
          </Link>
        </div>
      </div>
    </article>
  );
}
