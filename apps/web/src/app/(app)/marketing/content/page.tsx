"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { safeHref } from "@/features/reports";
import { ENUMS } from "@/lib/enums";

export default function ContentItemsPage() {
  return (
    <CrudPage
      resource="content-items"
      title="nav.contentItems"
      description="page.contentItems.description"
      managePermission="marketing.manage"
      search
      wideForm
      filters={[
        {
          name: "status",
          kind: "select",
          options: ENUMS.contentStatus,
          enumGroup: "contentStatus",
        },
        {
          name: "platform",
          kind: "select",
          options: ENUMS.contentPlatform,
          enumGroup: "contentPlatform",
        },
        { name: "kind", kind: "select", options: ENUMS.contentKind, enumGroup: "contentKind" },
        { name: "assignee_id", kind: "member" },
        { name: "from", param: "planned_on__gte", kind: "date", label: "common.dateFrom" },
        { name: "to", param: "planned_on__lte", kind: "date", label: "common.dateTo" },
      ]}
      columns={[
        { key: "planned_on", kind: "date" },
        { key: "published_at", kind: "datetime" },
        { key: "platform", kind: "enum", enumGroup: "contentPlatform" },
        { key: "account_ref" },
        { key: "kind", kind: "enum", enumGroup: "contentKind" },
        {
          key: "hook_text",
          render: (row) => (
            <span className="line-clamp-2 max-w-xs text-sm">
              {safeHref(row.url) ? (
                <a
                  href={safeHref(row.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  {row.hook_text || row.url}
                </a>
              ) : (
                row.hook_text || "—"
              )}
            </span>
          ),
        },
        { key: "status", kind: "enum", enumGroup: "contentStatus" },
        { key: "assignee_id", kind: "member" },
        { key: "collab_partner_id", kind: "ref", ref: "partners" },
        { key: "source_id", kind: "ref", ref: "lead-sources" },
      ]}
      fields={[
        {
          name: "platform",
          kind: "select",
          options: ENUMS.contentPlatform,
          enumGroup: "contentPlatform",
          required: true,
        },
        {
          name: "account_ref",
          kind: "text",
          required: true,
          hint: "page.contentItems.accountHint",
        },
        {
          name: "kind",
          kind: "select",
          options: ENUMS.contentKind,
          enumGroup: "contentKind",
          default: "other",
        },
        {
          name: "status",
          kind: "select",
          options: ENUMS.contentStatus,
          enumGroup: "contentStatus",
          default: "idea",
        },
        { name: "hook_text", kind: "textarea", hint: "page.contentItems.hookHint" },
        { name: "caption", kind: "textarea" },
        { name: "url", kind: "url" },
        { name: "external_id", kind: "text", hint: "page.contentItems.externalHint" },
        { name: "duration_sec", kind: "int" },
        { name: "planned_on", kind: "date" },
        { name: "published_at", kind: "datetime" },
        { name: "assignee_id", kind: "member" },
        { name: "collab_partner_id", kind: "ref", ref: { resource: "partners" } },
        { name: "script_id", kind: "ref", ref: { resource: "content-scripts" } },
      ]}
    />
  );
}
