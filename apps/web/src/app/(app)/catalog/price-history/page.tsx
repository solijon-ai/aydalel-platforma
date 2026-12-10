"use client";

import Link from "next/link";
import { CrudPage } from "@/components/data/CrudPage";
import { Ratio } from "@/components/data/display";
import { RefName } from "@/components/data/refs";
import { Badge } from "@/components/ui/misc";
import { useI18n } from "@/i18n/I18nProvider";
import { localized } from "@/lib/utils";

/**
 * Mahsulot nomi tarix yozuvining o'zida keladi (server o'chirilgan/arxivlangan mahsulotni ham
 * nomi bilan qaytaradi) — mahsulot o'chirilgan bo'lsa ham "ko'rinmaydi" chiqmaydi.
 */
function HistoryProduct({
  id,
  sku,
  name,
  deleted,
}: {
  id: string | null | undefined;
  sku: string | null | undefined;
  name: unknown;
  deleted: boolean | null | undefined;
}) {
  const { t, lang } = useI18n();
  const text = [sku, localized(name, lang, "")].filter(Boolean).join(" · ");
  if (!text) return <RefName resource="products" id={id} />;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {deleted || !id ? (
        <span>{text}</span>
      ) : (
        <Link href={`/catalog/products/${id}`} className="text-primary hover:underline">
          {text}
        </Link>
      )}
      {deleted ? <Badge>{t("page.priceHistory.archived")}</Badge> : null}
    </span>
  );
}

function HistoryPriceList({ id, name }: { id: string | null | undefined; name: unknown }) {
  const { lang } = useI18n();
  const text = localized(name, lang, "");
  return text ? <>{text}</> : <RefName resource="price-lists" id={id} />;
}

export default function PriceHistoryPage() {
  return (
    <CrudPage
      resource="price-history"
      title="nav.priceHistory"
      description="page.priceHistory.description"
      managePermission="prices.manage"
      canCreate={false}
      canEdit={false}
      canDelete={false}
      filters={[
        { name: "price_list_id", kind: "ref", ref: { resource: "price-lists" } },
        { name: "product_id", kind: "ref", ref: { resource: "products" } },
        { name: "from", param: "created_at__gte", kind: "date", label: "common.dateFrom" },
      ]}
      columns={[
        { key: "created_at", kind: "datetime" },
        {
          key: "product_id",
          render: (row) => (
            <HistoryProduct
              id={row.product_id}
              sku={row.product_sku}
              name={row.product_name}
              deleted={row.product_deleted}
            />
          ),
        },
        {
          key: "price_list_id",
          render: (row) => <HistoryPriceList id={row.price_list_id} name={row.price_list_name} />,
        },
        { key: "old_amount", kind: "money", currencyKey: "currency" },
        { key: "new_amount", kind: "money", currencyKey: "currency" },
        { key: "change_pct", render: (row) => <Ratio value={row.change_pct} /> },
        { key: "created_by", kind: "member" },
        { key: "approval_id", render: (row) => (row.approval_id ? "✓" : "—") },
      ]}
    />
  );
}
