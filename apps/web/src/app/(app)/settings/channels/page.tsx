"use client";

import { Link2 } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useErrorMessage } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

export default function ChannelsPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = React.useState<string | null>(null);

  async function connect(id: string) {
    setBusy(id);
    try {
      const res = await unwrap(
        api.POST("/api/v1/channels/{channel_id}/connect", { params: { path: { channel_id: id } } }),
      );
      const username = typeof res.bot?.username === "string" ? `@${res.bot.username}` : "";
      toast.success(t("page.channels.connected", { bot: username }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <CrudPage
      resource="channels"
      title="nav.channels"
      description="page.channels.description"
      managePermission="inbox.manage"
      wideForm
      filters={[
        { name: "kind", kind: "select", options: ENUMS.channelKind, enumGroup: "channelKind" },
        { name: "status", kind: "select", options: ENUMS.activeStatus, enumGroup: "activeStatus" },
      ]}
      columns={[
        { key: "name" },
        { key: "kind", kind: "enum", enumGroup: "channelKind" },
        { key: "status", kind: "enum", enumGroup: "activeStatus" },
        { key: "integration_id", kind: "ref", ref: "integrations" },
        { key: "source_id", kind: "ref", ref: "lead-sources" },
        { key: "default_owner_id", kind: "member" },
        { key: "ai_enabled", kind: "bool" },
      ]}
      fields={[
        {
          name: "kind",
          kind: "select",
          options: ENUMS.channelKind,
          enumGroup: "channelKind",
          required: true,
          createOnly: true,
        },
        { name: "name", kind: "text", required: true },
        { name: "integration_id", kind: "ref", ref: { resource: "integrations" } },
        { name: "external_id", kind: "text" },
        { name: "source_id", kind: "ref", ref: { resource: "lead-sources" } },
        { name: "default_owner_id", kind: "member" },
        { name: "status", kind: "select", options: ENUMS.activeStatus, enumGroup: "activeStatus" },
        { name: "ai_enabled", kind: "bool" },
        { name: "settings", kind: "json" },
      ]}
      extraActions={(row) =>
        row.kind === "telegram" && can("integrations.manage") ? (
          <Button
            variant="ghost"
            size="sm"
            loading={busy === row.id}
            onClick={() => void connect(String(row.id))}
          >
            <Link2 />
            {t("page.channels.connect")}
          </Button>
        ) : null
      }
    />
  );
}
