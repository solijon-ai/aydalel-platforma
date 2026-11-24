import type { FormField } from "@/components/data/fields";
import { ENUMS } from "@/lib/enums";

/** To'lov kiritish formasi (`POST /payments`). */
export const PAYMENT_FIELDS: readonly FormField[] = [
  {
    name: "direction",
    kind: "select",
    options: ENUMS.paymentDirection,
    enumGroup: "paymentDirection",
    default: "in",
  },
  {
    name: "method",
    kind: "select",
    options: ENUMS.paymentMethod,
    enumGroup: "paymentMethod",
    required: true,
  },
  { name: "amount", kind: "decimal", required: true },
  { name: "currency", kind: "currency", required: true, default: "USD" },
  { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
  { name: "company_id", kind: "ref", ref: { resource: "companies" } },
  { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
  { name: "invoice_id", kind: "ref", ref: { resource: "invoices" } },
  { name: "received_at", kind: "datetime" },
  { name: "note", kind: "textarea" },
];
