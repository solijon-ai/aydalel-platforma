"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { TenderSourceName } from "@/features/tenders";
import { useI18n } from "@/i18n/I18nProvider";
import { uzDisplay } from "@/lib/uzTranslit";

function Text({ value, clamp = false }: { value: string | null | undefined; clamp?: boolean }) {
  const { lang } = useI18n();
  const shown = uzDisplay(value, lang);
  if (!shown) return <>—</>;
  return clamp ? (
    <span className="line-clamp-2 min-w-56 max-w-md" title={shown}>
      {shown}
    </span>
  ) : (
    <>{shown}</>
  );
}

/**
 * G'oliblar arxivi: faqat tender filtrlariga mos lotlar (`matched=true`) — nasos, IT,
 * geodeziya kabi aloqasiz lotlar g'oliblari raqobatchi bo'lib ko'rinmaydi.
 */
export default function TenderAwardsPage() {
  return (
    <CrudPage
      resource="tender-awards"
      title="nav.tenderAwards"
      description="page.tenderAwards.description"
      managePermission="radar.manage"
      search
      canCreate={false}
      canEdit={false}
      canDelete={false}
      defaultParams={{ matched: true }}
      filters={[
        { name: "region", kind: "text" },
        { name: "winner_inn", kind: "text" },
        { name: "we_participated", kind: "bool" },
        { name: "from", param: "awarded_at__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "awarded_at__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "awarded_at", kind: "date", className: "whitespace-nowrap" },
        { key: "title", sortable: true, render: (row) => <Text value={row.title} clamp /> },
        { key: "lot_number", kind: "mono" },
        { key: "winner_name", sortable: true, render: (row) => <Text value={row.winner_name} /> },
        { key: "winner_inn", kind: "mono" },
        { key: "amount", kind: "money", currencyKey: "currency", className: "whitespace-nowrap" },
        { key: "participants", kind: "int" },
        { key: "region", render: (row) => <Text value={row.region} /> },
        { key: "source_code", render: (row) => <TenderSourceName code={row.source_code} /> },
      ]}
    />
  );
}
