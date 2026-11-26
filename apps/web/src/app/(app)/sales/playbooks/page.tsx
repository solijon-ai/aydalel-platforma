"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { useI18n } from "@/i18n/I18nProvider";
import { localized } from "@/lib/utils";

interface Step {
  code?: string;
  title?: unknown;
}

function StepsPreview({ steps }: { steps: Step[] | null | undefined }) {
  const { lang } = useI18n();
  if (!steps || steps.length === 0) return <>—</>;
  return (
    <span className="text-xs text-muted-foreground">
      {steps.map((s) => localized(s.title, lang, s.code ?? "")).join(" → ")}
    </span>
  );
}

export default function PlaybooksPage() {
  return (
    <CrudPage
      resource="playbooks"
      title="nav.playbooks"
      description="page.playbooks.description"
      managePermission="sales_method.manage"
      wideForm
      filters={[
        { name: "active", kind: "bool" },
        { name: "is_default", kind: "bool" },
      ]}
      columns={[
        { key: "code", kind: "mono" },
        { key: "name", kind: "localized" },
        { key: "client_kinds" },
        { key: "steps", render: (row) => <StepsPreview steps={row.steps as Step[] | null} /> },
        { key: "is_default", kind: "bool" },
        { key: "active", kind: "bool" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true, hint: "page.codeHint" },
        { name: "name", kind: "localized", required: true },
        { name: "client_kinds", kind: "tags", hint: "page.playbooks.clientKindsHint", wide: true },
        {
          name: "steps",
          kind: "json",
          jsonTemplate: {
            code: "",
            title: { uz: "", ru: "", en: "" },
            hint: { uz: "", ru: "", en: "" },
          },
          jsonEmpty: "array",
          required: true,
          hint: "page.playbooks.stepsHint",
        },
        { name: "is_default", kind: "bool" },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
