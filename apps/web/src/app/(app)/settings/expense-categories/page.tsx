"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function ExpenseCategoriesPage() {
  return (
    <CrudPage
      resource="expense-categories"
      title="nav.expenseCategories"
      description="page.expenseCategories.description"
      managePermission="expenses.manage"
      filters={[
        { name: "kind", kind: "select", options: ENUMS.expenseKind, enumGroup: "expenseKind" },
      ]}
      columns={[
        { key: "name", kind: "localized" },
        { key: "kind", kind: "enum", enumGroup: "expenseKind" },
        { key: "position", kind: "int", label: "field.sortOrder" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        { name: "name", kind: "localized", required: true },
        { name: "kind", kind: "select", options: ENUMS.expenseKind, enumGroup: "expenseKind" },
        { name: "position", kind: "int", label: "field.sortOrder" },
      ]}
    />
  );
}
