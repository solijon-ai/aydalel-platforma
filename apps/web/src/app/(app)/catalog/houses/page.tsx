"use client";

import { CrudPage } from "@/components/data/CrudPage";

/** Modulli uylar (7.18): turlar, narx va variantlar (`modular_houses` moduli). */
export default function HouseTypesPage() {
  return (
    <CrudPage
      resource="house-types"
      title="nav.houses"
      description="page.houses.description"
      managePermission="houses.manage"
      filters={[
        { name: "is_public", kind: "bool" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "name", kind: "localized" },
        { key: "area_m2", kind: "decimal" },
        { key: "rooms", kind: "int" },
        { key: "floors", kind: "int" },
        { key: "base_price", kind: "money", currencyKey: "currency" },
        { key: "is_public", kind: "bool" },
        { key: "active", kind: "bool" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "localized", required: true },
        { name: "description", kind: "localized" },
        { name: "area_m2", kind: "decimal", required: true },
        { name: "rooms", kind: "int" },
        { name: "floors", kind: "int" },
        { name: "base_price", kind: "decimal", required: true },
        { name: "currency", kind: "currency", required: true },
        { name: "options", kind: "json", hint: "page.houses.optionsHint" },
        { name: "photo_keys", kind: "tags", hint: "page.houses.photoHint" },
        { name: "is_public", kind: "bool", default: true },
        { name: "active", kind: "bool", default: true },
        { name: "position", kind: "int", label: "field.sortOrder" },
      ]}
    />
  );
}
