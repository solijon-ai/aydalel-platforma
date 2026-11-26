"use client";

import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { isApiError } from "@/api/http";
import { useAuth } from "@/auth/AuthProvider";
import { LanguageSwitcher } from "@/components/shell/LanguageSwitcher";
import { ThemeSwitcher } from "@/components/shell/ThemeSwitcher";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, Field } from "@/components/ui/misc";
import { InlineError, Spinner, useErrorMessage } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { NAV } from "@/nav/config";
import { landingHref } from "@/nav/filter";

type Step = "credentials" | "totp" | "tenant";

interface TenantChoice {
  id: string;
  name: string;
}

function safeNext(value: string | null): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/login")) {
    return null;
  }
  return value;
}

function LoginInner() {
  const { t } = useI18n();
  const { status, completeLogin, access } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const expired = params.get("expired") === "1";

  React.useEffect(() => {
    if (status === "authenticated") {
      router.replace(landingHref(next, NAV, access));
    }
  }, [status, next, access, router]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-muted/40 p-4">
      <div className="flex w-full max-w-sm justify-end gap-2">
        <ThemeSwitcher />
        <LanguageSwitcher />
      </div>
      <Card className="w-full max-w-sm">
        <CardContent className="p-6">
          <p className="mb-4 flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <span
              aria-hidden
              className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-primary to-[oklch(0.55_0.17_290)] text-sm font-bold text-white"
            >
              {t("shell.product").charAt(0)}
            </span>
            {t("shell.product")}
          </p>
          <h1 className="mb-1 text-lg font-semibold">{t("login.title")}</h1>
          <p className="mb-5 text-sm text-muted-foreground">{t("login.subtitle")}</p>
          {expired && status === "anonymous" ? (
            <p role="status" className="mb-4 rounded-md bg-warning/15 px-3 py-2 text-sm">
              {t("login.sessionExpired")}
            </p>
          ) : null}
          {status === "loading" ? (
            <Spinner />
          ) : status === "mfa_setup" ? (
            <MfaSetup />
          ) : status === "authenticated" ? (
            <Spinner />
          ) : (
            <LoginForm onDone={completeLogin} />
          )}
        </CardContent>
      </Card>
    </main>
  );
}

function LoginForm({ onDone }: { onDone: ReturnType<typeof useAuth>["completeLogin"] }) {
  const { t } = useI18n();
  const errorMessage = useErrorMessage();
  const [step, setStep] = React.useState<Step>("credentials");
  const [login, setLogin] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [totp, setTotp] = React.useState("");
  const [tenantId, setTenantId] = React.useState<string | null>(null);
  const [tenants, setTenants] = React.useState<TenantChoice[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function submit(overrides: { tenant_id?: string } = {}) {
    setBusy(true);
    setError(null);
    const chosenTenant = overrides.tenant_id ?? tenantId;
    try {
      const token = await unwrap(
        api.POST("/api/v1/auth/login", {
          body: {
            login: login.trim(),
            password,
            tenant_id: chosenTenant ?? null,
            totp_code: totp ? totp : null,
          },
        }),
      );
      setPassword("");
      setTotp("");
      await onDone(token);
    } catch (err) {
      if (isApiError(err) && err.code === "auth.mfa_required") {
        setStep("totp");
        if (step === "totp") setError(errorMessage(err));
      } else if (isApiError(err) && err.code === "auth.tenant_selection_required") {
        const list = Array.isArray(err.details.tenants)
          ? (err.details.tenants as TenantChoice[])
          : [];
        setTenants(list);
        setStep("tenant");
      } else {
        if (isApiError(err) && err.code === "auth.mfa_invalid") setTotp("");
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  if (step === "tenant") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm">{t("login.chooseTenant")}</p>
        <ul className="flex flex-col gap-2">
          {tenants.map((tenant) => (
            <li key={tenant.id}>
              <Button
                variant="outline"
                className="w-full justify-start"
                loading={busy && tenantId === tenant.id}
                onClick={() => {
                  setTenantId(tenant.id);
                  void submit({ tenant_id: tenant.id });
                }}
              >
                {tenant.name}
              </Button>
            </li>
          ))}
        </ul>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <Button variant="ghost" onClick={() => setStep("credentials")}>
          {t("common.back")}
        </Button>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {step === "credentials" ? (
        <>
          <Field label={t("login.login")} htmlFor="login" hint={t("login.loginHint")}>
            <Input
              id="login"
              autoComplete="username"
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              required
              autoFocus
            />
          </Field>
          <Field label={t("login.password")} htmlFor="password">
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
        </>
      ) : (
        <Field label={t("login.totp")} htmlFor="totp" hint={t("login.totpHint")}>
          <Input
            id="totp"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={totp}
            onChange={(e) => setTotp(e.target.value.replace(/\D/g, ""))}
            required
            autoFocus
          />
        </Field>
      )}
      {error ? (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" loading={busy}>
        {step === "totp" ? t("login.verify") : t("login.submit")}
      </Button>
      {step === "credentials" ? (
        <p className="text-center text-xs text-muted-foreground">{t("login.forgotHint")}</p>
      ) : null}
      {step === "totp" ? (
        <Button
          variant="ghost"
          onClick={() => {
            setStep("credentials");
            setTotp("");
          }}
        >
          {t("common.back")}
        </Button>
      ) : null}
    </form>
  );
}

function secretFromUri(uri: string): string | null {
  try {
    return new URL(uri).searchParams.get("secret");
  } catch {
    return null;
  }
}

function MfaSetup() {
  const { t } = useI18n();
  const { finishMfaSetup, logout } = useAuth();
  const [qr, setQr] = React.useState<string | null>(null);
  const [secret, setSecret] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState<unknown>(null);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const started = React.useRef(false);

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const data = await unwrap(api.POST("/api/v1/auth/2fa/setup"));
        setSecret(secretFromUri(data.otpauth_uri));
        setQr(await QRCode.toDataURL(data.otpauth_uri, { margin: 1, width: 200 }));
      } catch (err) {
        setLoadError(err);
      }
    })();
  }, []);

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unwrap(api.POST("/api/v1/auth/2fa/enable", { body: { code } }));
      const ok = await finishMfaSetup();
      if (!ok) await logout();
    } catch (err) {
      setError(err);
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">{t("mfa.intro")}</p>
      {loadError ? <InlineError error={loadError} /> : null}
      {qr ? (
        // eslint-disable-next-line @next/next/no-img-element -- data: URL QR, optimizatsiya kerak emas
        <img
          src={qr}
          alt={t("mfa.qrAlt")}
          width={200}
          height={200}
          className="mx-auto rounded border"
        />
      ) : !loadError ? (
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
      <form className="flex flex-col gap-3" onSubmit={enable}>
        <Field label={t("login.totp")} htmlFor="mfa-code">
          <Input
            id="mfa-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            required
          />
        </Field>
        <InlineError error={error} />
        <Button type="submit" loading={busy} disabled={!qr}>
          {t("mfa.enable")}
        </Button>
        <Button variant="ghost" onClick={() => void logout()}>
          {t("shell.logout")}
        </Button>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={<Spinner className="min-h-screen" />}>
      <LoginInner />
    </React.Suspense>
  );
}
