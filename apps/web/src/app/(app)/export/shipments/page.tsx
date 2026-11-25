"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { SHIPMENT_FIELDS, upperCountry } from "@/features/exportDocs";
import { ENUMS } from "@/lib/enums";

export default function ShipmentsPage() {
  return (
    <CrudPage
      resource="export-shipments"
      title="nav.exportShipments"
      description="page.shipments.description"
      managePermission="export.manage"
      wideForm
      rowHref={(row) => `/export/shipments/${row.id}`}
      prepare={(body) => upperCountry(body)}
      filters={[
        {
          name: "status",
          kind: "select",
          options: ENUMS.shipmentStatus,
          enumGroup: "shipmentStatus",
        },
        { name: "destination_country", kind: "text" },
        { name: "incoterm", kind: "select", options: ENUMS.incoterm, enumGroup: "incoterm" },
        {
          name: "fx_due_to",
          param: "fx_due_date__lte",
          kind: "date",
          label: "page.shipments.fxDueBefore",
        },
      ]}
      columns={[
        {
          key: "destination_country",
          render: (row) =>
            [row.destination_country, row.destination_port].filter(Boolean).join(" · ") || "—",
        },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "incoterm", kind: "mono" },
        { key: "status", kind: "enum", enumGroup: "shipmentStatus" },
        { key: "containers", kind: "int" },
        { key: "area_m2", kind: "decimal" },
        { key: "etd", kind: "date" },
        { key: "eta", kind: "date" },
        { key: "fx_due_date", kind: "date" },
        { key: "fx_received_on", kind: "date" },
        { key: "fx_amount", kind: "money", currencyKey: "currency" },
      ]}
      fields={SHIPMENT_FIELDS}
    />
  );
}
