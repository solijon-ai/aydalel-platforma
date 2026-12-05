"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { useErrorMessage } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

/** Sotuv → marketing (7.16): Meta Custom Audiences va ularning sinxronlash holati. */
export default function AdAudiencesPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const qc = useQueryClient();
  const sync = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.POST("/api/v1/ad-audiences/{audience_id}/sync", {
          params: { path: { audience_id: id } },
        }),
      ),
    onSuccess: async () => {
      toast.success(t("page.adAudiences.syncQueued"));
      await qc.invalidateQueries({ queryKey: ["ad-audiences"] });
    },
    onError: (err: unknown) => toast.error(errorMessage(err)),
  });

  return (
    <CrudPage
      resource="ad-audiences"
      title="nav.adAudiences"
      description="page.adAudiences.description"
      managePermission="marketing.manage"
      filters={[
        {
          name: "kind",
          kind: "select",
          options: ENUMS.audienceKind,
          enumGroup: "audienceKind",
        },
        {
          name: "status",
          kind: "select",
          options: ENUMS.audienceStatus,
          enumGroup: "audienceStatus",
        },
      ]}
      columns={[
        { key: "name" },
        { key: "kind", kind: "enum", enumGroup: "audienceKind" },
        { key: "ad_account_id", kind: "ref", ref: "ad-accounts" },
        { key: "status", kind: "enum", enumGroup: "audienceStatus" },
        { key: "member_count", kind: "int" },
        { key: "last_synced_at", kind: "datetime" },
        { key: "last_error", kind: "mono" },
        { key: "external_id", kind: "mono" },
        { key: "auto_sync", kind: "bool" },
      ]}
      fields={[
        {
          name: "ad_account_id",
          kind: "ref",
          ref: { resource: "ad-accounts", params: { platform: "meta" } },
          required: true,
          createOnly: true,
          hint: "page.adAudiences.piiHint",
        },
        {
          name: "kind",
          kind: "select",
          options: ENUMS.audienceKind,
          enumGroup: "audienceKind",
          required: true,
          createOnly: true,
        },
        { name: "name", kind: "text", required: true },
        { name: "top_pct", kind: "int", default: 20 },
        { name: "lookalike_country", kind: "text" },
        { name: "lookalike_ratio", kind: "decimal" },
        { name: "auto_sync", kind: "bool", default: true },
      ]}
      extraActions={(row) =>
        can("marketing.manage") ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("page.adAudiences.sync")}
            title={t("page.adAudiences.sync")}
            disabled={sync.isPending || row.status === "syncing"}
            onClick={() => sync.mutate(String(row.id))}
          >
            <RefreshCw />
          </Button>
        ) : null
      }
    />
  );
}
