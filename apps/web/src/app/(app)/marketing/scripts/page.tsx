"use client";

import { Eye } from "lucide-react";
import * as React from "react";
import type { OutOf } from "@/api/types";
import { CrudPage } from "@/components/data/CrudPage";
import { EnumBadge } from "@/components/data/display";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

type ScriptRow = OutOf<"content-scripts">;

function entriesOf(value: unknown): [string, string][] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.entries(value as Record<string, unknown>).map(([k, v]) => [
    k,
    typeof v === "string" ? v : v === null || v === undefined ? "" : JSON.stringify(v),
  ]);
}

/** Ssenariy tuzilmasi: ilmoq → muammo → tushuntirish → isbot → chaqiriq (kalitlar sozlanadi). */
function StructurePreview({ value, onOpen }: { value: unknown; onOpen: () => void }) {
  const { t, tx } = useI18n();
  const entries = entriesOf(value);
  if (entries.length === 0) return <>—</>;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={t("page.contentScripts.view")}
      className="block max-w-xl rounded-md text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
        {entries.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{tx(`script.part.${k}`, undefined, k)}</dt>
            <dd className="line-clamp-2 whitespace-pre-line">{v}</dd>
          </div>
        ))}
      </dl>
    </button>
  );
}

/** To'liq matn: har bir qism alohida blokda, qatorlar saqlanadi. */
function ScriptView({ script, onClose }: { script: ScriptRow; onClose: () => void }) {
  const { t, tx } = useI18n();
  const entries = entriesOf(script.structure);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={script.title} closeLabel={t("common.close")} wide>
        <div className="mb-4 flex flex-wrap gap-2">
          <EnumBadge group="contentKind" value={script.kind} />
          <EnumBadge group="scriptStatus" value={script.status} />
        </div>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("page.contentScripts.empty")}</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {entries.map(([k, v], i) => (
              <li key={k} className="rounded-xl border p-3">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {i + 1}. {tx(`script.part.${k}`, undefined, k)}
                </p>
                <p className="whitespace-pre-line text-sm leading-relaxed">{v || "—"}</p>
              </li>
            ))}
          </ol>
        )}
        {script.tags && script.tags.length > 0 ? (
          <p className="mt-4 text-xs text-muted-foreground">{script.tags.join(", ")}</p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export default function ContentScriptsPage() {
  const { t } = useI18n();
  const [viewing, setViewing] = React.useState<ScriptRow | null>(null);
  return (
    <>
      <CrudPage
        resource="content-scripts"
        title="nav.contentScripts"
        description="page.contentScripts.description"
        managePermission="marketing.manage"
        search
        wideForm
        filters={[
          { name: "kind", kind: "select", options: ENUMS.contentKind, enumGroup: "contentKind" },
          {
            name: "status",
            kind: "select",
            options: ENUMS.scriptStatus,
            enumGroup: "scriptStatus",
          },
        ]}
        columns={[
          {
            key: "title",
            render: (row) => (
              <button
                type="button"
                className="text-left font-medium text-primary hover:underline"
                onClick={() => setViewing(row)}
              >
                {row.title}
              </button>
            ),
          },
          { key: "kind", kind: "enum", enumGroup: "contentKind" },
          { key: "status", kind: "enum", enumGroup: "scriptStatus" },
          {
            key: "structure",
            // Asosiy mazmun shu ustunda: tor bo'lib qolmasin
            className: "min-w-[24rem]",
            render: (row) => (
              <StructurePreview value={row.structure} onOpen={() => setViewing(row)} />
            ),
          },
          { key: "tags" },
        ]}
        extraActions={(row) => (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("page.contentScripts.view")}
            title={t("page.contentScripts.view")}
            onClick={() => setViewing(row)}
          >
            <Eye />
          </Button>
        )}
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
      {viewing ? <ScriptView script={viewing} onClose={() => setViewing(null)} /> : null}
    </>
  );
}
