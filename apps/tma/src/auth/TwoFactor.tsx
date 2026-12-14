// Ikki bosqichli tasdiqlash (TOTP) — sozlash va o'chirish.
//
// Server qoidasi: ikkalasidan oldin shaxs qayta tasdiqlanadi — joriy parol yoki yaqinda
// ochilgan sessiya. Mini App sessiyasi refresh bilan uzaytiriladi (eskirib qoladi), Telegram
// orqali kirgan xodimda esa ko'pincha parol yo'q. Shuning uchun `auth.reauth_required` kelsa
// ikki yo'l: parol kiritish yoki Telegram (initData) bilan qayta kirib, so'rovni takrorlash.
// Xato matnlari serverdan tarjima qilingan holda keladi.

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import { Button, errorText } from "../components/ui";
import { useI18n } from "../i18n";
import { currentTenantId, login } from "./session";

export const REAUTH_REQUIRED = "auth.reauth_required";

export function isReauthRequired(error: unknown): boolean {
  return error instanceof ApiError && error.code === REAUTH_REQUIRED;
}

export function secretFromUri(uri: string): string | null {
  const match = /[?&]secret=([^&]+)/.exec(uri);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/** Qayta tasdiqlash so'rovi tanasi: parol bo'lsa — u, aks holda bo'sh (yangi sessiya kutiladi). */
export function reauthBody(password: string): { current_password?: string } {
  return password ? { current_password: password } : {};
}

/**
 * Telegram bilan yangi sessiya (shu kompaniyaga). 2FA yoqilgan bo'lsa kod ham kerak.
 * `null` — muvaffaqiyatli, aks holda ko'rsatiladigan xato.
 */
export async function freshLogin(totpCode: string | null): Promise<unknown> {
  const result = await login({ tenantId: currentTenantId(), totpCode });
  if (result.kind === "ok") return null;
  if (result.kind === "error") return result.error;
  if (result.kind === "mfa_required") return new ApiError(401, "auth.mfa_invalid", "");
  return new ApiError(409, "auth.tenant_selection_required", "");
}

export function ErrorLine({ error }: { error: unknown }) {
  const { t } = useI18n();
  if (!error) return null;
  const text =
    error instanceof ApiError && error.code === "auth.mfa_invalid" && !error.message
      ? t("auth.mfa_invalid")
      : errorText(error, t("error.generic"));
  return (
    <p className="error-text" role="alert">
      {text}
    </p>
  );
}

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  return (
    <label className="field">
      <span className="field-label">{t("auth.mfa_code")}</span>
      <input
        className="input otp"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      />
    </label>
  );
}

function PasswordField({
  value,
  onChange,
  hint,
}: {
  value: string;
  onChange: (v: string) => void;
  hint?: string;
}) {
  const { t } = useI18n();
  return (
    <label className="field">
      <span className="field-label">{t("mfa.current_password")}</span>
      <input
        className="input"
        type="password"
        autoComplete="current-password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

/**
 * Sozlash: kalit (autentifikator ilovasiga qo'shish havolasi yoki qo'lda) va ilovadagi kod.
 * Telefonning o'zida QR o'rniga havola: bosilganda autentifikator ilovasi ochiladi.
 */
export function TotpSetup({ onEnabled }: { onEnabled: () => Promise<void> | void }) {
  const { t } = useI18n();
  const [uri, setUri] = useState<string | null>(null);
  const [needPassword, setNeedPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [code, setCode] = useState("");
  const started = useRef(false);

  const start = useCallback(async (pwd: string) => {
    setBusy(true);
    setError(null);
    try {
      const out = await api.post<{ otpauth_uri: string }>("/auth/2fa/setup", reauthBody(pwd));
      setUri(out.otpauth_uri);
      setNeedPassword(false);
      setPassword("");
    } catch (e) {
      if (isReauthRequired(e)) setNeedPassword(true);
      setError(e);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start("");
  }, [start]);

  const relogin = async () => {
    setBusy(true);
    setError(null);
    const failure = await freshLogin(null);
    setBusy(false);
    if (failure) setError(failure);
    else await start("");
  };

  const enable = async () => {
    if (code.length < 6) return;
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/2fa/enable", { code });
      await onEnabled();
    } catch (e) {
      setError(e);
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  if (needPassword) {
    return (
      <div className="notice">
        <p className="muted">{t("mfa.reauth_text")}</p>
        <PasswordField value={password} onChange={setPassword} />
        {!isReauthRequired(error) && <ErrorLine error={error} />}
        <Button onClick={() => void start(password)} disabled={!password} busy={busy}>
          {t("mfa.continue")}
        </Button>
        <Button variant="secondary" onClick={() => void relogin()} disabled={busy}>
          {t("mfa.relogin")}
        </Button>
      </div>
    );
  }

  const secret = uri ? secretFromUri(uri) : null;
  return (
    <div className="notice">
      <p className="muted">{t("mfa.setup_intro")}</p>
      {uri ? (
        <>
          <a className="btn btn-secondary" href={uri}>
            {t("mfa.open_app")}
          </a>
          {secret && (
            <div className="muted small">
              {t("mfa.secret")}
              <code className="mfa-secret">{secret}</code>
            </div>
          )}
          <CodeInput value={code} onChange={setCode} />
          <ErrorLine error={error} />
          <Button onClick={() => void enable()} disabled={code.length < 6} busy={busy}>
            {t("mfa.enable")}
          </Button>
        </>
      ) : busy ? (
        <div className="spinner-wrap" role="status">
          <div className="spinner" />
        </div>
      ) : (
        <>
          <ErrorLine error={error} />
          <Button variant="secondary" onClick={() => void start("")}>
            {t("common.retry")}
          </Button>
        </>
      )}
    </div>
  );
}

/**
 * O'chirish: amaldagi kod + (sessiya eski bo'lsa) parol yoki Telegram bilan qayta kirish.
 * Rol 2FA'ni talab qilsa server rad etadi — uning xabari ko'rsatiladi.
 */
export function TotpDisable({ onDisabled }: { onDisabled: () => Promise<void> | void }) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const disable = async () => {
    await api.post("/auth/2fa/disable", { code, ...reauthBody(password) });
    setCode("");
    setPassword("");
    await onDisabled();
  };

  const submit = async () => {
    if (code.length < 6) return;
    setBusy(true);
    setError(null);
    try {
      await disable();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  // Parolsiz yo'l: Telegram + shu kod bilan yangi sessiya, so'ng o'chirish qayta yuboriladi
  const relogin = async () => {
    if (code.length < 6) return;
    setBusy(true);
    setError(null);
    try {
      const failure = await freshLogin(code);
      if (failure) setError(failure);
      else await disable();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="notice">
      <p className="muted">{t("mfa.disable_text")}</p>
      <CodeInput value={code} onChange={setCode} />
      <PasswordField value={password} onChange={setPassword} hint={t("mfa.password_optional")} />
      <ErrorLine error={error} />
      <Button variant="danger" onClick={() => void submit()} disabled={code.length < 6} busy={busy}>
        {t("mfa.disable")}
      </Button>
      {isReauthRequired(error) && (
        <Button variant="secondary" onClick={() => void relogin()} disabled={busy}>
          {t("mfa.relogin_confirm")}
        </Button>
      )}
    </div>
  );
}
