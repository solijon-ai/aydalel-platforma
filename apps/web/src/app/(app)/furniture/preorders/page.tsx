"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { CodeRefName, RefName } from "@/components/data/refs";
import {
  DimsText,
  FURNITURE_PAYMENTS,
  FURNITURE_PREORDER_STATUSES,
  NASIYA_STATUSES,
} from "@/features/furniture";
import { useI18n } from "@/i18n/I18nProvider";

/** Saytdagi mebel kalkulyatoridan kelgan oldindan buyurtmalar (bitim va mijoz bilan birga). */
export default function FurniturePreordersPage() {
  const { t } = useI18n();
  return (
    <CrudPage
      resource="furniture-preorders"
      title="nav.furniturePreorders"
      description="page.furniturePreorders.description"
      managePermission="furniture.manage"
      canCreate={false}
      canDelete={false}
      rowHref={(row) => `/furniture/preorders/${row.id}`}
      emptyHint={t("page.furniturePreorders.emptyHint")}
      filters={[
        {
          name: "status",
          kind: "select",
          options: FURNITURE_PREORDER_STATUSES,
          enumGroup: "furnitureStatus",
        },
        {
          name: "payment_method",
          kind: "select",
          options: FURNITURE_PAYMENTS,
          enumGroup: "furniturePayment",
        },
        {
          name: "nasiya_status",
          kind: "select",
          options: NASIYA_STATUSES,
          enumGroup: "nasiyaStatus",
        },
      ]}
      columns={[
        { key: "created_at", kind: "datetime" },
        {
          key: "template_code",
          sortable: false,
          render: (row) =>
            row.collection_id ? (
              <RefName resource="furniture-collections" id={row.collection_id} link={false} />
            ) : (
              <CodeRefName resource="furniture-templates" code={row.template_code ?? null} />
            ),
        },
        {
          key: "params",
          label: "page.furniturePreorder.size",
          sortable: false,
          render: (row) =>
            row.collection_id ? (
              t("page.furniturePreorder.setOrder")
            ) : (
              <DimsText params={row.params} />
            ),
        },
        { key: "total", kind: "money", currencyKey: "currency" },
        { key: "payment_method", kind: "enum", enumGroup: "furniturePayment" },
        { key: "nasiya_status", kind: "enum", enumGroup: "nasiyaStatus" },
        { key: "status", kind: "enum", enumGroup: "furnitureStatus" },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "owner_id", kind: "member" },
      ]}
      fields={[
        {
          name: "status",
          kind: "select",
          required: true,
          options: FURNITURE_PREORDER_STATUSES,
          enumGroup: "furnitureStatus",
        },
        { name: "note", kind: "textarea" },
      ]}
    />
  );
}
