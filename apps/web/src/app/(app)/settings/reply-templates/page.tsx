"use client";

import { CrudPage } from "@/components/data/CrudPage";

export default function ReplyTemplatesPage() {
  return (
    <CrudPage
      resource="reply-templates"
      title="nav.replyTemplates"
      description="page.replyTemplates.description"
      managePermission="inbox.manage"
      search
      wideForm
      columns={[
        { key: "title" },
        { key: "shortcut", kind: "mono" },
        { key: "body", kind: "localized" },
      ]}
      fields={[
        { name: "title", kind: "text", required: true },
        { name: "shortcut", kind: "text" },
        { name: "body", kind: "localized", required: true },
      ]}
    />
  );
}
