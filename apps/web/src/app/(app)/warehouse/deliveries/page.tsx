"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function DeliveriesPage() {
  return (
    <CrudPage
      resource="deliveries"
      title="nav.deliveries"
      managePermission="deliveries.manage"
      wideForm
      filters={[
        {
          name: "status",
          kind: "select",
          options: ENUMS.deliveryStatus,
          enumGroup: "deliveryStatus",
        },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
        { name: "from", param: "scheduled_on__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "scheduled_on__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "scheduled_on", kind: "date" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "status", kind: "enum", enumGroup: "deliveryStatus" },
        { key: "address" },
        { key: "vehicle_type" },
        { key: "weight_kg", kind: "decimal" },
        { key: "pallets", kind: "int" },
        { key: "cost", kind: "money", currencyKey: "currency" },
        { key: "driver" },
      ]}
      fields={[
        {
          name: "deal_id",
          kind: "ref",
          ref: { resource: "deals" },
          required: true,
          createOnly: true,
        },
        { name: "scheduled_on", kind: "date" },
        {
          name: "status",
          kind: "select",
          options: ENUMS.deliveryStatus,
          enumGroup: "deliveryStatus",
        },
        { name: "address", kind: "text", wide: true },
        { name: "vehicle_type", kind: "text" },
        { name: "driver", kind: "text" },
        { name: "weight_kg", kind: "decimal" },
        { name: "pallets", kind: "int" },
        { name: "cost", kind: "decimal" },
        { name: "currency", kind: "currency" },
        { name: "note", kind: "textarea" },
      ]}
    />
  );
}
