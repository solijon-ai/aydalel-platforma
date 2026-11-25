"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

/** Ssenariy tuzilmasi: ilmoq → muammo → tushuntirish → isbot → chaqiriq (kalitlar sozlanadi). */
function StructurePreview({ value }: { value: Record<string, string> | null | undefined }) {
  const { tx } = useI18n();
  const entries = Object.entries(value ?? {});
  if (entries.length === 0) return <>—</>;
  return (
    <dl className="grid max-w-md grid-cols-[auto_1fr] gap-x-2 text-xs">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{tx(`script.part.${k}`, undefined, k)}</dt>
          <dd className="line-clamp-1">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function ContentScriptsPage() {
  return (
    <CrudPage
      resource="content-scripts"
      title="nav.contentScripts"
      description="page.contentScripts.description"
      managePermission="marketing.manage"
      search
      wideForm
      filters={[
        { name: "kind", kind: "select", options: ENUMS.contentKind, enumGroup: "contentKind" },
        { name: "status", kind: "select", options: ENUMS.scriptStatus, enumGroup: "scriptStatus" },
      ]}
      columns={[
        { key: "title" },
        { key: "kind", kind: "enum", enumGroup: "contentKind" },
        { key: "status", kind: "enum", enumGroup: "scriptStatus" },
        {
          key: "structure",
          render: (row) => (
            <StructurePreview value={row.structure as Record<string, string> | null} />
          ),
        },
        { key: "tags" },
      ]}
      fields={[
        { name: "title", kind: "text", required: true, wide: true },
        {
          name: "kind",
          kind: "select",
          options: ENUMS.contentKind,
          enumGroup: "contentKind",
          default: "other",
        },
        {
          name: "status",
          kind: "select",
          options: ENUMS.scriptStatus,
          enumGroup: "scriptStatus",
          default: "draft",
        },
        {
          name: "structure",
          kind: "json",
          jsonEmpty: "object",
          hint: "page.contentScripts.structureHint",
        },
        { name: "tags", kind: "tags", wide: true },
      ]}
    />
  );
}
