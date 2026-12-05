"use client";

import { CrudPage } from "@/components/data/CrudPage";
import {
  emptyLocalizedToObject,
  FURNITURE_NODE_KINDS,
  KeyThumb,
} from "@/features/furnitureCatalog";

/**
 * Mebel katalogi bo'limlari: xonalar (`room`) va modullar (`category`) — saytdagi rasmli kartalar.
 * Rasm va bog'langan mahsulotlar — bo'lim sahifasida.
 */
export default function FurnitureNodesPage() {
  return (
    <CrudPage
      resource="furniture-nodes"
      title="nav.furnitureNodes"
      description="page.furnitureNodes.description"
      managePermission="furniture.manage"
      search
      prepare={(body) => emptyLocalizedToObject(body, ["description"])}
      rowHref={(row) => `/furniture/nodes/${row.id}`}
      filters={[
        {
          name: "kind",
          kind: "select",
          options: FURNITURE_NODE_KINDS,
          enumGroup: "furnitureNodeKind",
        },
        { name: "active", kind: "bool" },
      ]}
      columns={[
        {
          key: "image_key",
          sortable: false,
          render: (row) => <KeyThumb fileKey={row.image_key} className="size-10" />,
        },
        { key: "name", kind: "localized" },
        { key: "code", kind: "mono" },
        { key: "kind", kind: "enum", enumGroup: "furnitureNodeKind" },
        { key: "position", label: "field.sortOrder", kind: "int" },
        { key: "active", kind: "bool" },
      ]}
      fields={[
        {
          name: "kind",
          kind: "select",
          required: true,
          createOnly: true,
          default: "room",
          options: FURNITURE_NODE_KINDS,
          enumGroup: "furnitureNodeKind",
        },
        {
          name: "code",
          kind: "text",
          required: true,
          hint: "page.furnitureNodes.codeHint",
        },
        { name: "name", kind: "localized", required: true },
        { name: "description", kind: "localized" },
        { name: "active", kind: "bool", default: true },
        { name: "position", kind: "int", label: "field.sortOrder", default: 0 },
      ]}
    />
  );
}
