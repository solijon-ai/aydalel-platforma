"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

function ChannelList({ value }: { value: readonly string[] | null | undefined }) {
  const { te, t } = useI18n();
  if (!value || value.length === 0) return <>{t("common.all")}</>;
  return <>{value.map((c) => te("channelKind", c)).join(", ")}</>;
}

export default function AutorepliesPage() {
  return (
    <CrudPage
      resource="keyword-autoreplies"
      title="nav.autoreplies"
      description="page.autoreplies.description"
      managePermission="marketing.manage"
      wideForm
      filters={[
        {
          name: "scope",
          kind: "select",
          options: ENUMS.autoreplyScope,
          enumGroup: "autoreplyScope",
        },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        { key: "keyword", kind: "mono" },
        { key: "match", kind: "enum", enumGroup: "autoreplyMatch" },
        { key: "scope", kind: "enum", enumGroup: "autoreplyScope" },
        { key: "channels", render: (row) => <ChannelList value={row.channels} /> },
        { key: "reply_text", kind: "localized" },
        {
          key: "questions",
          render: (row) => <span className="tabular-nums">{row.questions?.length ?? 0}</span>,
        },
        { key: "content_item_id", kind: "ref", ref: "content-items" },
        { key: "task_minutes", kind: "int" },
        { key: "active", kind: "bool" },
      ]}
      fields={[
        { name: "keyword", kind: "text", required: true, hint: "page.autoreplies.keywordHint" },
        {
          name: "match",
          kind: "select",
          options: ENUMS.autoreplyMatch,
          enumGroup: "autoreplyMatch",
          default: "contains",
        },
        {
          name: "scope",
          kind: "select",
          options: ENUMS.autoreplyScope,
          enumGroup: "autoreplyScope",
          default: "both",
        },
        { name: "task_minutes", kind: "int", default: "5", hint: "page.autoreplies.taskHint" },
        {
          name: "channels",
          kind: "tags",
          wide: true,
          options: ENUMS.autoreplyChannel,
          enumGroup: "channelKind",
        },
        { name: "reply_text", kind: "localized", required: true },
        {
          name: "questions",
          kind: "json",
          jsonEmpty: "array",
          hint: "page.autoreplies.questionsHint",
        },
        { name: "content_item_id", kind: "ref", ref: { resource: "content-items" } },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
