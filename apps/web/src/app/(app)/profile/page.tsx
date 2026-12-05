"use client";

import {
  Building2,
  CheckCircle2,
  Clock3,
  Coins,
  KeyRound,
  LockKeyhole,
  Send,
  ShieldCheck,
  ShieldOff,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, useDocumentTitle } from "@/components/ui/misc";
import { PasswordInput } from "@/components/ui/password-input";
import { InlineError } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { TotpDisableForm, TotpSetupPanel } from "@/features/twoFactor";
import { useI18n } from "@/i18n/I18nProvider";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const MIN_PASSWORD = 10;

/** Ma'lumot kartochkasi: rangli belgi + yorliq + qiymat. */
function InfoChip({
  icon: Icon,
  tone,
  label,
  value,
  delay,
}: {
  icon: LucideIcon;
  tone: string;
  label: string;
  value: React.ReactNode;
  delay: number;
}) {
  return (
    <div
      className="flex animate-fade-up items-center gap-3 rounded-2xl border bg-card p-4 shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg"
      style={{ animationDelay: `${delay}ms` }}
    >
      <span
        aria-hidden
        className="grid size-11 shrink-0 place-items-center rounded-xl text-white"
        style={{
          background: `linear-gradient(140deg, color-mix(in oklch, var(${tone}) 90%, white), var(${tone}))`,
          boxShadow: `0 8px 18px -10px var(${tone})`,
        }}
      >
        <Icon className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">{label}</span>
        <span className="block truncate font-semibold">{value}</span>
      </span>
    </div>
  );
}

/** Bo'lim kartasi: sarlavhada rangli belgi va qisqa izoh. */
function Section({
  icon: Icon,
  tone,
  title,
  hint,
  children,
  delay,
}: {
  icon: LucideIcon;
  tone: string;
  title: string;
  hint: string;
  children: React.ReactNode;
  delay: number;
}) {
  return (
    <section
      className="flex animate-fade-up flex-col overflow-hidden rounded-2xl border bg-card shadow-card"
      style={{ animationDelay: `${delay}ms` }}
    >
      <header className="flex items-center gap-3 border-b px-5 py-4">
        <span
          aria-hidden
          className="grid size-9 place-items-center rounded-lg"
          style={{
            background: `color-mix(in oklch, var(${tone}) 16%, transparent)`,
            color: `var(${tone})`,
          }}
        >
          <Icon className="size-4.5" />
        </span>
        <span>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </span>
      </header>
      <div className="flex flex-1 flex-col gap-4 p-5">{children}</div>
    </section>
  );
}

/**
 * Ikki bosqichli tasdiqlash: yoqish (QR) yoki o'chirish. Holat `me.mfa_enabled` dan olinadi;
 * eski API (maydon yo'q) bo'lsa ikkala tugma ko'rinadi.
 */
function TwoFactorSection({ delay }: { delay: number }) {
  const { t } = useI18n();
  const { me, reloadMe, logout } = useAuth();
  const toast = useToast();
  const [mode, setMode] = React.useState<"idle" | "setup" | "disable">("idle");
  const enabled = (me as { mfa_enabled?: boolean } | null)?.mfa_enabled;
  const relogin = () => void logout();
  return (
    <Section
      icon={LockKeyhole}
      tone="--color-tone-teal"
      title={t("mfa.title")}
      hint={t("mfa.sectionHint")}
      delay={delay}
    >
      {mode === "setup" ? (
        <TotpSetupPanel
          onRelogin={relogin}
          onEnabled={async () => {
            setMode("idle");
            toast.success(t("mfa.enabled"));
            await reloadMe().catch(() => undefined);
          }}
          footer={
            <Button variant="outline" onClick={() => setMode("idle")}>
              {t("common.cancel")}
            </Button>
          }
        />
      ) : mode === "disable" ? (
        <TotpDisableForm
          onRelogin={relogin}
          onCancel={() => setMode("idle")}
          onDisabled={async () => {
            setMode("idle");
            toast.success(t("mfa.disabled"));
            await reloadMe().catch(() => undefined);
          }}
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{t("mfa.sectionText")}</p>
          <div className="flex flex-wrap gap-2">
            {enabled !== true && (
              <Button onClick={() => setMode("setup")}>
                <ShieldCheck />
                {t("mfa.setup")}
              </Button>
            )}
            {enabled !== false && (
              <Button variant="outline" onClick={() => setMode("disable")}>
                <ShieldOff />
                {t("mfa.disable")}
              </Button>
            )}
          </div>
        </>
      )}
    </Section>
  );
}

