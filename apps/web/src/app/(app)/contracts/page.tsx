"use client";

import { BadgeCheck, FilePen, FileSignature, FileText } from "lucide-react";
import * as React from "react";
import { CrudPage } from "@/components/data/CrudPage";
import { StatTabs, useCount } from "@/features/statTabs";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

type ContractTab = "all" | "draft" | "signed" | "completed";

export default function ContractsPage() {
  const { t, te } = useI18n();
  const [tab, setTab] = React.useState<ContractTab>("all");
  const counts = {
    all: useCount("contracts", {}),
    draft: useCount("contracts", { status: "draft" }),
    signed: useCount("contracts", { status: "signed" }),
    completed: useCount("contracts", { status: "completed" }),
  };
  return (
    <CrudPage
      key={tab}
      defaultParams={tab === "all" ? {} : { status: tab }}
      resource="contracts"
      title="nav.contracts"
      description="page.contracts.description"
      managePermission="deals.manage"
      search
      filters={[
        {
          name: "status",
          kind: "select",
          options: ENUMS.contractStatus,
          enumGroup: "contractStatus",
        },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
      ]}
      columns={[
        { key: "number", kind: "mono" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "status", kind: "enum", enumGroup: "contractStatus" },
        { key: "signed_on", kind: "date" },
        { key: "amount", kind: "money", currencyKey: "currency" },
      ]}
      fields={[
        {
          name: "deal_id",
          kind: "ref",
          ref: { resource: "deals" },
          required: true,
          createOnly: true,
        },
        {
          name: "status",
          kind: "select",
          options: ENUMS.contractStatus,
          enumGroup: "contractStatus",
        },
        { name: "signed_on", kind: "date" },
        { name: "amount", kind: "decimal" },
        { name: "currency", kind: "currency" },
        { name: "terms", kind: "json", hint: "page.contracts.termsHint" },
      ]}
    >
      <StatTabs<ContractTab>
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
            value: "draft",
            label: te("contractStatus", "draft"),
            icon: FilePen,
            tone: "--color-tone-amber",
            count: counts.draft,
          },
          {
            value: "signed",
            label: te("contractStatus", "signed"),
            icon: FileSignature,
            tone: "--color-tone-sky",
            count: counts.signed,
          },
          {
            value: "completed",
            label: te("contractStatus", "completed"),
            icon: BadgeCheck,
            tone: "--color-tone-teal",
            count: counts.completed,
          },
        ]}
      />
    </CrudPage>
  );
}
