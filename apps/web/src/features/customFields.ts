"use client";

import { useResourceAll } from "@/api/hooks";
import type { CustomField } from "@/api/types";
import type { FormField, FormValues } from "@/components/data/fields";
import type { UiLang } from "@/lib/money";
import { isRecord, localized } from "@/lib/utils";

export const CF_PREFIX = "cf__";

/** Sozlanadigan maydonlar ta'riflari (`/custom-fields?entity=`). */
export function useCustomFieldDefs(entity: string) {
  return useResourceAll("custom-fields", { entity });
}

function optionValue(option: unknown): string | null {
  if (typeof option === "string") return option;
  if (isRecord(option)) {
    const v = option.value ?? option.code ?? option.key;
    return typeof v === "string" ? v : null;
  }
  return null;
}

function optionLabel(option: unknown, lang: UiLang): string | null {
  if (typeof option === "string") return option;
  if (isRecord(option))
    return localized(option.label ?? option.name, lang, optionValue(option) ?? "");
  return null;
}

/** Ta'riflardan forma maydonlari (nomi `cf__<key>`). */
export function customFormFields(
  defs: readonly CustomField[] | undefined,
  lang: UiLang,
): FormField[] {
  return [...(defs ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((def): FormField => {
      const name = `${CF_PREFIX}${def.key ?? ""}`;
      const labelText = localized(def.label, lang, def.key ?? "");
      const base = { name, labelText, required: Boolean(def.required) };
      switch (def.field_type) {
        case "number":
          return { ...base, kind: "decimal" };
        case "bool":
          return { ...base, kind: "bool" };
        case "date":
          return { ...base, kind: "date" };
        case "multiselect":
          return { ...base, kind: "tags" };
        case "select": {
          const options = (def.options ?? [])
            .map(optionValue)
            .filter((v): v is string => Boolean(v));
          const optionLabels = Object.fromEntries(
            (def.options ?? []).map((o) => [optionValue(o) ?? "", optionLabel(o, lang) ?? ""]),
          );
          return { ...base, kind: "select", options, optionLabels };
        }
        default:
          return { ...base, kind: "text" };
      }
    });
}

/** Obyektning JSON maydonini (attributes / custom_fields) forma qiymatlariga yoyadi. */
export function spreadCustom(
  source: FormValues | null | undefined,
  column: string,
): FormValues | null {
  if (!source) return null;
  const data = source[column];
  const out: FormValues = { ...source };
  if (isRecord(data)) {
    for (const [k, v] of Object.entries(data)) out[`${CF_PREFIX}${k}`] = v;
  }
  return out;
}

/**
 * Forma tanasidan `cf__*` maydonlarni yig'ib, JSON ustunga qo'yadi.
 * Tahrirlashda mavjud qiymatlar bilan birlashtiriladi (boshqa kalitlar yo'qolmaydi).
 */
export function collectCustom(body: FormValues, column: string, existing?: unknown): FormValues {
  const out: FormValues = {};
  const custom: FormValues = {};
  let touched = false;
  for (const [k, v] of Object.entries(body)) {
    if (k.startsWith(CF_PREFIX)) {
      touched = true;
      custom[k.slice(CF_PREFIX.length)] = v;
    } else {
      out[k] = v;
    }
  }
  if (touched) {
    const base = isRecord(existing) ? existing : {};
    const merged: FormValues = { ...base, ...custom };
    for (const [k, v] of Object.entries(merged)) if (v === null) delete merged[k];
    const explicit = out[column];
    out[column] = isRecord(explicit) ? { ...merged, ...explicit } : merged;
  }
  return out;
}
