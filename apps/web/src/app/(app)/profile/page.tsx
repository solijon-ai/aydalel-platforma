"use client";

import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  Field,
  PageHeader,
} from "@/components/ui/misc";
import { InlineError } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDateTime } from "@/lib/format";

const MIN_PASSWORD = 10;

export default function ProfilePage() {
  const { t, te, lang } = useI18n();
  const { me } = useAuth();
  const toast = useToast();
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [local, setLocal] = React.useState<string | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const [link, setLink] = React.useState<{
    url: string | null;
    start_parameter: string;
    expires_at: string;
  } | null>(null);
  const [linking, setLinking] = React.useState(false);
  const [linkError, setLinkError] = React.useState<unknown>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (next.length < MIN_PASSWORD)
      return setLocal(t("profile.passwordTooShort", { n: MIN_PASSWORD }));
    if (next !== confirm) return setLocal(t("profile.passwordMismatch"));
    setLocal(null);
    setBusy(true);
    try {
      await unwrap(
        api.PUT("/api/v1/me/password", {
          body: { current_password: current || null, new_password: next },
        }),
      );
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success(t("profile.passwordChanged"));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function linkTelegram() {
    setLinkError(null);
    setLinking(true);
    try {
      const out = await unwrap(api.POST("/api/v1/me/telegram-link", {}));
      setLink(out);
      if (out.url) window.open(out.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setLinkError(err);
    } finally {
      setLinking(false);
    }
  }

  if (!me) return null;
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader title={t("shell.profile")} />
      <Card>
        <CardContent>
          <DescList
            items={[
              { label: t("field.display_name"), value: me.display_name },
              { label: t("nav.roles"), value: me.roles.map((r) => te("role", r)).join(", ") },
              { label: t("nav.company"), value: me.tenant.name },
              { label: t("settings.timezone"), value: me.tenant.timezone },
              { label: t("settings.baseCurrency"), value: me.tenant.base_currency },
            ]}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("profile.telegram")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <p>{me.telegram_linked ? t("profile.telegramLinked") : t("profile.telegramHint")}</p>
          {link ? (
            <div className="rounded-md border bg-muted/40 p-3">
              {link.url ? (
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  {t("profile.telegramOpenBot")}
                </a>
              ) : (
                <p>
                  {t("profile.telegramSendCommand")}{" "}
                  <code className="break-all">/start {link.start_parameter}</code>
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {t("profile.telegramExpires", { time: formatDateTime(link.expires_at, lang) })}
              </p>
            </div>
          ) : null}
          <InlineError error={linkError} />
          <Button
            type="button"
            variant={me.telegram_linked ? "outline" : "default"}
            loading={linking}
            onClick={() => void linkTelegram()}
            className="justify-self-start self-start"
          >
            {me.telegram_linked ? t("profile.telegramRelink") : t("profile.telegramLink")}
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("profile.changePassword")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid max-w-md gap-4" noValidate>
            <Field label={t("profile.currentPassword")} htmlFor="p-cur">
              <Input
                id="p-cur"
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </Field>
            <Field
              label={t("profile.newPassword")}
              htmlFor="p-new"
              hint={t("profile.passwordHint", { n: MIN_PASSWORD })}
            >
              <Input
                id="p-new"
                type="password"
                autoComplete="new-password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
              />
            </Field>
            <Field label={t("profile.confirmPassword")} htmlFor="p-confirm">
              <Input
                id="p-confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </Field>
            {local ? (
              <p className="text-sm text-destructive" role="alert">
                {local}
              </p>
            ) : null}
            <InlineError error={error} />
            <Button type="submit" loading={busy} className="justify-self-start">
              {t("common.save")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
