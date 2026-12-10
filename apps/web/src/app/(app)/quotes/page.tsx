"use client";

import { CheckCircle2, ExternalLink, FileDown, FilePen, FileText, Send } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { downloadQuotePdf, openQuoteDocument } from "@/features/dealSections";
import { StatTabs, useCount } from "@/features/statTabs";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

type QuoteTab = "all" | "draft" | "sent" | "accepted";

export default function QuotesPage() {
  const { t, te } = useI18n();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [tab, setTab] = React.useState<QuoteTab>("all");
  const counts = {
    all: useCount("quotes", {}),
    draft: useCount("quotes", { status: "draft" }),
    sent: useCount("quotes", { status: "sent" }),
    accepted: useCount("quotes", { status: "accepted" }),
  };
  return (
    <CrudPage
      key={tab}
      defaultParams={tab === "all" ? {} : { status: tab }}
      resource="quotes"
      title="nav.quotes"
      description="page.quotes.description"
      managePermission="deals.manage"
      search
      canCreate={false}
      emptyTitle={tab === "all" ? t("quotes.emptyTitle") : undefined}
      emptyHint={
        // Narx taklifi faqat bitim kartasidan tuziladi — qayerga borishni ko'rsatamiz
        <>
          {t("quotes.emptyHint")}{" "}
          <Link href="/deals" className="font-medium text-primary hover:underline">
            {t("quotes.goToDeals")}
          </Link>
        </>
      }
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
    >
      <StatTabs<QuoteTab>
        value={tab}
        onChange={setTab}
        items={[
          {
            value: "all",
            label: t("common.all"),
            icon: FileText,
            tone: "--color-brand",
            count: counts.all,
          },
          {
            value: "draft",
            label: te("quoteStatus", "draft"),
            icon: FilePen,
            tone: "--color-tone-amber",
            count: counts.draft,
          },
          {
            value: "sent",
            label: te("quoteStatus", "sent"),
            icon: Send,
            tone: "--color-tone-sky",
            count: counts.sent,
          },
          {
            value: "accepted",
            label: te("quoteStatus", "accepted"),
            icon: CheckCircle2,
            tone: "--color-tone-teal",
            count: counts.accepted,
          },
        ]}
      />
    </CrudPage>
  );
}
