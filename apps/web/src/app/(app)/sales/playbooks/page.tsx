"use client";

import { Eye } from "lucide-react";
import * as React from "react";
import type { OutOf } from "@/api/types";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/misc";
import { useContactKindLabel } from "@/features/contactKinds";
import { useI18n } from "@/i18n/I18nProvider";
import { localized } from "@/lib/utils";

type PlaybookRow = OutOf<"playbooks">;

interface Step {
  code?: string;
  title?: unknown;
  hint?: unknown;
}

function stepsOf(value: unknown): Step[] {
  return Array.isArray(value)
    ? value.filter((s): s is Step => Boolean(s) && typeof s === "object")
    : [];
}

function StepsPreview({ steps }: { steps: Step[] }) {
  const { lang } = useI18n();
  if (steps.length === 0) return <>—</>;
  return (
    <span className="text-xs text-muted-foreground">
      {steps.map((s) => localized(s.title, lang, s.code ?? "")).join(" → ")}
    </span>
  );
}

/** Mijoz turlari kod emas, nomi bilan (sozlamadagi nom yoki umumiy tarjima). */
function ClientKinds({ kinds }: { kinds: readonly string[] | null | undefined }) {
  const label = useContactKindLabel();
  if (!kinds || kinds.length === 0) return <>—</>;
  return (
    <span className="flex flex-wrap gap-1">
      {kinds.map((k) => (
        <Badge key={k}>{label(k)}</Badge>
      ))}
    </span>
  );
}

/** Skriptning to'liq matni: har qadam sarlavhasi va menejerga ko'rsatma. */
function PlaybookView({ playbook, onClose }: { playbook: PlaybookRow; onClose: () => void }) {
  const { t, lang } = useI18n();
  const steps = stepsOf(playbook.steps);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={localized(playbook.name, lang, playbook.code ?? "")}
        closeLabel={t("common.close")}
        wide
      >
        <div className="mb-4">
          <ClientKinds kinds={playbook.client_kinds} />
        </div>
        <ol className="flex flex-col gap-3">
          {steps.map((s, i) => (
            <li key={`${s.code ?? ""}-${i}`} className="rounded-xl border p-3">
              <p className="mb-1 text-sm font-semibold">
                {i + 1}. {localized(s.title, lang, s.code ?? "")}
              </p>
              <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                {localized(s.hint, lang, "—")}
              </p>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

export default function PlaybooksPage() {
  const { t } = useI18n();
  const [viewing, setViewing] = React.useState<PlaybookRow | null>(null);
  return (
    <>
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
          { key: "name", kind: "localized" },
          { key: "client_kinds", render: (row) => <ClientKinds kinds={row.client_kinds} /> },
          {
            key: "steps",
            className: "min-w-[20rem]",
            render: (row) => <StepsPreview steps={stepsOf(row.steps)} />,
          },
          { key: "is_default", kind: "bool" },
          { key: "active", kind: "bool" },
          { key: "code", kind: "mono" },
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
          { name: "code", kind: "text", required: true, createOnly: true, hint: "page.codeHint" },
          { name: "name", kind: "localized", required: true },
          {
            name: "client_kinds",
            kind: "tags",
            hint: "page.playbooks.clientKindsHint",
            wide: true,
          },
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
      {viewing ? <PlaybookView playbook={viewing} onClose={() => setViewing(null)} /> : null}
    </>
  );
}
