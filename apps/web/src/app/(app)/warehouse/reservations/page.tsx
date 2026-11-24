"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Unlock } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

export default function ReservationsPage() {
  const { t } = useI18n();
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
      defaultParams={{}}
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
    />
  );
}
