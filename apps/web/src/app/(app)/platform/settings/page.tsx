"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";
import { DateText } from "@/components/data/display";
import { ConfirmDialog } from "@/components/data/Form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Field,
  PageHeader,
} from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";

type Settings = components["schemas"]["SettingsOut"];
type Setting = components["schemas"]["SettingOut"];
type SecretKey = "llm_api_key" | "staff_bot_token";

const SOURCE_TONE = { panel: "success", env: "warning", none: "danger" } as const;

const QUERY_KEY = ["platform", "settings"] as const;

/** Bitta sir: holati, yangi qiymat kiritish va paneldagi qiymatni olib tashlash. */
function SecretCard({
  secretKey,
  setting,
  children,
}: {
  secretKey: SecretKey;
  setting: Setting | undefined;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [value, setValue] = React.useState("");
  const [confirmClear, setConfirmClear] = React.useState(false);
  const source = setting?.source ?? "none";

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT("/api/v1/platform/settings/{key}", {
          params: { path: { key: secretKey } },
          body: { value: value.trim() },
        }),
      ),
    onSuccess: (data) => {
      qc.setQueryData(QUERY_KEY, data);
      setValue("");
      if (data.webhook === "failed") toast.error(t("page.platform.webhookFailed"));
      else if (data.webhook === "skipped") toast.success(t("page.platform.savedNoWebhook"));
      else toast.success(t("common.saved"));
    },
  });
  const clear = useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE("/api/v1/platform/settings/{key}", { params: { path: { key: secretKey } } }),
      ),
    onSuccess: (data) => {
      qc.setQueryData(QUERY_KEY, data);
      setConfirmClear(false);
      toast.success(t("page.platform.cleared"));
    },
  });

  const inputId = `ps-${secretKey}`;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t(`page.platform.${secretKey}.title`)}</CardTitle>
        <Badge tone={SOURCE_TONE[source]}>{t(`page.platform.source.${source}`)}</Badge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t(`page.platform.${secretKey}.text`)}</p>
        {setting?.updated_at ? (
          <p className="text-xs text-muted-foreground">
            {t("page.platform.updatedAt")}: <DateText value={setting.updated_at} time />
          </p>
        ) : null}
        {children}
        <form
          className="flex flex-col gap-3"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) save.mutate();
          }}
        >
          <Field
            label={t(source === "none" ? "page.platform.enter" : "page.platform.replace")}
            htmlFor={inputId}
            hint={t(`page.platform.${secretKey}.hint`)}
          >
            {/* Qiymat hech qachon qaytarilmaydi: maydon doim bo'sh ochiladi */}
            <Input
              id={inputId}
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              className="font-mono"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </Field>
          <InlineError error={save.error ?? clear.error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending} disabled={!value.trim()}>
              {t("common.save")}
            </Button>
            {source === "panel" ? (
              <Button variant="outline" onClick={() => setConfirmClear(true)}>
                {t("page.platform.clear")}
              </Button>
            ) : null}
          </div>
        </form>
      </CardContent>
      <ConfirmDialog
        open={confirmClear}
        title={t("page.platform.clear")}
        description={t("page.platform.clearText")}
        confirmLabel={t("page.platform.clearConfirm")}
        destructive
        onConfirm={() => clear.mutateAsync()}
        onOpenChange={setConfirmClear}
      />
    </Card>
  );
}

export default function PlatformSettingsPage() {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => unwrap(api.GET("/api/v1/platform/settings")),
  });
  const data: Settings | undefined = query.data;
  const byKey = (key: string) => data?.items.find((i) => i.key === key);
  const username = byKey("staff_bot_username")?.value;

  return (
    <div>
      <PageHeader title={t("nav.platformSettings")} description={t("page.platform.description")} />
      {query.isPending ? (
        <Spinner />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <SecretCard secretKey="llm_api_key" setting={byKey("llm_api_key")} />
          <SecretCard secretKey="staff_bot_token" setting={byKey("staff_bot_token")}>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">{t("page.platform.botName")}</dt>
              <dd className="font-medium">{username ? `@${username}` : "—"}</dd>
              <dt className="text-muted-foreground">{t("page.platform.webhook")}</dt>
              <dd className="break-all font-mono text-xs">
                {data?.staff_webhook_url ?? t("page.platform.webhookNoUrl")}
              </dd>
            </dl>
          </SecretCard>
        </div>
      )}
    </div>
  );
}
