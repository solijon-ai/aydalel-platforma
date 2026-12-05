"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { Badge } from "@/components/ui/misc";
import { COLLECTION_FIELDS, emptyLocalizedToObject, KeyThumb } from "@/features/furnitureCatalog";
import { useI18n } from "@/i18n/I18nProvider";

/** Mebel to'plamlari: ro'yxat. Rasmlar, xususiyatlar va tarkib — to'plam sahifasida. */
export default function FurnitureCollectionsPage() {
  const { t } = useI18n();
  return (
    <CrudPage
      resource="furniture-collections"
      title="nav.furnitureCollections"
      description="page.furnitureCollections.description"
      managePermission="furniture.manage"
      search
      wideForm
      prepare={(body) => emptyLocalizedToObject(body, ["description", "delivery_note"])}
      rowHref={(row) => `/furniture/collections/${row.id}`}
      filters={[
        {
          name: "room_id",
          kind: "ref",
          ref: { resource: "furniture-nodes", params: { kind: "room" } },
        },
        { name: "is_popular", kind: "bool" },
        { name: "is_public", kind: "bool" },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        {
          key: "photo_keys",
          sortable: false,
          render: (row) => <KeyThumb fileKey={row.photo_keys?.[0]} className="size-10" />,
        },
        { key: "name", kind: "localized" },
        { key: "code", kind: "mono" },
        { key: "room_id", kind: "ref", ref: "furniture-nodes" },
        {
          key: "is_popular",
          sortable: false,
          render: (row) =>
            row.is_popular ? <Badge tone="amber">{t("field.is_popular")}</Badge> : null,
        },
        { key: "is_public", kind: "bool" },
        { key: "active", kind: "bool" },
        { key: "position", label: "field.sortOrder", kind: "int" },
      ]}
      fields={[
        { name: "code", kind: "text", required: true, createOnly: true },
        ...COLLECTION_FIELDS,
      ]}
    />
  );
}
