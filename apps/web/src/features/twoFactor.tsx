"use client";

/**
 * Ikki bosqichli tasdiqlash (TOTP): sozlash va o'chirish.
 *
 * Server qoidasi: sozlash va o'chirishdan oldin shaxs qayta tasdiqlanadi — joriy parol yoki
 * yaqinda (`MFA_FRESH_LOGIN_MINUTES`) ochilgan sessiya. Sessiya eski bo'lsa server
 * `auth.reauth_required` qaytaradi: shunda parol so'raladi va so'rov qayta yuboriladi
 * (parolsiz akkaunt — qayta kirish). Xato matnlari serverdan tarjima qilingan holda keladi.
 */
import QRCode from "qrcode";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { isApiError } from "@/api/http";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/misc";
import { PasswordInput } from "@/components/ui/password-input";
import { InlineError, Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";

export const REAUTH_REQUIRED = "auth.reauth_required";

export function isReauthRequired(error: unknown): boolean {
  return isApiError(error) && error.code === REAUTH_REQUIRED;
}

export function secretFromUri(uri: string): string | null {
  try {
    return new URL(uri).searchParams.get("secret");
  } catch {
    return null;
  }
}

/** Brauzer tekshiruvi o'rniga o'zimizning (tarjima qilinadigan) xabar. */
class LocalError {
  constructor(readonly key: MessageKey) {}
}

function ErrorLine({ error }: { error: unknown }) {
  const { t } = useI18n();
  if (error instanceof LocalError) return <Alert variant="destructive">{t(error.key)}</Alert>;
  return <InlineError error={error} />;
}

function CodeInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      id={id}
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      maxLength={6}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      required
    />
  );
}

/**
 * Sozlash: ochilishi bilan `POST /auth/2fa/setup`; sessiya eski bo'lsa — parol so'raladi.
 * Keyin QR (va qo'lda kiritish uchun kalit) va ilovadagi kod bilan yoqish.
 * `onRelogin` — parolsiz (faqat Telegram) akkaunt uchun qayta kirish yo'li.
 */
export function TotpSetupPanel({
  onEnabled,
  onRelogin,
  footer,
}: {
  onEnabled: () => Promise<void> | void;
  onRelogin?: () => void;
  footer?: React.ReactNode;
}) {
  const { t } = useI18n();
  const formId = React.useId();
  const [qr, setQr] = React.useState<string | null>(null);
  const [secret, setSecret] = React.useState<string | null>(null);
  const [needPassword, setNeedPassword] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [starting, setStarting] = React.useState(false);
  const [startError, setStartError] = React.useState<unknown>(null);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const started = React.useRef(false);

  const start = React.useCallback(async (currentPassword: string | null) => {
    setStarting(true);
    setStartError(null);
    try {
      const data = await unwrap(
        api.POST("/api/v1/auth/2fa/setup", {
          body: currentPassword ? { current_password: currentPassword } : undefined,
        }),
      );
      setNeedPassword(false);
      setPassword("");
      setSecret(secretFromUri(data.otpauth_uri));
      setQr(await QRCode.toDataURL(data.otpauth_uri, { margin: 1, width: 200 }));
    } catch (err) {
      // Sessiya eski: parol so'raladi (xabar matni — serverdan)
      if (isReauthRequired(err)) setNeedPassword(true);
      setStartError(err);
    } finally {
      setStarting(false);
    }
  }, []);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start(null);
  }, [start]);

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6) {
      setError(new LocalError("login.totpRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await unwrap(api.POST("/api/v1/auth/2fa/enable", { body: { code } }));
      await onEnabled();
    } catch (err) {
      setError(err);
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  if (needPassword) {
    return (
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!password) {
            setStartError(new LocalError("mfa.passwordRequired"));
            return;
          }
          void start(password);
        }}
      >
        <Alert variant="info">{t("mfa.reauthText")}</Alert>
        <Field label={t("profile.currentPassword")} htmlFor={`${formId}-pwd`}>
          <PasswordInput
            id={`${formId}-pwd`}
            autoComplete="current-password"
            value={password}
            autoFocus
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {isReauthRequired(startError) ? null : <ErrorLine error={startError} />}
        <Button type="submit" loading={starting}>
          {t("mfa.continue")}
        </Button>
        {onRelogin ? (
          <Button variant="ghost" onClick={onRelogin}>
            {t("mfa.relogin")}
          </Button>
        ) : null}
        {footer}
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">{t("mfa.intro")}</p>
      {startError ? <ErrorLine error={startError} /> : null}
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element -- data: URL QR, optimizatsiya kerak emas
        <img
          src={qr}
          alt={t("mfa.qrAlt")}
          width={200}
          height={200}
          className="mx-auto rounded border"
        />
      ) : starting ? (
        <Spinner />
      ) : null}
      {secret ? (
        <div className="text-center text-xs text-muted-foreground">
          {t("mfa.secret")}
          <code className="mt-1 block select-all break-all rounded bg-muted px-2 py-1 font-mono text-sm text-foreground">
            {secret}
          </code>
        </div>
      ) : null}
      <form className="flex flex-col gap-3" onSubmit={enable} noValidate>
        <Field label={t("login.totp")} htmlFor={`${formId}-code`}>
          <CodeInput id={`${formId}-code`} value={code} onChange={setCode} />
        </Field>
        <ErrorLine error={error} />
        <Button type="submit" loading={busy} disabled={!qr}>
          {t("mfa.enable")}
        </Button>
        {footer}
      </form>
    </div>
  );
}

/**
 * O'chirish: amaldagi kod + joriy parol (yaqinda kirgan bo'lsa parol shart emas).
 * Rol 2FA'ni talab qilsa server rad etadi (`auth.mfa_required_by_role`) — matni ko'rsatiladi.
 */
export function TotpDisableForm({
  onDisabled,
  onCancel,
  onRelogin,
}: {
  onDisabled: () => Promise<void> | void;
  onCancel?: () => void;
  onRelogin?: () => void;
}) {
  const { t } = useI18n();
  const formId = React.useId();
  const [password, setPassword] = React.useState("");
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6) {
      setError(new LocalError("login.totpRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        api.POST("/api/v1/auth/2fa/disable", {
          body: { code, current_password: password || null },
        }),
      );
      setPassword("");
      setCode("");
      await onDisabled();
    } catch (err) {
      setError(err);
      if (isApiError(err) && err.code === "auth.mfa_invalid") setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
      <p className="text-sm text-muted-foreground">{t("mfa.disableText")}</p>
      <Field
        label={t("profile.currentPassword")}
        htmlFor={`${formId}-pwd`}
        hint={t("mfa.passwordOptional")}
      >
        <PasswordInput
          id={`${formId}-pwd`}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <Field label={t("login.totp")} htmlFor={`${formId}-code`}>
        <CodeInput id={`${formId}-code`} value={code} onChange={setCode} />
      </Field>
      <ErrorLine error={error} />
      {isReauthRequired(error) && onRelogin ? (
        <Button variant="ghost" className="self-start" onClick={onRelogin}>
          {t("mfa.relogin")}
        </Button>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" loading={busy}>
          {t("mfa.disable")}
        </Button>
        {onCancel ? (
          <Button variant="outline" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
