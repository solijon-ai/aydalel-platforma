"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Coins, Star } from "lucide-react";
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
import { ENUMS } from "@/lib/enums";

type Partner = OutOf<"partners">;

const PAYOUT_FIELDS: readonly FormField[] = [
  { name: "amount", kind: "decimal", required: true },
  {
    name: "method",
    kind: "select",
    options: ENUMS.expenseMethod,
    enumGroup: "expenseMethod",
    default: "cash",
  },
  { name: "note", kind: "text" },
];

const POINTS_FIELDS: readonly FormField[] = [
  { name: "points", kind: "int", required: true, hint: "page.partners.pointsHint" },
  { name: "reason", kind: "text", required: true },
];

export default function PartnersPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [payout, setPayout] = React.useState<Partner | null>(null);
  const [points, setPoints] = React.useState<Partner | null>(null);

  return (
    <>
      <CrudPage
        resource="partners"
        title="nav.partners"
        description="page.partners.description"
        managePermission="partners.manage"
        search
        wideForm
        filters={[
          { name: "kind", kind: "select", options: ENUMS.partnerKind, enumGroup: "partnerKind" },
          { name: "active", kind: "bool" },
        ]}
        columns={[
          { key: "code", kind: "mono", showInList: true },
          { key: "contact_id", kind: "ref", ref: "contacts" },
          { key: "kind", kind: "enum", enumGroup: "partnerKind" },
          { key: "business" },
          { key: "level", kind: "enum", enumGroup: "partnerLevel" },
          { key: "points_balance", kind: "int" },
          { key: "points_year", kind: "int" },
          { key: "cashback_pct", kind: "decimal", label: "page.partners.cashbackPct" },
          { key: "cashback_balance", kind: "money", currencyKey: "currency" },
          { key: "active", kind: "bool" },
        ]}
        fields={[
          {
            name: "contact_id",
            kind: "ref",
            ref: { resource: "contacts" },
            required: true,
            createOnly: true,
          },
          {
            name: "kind",
            kind: "select",
            options: ENUMS.partnerKind,
            enumGroup: "partnerKind",
            required: true,
          },
          { name: "code", kind: "text", createOnly: true, hint: "page.partners.codeHint" },
          { name: "business", kind: "text" },
          {
            name: "cashback_pct",
            kind: "decimal",
            label: "page.partners.cashbackPct",
            hint: "page.partners.cashbackHint",
          },
          { name: "currency", kind: "currency", hint: "page.partners.currencyHint" },
          { name: "active", kind: "bool", default: true },
        ]}
        extraActions={(row) => (
          <>
            {can("partners.payout") ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("page.partners.payout")}
                title={t("page.partners.payout")}
                onClick={() => setPayout(row)}
              >
                <Coins />
              </Button>
            ) : null}
            {can("partners.manage") ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("page.partners.adjustPoints")}
                title={t("page.partners.adjustPoints")}
                onClick={() => setPoints(row)}
              >
                <Star />
              </Button>
            ) : null}
          </>
        )}
      />
      <FormDialog
        open={Boolean(payout)}
        onOpenChange={(v) => !v && setPayout(null)}
        title={t("page.partners.payout")}
        fields={PAYOUT_FIELDS}
        mode="create"
        submitLabel={t("page.partners.payout")}
        onSubmit={async (body) => {
          if (!payout) return;
          await unwrap(
            api.POST("/api/v1/partners/{partner_id}/payout", {
              params: { path: { partner_id: payout.id } },
              body: {
                amount: String(body.amount),
                method: (body.method as "cash" | "bank" | "card" | "other" | undefined) ?? "cash",
                note: (body.note as string | undefined) ?? null,
              },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["partners"] });
          await qc.invalidateQueries({ queryKey: ["cashback-ledger"] });
          toast.success(t("common.saved"));
          setPayout(null);
        }}
      />
      <FormDialog
        open={Boolean(points)}
        onOpenChange={(v) => !v && setPoints(null)}
        title={t("page.partners.adjustPoints")}
        fields={POINTS_FIELDS}
        mode="create"
        onSubmit={async (body) => {
          if (!points) return;
          await unwrap(
            api.POST("/api/v1/partners/{partner_id}/points", {
              params: { path: { partner_id: points.id } },
              body: { points: Number(body.points), reason: String(body.reason) },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["partners"] });
          await qc.invalidateQueries({ queryKey: ["loyalty-points"] });
          toast.success(t("common.saved"));
          setPoints(null);
        }}
      />
    </>
  );
}
