"use client";

import { Webhook } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DescList } from "@/components/ui/misc";
import { InlineError, Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

function WebhookDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useI18n();
  const [data, setData] = React.useState<{
    webhook_url: string;
    verify_token?: string | null;
  } | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  React.useEffect(() => {
    unwrap(
      api.GET("/api/v1/integrations/{integration_id}/webhook", {
        params: { path: { integration_id: id } },
      }),
    )
      .then(setData)
      .catch(setError);
  }, [id]);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={t("page.integrations.webhook")} closeLabel={t("common.close")}>
        {error ? (
          <InlineError error={error} />
        ) : !data ? (
          <Spinner />
        ) : (
          <DescList
            items={[
              {
                label: t("page.integrations.webhookUrl"),
                value: (
                  <code className="select-all break-all font-mono text-xs">{data.webhook_url}</code>
                ),
              },
              ...(data.verify_token
                ? [
                    {
                      label: t("page.integrations.verifyToken"),
                      value: (
                        <code className="select-all break-all font-mono text-xs">
                          {data.verify_token}
                        </code>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function IntegrationsPage() {
  const { t } = useI18n();
  const [webhookFor, setWebhookFor] = React.useState<string | null>(null);
  const fields = [
    {
      name: "kind",
      kind: "select" as const,
      options: ENUMS.integrationKind,
      enumGroup: "integrationKind",
      required: true,
      createOnly: true,
    },
    { name: "name", kind: "text" as const, required: true },
    {
      name: "status",
      kind: "select" as const,
      options: ENUMS.activeStatus,
      enumGroup: "activeStatus",
    },
    { name: "settings", kind: "json" as const, hint: "page.integrations.settingsHint" as const },
    { name: "secret", kind: "password" as const, hint: "page.integrations.secretHint" as const },
  ];
  return (
    <>
      <CrudPage
        resource="integrations"
        title="nav.integrations"
        description="page.integrations.description"
        managePermission="integrations.manage"
        wideForm
        filters={[
          {
            name: "kind",
            kind: "select",
            options: ENUMS.integrationKind,
            enumGroup: "integrationKind",
          },
          {
            name: "status",
            kind: "select",
            options: ["active", "disabled", "error"],
            enumGroup: "activeStatus",
          },
        ]}
        columns={[
          { key: "name" },
          { key: "kind", kind: "enum", enumGroup: "integrationKind" },
          { key: "status", kind: "enum", enumGroup: "activeStatus" },
          {
            key: "secret_id",
            label: "page.integrations.secretSet",
            render: (row) => (row.secret_id ? t("common.yes") : t("common.no")),
          },
          { key: "last_success_at", kind: "datetime" },
          {
            key: "last_error",
            render: (row) => <span className="text-destructive">{row.last_error ?? "—"}</span>,
          },
        ]}
        fields={fields}
        extraActions={(row) =>
          row.kind === "instagram" || row.kind === "facebook" || row.kind === "whatsapp" ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("page.integrations.webhook")}
              onClick={() => setWebhookFor(String(row.id))}
            >
              <Webhook />
            </Button>
          ) : null
        }
      />
      {webhookFor ? <WebhookDialog id={webhookFor} onClose={() => setWebhookFor(null)} /> : null}
    </>
  );
}
