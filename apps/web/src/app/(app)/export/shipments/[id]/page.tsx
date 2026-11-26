"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ExternalLink, FilePlus2, Pencil } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import * as React from "react";
import { api, unwrap, updateResource } from "@/api/client";
import { useResourceItem, useResourceList } from "@/api/hooks";
import type { PatchOf, Shipment } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DataTable } from "@/components/data/CrudPage";
import { DateText, EnumBadge, Money, Num } from "@/components/data/display";
import { FormDialog } from "@/components/data/Form";
import { RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
} from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner, useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import {
  exportDocumentPath,
  openExportDocument,
  SHIPMENT_FIELDS,
  upperCountry,
} from "@/features/exportDocs";
import { useI18n } from "@/i18n/I18nProvider";
import { openDocumentWindow } from "@/lib/documents";
import { ENUMS } from "@/lib/enums";
import { todayIso } from "@/lib/format";

type DocKind = (typeof ENUMS.exportDocKind)[number];

function DocumentsCard({ shipment }: { shipment: Shipment }) {
  const { t, te } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const qc = useQueryClient();
  const docs = useResourceList("export-documents", { shipment_id: shipment.id }, { limit: 50 });
  const [busy, setBusy] = React.useState<DocKind | null>(null);

  async function generate(kind: DocKind) {
    setBusy(kind);
    // Oyna bosish paytida ochiladi — so'rovdan keyin ochilsa brauzer bloklaydi.
    const win = openDocumentWindow();
    try {
      const doc = await unwrap(
        api.POST("/api/v1/export-shipments/{shipment_id}/documents", {
          params: { path: { shipment_id: shipment.id } },
          body: { kind },
        }),
      );
      await qc.invalidateQueries({ queryKey: ["export-documents"] });
      toast.success(t("page.shipment.docCreated", { kind: te("exportDocKind", kind) }));
      await win.show(exportDocumentPath(doc.id));
    } catch (err) {
      win.close();
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function open(id: string) {
    try {
      await openExportDocument(id);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("nav.exportDocuments")}</CardTitle>
      </CardHeader>
      {can("export.manage") ? (
        <CardContent className="flex flex-wrap gap-2 border-b">
          {ENUMS.exportDocKind.map((kind) => (
            <Button
              key={kind}
              size="sm"
              variant="outline"
              loading={busy === kind}
              disabled={busy !== null}
              onClick={() => void generate(kind)}
            >
              <FilePlus2 />
              {te("exportDocKind", kind)}
            </Button>
          ))}
        </CardContent>
      ) : null}
      {docs.isPending ? (
        <Spinner />
      ) : docs.isError ? (
        <ErrorState error={docs.error} />
      ) : docs.items.length === 0 ? (
        <EmptyState title={t("page.shipment.noDocs")} />
      ) : (
        <DataTable
          rows={docs.items}
          columns={[
            { key: "created_at", kind: "datetime" },
            { key: "kind", kind: "enum", enumGroup: "exportDocKind" },
            { key: "number", kind: "mono" },
          ]}
          actions={(row) => (
            <Button size="sm" variant="ghost" onClick={() => void open(row.id)}>
              <ExternalLink />
              {t("page.shipment.openDoc")}
            </Button>
          )}
        />
      )}
    </Card>
  );
}

export default function ShipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, tf, te } = useI18n();
  const { can, me } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const shipment = useResourceItem("export-shipments", id);
  const [editing, setEditing] = React.useState(false);

  if (shipment.isPending) return <Spinner />;
  if (shipment.isError)
    return <ErrorState error={shipment.error} onRetry={() => void shipment.refetch()} />;
  const s = shipment.data;
  // Valyuta tushumi muddati o'tgan, lekin tushum yo'q (sanalar ISO satr sifatida solishtiriladi).
  const fxOverdue = Boolean(
    s.fx_due_date && !s.fx_received_on && s.fx_due_date < todayIso(me?.tenant.timezone),
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`${t("nav.exportShipments")}: ${[s.destination_country, s.destination_port].filter(Boolean).join(" · ")}`}
        description={<EnumBadge group="shipmentStatus" value={s.status} />}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/export/shipments">
                <ArrowLeft />
                {t("common.back")}
              </Link>
            </Button>
            {can("export.manage") ? (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil />
                {t("common.edit")}
              </Button>
            ) : null}
          </>
        }
      />
      {fxOverdue ? (
        <Card className="border-destructive/40">
          <CardContent className="flex items-center gap-2 p-4 text-sm">
            <AlertTriangle className="size-5 text-destructive" aria-hidden />
            {t("page.shipment.fxOverdue")}
          </CardContent>
        </Card>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("common.details")}</CardTitle>
          </CardHeader>
          <CardContent>
            <DescList
              items={[
                { label: tf("deal_id"), value: <RefName resource="deals" id={s.deal_id} /> },
                { label: tf("incoterm"), value: s.incoterm ? te("incoterm", s.incoterm) : "—" },
                { label: tf("containers"), value: <Num value={s.containers} digits={0} /> },
                { label: tf("area_m2"), value: <Num value={s.area_m2} /> },
                { label: tf("weight_kg"), value: <Num value={s.weight_kg} /> },
                { label: tf("pallets"), value: <Num value={s.pallets} digits={0} /> },
                { label: tf("etd"), value: <DateText value={s.etd} /> },
                { label: tf("eta"), value: <DateText value={s.eta} /> },
                { label: tf("fx_due_date"), value: <DateText value={s.fx_due_date} /> },
                { label: tf("fx_received_on"), value: <DateText value={s.fx_received_on} /> },
                {
                  label: tf("fx_amount"),
                  value: <Money value={s.fx_amount} currency={s.currency} />,
                },
              ]}
            />
          </CardContent>
        </Card>
        <DocumentsCard shipment={s} />
      </div>
      <FormDialog
        open={editing}
        onOpenChange={setEditing}
        title={t("common.edit")}
        wide
        fields={SHIPMENT_FIELDS}
        source={s}
        mode="patch"
        onSubmit={async (body) => {
          if (Object.keys(body).length > 0) {
            const updated = await updateResource(
              "export-shipments",
              id,
              upperCountry(body) as PatchOf<"export-shipments">,
            );
            qc.setQueryData(["export-shipments", "item", id], updated);
            await qc.invalidateQueries({ queryKey: ["export-shipments", "list"] });
          }
          toast.success(t("common.saved"));
          setEditing(false);
        }}
      />
    </div>
  );
}