export default function ProfilePage() {
  const { t, te, lang } = useI18n();
  const { me } = useAuth();
  const toast = useToast();
  useDocumentTitle(t("shell.profile"));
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
  const linked = Boolean(me.telegram_linked);
  return (
    <div className="flex flex-col gap-6">
      {/* Qahramon: avatar, ism, rollar */}
      <section className="relative animate-fade-up overflow-hidden rounded-3xl bg-gradient-to-br from-[var(--color-ink-2)] via-[var(--color-ink)] to-[var(--color-ink-deep)] p-6 text-white shadow-xl sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute -left-20 -top-24 size-80 animate-drift rounded-full bg-[var(--color-brand)]/40 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-28 right-0 size-80 animate-drift-slow rounded-full bg-[var(--color-tone-violet)]/35 blur-3xl"
        />
        <div className="relative flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <Avatar name={me.display_name} className="size-20 text-2xl ring-4 ring-white/20" />
          <div className="min-w-0">
            <p className="text-sm text-white/70">{t("shell.profile")}</p>
            <h1 className="truncate text-3xl font-semibold tracking-tight">{me.display_name}</h1>
            <div className="mt-3 flex flex-wrap gap-2">
              {me.roles.map((r) => (
                <span
                  key={r}
                  className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium ring-1 ring-white/25 backdrop-blur"
                >
                  {te("role", r)}
                </span>
              ))}
              {me.platform_admin ? (
                <span className="rounded-full bg-[var(--color-tone-amber)] px-3 py-1 text-xs font-semibold text-[var(--color-ink-deep)]">
                  {t("profile.platformAdmin")}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Asosiy ma'lumotlar */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <InfoChip
          icon={Building2}
          tone="--color-brand"
          label={t("nav.company")}
          value={me.tenant.name}
          delay={60}
        />
        <InfoChip
          icon={Clock3}
          tone="--color-tone-sky"
          label={t("settings.timezone")}
          value={me.tenant.timezone}
          delay={120}
        />
        <InfoChip
          icon={Coins}
          tone="--color-tone-amber"
          label={t("settings.baseCurrency")}
          value={me.tenant.base_currency}
          delay={180}
        />
        <InfoChip
          icon={linked ? CheckCircle2 : XCircle}
          tone={linked ? "--color-tone-teal" : "--color-tone-rose"}
          label="Telegram"
          value={linked ? t("profile.telegramOn") : t("profile.telegramOff")}
          delay={240}
        />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section
          icon={Send}
          tone="--color-tone-sky"
          title={t("profile.telegram")}
          hint={t("profile.telegramSection")}
          delay={300}
        >
          <div
            className={cn(
              "flex items-start gap-3 rounded-xl p-4 text-sm",
              linked
                ? "bg-[var(--color-tone-teal)]/12 text-foreground"
                : "bg-[var(--color-tone-amber)]/15 text-foreground",
            )}
          >
            {linked ? (
              <CheckCircle2
                className="mt-0.5 size-5 shrink-0 text-[var(--color-tone-teal)]"
                aria-hidden
              />
            ) : (
              <Send className="mt-0.5 size-5 shrink-0 text-[var(--color-tone-amber)]" aria-hidden />
            )}
            <p>{linked ? t("profile.telegramLinked") : t("profile.telegramHint")}</p>
          </div>
          {link ? (
            <div className="rounded-xl border border-dashed p-4 text-sm">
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
                  <code className="break-all rounded bg-muted px-1.5 py-0.5">
                    /start {link.start_parameter}
                  </code>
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
            variant={linked ? "outline" : "default"}
            loading={linking}
            onClick={() => void linkTelegram()}
            className="self-start"
          >
            <Send />
            {linked ? t("profile.telegramRelink") : t("profile.telegramLink")}
          </Button>
        </Section>

        <Section
          icon={ShieldCheck}
          tone="--color-tone-violet"
          title={t("profile.changePassword")}
          hint={t("profile.passwordSection")}
          delay={360}
        >
          <form onSubmit={submit} className="grid gap-4" noValidate>
            <Field label={t("profile.currentPassword")} htmlFor="p-cur">
              <PasswordInput
                id="p-cur"
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={t("profile.newPassword")}
                htmlFor="p-new"
                hint={t("profile.passwordHint", { n: MIN_PASSWORD })}
              >
                <PasswordInput
                  id="p-new"
                  autoComplete="new-password"
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                />
              </Field>
              <Field label={t("profile.confirmPassword")} htmlFor="p-confirm">
                <PasswordInput
                  id="p-confirm"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </Field>
            </div>
            {local ? (
              <p className="text-sm text-destructive" role="alert">
                {local}
              </p>
            ) : null}
            <InlineError error={error} />
            <Button type="submit" loading={busy} className="justify-self-start">
              <KeyRound />
              {t("common.save")}
            </Button>
          </form>
        </Section>

        <TwoFactorSection delay={420} />
      </div>
    </div>
  );
}
