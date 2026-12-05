"use client";

import { CrudPage } from "@/components/data/CrudPage";
import type { FormValues } from "@/components/data/fields";
import {
  FURNITURE_CALC_MODES,
  FURNITURE_TEMPLATE_KINDS,
  TemplateErrorDetails,
} from "@/features/furniture";

const isSheet = (v: FormValues) => v.calc_mode !== "consult";

/**
 * Mebel shablonlari: o'lcham chegaralari (`params`), o'zgaruvchilar, detallar formulalari
 * (`parts`), furnitura (`extras`) va uslublar. Server saqlashdan oldin shablonni chegaralarda
 * sinab hisoblaydi — formula xatosi bo'lsa xabar va noto'g'ri joy forma ostida ko'rinadi.
 */
export default function FurnitureTemplatesPage() {
  return (
    <CrudPage
      resource="furniture-templates"
      title="nav.furnitureTemplates"
      description="page.furnitureTemplates.description"
      managePermission="furniture.manage"
      search
      wideForm
      renderErrorExtra={(error) => <TemplateErrorDetails error={error} />}
      filters={[
        {
          name: "kind",
          kind: "select",
          options: FURNITURE_TEMPLATE_KINDS,
          enumGroup: "furnitureKind",
        },
        {
          name: "calc_mode",
          kind: "select",
          options: FURNITURE_CALC_MODES,
          enumGroup: "furnitureCalcMode",
        },
        { name: "is_public", kind: "bool" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "name", kind: "localized" },
        { key: "code", kind: "mono" },
        { key: "kind", kind: "enum", enumGroup: "furnitureKind" },
        { key: "calc_mode", kind: "enum", enumGroup: "furnitureCalcMode" },
        { key: "main_material", kind: "codeRef", ref: "furniture-materials" },
        {
          key: "parts",
          label: "page.furnitureTemplates.partsCount",
          kind: "int",
          sortable: false,
          render: (row) => (Array.isArray(row.parts) ? row.parts.length : 0),
        },
        { key: "is_public", kind: "bool" },
        { key: "active", kind: "bool" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        {
          name: "kind",
          kind: "select",
          required: true,
          options: FURNITURE_TEMPLATE_KINDS,
          enumGroup: "furnitureKind",
        },
        { name: "name", kind: "localized", required: true },
        { name: "description", kind: "localized" },
        {
          name: "calc_mode",
          kind: "select",
          required: true,
          default: "sheet",
          options: FURNITURE_CALC_MODES,
          enumGroup: "furnitureCalcMode",
          hint: "page.furnitureTemplates.calcModeHint",
        },
        {
          name: "main_material",
          kind: "ref",
          ref: { resource: "furniture-materials", valueKey: "code" },
          visible: isSheet,
        },
        {
          name: "params",
          kind: "json",
          jsonEmpty: "object",
          hint: "page.furnitureTemplates.paramsHint",
          visible: isSheet,
          default: {
            L: { min: 600, max: 3000, default: 1800, step: 10 },
            H: { min: 1800, max: 2700, default: 2400, step: 10 },
            D: { min: 400, max: 700, default: 600, step: 10 },
          },
        },
        {
          name: "variables",
          kind: "json",
          jsonEmpty: "array",
          hint: "page.furnitureTemplates.variablesHint",
          jsonTemplate: { name: "doors", expr: "ceil(L / 600)" },
          visible: isSheet,
        },
        {
          name: "parts",
          kind: "json",
          jsonEmpty: "array",
          hint: "page.furnitureTemplates.partsHint",
          jsonTemplate: {
            code: "side",
            name: { uz: "", ru: "", en: "" },
            role: "side",
            material: "",
            w: "D",
            h: "H",
            count: "2",
            edge: "0",
          },
          visible: isSheet,
        },
        {
          name: "extras",
          kind: "json",
          jsonEmpty: "array",
          hint: "page.furnitureTemplates.extrasHint",
          jsonTemplate: { code: "hinge", name: { uz: "", ru: "", en: "" }, count: "4" },
          visible: isSheet,
        },
        {
          name: "styles",
          kind: "json",
          jsonEmpty: "array",
          hint: "page.furnitureTemplates.stylesHint",
          jsonTemplate: { code: "classic", name: { uz: "", ru: "", en: "" }, price_factor: "1" },
          advanced: true,
        },
        { name: "is_public", kind: "bool", default: true },
        { name: "active", kind: "bool", default: true },
        { name: "position", kind: "int", label: "field.sortOrder", advanced: true },
      ]}
    />
  );
}
