"use client";

import * as React from "react";
import { CrudPage } from "@/components/data/CrudPage";
import type { FormField } from "@/components/data/fields";
import { KeyThumb } from "@/components/data/Photos";
import {
  collectCustom,
  customFormFields,
  spreadCustom,
  useCustomFieldDefs,
} from "@/features/customFields";
import { useI18n } from "@/i18n/I18nProvider";

export default function ProductsPage() {
  const { lang } = useI18n();
  const defs = useCustomFieldDefs("product");
  const fields = React.useMemo<FormField[]>(
    () => [
      { name: "name", kind: "localized", required: true },
      { name: "category", kind: "text" },
      {
        name: "unit_code",
        kind: "ref",
        ref: { resource: "units", valueKey: "code" },
        required: true,
      },
      { name: "photo_keys", kind: "photos" },
      ...customFormFields(defs.data, lang),
      { name: "description", kind: "localized" },
      { name: "tags", kind: "tags" },
      { name: "is_public", kind: "bool", default: true },
      { name: "active", kind: "bool", default: true },
      // Artikul nomdan avtomatik yaratiladi — maydon "Qo'shimcha" bo'limida, ixtiyoriy
      { name: "sku", kind: "text", advanced: true, hint: "page.products.skuHint" },
    ],
    [defs.data, lang],
  );

  return (
    <CrudPage
      resource="products"
      title="nav.products"
      description="page.products.description"
      managePermission="catalog.manage"
      search
      wideForm
      filters={[
        { name: "category", kind: "text" },
        { name: "unit_code", kind: "ref", ref: { resource: "units", valueKey: "code" } },
        { name: "is_public", kind: "bool" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        {
          key: "photo_keys",
          render: (row) => <KeyThumb fileKey={row.photo_keys?.[0]} className="size-10" />,
        },
        { key: "sku", kind: "mono" },
        { key: "name", kind: "localized" },
        { key: "category" },
        { key: "unit_code", kind: "codeRef", ref: "units" },
        {
          key: "attributes",
          render: (row) => {
            const attrs = row.attributes ?? {};
            const text = Object.entries(attrs)
              .slice(0, 4)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join("/") : String(v)}`)
              .join(", ");
            return <span className="text-xs text-muted-foreground">{text || "—"}</span>;
          },
        },
        { key: "is_public", kind: "bool" },
        { key: "active", kind: "bool" },
      ]}
      rowHref={(row) => `/catalog/products/${row.id}`}
      fields={fields}
      toFormSource={(row) => spreadCustom(row, "attributes") ?? row}
      prepare={(body, _mode, source) => collectCustom(body, "attributes", source?.attributes)}
    />
  );
}
