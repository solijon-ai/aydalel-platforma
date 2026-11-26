"use client";

import Link from "next/link";
import * as React from "react";
import { isApiError } from "@/api/http";
import type { FormField } from "@/components/data/fields";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { customFormFields, useCustomFieldDefs } from "./customFields";

export function useContactFields(): FormField[] {
  const { lang } = useI18n();
  const defs = useCustomFieldDefs("contact");
  return React.useMemo<FormField[]>(
    () => [
      { name: "full_name", kind: "text", required: true },
      { name: "kind", kind: "select", options: ENUMS.contactKind, enumGroup: "contactKind" },
      { name: "phone", kind: "tel" },
      { name: "phone2", kind: "tel" },
      { name: "email", kind: "email" },
      { name: "company_id", kind: "ref", ref: { resource: "companies" } },
      { name: "position", kind: "text" },
      { name: "language", kind: "select", options: ENUMS.contentLang, enumGroup: "lang" },
      { name: "country", kind: "text" },
      { name: "city", kind: "text" },
      { name: "address", kind: "text", wide: true },
      { name: "owner_id", kind: "member" },
      { name: "source_id", kind: "ref", ref: { resource: "lead-sources" } },
      ...customFormFields(defs.data, lang),
      { name: "tags", kind: "tags" },
      { name: "consent_marketing", kind: "bool" },
      { name: "notes", kind: "textarea" },
    ],
    [defs.data, lang],
  );
}

export function useCompanyFields(): FormField[] {
  const { lang } = useI18n();
  const defs = useCustomFieldDefs("company");
  return React.useMemo<FormField[]>(
    () => [
      { name: "name", kind: "text", required: true },
      { name: "kind", kind: "select", options: ENUMS.contactKind, enumGroup: "contactKind" },
      { name: "inn", kind: "text" },
      { name: "phone", kind: "tel" },
      { name: "email", kind: "email" },
      { name: "website", kind: "url" },
      { name: "country", kind: "text" },
      { name: "city", kind: "text" },
      { name: "address", kind: "text", wide: true },
      { name: "owner_id", kind: "member" },
      { name: "source_id", kind: "ref", ref: { resource: "lead-sources" } },
      ...customFormFields(defs.data, lang),
      { name: "tags", kind: "tags" },
      { name: "notes", kind: "textarea" },
    ],
    [defs.data, lang],
  );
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
