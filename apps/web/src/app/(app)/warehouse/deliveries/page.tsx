"use client";

import { CalendarClock, CheckCircle2, Truck, History } from "lucide-react";
import * as React from "react";
import { CrudPage } from "@/components/data/CrudPage";
import { StatTabs, useCount } from "@/features/statTabs";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

type DelTab = "planned" | "loaded" | "delivered" | "all";

export default function DeliveriesPage() {
  const { t, te } = useI18n();
  const [tab, setTab] = React.useState<DelTab>("all");
  const counts = {
    planned: useCount("deliveries", { status: "planned" }),
    loaded: useCount("deliveries", { status: "loaded" }),
    delivered: useCount("deliveries", { status: "delivered" }),
    all: useCount("deliveries", {}),
  };
  return (
    <CrudPage
      key={tab}
      defaultParams={tab === "all" ? {} : { status: tab }}
      resource="deliveries"
      title="nav.deliveries"
      description="page.deliveries.description"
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
    >
      <StatTabs<DelTab>
        value={tab}
        onChange={setTab}
        items={[
          {
            value: "all",
            label: t("common.all"),
            icon: History,
            tone: "--color-brand",
            count: counts.all,
          },
          {
            value: "planned",
            label: te("deliveryStatus", "planned"),
            icon: CalendarClock,
            tone: "--color-tone-amber",
            count: counts.planned,
          },
          {
            value: "loaded",
            label: te("deliveryStatus", "loaded"),
            icon: Truck,
            tone: "--color-tone-sky",
            count: counts.loaded,
          },
          {
            value: "delivered",
            label: te("deliveryStatus", "delivered"),
            icon: CheckCircle2,
            tone: "--color-tone-teal",
            count: counts.delivered,
          },
        ]}
      />
    </CrudPage>
  );
}
