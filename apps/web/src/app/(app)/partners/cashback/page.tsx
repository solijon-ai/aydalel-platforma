"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function CashbackLedgerPage() {
  return (
    <CrudPage
      resource="cashback-ledger"
      title="nav.cashbackLedger"
      description="page.cashbackLedger.description"
      managePermission="partners.payout"
      canCreate={false}
      canEdit={false}
      canDelete={false}
      filters={[
        { name: "partner_id", kind: "ref", ref: { resource: "partners" } },
        { name: "kind", kind: "select", options: ENUMS.cashbackKind, enumGroup: "cashbackKind" },
        { name: "from", param: "created_at__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "created_at__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "created_at", kind: "datetime" },
        { key: "partner_id", kind: "ref", ref: "partners" },
        { key: "kind", kind: "enum", enumGroup: "cashbackKind" },
        { key: "amount", kind: "money", currencyKey: "currency" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "note" },
      ]}
    />
  );
}
