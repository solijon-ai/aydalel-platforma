"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { FURNITURE_MATERIAL_KINDS } from "@/features/furniture";

/** Mebel materiallari (`furniture` moduli): list o'lchami, qalinligi va narxi. */
export default function FurnitureMaterialsPage() {
  return (
    <CrudPage
      resource="furniture-materials"
      title="nav.furnitureMaterials"
      description="page.furnitureMaterials.description"
      managePermission="furniture.manage"
      search
      filters={[
        {
          name: "kind",
          kind: "select",
          options: FURNITURE_MATERIAL_KINDS,
          enumGroup: "furnitureMaterial",
        },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "name", kind: "localized" },
        { key: "code", kind: "mono" },
        { key: "kind", kind: "enum", enumGroup: "furnitureMaterial" },
        { key: "length_mm", kind: "int" },
        { key: "width_mm", kind: "int" },
        { key: "thickness_mm", kind: "decimal" },
        { key: "price", kind: "money", currencyKey: "currency" },
        { key: "active", kind: "bool" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "localized", required: true },
        {
          name: "kind",
          kind: "select",
          required: true,
          options: FURNITURE_MATERIAL_KINDS,
          enumGroup: "furnitureMaterial",
        },
        { name: "length_mm", kind: "int", required: true, default: 2800 },
        { name: "width_mm", kind: "int", required: true, default: 2070 },
        { name: "thickness_mm", kind: "decimal", required: true, default: "16" },
        { name: "price", kind: "decimal", hint: "page.furnitureMaterials.priceHint" },
        { name: "currency", kind: "currency" },
        { name: "product_sku", kind: "text", hint: "page.furnitureMaterials.skuHint" },
        { name: "active", kind: "bool", default: true },
        { name: "position", kind: "int", label: "field.sortOrder", advanced: true },
      ]}
    />
  );
}
