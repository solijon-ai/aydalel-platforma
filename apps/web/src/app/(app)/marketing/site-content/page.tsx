"use client";

import { useUpdateResource } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage, ToggleCell } from "@/components/data/CrudPage";
import { useToast } from "@/components/ui/toast";
import { useErrorMessage } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

export default function SiteContentPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const update = useUpdateResource("site-content");
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const canManage = can("marketing.manage");
  return (
    <CrudPage
      resource="site-content"
      title="nav.siteContent"
      description="page.siteContent.description"
      managePermission="marketing.manage"
      search
      wideForm
      filters={[
        { name: "locale", kind: "select", options: ENUMS.contentLang, enumGroup: "lang" },
        { name: "published", kind: "bool" },
      ]}
      columns={[
        { key: "key", kind: "mono" },
        { key: "locale", kind: "enum", enumGroup: "lang" },
        { key: "content", kind: "json" },
        {
          key: "published",
          render: (row) => (
            <ToggleCell
              label={t("field.published")}
              checked={Boolean(row.published)}
              disabled={!canManage || update.isPending}
              onChange={(v) =>
                update.mutate(
                  { id: row.id, body: { published: v } },
                  { onError: (err) => toast.error(errorMessage(err)) },
                )
              }
            />
          ),
        },
        { key: "updated_at", kind: "datetime" },
      ]}
      fields={[
        {
          name: "key",
          kind: "text",
          required: true,
          createOnly: true,
          hint: "page.siteContent.keyHint",
        },
        {
          name: "locale",
          kind: "select",
          options: ENUMS.contentLang,
          enumGroup: "lang",
          required: true,
          createOnly: true,
        },
        { name: "content", kind: "json", required: true },
        { name: "published", kind: "bool" },
      ]}
    />
  );
}
