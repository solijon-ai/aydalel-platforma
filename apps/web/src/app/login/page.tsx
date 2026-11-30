"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { isApiError } from "@/api/http";
import { useAuth } from "@/auth/AuthProvider";
import { LanguageSwitcher } from "@/components/shell/LanguageSwitcher";
import { ThemeSwitcher } from "@/components/shell/ThemeSwitcher";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, Field, useDocumentTitle } from "@/components/ui/misc";
import { PageLoader } from "@/components/ui/page-loader";
import { PasswordInput } from "@/components/ui/password-input";
import { InlineError, Spinner, useErrorMessage } from "@/components/ui/states";
import { ConstructionBackdrop } from "@/features/constructionScene";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { NAV } from "@/nav/config";
import { landingHref } from "@/nav/filter";
import { cn } from "@/lib/utils";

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
  useDocumentTitle(t("login.title"));

  // Ikki qism: chapda mahsulot (keng ekranda), o'ngda forma. Forma yuqoridan qat'iy masofada —
  // xato yoki 2FA qadami qo'shilganda sakramaydi.
  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <BrandPanel />
      <section className="relative flex flex-col items-center px-4 pb-10 pt-6 sm:px-8">
        <div className="flex w-full max-w-sm items-center justify-between gap-2 lg:justify-end">
          <ProductMark className="lg:hidden" />
          <div className="flex gap-2">
            <ThemeSwitcher />
            <LanguageSwitcher />
          </div>
        </div>
        <div className="mt-[9vh] w-full max-w-sm animate-fade-up">
          <h1 className="text-2xl font-semibold tracking-tight">{t("login.title")}</h1>
          <p className="mb-6 mt-1 text-sm text-muted-foreground">{t("login.subtitle")}</p>
          {expired && status === "anonymous" ? (
            <Alert variant="warning" className="mb-4">
              {t("login.sessionExpired")}
            </Alert>
          ) : null}
          <Card className="shadow-lg">
            <CardContent className="p-6">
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
          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden />
            {t("login.securityNote")}
          </p>
        </div>
      </section>
    </main>
  );
}

function ProductMark({ className, inverted }: { className?: string; inverted?: boolean }) {
  const { t } = useI18n();
  return (
    <p className={cn("flex items-center gap-2 text-sm font-semibold", className)}>
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-primary to-[var(--color-brand)] text-sm font-bold text-white shadow-sm"
      >
        {t("shell.product").charAt(0)}
      </span>
      <span className={inverted ? "text-white" : undefined}>{t("shell.product")}</span>
    </p>
  );
}

/** Chap panel: qurilish manzarasi (o'z videongiz yoki SVG) va qisqa sarlavha. */
function BrandPanel() {
  const { t } = useI18n();
  return (
    <aside className="relative hidden overflow-hidden bg-[var(--color-ink)] p-10 text-white lg:flex lg:flex-col">
      <ConstructionBackdrop />
      <ProductMark inverted className="relative" />
      <div className="relative mt-auto max-w-lg">
        <h2 className="text-3xl font-semibold leading-tight tracking-tight text-balance">
          {t("login.brandTitle")}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-white/75">{t("login.brandText")}</p>
        <p className="mt-8 text-xs text-white/50">{t("login.brandFooter")}</p>
      </div>
    </aside>
  );
}

/** Forma xatosi: o'zimizning i18n kalitimiz yoki API xatosi. Matn render paytida olinadi. */
type FormError = { key: MessageKey } | { api: unknown } | null;

function LoginForm({ onDone }: { onDone: ReturnType<typeof useAuth>["completeLogin"] }) {
  const { t, lang } = useI18n();
  const errorMessage = useErrorMessage();
  const [step, setStep] = React.useState<Step>("credentials");
  const [login, setLogin] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [totp, setTotp] = React.useState("");
  const [tenantId, setTenantId] = React.useState<string | null>(null);
  const [tenants, setTenants] = React.useState<TenantChoice[]>([]);
  const [formError, setFormError] = React.useState<FormError>(null);
  const [busy, setBusy] = React.useState(false);
  const setError = (err: unknown) => setFormError(err === null ? null : { api: err });
  const error =
    formError === null ? null : "key" in formError ? t(formError.key) : errorMessage(formError.api);

  // Server xatosi so'rov paytidagi tilda keladi: til almashsa eski tildagi matn qolib ketmasin.
  const firstLang = React.useRef(lang);
  React.useEffect(() => {
    if (firstLang.current !== lang) setFormError(null);
    firstLang.current = lang;
  }, [lang]);

  function validate(): boolean {
    if (step === "credentials" && (!login.trim() || !password)) {
      setFormError({ key: "login.required" });
      return false;
    }
    if (step === "totp" && totp.length !== 6) {
      setFormError({ key: "login.totpRequired" });
      return false;
    }
    return true;
  }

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
        if (step === "totp") setError(err);
      } else if (isApiError(err) && err.code === "auth.tenant_selection_required") {
        const list = Array.isArray(err.details.tenants)
          ? (err.details.tenants as TenantChoice[])
          : [];
        setTenants(list);
        setStep("tenant");
      } else {
        if (isApiError(err) && err.code === "auth.mfa_invalid") setTotp("");
        setError(err);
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
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (validate()) void submit();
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
              aria-invalid={formError !== null && "key" in formError && !login.trim()}
              required
              autoFocus
            />
          </Field>
          <Field label={t("login.password")} htmlFor="password">
            <PasswordInput
              id="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={formError !== null && "key" in formError && !password}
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
      {error ? <Alert variant="destructive">{error}</Alert> : null}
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
            setFormError(null);
          }}
        >
          {t("common.back")}
        </Button>
      ) : null}
    </form>
  );
}

/** Brauzer tekshiruvi o'rniga o'zimizning (tarjima qilinadigan) xabar. */
class LocalError {
  constructor(readonly key: MessageKey) {}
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
    if (code.length !== 6) {
      setError(new LocalError("login.totpRequired"));
      return;
    }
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
      <form className="flex flex-col gap-3" onSubmit={enable} noValidate>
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
        {error instanceof LocalError ? (
          <Alert variant="destructive">{t(error.key)}</Alert>
        ) : (
          <InlineError error={error} />
        )}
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
    <React.Suspense fallback={<PageLoader />}>
      <LoginInner />
    </React.Suspense>
  );
}
