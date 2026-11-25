"use client";

import { ExternalLink } from "lucide-react";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { openExportDocument } from "@/features/exportDocs";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

/** Hujjatlar jo'natma kartasida yaratiladi; bu yerda — ro'yxat va ochish. */
export default function ExportDocumentsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  return (
    <CrudPage
      resource="export-documents"
      title="nav.exportDocuments"
      description="page.exportDocuments.description"
      managePermission="export.manage"
      canCreate={false}
      canEdit={false}
      canDelete={false}
      filters={[
        { name: "kind", kind: "select", options: ENUMS.exportDocKind, enumGroup: "exportDocKind" },
        { name: "shipment_id", kind: "ref", ref: { resource: "export-shipments" } },
      ]}
      columns={[
        { key: "created_at", kind: "datetime" },
        { key: "kind", kind: "enum", enumGroup: "exportDocKind" },
        { key: "number", kind: "mono" },
        { key: "shipment_id", kind: "ref", ref: "export-shipments" },
        { key: "deal_id", kind: "ref", ref: "deals" },
      ]}
      extraActions={(row) => (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            void openExportDocument(String(row.id)).catch((err: unknown) =>
              toast.error(errorMessage(err)),
            )
          }
        >
          <ExternalLink />
          {t("page.shipment.openDoc")}
        </Button>
      )}
    />
  );
}
