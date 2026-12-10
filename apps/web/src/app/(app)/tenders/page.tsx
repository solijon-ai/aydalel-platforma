"use client";

import { CrudPage } from "@/components/data/CrudPage";
import {
  EimzoNote,
  PortalLink,
  ScoreBadge,
  TENDER_FIELDS,
  TenderSourceName,
} from "@/features/tenders";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { uzDisplay } from "@/lib/uzTranslit";

const SCORES = ["5", "6", "7", "8", "9", "10"] as const;

/**
 * Lot nomi 2 qatorda (to'liq matn — sichqoncha ustida), ostida buyurtmachi va hudud. Portal
 * kirillda bergan o'zbekcha matn o'zbek panelida lotinda ko'rinadi.
 */
function TitleCell({
  title,
  customer,
  region,
}: {
  title: string | null | undefined;
  customer: string | null | undefined;
  region: string | null | undefined;
}) {
  const { lang } = useI18n();
  const name = uzDisplay(title, lang) ?? "—";
  const meta = [uzDisplay(customer, lang), uzDisplay(region, lang)].filter(Boolean).join(" · ");
  return (
    <span className="flex min-w-56 max-w-md flex-col gap-0.5">
      <span className="line-clamp-2" title={name}>
        {name}
      </span>
      {meta ? (
        <span className="truncate text-xs font-normal text-muted-foreground" title={meta}>
          {meta}
        </span>
      ) : null}
    </span>
  );
}

export default function TendersPage() {
  return (
    <CrudPage
      resource="tenders"
      title="nav.tenders"
      description="page.tenders.description"
      managePermission="radar.manage"
      search
      wideForm
      canEdit={false}
      rowHref={(row) => `/tenders/${row.id}`}
      filters={[
        { name: "status", kind: "select", options: ENUMS.tenderStatus, enumGroup: "tenderStatus" },
        { name: "region", kind: "text" },
        {
          name: "min_score",
          param: "score__gte",
          kind: "select",
          options: SCORES,
          enumGroup: "score",
          label: "page.tenders.minScore",
        },
        {
          name: "from",
          param: "deadline_at__gte",
          kind: "date",
          label: "page.tenders.deadlineFrom",
        },
        { name: "to", param: "deadline_at__lte", kind: "date", label: "page.tenders.deadlineTo" },
        { name: "owner_id", kind: "member" },
      ]}
      // Ustunlar ixcham: buyurtmachi va hudud nom ostida, portal havolasi manba yonida —
      // jadval ekranga sig'adi, "Mas'ul menejer" kesilib qolmaydi.
      columns={[
        {
          key: "title",
          sortable: true,
          render: (row) => (
            <TitleCell title={row.title} customer={row.customer_name} region={row.region} />
          ),
        },
        { key: "score", render: (row) => <ScoreBadge score={row.score} /> },
        { key: "status", kind: "enum", enumGroup: "tenderStatus" },
        { key: "amount", kind: "money", currencyKey: "currency", className: "whitespace-nowrap" },
        { key: "deadline_at", kind: "datetime", className: "whitespace-nowrap" },
        {
          key: "source_code",
          render: (row) => (
            <span className="flex flex-col items-start gap-1">
              <span className="whitespace-nowrap text-xs">
                <TenderSourceName code={row.source_code} />
              </span>
              <PortalLink url={row.url} compact />
            </span>
          ),
        },
        { key: "owner_id", kind: "member", className: "whitespace-nowrap" },
      ]}
      fields={TENDER_FIELDS}
    >
      <div className="mb-4">
        <EimzoNote />
      </div>
    </CrudPage>
  );
}
