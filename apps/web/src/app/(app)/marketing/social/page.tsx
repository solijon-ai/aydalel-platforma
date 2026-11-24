"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { ENUMS } from "@/lib/enums";

export default function SocialStatsPage() {
  return (
    <CrudPage
      resource="social-stats"
      title="nav.socialStats"
      description="page.socialStats.description"
      managePermission="marketing.manage"
      filters={[
        {
          name: "platform",
          kind: "select",
          options: ENUMS.socialPlatform,
          enumGroup: "socialPlatform",
        },
        { name: "account_ref", kind: "text" },
        { name: "day_from", param: "day__gte", kind: "date", label: "common.dateFrom" },
        { name: "day_to", param: "day__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "day", kind: "date" },
        { key: "platform", kind: "enum", enumGroup: "socialPlatform" },
        { key: "account_ref" },
        { key: "followers", kind: "int" },
        { key: "reach", kind: "int" },
        { key: "impressions", kind: "int" },
        { key: "engagement", kind: "int" },
        { key: "profile_visits", kind: "int" },
        { key: "messages", kind: "int" },
        { key: "website_clicks", kind: "int" },
      ]}
      fields={[
        {
          name: "platform",
          kind: "select",
          options: ENUMS.socialPlatform,
          enumGroup: "socialPlatform",
          required: true,
        },
        { name: "account_ref", kind: "text", required: true },
        { name: "day", kind: "date", required: true },
        { name: "followers", kind: "int" },
        { name: "reach", kind: "int" },
        { name: "impressions", kind: "int" },
        { name: "engagement", kind: "int" },
        { name: "profile_visits", kind: "int" },
        { name: "messages", kind: "int" },
        { name: "website_clicks", kind: "int" },
      ]}
    />
  );
}
