"use client";

import { KanbanSquare, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/data/display";
import { DealAmount, DealCreateDialog } from "@/features/deals";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

export default function DealsListPage() {
  const { t } = useI18n();
  const { can, me } = useAuth();
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  return (
    <>
      <CrudPage
        resource="deals"
        title="deals.listTitle"
        description="page.dealsList.description"
        managePermission="deals.manage"
        search
        canCreate={false}
        canEdit={false}
        headerActions={
          <>
            <Button variant="outline" asChild>
              <Link href="/deals">
                <KanbanSquare />
                {t("deals.kanbanView")}
              </Link>
            </Button>
            {can("deals.manage") ? (
              <Button onClick={() => setCreating(true)}>
                <Plus />
                {t("deals.new")}
              </Button>
            ) : null}
          </>
        }
        filters={[
          { name: "pipeline_id", kind: "ref", ref: { resource: "pipelines" } },
          { name: "stage_kind", kind: "select", options: ENUMS.stageKind, enumGroup: "stageKind" },
          { name: "owner_id", kind: "member" },
          { name: "source_id", kind: "ref", ref: { resource: "lead-sources" } },
          { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
          {
            name: "approval_status",
            kind: "select",
            options: ["none", ...ENUMS.approvalStatus],
            enumGroup: "approvalStatus",
          },
          { name: "from", param: "created_at__gte", kind: "date", label: "common.dateFrom" },
          { name: "to", param: "created_at__lte", kind: "date", label: "common.dateTo" },
        ]}
        columns={[
          { key: "title" },
          { key: "stage_id", kind: "ref", ref: "pipeline-stages" },
          { key: "contact_id", kind: "ref", ref: "contacts" },
          // Qisqa sarlavha: egasida foyda ustuni qo'shilganda jadval ekranga sig'ishi uchun
          { key: "owner_id", kind: "member", label: "field.assignee_id" },
          {
            key: "amount",
            kind: "money",
            currencyKey: "currency",
            render: (row) => <DealAmount value={row.amount} currency={row.currency} />,
          },
          { key: "paid_amount", kind: "money", currencyKey: "currency" },
          {
            key: "profit_amount",
            kind: "money",
            currencyKey: "currency",
            margin: true,
            sortable: true,
            // Yo'qotilgan bitimda foyda yo'q — manfiy tannarx chalg'itmasin
            render: (row) =>
              row.stage_kind === "lost" ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                <Money value={row.profit_amount} currency={row.currency} />
              ),
          },
          { key: "next_step_at", kind: "datetime" },
          { key: "created_at", kind: "date" },
        ]}
        rowHref={(row) => `/deals/${row.id}`}
      />
      <DealCreateDialog
        open={creating}
        onOpenChange={setCreating}
        defaults={{ owner_id: me?.membership_id }}
        onCreated={(id) => router.push(`/deals/${id}`)}
      />
    </>
  );
}
