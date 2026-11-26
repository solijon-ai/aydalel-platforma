"use client";

import type { FormField } from "@/components/data/fields";
import { ENUMS } from "@/lib/enums";
import { openHtmlDocument } from "@/lib/documents";

/** Eksport jo'natmasi formasi (yaratish/tahrirlash). */
export const SHIPMENT_FIELDS: readonly FormField[] = [
  { name: "deal_id", kind: "ref", ref: { resource: "deals" }, required: true, createOnly: true },
  {
    name: "destination_country",
    kind: "text",
    required: true,
    hint: "page.events.countryHint",
  },
  { name: "destination_port", kind: "text" },
  {
    name: "incoterm",
    kind: "select",
    options: ENUMS.incoterm,
    enumGroup: "incoterm",
    default: "FCA",
  },
  {
    name: "status",
    kind: "select",
    options: ENUMS.shipmentStatus,
    enumGroup: "shipmentStatus",
    default: "planning",
  },
  { name: "containers", kind: "int", default: "1" },
  { name: "area_m2", kind: "decimal" },
  { name: "weight_kg", kind: "decimal" },
  { name: "pallets", kind: "int" },
  { name: "etd", kind: "date" },
  { name: "eta", kind: "date" },
  { name: "fx_due_date", kind: "date", hint: "page.shipments.fxDueHint" },
  { name: "fx_received_on", kind: "date" },
  { name: "fx_amount", kind: "decimal" },
  { name: "currency", kind: "currency" },
];

export const exportDocumentPath = (documentId: string) =>
  `/export-documents/${documentId}/document`;

export function openExportDocument(documentId: string): Promise<void> {
  return openHtmlDocument(exportDocumentPath(documentId));
}

/** Davlat kodi katta harflarda (ISO 3166-1 alpha-2). */
export function upperCountry<T extends Record<string, unknown>>(body: T): T {
  const value = body.destination_country;
  return typeof value === "string" ? { ...body, destination_country: value.toUpperCase() } : body;
}
