"use client";

import { useQuery } from "@tanstack/react-query";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { type Column, CrudPage } from "@/components/data/CrudPage";
import { Money, Num } from "@/components/data/display";
import { AdvicePanel } from "@/features/advice";
import { DateRangePicker, useDateRange } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { formatNumber } from "@/lib/money";

type Bucket = S["SourceBucketOut"];
type Row = Record<string, unknown>;

/**
 * Kampaniya natijasi uning so'rov manbasi (`source_id`) bo'yicha hisobotdan olinadi: xarajat,
 * so'rovlar, yopilgan bitimlar, so'rov narxi, ROAS. Bitta manbaga bir nechta kampaniya bog'langan
 * bo'lsa raqamni bo'lib bo'lmaydi — "—" va izoh (aks holda har biriga umumiy summa yoziladi).
 * ROAS faqat `finance.view_margin` bilan keladi (server kesadi).
 */
export default function AdCampaignsPage() {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const [range, setRange] = useDateRange(30);
  const canReport = can("analytics.read");
  const report = useQuery({
    queryKey: ["analytics", "report", range],
    queryFn: () => unwrap(api.GET("/api/v1/analytics/report", { params: { query: range } })),
    enabled: canReport,
    placeholderData: (previous) => previous,
  });
  const currency = report.data?.currency ?? "";
  const bySource = React.useMemo(() => {
    const map = new Map<string, Bucket>();
    for (const b of report.data?.by_source ?? []) if (b.source_id) map.set(b.source_id, b);
    return map;
  }, [report.data]);
  const [shared, setShared] = React.useState<Set<string>>(new Set());
  // Bir manbaga bog'langan kampaniyalar — natijani taqsimlab bo'lmaydi
  const trackShared = React.useCallback((rows: readonly { source_id?: string | null }[]) => {
    const seen = new Map<string, number>();
    for (const r of rows) {
      if (r.source_id) seen.set(r.source_id, (seen.get(r.source_id) ?? 0) + 1);
    }
    const next = new Set([...seen].filter(([, n]) => n > 1).map(([id]) => id));
    setShared((prev) =>
      prev.size === next.size && [...next].every((id) => prev.has(id)) ? prev : next,
    );
  }, []);

  const cell = (row: Row, pick: (b: Bucket) => React.ReactNode) => {
    const source = typeof row.source_id === "string" ? row.source_id : null;
    if (!source) return <span title={t("page.adCampaigns.noSource")}>—</span>;
    if (shared.has(source)) return <span title={t("page.adCampaigns.sharedSource")}>—</span>;
    if (report.isPending) return <span className="text-muted-foreground">…</span>;
    const b = bySource.get(source);
    return b ? pick(b) : <Num value={0} digits={0} />;
  };
  const results: Column<Row>[] = canReport
    ? [
        {
          key: "result_spend",
          label: "page.adCampaigns.spend",
          sortable: false,
          className: "text-right",
          render: (row) => cell(row, (b) => <Money value={b.spend} currency={currency} />),
        },
        {
          key: "result_leads",
          label: "page.adCampaigns.leads",
          sortable: false,
          className: "text-right",
          render: (row) => cell(row, (b) => <Num value={b.leads} digits={0} />),
        },
        {
          key: "result_won",
          label: "page.adCampaigns.won",
          sortable: false,
          className: "text-right",
          render: (row) => cell(row, (b) => <Num value={b.won} digits={0} />),
        },
        {
          key: "result_cpl",
          label: "page.adCampaigns.cpl",
          sortable: false,
          className: "text-right",
          render: (row) =>
            cell(row, (b) => (b.cpl ? <Money value={b.cpl} currency={currency} /> : "—")),
        },
        ...(can("finance.view_margin")
          ? [
              {
                key: "result_roas",
                label: "page.adCampaigns.roas",
                sortable: false,
                className: "text-right",
                render: (row: Row) => cell(row, (b) => (b.roas ? formatNumber(b.roas, lang) : "—")),
              } satisfies Column<Row>,
            ]
          : []),
      ]
    : [];

  return (
    <CrudPage
      resource="ad-campaigns"
      title="nav.adCampaigns"
      description="page.adCampaigns.description"
      managePermission="ads.manage"
      search
      headerActions={canReport ? <DateRangePicker value={range} onChange={setRange} /> : null}
      onRowsChange={trackShared}
      filters={[
        { name: "ad_account_id", kind: "ref", ref: { resource: "ad-accounts" } },
        {
          name: "status",
          kind: "select",
          options: ENUMS.campaignStatus,
          enumGroup: "campaignStatus",
        },
        { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
      ]}
      columns={[
        { key: "name", className: "min-w-[12rem]" },
        { key: "platform", kind: "enum", enumGroup: "adPlatform" },
        { key: "status", kind: "enum", enumGroup: "campaignStatus" },
        ...results,
        { key: "market", kind: "enum", enumGroup: "market" },
        { key: "ad_account_id", kind: "ref", ref: "ad-accounts" },
        { key: "source_id", kind: "ref", ref: "lead-sources" },
        { key: "utm_campaign", kind: "mono" },
      ]}
      fields={[
        {
          name: "ad_account_id",
          kind: "ref",
          ref: { resource: "ad-accounts" },
          required: true,
          createOnly: true,
        },
        { name: "external_id", kind: "text", required: true },
        { name: "name", kind: "text", required: true },
        {
          name: "status",
          kind: "select",
          options: ENUMS.campaignStatus,
          enumGroup: "campaignStatus",
        },
        { name: "market", kind: "select", options: ENUMS.market, enumGroup: "market" },
        { name: "utm_campaign", kind: "text" },
      ]}
    >
      {/* Qaysi kampaniyani ko'paytirish/to'xtatish: CPL va ROAS tenant o'rtachasiga nisbatan */}
      <AdvicePanel screen="campaigns" query={{ ...range }} enabled={canReport} className="mb-4" />
    </CrudPage>
  );
}
