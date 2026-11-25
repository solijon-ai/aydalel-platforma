"use client";

import { UserPlus } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { OutOf } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { localized } from "@/lib/utils";

type Sequence = OutOf<"email-sequences">;

const ENROLL_FIELDS: readonly FormField[] = [
  {
    name: "contact_id",
    kind: "ref",
    ref: { resource: "contacts" },
    required: true,
    hint: "page.sequences.enrollHint",
  },
];

function StepsPreview({ steps }: { steps: Sequence["steps"] }) {
  const { t, lang } = useI18n();
  if (!steps || steps.length === 0) return <>—</>;
  return (
    <ol className="list-decimal pl-4 text-xs text-muted-foreground">
      {steps.map((s, i) => (
        <li key={i}>
          {t("page.sequences.day", { n: s.delay_days })}: {localized(s.subject, lang)}
        </li>
      ))}
    </ol>
  );
}

export default function EmailSequencesPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const [enrolling, setEnrolling] = React.useState<Sequence | null>(null);

  return (
    <>
      <CrudPage
        resource="email-sequences"
        title="nav.emailSequences"
        description="page.sequences.description"
        managePermission="export.manage"
        wideForm
        filters={[
          { name: "active", kind: "bool" },
          { name: "market", kind: "text" },
        ]}
        columns={[
          { key: "name" },
          { key: "market" },
          { key: "steps", render: (row) => <StepsPreview steps={row.steps} /> },
          { key: "active", kind: "bool" },
        ]}
        fields={[
          { name: "name", kind: "text", required: true },
          { name: "market", kind: "text", hint: "page.sequences.marketHint" },
          {
            name: "steps",
            kind: "json",
            jsonEmpty: "array",
            required: true,
            hint: "page.sequences.stepsHint",
          },
          { name: "active", kind: "bool", default: true },
        ]}
        extraActions={(row) =>
          can("export.manage") && row.active ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("page.sequences.enroll")}
              title={t("page.sequences.enroll")}
              onClick={() => setEnrolling(row)}
            >
              <UserPlus />
            </Button>
          ) : null
        }
      />
      <FormDialog
        open={Boolean(enrolling)}
        onOpenChange={(v) => !v && setEnrolling(null)}
        title={`${t("page.sequences.enroll")}: ${enrolling?.name ?? ""}`}
        fields={ENROLL_FIELDS}
        mode="create"
        submitLabel={t("page.sequences.enroll")}
        onSubmit={async (body) => {
          if (!enrolling) return;
          await unwrap(
            api.POST("/api/v1/email-sequences/enroll", {
              body: { sequence_id: enrolling.id, contact_id: String(body.contact_id) },
            }),
          );
          toast.success(t("page.sequences.enrolled"));
          setEnrolling(null);
        }}
      />
    </>
  );
}
