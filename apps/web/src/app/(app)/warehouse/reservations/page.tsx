"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Lock, PackageCheck, Unlock, History } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { StatTabs, useCount } from "@/features/statTabs";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

type ResTab = "active" | "shipped" | "released" | "all";

export default function ReservationsPage() {
  const { t, te } = useI18n();
  const [tab, setTab] = React.useState<ResTab>("active");
  const counts = {
    active: useCount("reservations", { status: "active" }),
    shipped: useCount("reservations", { status: "shipped" }),
    released: useCount("reservations", { status: "released" }),
    all: useCount("reservations", {}),
  };
  const { can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = React.useState<string | null>(null);

  async function release(id: string) {
    setBusy(id);
    try {
      await unwrap(
        api.POST("/api/v1/reservations/{reservation_id}/release", {
          params: { path: { reservation_id: id } },
        }),
      );
      await qc.invalidateQueries({ queryKey: ["reservations"] });
      await qc.invalidateQueries({ queryKey: ["stock-batches"] });
      toast.success(t("page.reservations.released"));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <CrudPage
      resource="reservations"
      title="nav.reservations"
      description="page.reservations.description"
      managePermission="stock.reserve"
      canCreate={false}
      canEdit={false}
      canDelete={false}
      key={tab}
      defaultParams={tab === "all" ? {} : { status: tab }}
      filters={[
        {
          name: "status",
          kind: "select",
          options: ENUMS.reservationStatus,
          enumGroup: "reservationStatus",
        },
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
      ]}
      columns={[
        { key: "created_at", kind: "datetime" },
        { key: "batch_id", kind: "ref", ref: "stock-batches" },
        { key: "product_id", kind: "ref", ref: "products" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "quantity", kind: "decimal" },
        { key: "status", kind: "enum", enumGroup: "reservationStatus" },
        { key: "expires_at", kind: "datetime" },
        { key: "reserved_by", kind: "member" },
      ]}
      extraActions={(row) =>
        row.status === "active" && can("stock.reserve") ? (
          <Button
            variant="ghost"
            size="sm"
            loading={busy === row.id}
            onClick={() => void release(String(row.id))}
          >
            <Unlock />
            {t("page.reservations.release")}
          </Button>
        ) : null
      }
    >
      <StatTabs<ResTab>
        value={tab}
        onChange={setTab}
        items={[
          {
            value: "active",
            label: te("reservationStatus", "active"),
            icon: Lock,
            tone: "--color-tone-amber",
            count: counts.active,
          },
          {
            value: "shipped",
            label: te("reservationStatus", "shipped"),
            icon: PackageCheck,
            tone: "--color-tone-teal",
            count: counts.shipped,
          },
          {
            value: "released",
            label: te("reservationStatus", "released"),
            icon: Unlock,
            tone: "--color-tone-sky",
            count: counts.released,
          },
          {
            value: "all",
            label: t("common.all"),
            icon: History,
            tone: "--color-brand",
            count: counts.all,
          },
        ]}
      />
    </CrudPage>
  );
}
