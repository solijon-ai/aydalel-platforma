"use client";

import Link from "next/link";
import * as React from "react";
import { isApiError } from "@/api/http";
import type { FormField } from "@/components/data/fields";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { normalizeCity, UZ_PLACES } from "@/lib/places";
import { useContactKinds } from "./contactKinds";
import { customFormFields, useCustomFieldDefs } from "./customFields";

export function useContactFields(): FormField[] {
  const { lang } = useI18n();
  const defs = useCustomFieldDefs("contact");
  const kinds = useContactKinds();
  return React.useMemo<FormField[]>(
    () => [
      { name: "full_name", kind: "text", required: true },
      {
        name: "kind",
        kind: "select",
        options: kinds.options,
        optionLabels: kinds.labels,
        enumGroup: "contactKind",
      },
      { name: "phone", kind: "tel" },
      { name: "phone2", kind: "tel", advanced: true },
      { name: "email", kind: "email" },
      { name: "company_id", kind: "ref", ref: { resource: "companies" } },
      { name: "position", kind: "text", advanced: true },
      {
        name: "language",
        kind: "select",
        options: ENUMS.contentLang,
        enumGroup: "lang",
        advanced: true,
      },
      { name: "country", kind: "text", advanced: true },
      { name: "city", kind: "text", suggestions: UZ_PLACES },
      { name: "address", kind: "text", wide: true, advanced: true },
      { name: "owner_id", kind: "member" },
      { name: "source_id", kind: "ref", ref: { resource: "lead-sources", advanced: true } },
      ...customFormFields(defs.data, lang),
      { name: "tags", kind: "tags", advanced: true },
      { name: "consent_marketing", kind: "bool", advanced: true },
      { name: "notes", kind: "textarea", advanced: true },
    ],
    [defs.data, lang, kinds],
  );
}

export function useCompanyFields(): FormField[] {
  const { lang } = useI18n();
  const defs = useCustomFieldDefs("company");
  const kinds = useContactKinds();
  return React.useMemo<FormField[]>(
    () => [
      { name: "name", kind: "text", required: true },
      {
        name: "kind",
        kind: "select",
        options: kinds.options,
        optionLabels: kinds.labels,
        enumGroup: "contactKind",
      },
      { name: "inn", kind: "text" },
      { name: "phone", kind: "tel" },
      { name: "email", kind: "email" },
      { name: "website", kind: "url" },
      { name: "country", kind: "text", advanced: true },
      { name: "city", kind: "text", suggestions: UZ_PLACES },
      { name: "address", kind: "text", wide: true, advanced: true },
      { name: "owner_id", kind: "member" },
      { name: "source_id", kind: "ref", ref: { resource: "lead-sources", advanced: true } },
      ...customFormFields(defs.data, lang),
      { name: "tags", kind: "tags", advanced: true },
      { name: "notes", kind: "textarea", advanced: true },
    ],
    [defs.data, lang, kinds],
  );
}

/**
 * Saqlashdan oldin: shahar ro'yxatdagi to'g'ri yozuvga keltiriladi ("Navoi" → "Navoiy").
 * Ism bosh harfini server o'zi to'g'rilaydi (bot va importdan kelganida ham).
 */
export function normalizePlaceFields<T extends Record<string, unknown>>(body: T): T {
  return typeof body.city === "string" && body.city
    ? { ...body, city: normalizeCity(body.city) }
    : body;
}

/** `409 crm.duplicate_phone` — mavjud yozuvga havola. */
export function DuplicateLink({
  error,
  base,
}: {
  error: unknown;
  base: "/contacts" | "/companies";
}) {
  const { t } = useI18n();
  if (!isApiError(error) || !error.code.startsWith("crm.duplicate")) return null;
  const existing = error.details.existing_id;
  if (typeof existing !== "string") return null;
  return (
    <Link href={`${base}/${existing}`} className="text-sm font-medium text-primary hover:underline">
      {t("page.contacts.openExisting")}
    </Link>
  );
}
