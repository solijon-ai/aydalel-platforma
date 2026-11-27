"use client";

import { ExternalLink, FileDown } from "lucide-react";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { downloadQuotePdf, openQuoteDocument } from "@/features/dealSections";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

export default function QuotesPage() {
  const { t } = useI18n();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  return (
    <CrudPage
      resource="quotes"
      title="nav.quotes"
      description="page.quotes.description"
      managePermission="deals.manage"
      search
      canCreate={false}
      filters={[
        { name: "status", kind: "select", options: ENUMS.quoteStatus, enumGroup: "quoteStatus" },
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
      ]}
      columns={[
        { key: "number", kind: "mono" },
        { key: "status", kind: "enum", enumGroup: "quoteStatus" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "total", kind: "money", currencyKey: "currency" },
        { key: "valid_until", kind: "date" },
        { key: "sent_at", kind: "datetime" },
      ]}
      fields={[
        { name: "status", kind: "select", options: ENUMS.quoteStatus, enumGroup: "quoteStatus" },
        { name: "valid_until", kind: "date" },
        { name: "note", kind: "textarea" },
      ]}
      extraActions={(row) => (
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("deals.quotes.open")}
            onClick={() =>
              openQuoteDocument(String(row.id)).catch((err) => toast.error(errorMessage(err)))
            }
          >
            <ExternalLink />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("deals.quotes.pdf")}
            title={t("deals.quotes.pdf")}
            onClick={() =>
              downloadQuotePdf({ id: String(row.id), number: row.number }).catch((err) =>
                toast.error(errorMessage(err)),
              )
            }
          >
            <FileDown />
          </Button>
        </>
      )}
    />
  );
}
