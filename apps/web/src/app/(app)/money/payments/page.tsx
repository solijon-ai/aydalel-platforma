"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Split, Wallet } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { DateText, Rate } from "@/components/data/display";
import { StatTabs, useCount } from "@/features/statTabs";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { PAYMENT_FIELDS } from "@/features/payments";

const ALLOCATE_FIELDS: readonly FormField[] = [
  { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
  { name: "invoice_id", kind: "ref", ref: { resource: "invoices" } },
  { name: "amount", kind: "decimal", required: true },
];

type PaymentTab = "all" | "in" | "out";

export default function PaymentsPage() {
  const [tab, setTab] = React.useState<PaymentTab>("all");
  const counts = {
    all: useCount("payments", {}),
    in: useCount("payments", { direction: "in" }),
    out: useCount("payments", { direction: "out" }),
  };
  const { t, te } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [allocating, setAllocating] = React.useState<string | null>(null);

  return (
    <>
      <CrudPage
        key={tab}
        defaultParams={tab === "all" ? {} : { direction: tab }}
        resource="payments"
        title="nav.payments"
        description="page.payments.description"
        managePermission="finance.manage"
        search
        wideForm
        canEdit={false}
        canDelete={false}
        filters={[
          {
            name: "direction",
            kind: "select",
            options: ENUMS.paymentDirection,
            enumGroup: "paymentDirection",
          },
          {
            name: "method",
            kind: "select",
            options: ENUMS.paymentMethod,
            enumGroup: "paymentMethod",
          },
          { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
          { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
          { name: "from", param: "received_at__gte", kind: "date", label: "common.dateFrom" },
          { name: "to", param: "received_at__lte", kind: "date", label: "common.dateTo" },
        ]}
        columns={[
          { key: "received_at", kind: "datetime" },
          { key: "direction", kind: "enum", enumGroup: "paymentDirection" },
          { key: "method", kind: "enum", enumGroup: "paymentMethod" },
          { key: "amount", kind: "money", currencyKey: "currency" },
          { key: "amount_base", kind: "money", currencyKey: "base_currency" },
          {
            key: "fx_rate",
            render: (r) =>
              r.fx_rate ? (
                <span className="whitespace-nowrap">
                  <Rate value={r.fx_rate} />
                  {r.fx_date ? (
                    <span className="text-xs text-muted-foreground">
                      {" "}
                      (<DateText value={r.fx_date} />)
                    </span>
                  ) : null}
                </span>
              ) : (
                "—"
              ),
          },
          { key: "contact_id", kind: "ref", ref: "contacts" },
          { key: "deal_id", kind: "ref", ref: "deals" },
          { key: "invoice_id", kind: "ref", ref: "invoices" },
          { key: "provider", kind: "mono" },
          { key: "note" },
        ]}
        fields={PAYMENT_FIELDS}
        onCreate={async (body) => {
          await unwrap(api.POST("/api/v1/payments", { body: body as S["PaymentIn"] }));
          await qc.invalidateQueries({ queryKey: ["deals"] });
        }}
        extraActions={(row) =>
          can("finance.manage") && row.direction === "in" ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("page.payments.allocate")}
              title={t("page.payments.allocate")}
              onClick={() => setAllocating(String(row.id))}
            >
              <Split />
            </Button>
          ) : null
        }
      >
        <StatTabs<PaymentTab>
          value={tab}
          onChange={setTab}
          items={[
            {
              value: "all",
              label: t("common.all"),
              icon: Wallet,
              tone: "--color-brand",
              count: counts.all,
            },
            {
              value: "in",
              label: te("paymentDirection", "in"),
              icon: ArrowDownLeft,
              tone: "--color-tone-teal",
              count: counts.in,
            },
            {
              value: "out",
              label: te("paymentDirection", "out"),
              icon: ArrowUpRight,
              tone: "--color-tone-rose",
              count: counts.out,
            },
          ]}
        />
      </CrudPage>
      <FormDialog
        open={Boolean(allocating)}
        onOpenChange={(v) => !v && setAllocating(null)}
        title={t("page.payments.allocate")}
        fields={ALLOCATE_FIELDS}
        mode="create"
        submitLabel={t("page.payments.allocate")}
        onSubmit={async (body) => {
          if (!allocating) return;
          await unwrap(
            api.POST("/api/v1/payments/{payment_id}/allocate", {
              params: { path: { payment_id: allocating } },
              body: body as S["AllocationIn"],
            }),
          );
          await qc.invalidateQueries({ queryKey: ["payments"] });
          await qc.invalidateQueries({ queryKey: ["deals"] });
          await qc.invalidateQueries({ queryKey: ["invoices"] });
          toast.success(t("page.payments.allocated"));
          setAllocating(null);
        }}
      />
    </>
  );
}
