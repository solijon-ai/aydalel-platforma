"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { CheckCircle2, CircleDashed, FileText, Send } from "lucide-react";
import * as React from "react";
import { StatTabs, useCount } from "@/features/statTabs";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

type InvoiceTab = "all" | "issued" | "partially_paid" | "paid";

export default function InvoicesPage() {
  const { t, te } = useI18n();
  const [tab, setTab] = React.useState<InvoiceTab>("all");
  const counts = {
    all: useCount("invoices", {}),
    issued: useCount("invoices", { status: "issued" }),
    partially_paid: useCount("invoices", { status: "partially_paid" }),
    paid: useCount("invoices", { status: "paid" }),
  };
  return (
    <CrudPage
      key={tab}
      defaultParams={tab === "all" ? {} : { status: tab }}
      resource="invoices"
      title="nav.invoices"
      description="page.invoices.description"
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
    >
      <StatTabs<InvoiceTab>
        value={tab}
        onChange={setTab}
        items={[
          {
            value: "all",
            label: t("common.all"),
            icon: FileText,
            tone: "--color-brand",
            count: counts.all,
          },
          {
            value: "issued",
            label: te("invoiceStatus", "issued"),
            icon: Send,
            tone: "--color-tone-sky",
            count: counts.issued,
          },
          {
            value: "partially_paid",
            label: te("invoiceStatus", "partially_paid"),
            icon: CircleDashed,
            tone: "--color-tone-amber",
            count: counts.partially_paid,
          },
          {
            value: "paid",
            label: te("invoiceStatus", "paid"),
            icon: CheckCircle2,
            tone: "--color-tone-teal",
            count: counts.paid,
          },
        ]}
      />
    </CrudPage>
  );
}
