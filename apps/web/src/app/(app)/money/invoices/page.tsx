"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function InvoicesPage() {
  return (
    <CrudPage
      resource="invoices"
      title="nav.invoices"
      managePermission="finance.manage"
      search
      wideForm
      filters={[
        {
          name: "status",
          kind: "select",
          options: ["issued", "partially_paid", "paid", "canceled"],
          enumGroup: "invoiceStatus",
        },
        { name: "kind", kind: "select", options: ENUMS.invoiceKind, enumGroup: "invoiceKind" },
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "due_to", param: "due_date__lte", kind: "date", label: "page.invoices.dueBefore" },
      ]}
      columns={[
        { key: "number", kind: "mono" },
        { key: "kind", kind: "enum", enumGroup: "invoiceKind" },
        { key: "status", kind: "enum", enumGroup: "invoiceStatus" },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "issue_date", kind: "date" },
        { key: "due_date", kind: "date" },
        { key: "amount", kind: "money", currencyKey: "currency" },
        { key: "paid_amount", kind: "money", currencyKey: "currency" },
      ]}
      fields={[
        {
          name: "kind",
          kind: "select",
          options: ENUMS.invoiceKind,
          enumGroup: "invoiceKind",
          default: "invoice",
        },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "company_id", kind: "ref", ref: { resource: "companies" } },
        { name: "issue_date", kind: "date" },
        { name: "due_date", kind: "date" },
        { name: "amount", kind: "decimal", hint: "page.invoices.amountHint" },
        { name: "currency", kind: "currency" },
        { name: "note", kind: "textarea" },
      ]}
    />
  );
}
