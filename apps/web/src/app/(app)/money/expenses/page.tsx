"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { CodeRefName } from "@/components/data/refs";
import { ENUMS } from "@/lib/enums";

export default function ExpensesPage() {
  return (
    <CrudPage
      resource="expenses"
      title="nav.expenses"
      description="page.expenses.description"
      managePermission="expenses.manage"
      search
      wideForm
      filters={[
        {
          name: "category_code",
          kind: "ref",
          ref: { resource: "expense-categories", valueKey: "code" },
        },
        {
          name: "method",
          kind: "select",
          options: ENUMS.expenseMethod,
          enumGroup: "expenseMethod",
        },
        { name: "from", param: "spent_on__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "spent_on__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "spent_on", kind: "date" },
        {
          key: "category_code",
          render: (row) => (
            <CodeRefName resource="expense-categories" code={row.category_code ?? null} />
          ),
        },
        { key: "vendor" },
        { key: "method", kind: "enum", enumGroup: "expenseMethod" },
        { key: "amount", kind: "money", currencyKey: "currency" },
        { key: "amount_base", kind: "decimal" },
        { key: "ad_campaign_id", kind: "ref", ref: "ad-campaigns" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "note" },
      ]}
      fields={[
        {
          name: "category_code",
          kind: "ref",
          ref: { resource: "expense-categories", valueKey: "code" },
          required: true,
        },
        { name: "amount", kind: "decimal", required: true },
        { name: "currency", kind: "currency", required: true },
        { name: "spent_on", kind: "date", required: true },
        {
          name: "method",
          kind: "select",
          options: ENUMS.expenseMethod,
          enumGroup: "expenseMethod",
        },
        { name: "vendor", kind: "text" },
        { name: "ad_campaign_id", kind: "ref", ref: { resource: "ad-campaigns" } },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
        { name: "membership_id", kind: "member" },
        { name: "note", kind: "textarea" },
      ]}
    />
  );
}
