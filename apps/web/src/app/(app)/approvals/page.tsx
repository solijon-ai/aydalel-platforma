"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, History, Hourglass, X, XCircle } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { StatTabs, useCount } from "@/features/statTabs";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

const NOTE_FIELDS: readonly FormField[] = [{ name: "note", kind: "textarea" }];

function ObjectLink({
  type,
  id,
}: {
  type: string | null | undefined;
  id: string | null | undefined;
}) {
  const { te } = useI18n();
  if (!id || !type) return <>—</>;
  if (type === "deal") return <RefName resource="deals" id={id} />;
  if (type === "contact") return <RefName resource="contacts" id={id} />;
  if (type === "product" || type === "price")
    return (
      <span>
        {te("objectType", type)} <span className="font-mono text-xs">{id.slice(0, 8)}</span>
      </span>
    );
  return (
    <span>
      {te("objectType", type)} <span className="font-mono text-xs">{id.slice(0, 8)}</span>
    </span>
  );
}

function PayloadSummary({ payload }: { payload: Record<string, unknown> | null | undefined }) {
  if (!payload) return <>—</>;
  const entries = Object.entries(payload).filter(([, v]) => v !== null && typeof v !== "object");
  return (
    <span className="text-xs text-muted-foreground">
      {entries
        .slice(0, 5)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(" · ") || "—"}
    </span>
  );
}

type ApprovalTab = "pending" | "approved" | "rejected" | "all";

export default function ApprovalsPage() {
  const { t, te } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<ApprovalTab>("pending");
  const counts = {
    pending: useCount("approvals", { status: "pending" }),
    approved: useCount("approvals", { status: "approved" }),
    rejected: useCount("approvals", { status: "rejected" }),
    all: useCount("approvals", {}),
  };
  const [deciding, setDeciding] = React.useState<{ id: string; approve: boolean } | null>(null);

  return (
    <>
      <CrudPage
        key={tab}
        resource="approvals"
        title="nav.approvals"
        description="page.approvals.description"
        managePermission="approvals.decide"
        canCreate={false}
        canEdit={false}
        canDelete={false}
        defaultParams={tab === "all" ? {} : { status: tab }}
        emptyTitle={t(`approvals.empty.${tab}`)}
        emptyHint={t(`approvals.emptyHint.${tab}`)}
        filters={[
          { name: "kind", kind: "select", options: ENUMS.approvalKind, enumGroup: "approvalKind" },
          ...(tab === "all"
            ? [
                {
                  name: "status",
                  kind: "select" as const,
                  options: ENUMS.approvalStatus,
                  enumGroup: "approvalStatus",
                },
              ]
            : []),
        ]}
        columns={[
          { key: "created_at", kind: "datetime" },
          { key: "kind", kind: "enum", enumGroup: "approvalKind" },
          {
            key: "object_id",
            label: "page.approvals.object",
            render: (row) => <ObjectLink type={row.object_type} id={row.object_id} />,
          },
          { key: "reason" },
          { key: "payload", render: (row) => <PayloadSummary payload={row.payload} /> },
          { key: "requested_by", kind: "member" },
          { key: "status", kind: "enum", enumGroup: "approvalStatus" },
          { key: "decision_note" },
        ]}
        extraActions={(row) =>
          row.status === "pending" && can("approvals.decide") ? (
            <>
              <Button
                size="sm"
                className="bg-success text-white hover:bg-success/90"
                onClick={() => setDeciding({ id: String(row.id), approve: true })}
              >
                <Check />
                {t("approvals.approve")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setDeciding({ id: String(row.id), approve: false })}
              >
                <X />
                {t("approvals.reject")}
              </Button>
            </>
          ) : null
        }
      >
        <StatTabs<ApprovalTab>
          value={tab}
          onChange={setTab}
          items={[
            {
              value: "pending",
              label: t("approvals.pending"),
              hint: t("approvals.hint.pending"),
              icon: Hourglass,
              tone: "--color-tone-amber",
              count: counts.pending,
            },
            {
              value: "approved",
              label: te("approvalStatus", "approved"),
              hint: t("approvals.hint.approved"),
              icon: CheckCircle2,
              tone: "--color-tone-teal",
              count: counts.approved,
            },
            {
              value: "rejected",
              label: te("approvalStatus", "rejected"),
              hint: t("approvals.hint.rejected"),
              icon: XCircle,
              tone: "--color-tone-rose",
              count: counts.rejected,
            },
            {
              value: "all",
              label: t("common.all"),
              hint: t("approvals.hint.all"),
              icon: History,
              tone: "--color-brand",
              count: counts.all,
            },
          ]}
        />
      </CrudPage>
      <FormDialog
        open={Boolean(deciding)}
        onOpenChange={(v) => !v && setDeciding(null)}
        title={deciding?.approve ? t("approvals.approve") : t("approvals.reject")}
        fields={NOTE_FIELDS}
        mode="create"
        submitLabel={deciding?.approve ? t("approvals.approve") : t("approvals.reject")}
        onSubmit={async (body) => {
          if (!deciding) return;
          await unwrap(
            api.POST("/api/v1/approvals/{approval_id}/decide", {
              params: { path: { approval_id: deciding.id } },
              body: { approve: deciding.approve, note: (body.note as string | undefined) ?? null },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["approvals"] });
          await qc.invalidateQueries({ queryKey: ["deals"] });
          toast.success(t("approvals.decided"));
          setDeciding(null);
        }}
      />
    </>
  );
}
