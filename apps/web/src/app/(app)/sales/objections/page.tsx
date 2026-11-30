"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

/** Joriy tildagi tayyor javoblar (bo'lmasa — birinchi til). */
function ResponsesPreview({ value }: { value: Record<string, string[]> | null | undefined }) {
  const { lang } = useI18n();
  if (!value) return <>—</>;
  const list = value[lang] ?? value.uz ?? Object.values(value)[0] ?? [];
  if (list.length === 0) return <>—</>;
  return (
    <ul className="list-disc pl-4 text-xs text-muted-foreground">
      {list.slice(0, 3).map((text, i) => (
        <li key={i}>{text}</li>
      ))}
    </ul>
  );
}

export default function ObjectionsPage() {
  return (
    <CrudPage
      resource="objections"
      title="nav.objections"
      description="page.objections.description"
      managePermission="sales_method.manage"
      wideForm
      filters={[
        {
          name: "category",
          kind: "select",
          options: ENUMS.lostCategory,
          enumGroup: "lostCategory",
        },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "position", kind: "int", label: "field.sortOrder" },
        { key: "category", kind: "enum", enumGroup: "lostCategory" },
        { key: "title", kind: "localized" },
        {
          key: "responses",
          // Asosiy mazmun shu ustunda: tor bo'lib qolmasin
          className: "min-w-[22rem]",
          render: (row) => (
            <ResponsesPreview value={row.responses as Record<string, string[]> | null} />
          ),
        },
        { key: "active", kind: "bool" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true, hint: "page.codeHint" },
        {
          name: "category",
          kind: "select",
          options: ENUMS.lostCategory,
          enumGroup: "lostCategory",
          required: true,
        },
        { name: "title", kind: "localized", required: true },
        {
          name: "responses",
          kind: "json",
          jsonEmpty: "object",
          hint: "page.objections.responsesHint",
        },
        { name: "position", kind: "int", label: "field.sortOrder", default: "0" },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
