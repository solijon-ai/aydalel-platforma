"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function PartnerReferralsPage() {
  return (
    <CrudPage
      resource="partner-referrals"
      title="nav.partnerReferrals"
      description="page.partnerReferrals.description"
      managePermission="partners.manage"
      filters={[
        { name: "partner_id", kind: "ref", ref: { resource: "partners" } },
        {
          name: "direction",
          kind: "select",
          options: ENUMS.referralDirection,
          enumGroup: "referralDirection",
        },
      ]}
      columns={[
        { key: "created_at", kind: "date" },
        { key: "partner_id", kind: "ref", ref: "partners" },
        { key: "direction", kind: "enum", enumGroup: "referralDirection" },
        { key: "contact_id", kind: "ref", ref: "contacts" },
        { key: "deal_id", kind: "ref", ref: "deals" },
        { key: "note" },
      ]}
      fields={[
        { name: "partner_id", kind: "ref", ref: { resource: "partners" }, required: true },
        {
          name: "direction",
          kind: "select",
          options: ENUMS.referralDirection,
          enumGroup: "referralDirection",
          required: true,
        },
        { name: "contact_id", kind: "ref", ref: { resource: "contacts" } },
        { name: "deal_id", kind: "ref", ref: { resource: "deals" } },
        { name: "note", kind: "textarea" },
      ]}
    />
  );
}
