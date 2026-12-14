import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { api, ApiError } from "../api/client";
import { keys } from "../api/queries";
import { useAuth } from "../auth/AuthProvider";
import { ErrorLine, freshLogin, isReauthRequired } from "../auth/TwoFactor";
import { Screen } from "../components/nav";
import { useToast } from "../components/toast";
import { UserAvatar } from "../components/UserAvatar";
import { Button, Row, Section } from "../components/ui";
import { useI18n } from "../i18n";
import { prepareAvatar } from "../lib/avatar";
import { passwordProblem, type PasswordForm } from "../lib/password";
import { confirmAction } from "../telegram/webapp";

const EMPTY: PasswordForm = { current: "", next: "", repeat: "" };

/**
 * Profil: rasm, kim ekani (ism, kompaniya, lavozim) va parolni almashtirish.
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
        <ProfilePhoto name={me.display_name} url={me.avatar_url}>
          <div className="profile-name">{me.display_name}</div>
          <div className="profile-sub">{roles}</div>
        </ProfilePhoto>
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

/** Rasm qo'yish/almashtirish (telefonda kvadrat 512 px JPEG qilinadi) va olib tashlash. */
function ProfilePhoto({
  name,
  url,
  children,
}: {
  name: string;
  url?: string | null;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await qc.invalidateQueries({ queryKey: keys.me });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void run(async () => {
      let photo: Blob;
      try {
        photo = await prepareAvatar(file);
      } catch {
        throw new ApiError(422, "profile.photo_bad", t("profile.photo_bad"));
      }
      const form = new FormData();
      form.append("file", photo, "avatar.jpg");
      await api.upload("/me/avatar", form);
      toast.show(t("profile.photo_saved"), "ok");
    });
  };

  const remove = () =>
    void confirmAction(t("profile.photo_remove_confirm")).then(
      (ok) =>
        ok &&
        run(async () => {
          await api.del("/me/avatar");
          toast.show(t("profile.photo_removed"), "ok");
        }),
    );

  return (
    <>
      <button
        type="button"
        className={`profile-photo${busy ? " is-busy" : ""}`}
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label={t(url ? "profile.photo_change" : "profile.photo_add")}
      >
        <UserAvatar name={name} url={url} className="avatar-lg" />
        <span className="profile-photo-badge" aria-hidden>
          <svg viewBox="0 0 24 24" width="16" height="16">
            <path
              d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.2-1.8c.3-.4.7-.7 1.2-.7h3c.5 0 .9.3 1.2.7L15.9 6h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z M12 9.5a3.2 3.2 0 1 0 0 6.4a3.2 3.2 0 0 0 0-6.4z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={pick}
      />
      {children}
      <div className="profile-photo-actions">
        <Button variant="plain" small onClick={() => input.current?.click()} disabled={busy}>
          {t(url ? "profile.photo_change" : "profile.photo_add")}
        </Button>
        {url && (
          <Button variant="plain" small onClick={remove} disabled={busy}>
            {t("profile.photo_remove")}
          </Button>
        )}
      </div>
      <ErrorLine error={error} />
    </>
  );
}
