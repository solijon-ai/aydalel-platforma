import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api/client";
import { keys } from "../api/queries";
import { useAuth } from "../auth/AuthProvider";
import { ErrorLine, freshLogin, isReauthRequired } from "../auth/TwoFactor";
import { Screen } from "../components/nav";
import { useToast } from "../components/toast";
import { Button, Row, Section } from "../components/ui";
import { useI18n } from "../i18n";
import { initials } from "../lib/labels";
import { passwordProblem, type PasswordForm } from "../lib/password";

const EMPTY: PasswordForm = { current: "", next: "", repeat: "" };

/**
 * Profil: kim ekani (ism, kompaniya, lavozim) va parolni almashtirish.
 * Parol bor bo'lsa — hozirgisi majburiy (server ham tekshiradi, noto'g'ri urinishlar sanaladi).
 * Parol yo'q bo'lsa — o'rnatish; server yangi kirishni talab qilsa, Telegram orqali tasdiqlanadi.
 */
export default function Profile() {
  const { t, tc } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const { me } = useAuth();
  const hasPassword = me.has_password !== false;
  const [form, setForm] = useState<PasswordForm>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [problem, setProblem] = useState<ReturnType<typeof passwordProblem>>(null);

  // Noto'g'ri hozirgi parol: umumiy "login yoki parol" o'rniga aniq matn
  const wrongCurrent = error instanceof ApiError && error.code === "auth.invalid_credentials";
  const roles = me.roles.map((r) => tc("role", r)).join(", ");
  const set = (key: keyof PasswordForm) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setProblem(null);
    setError(null);
  };

  const send = async () => {
    await api.put("/me/password", {
      new_password: form.next,
      ...(hasPassword ? { current_password: form.current } : {}),
    });
    setForm(EMPTY);
    toast.show(t(hasPassword ? "profile.password_changed" : "profile.password_set"), "ok");
    await qc.invalidateQueries({ queryKey: keys.me });
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const found = passwordProblem(form, hasPassword);
    setProblem(found);
    if (!found) void run(send);
  };

  // Parolsiz hisob: server yangi sessiya so'rasa — Telegram bilan qayta kirib, qayta yuboriladi
  const relogin = () =>
    void run(async () => {
      const failure = await freshLogin(null);
      if (failure) throw failure;
      await send();
    });

  return (
    <Screen title={t("profile.title")} back="/more">
      <div className="profile-hero">
        <span className="avatar avatar-lg">{initials(me.display_name) || "?"}</span>
        <div className="profile-name">{me.display_name}</div>
        <div className="profile-sub">{roles}</div>
      </div>

      <Section>
        <Row title={t("profile.company")} right={me.tenant.name} />
      </Section>

      <Section title={t("profile.password")}>
        <form className="pad form-stack" onSubmit={submit} noValidate>
          <p className="muted small">
            {t(hasPassword ? "profile.password_text" : "profile.password_set_text")}
          </p>
          {hasPassword && (
            <PasswordInput
              label={t("profile.current_password")}
              autoComplete="current-password"
              value={form.current}
              onChange={set("current")}
            />
          )}
          <PasswordInput
            label={t("profile.new_password")}
            hint={t("profile.password_rule")}
            autoComplete="new-password"
            value={form.next}
            onChange={set("next")}
          />
          <PasswordInput
            label={t("profile.repeat_password")}
            autoComplete="new-password"
            value={form.repeat}
            onChange={set("repeat")}
          />
          {problem && (
            <p className="error-text" role="alert">
              {t(problem)}
            </p>
          )}
          {wrongCurrent ? (
            <p className="error-text" role="alert">
              {t("profile.err_wrong_current")}
            </p>
          ) : (
            !isReauthRequired(error) && <ErrorLine error={error} />
          )}
          <Button type="submit" busy={busy}>
            {t(hasPassword ? "profile.change_password" : "profile.set_password")}
          </Button>
          {isReauthRequired(error) && (
            <Button variant="secondary" onClick={relogin} disabled={busy}>
              {t("profile.relogin")}
            </Button>
          )}
        </form>
      </Section>
    </Screen>
  );
}

function PasswordInput({
  label,
  hint,
  autoComplete,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  autoComplete: "current-password" | "new-password";
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        className="input"
        type="password"
        autoComplete={autoComplete}
        maxLength={1024}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && <span className="muted small field-hint">{hint}</span>}
    </label>
  );
}
