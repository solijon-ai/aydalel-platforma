import { setDisplayTimeZone } from "../lib/time";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ApiError } from "../api/client";
import { keys, useMe } from "../api/queries";
import type { Me } from "../api/types";
import { Button, Centered, ErrorBox, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { haptic, isInTelegram, webApp } from "../telegram/webapp";
import { forgetTenant, type LoginResult, type TenantChoice } from "./login";
import { forgetMe, recallMe } from "./offlineMe";
import { clearSession, login, onSessionLost, reauth, storage, userKey } from "./session";
import { TotpSetup } from "./TwoFactor";

type Phase =
  | { kind: "loading" }
  | { kind: "select_tenant"; tenants: TenantChoice[] }
  | { kind: "mfa"; tenantId: string | null; invalid: boolean }
  | { kind: "error"; error: ApiError }
  // `offline` — internet yo'q paytda saqlangan profil bilan ochilgan (token yo'q)
  | { kind: "ready"; offline?: boolean };

interface AuthValue {
  me: Me;
  can: (permission: string) => boolean;
  hasModule: (module: string) => boolean;
  switchCompany: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

function phaseFrom(result: LoginResult): Phase {
  switch (result.kind) {
    case "ok":
      return { kind: "ready" };
    case "select_tenant":
      return { kind: "select_tenant", tenants: result.tenants };
    case "mfa_required":
      return { kind: "mfa", tenantId: result.tenantId, invalid: result.invalid };
    case "error":
      return { kind: "error", error: result.error };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const qc = useQueryClient();

  const run = useCallback(
    async (params: { tenantId?: string | null; totpCode?: string | null }) => {
      setPhase({ kind: "loading" });
      const result = await login(params);
      if (result.kind === "ok") qc.clear();
      // Internet yo'q: oxirgi saqlangan profil bilan ochiladi — ilova qobig'i va tashrif navbati
      // ishlaydi, server ma'lumoti esa aloqa tiklangach (qayta kirishdan keyin) keladi.
      if (isOfflineFailure(result)) {
        const cached = recallMe(storage, userKey());
        if (cached) {
          qc.setQueryData(keys.me, cached);
          setPhase({ kind: "ready", offline: true });
          return;
        }
      }
      setPhase(phaseFrom(result));
    },
    [qc],
  );

  const started = useRef(false);
  useEffect(() => {
    onSessionLost((result) => setPhase(phaseFrom(result)));
    if (started.current) return;
    started.current = true;
    void run({});
  }, [run]);

  // Aloqa tiklanganda jim qayta kirish: ekran almashmaydi, to'ldirilayotgan forma yo'qolmaydi
  const offline = phase.kind === "ready" && phase.offline === true;
  useEffect(() => {
    if (!offline) return;
    let cancelled = false;
    const retry = () => {
      void login({}).then((result) => {
        if (cancelled || isOfflineFailure(result)) return;
        if (result.kind === "ok") {
          setPhase({ kind: "ready" });
          void qc.invalidateQueries();
        } else {
          setPhase(phaseFrom(result));
        }
      });
    };
    window.addEventListener("online", retry);
    // `online` hodisasi har doim ham kelmaydi (WebView) — vaqti-vaqti bilan ham urinadi
    const timer = window.setInterval(retry, 30_000);
    return () => {
      cancelled = true;
      window.removeEventListener("online", retry);
      window.clearInterval(timer);
    };
  }, [offline, qc]);

  const switchCompany = useCallback(() => {
    forgetTenant(storage, userKey());
    forgetMe(storage, userKey());
    clearSession();
    void run({});
  }, [run]);

  if (phase.kind === "ready") {
    return (
      <Ready switchCompany={switchCompany} offline={offline}>
        {children}
      </Ready>
    );
  }
  return <AuthScreen phase={phase} run={run} />;
}

/** Tarmoq xatosi (server javob bermadi); `initData` yo'qligi bunga kirmaydi. */
function isOfflineFailure(result: LoginResult): boolean {
  return (
    result.kind === "error" && result.error.isNetwork && result.error.code !== "tma.no_init_data"
  );
}

function Ready({
  children,
  switchCompany,
  offline,
}: {
  children: ReactNode;
  switchCompany: () => void;
  offline: boolean;
}) {
  const me = useMe();
  const { applyServerLocale, t } = useI18n();
  useEffect(() => applyServerLocale(me.data?.locale), [me.data?.locale, applyServerLocale]);

  const value = useMemo<AuthValue | null>(() => {
    if (!me.data) return null;
    const data = me.data;
    // Bolalar komponentlari chizilishidan oldin: vaqtlar kompaniya zonasida ko'rsatiladi.
    setDisplayTimeZone(data.tenant.timezone);
    const modules = new Set(data.tenant.enabled_modules);
    return {
      me: data,
      can: (p) => p in data.permissions,
      hasModule: (m) => modules.has(m),
      switchCompany,
    };
  }, [me.data, switchCompany]);

  const err = me.error instanceof ApiError ? me.error : null;
  // Saqlangan profil bor va xato faqat tarmoqda — ilova ishlashda davom etadi
  if (me.error && !(me.data && err?.isNetwork)) {
    if (err?.code === "auth.mfa_setup_required") return <MfaSetupNotice />;
    return (
      <Centered>
        <ErrorBox error={me.error} onRetry={() => void me.refetch()} />
      </Centered>
    );
  }
  if (!value) {
    return (
      <Centered>
        <Spinner label={t("common.loading")} />
      </Centered>
    );
  }
  if (value.me.mfa_setup_required) return <MfaSetupNotice />;
  return (
    <AuthContext.Provider value={value}>
      {offline && (
        <div className="offline-banner" role="status">
          {t("auth.offline_banner")}
        </div>
      )}
      {children}
    </AuthContext.Provider>
  );
}

/**
 * Rol 2FA'ni talab qiladi: shu yerda sozlash mumkin (yoki veb-panelda). Yoqilgach sessiya
 * yangilanadi (to'liq huquqli token) va profil qayta o'qiladi.
 */
function MfaSetupNotice() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [setup, setSetup] = useState(false);
  return (
    <Centered>
      <div className="notice">
        <div className="notice-icon">🔐</div>
        <h2>{t("auth.mfa_setup_title")}</h2>
        {setup ? (
          <TotpSetup
            onEnabled={async () => {
              await reauth();
              await qc.invalidateQueries({ queryKey: keys.me });
            }}
          />
        ) : (
          <>
            <p className="muted">{t("auth.mfa_setup_text")}</p>
            <Button onClick={() => setSetup(true)}>{t("mfa.setup_here")}</Button>
          </>
        )}
      </div>
    </Centered>
  );
}

function AuthScreen({
  phase,
  run,
}: {
  phase: Exclude<Phase, { kind: "ready" }>;
  run: (p: { tenantId?: string | null; totpCode?: string | null }) => Promise<void>;
}) {
  const { t } = useI18n();
  const [code, setCode] = useState("");

  if (phase.kind === "loading") {
    return (
      <Centered>
        <Spinner label={t("auth.signing_in")} />
      </Centered>
    );
  }

  if (phase.kind === "select_tenant") {
    return (
      <div className="page">
        <h1 className="page-title">{t("auth.pick_company")}</h1>
        <div className="list">
          {phase.tenants.map((tenant) => (
            <button
              key={tenant.id}
              className="row row-button"
              onClick={() => {
                haptic.select();
                void run({ tenantId: tenant.id });
              }}
            >
              <span className="row-title">{tenant.name}</span>
              <span className="chevron">›</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (phase.kind === "mfa") {
    const submit = () => {
      if (code.length < 6) return;
      void run({ tenantId: phase.tenantId, totpCode: code });
      setCode("");
    };
    return (
      <Centered>
        <div className="notice">
          <div className="notice-icon">🔑</div>
          <h2>{t("auth.mfa_title")}</h2>
          <p className="muted">{t("auth.mfa_text")}</p>
          {phase.invalid && (
            <p className="error-text" role="alert">
              {t("auth.mfa_invalid")}
            </p>
          )}
          <label className="field-label" htmlFor="mfa-code">
            {t("auth.mfa_code")}
          </label>
          <input
            id="mfa-code"
            className="input otp"
            aria-invalid={phase.invalid ? true : undefined}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && submit()}
          />
          <Button onClick={submit} disabled={code.length < 6}>
            {t("auth.mfa_submit")}
          </Button>
        </div>
      </Centered>
    );
  }

  const { error } = phase;
  const reopen = error.code === "auth.invalid_telegram_data" || error.code === "tma.no_init_data";
  return (
    <Centered>
      <div className="notice">
        <div className="notice-icon">{error.code === "auth.no_membership" ? "👤" : "⚠️"}</div>
        <h2>
          {error.code === "tma.no_init_data"
            ? t("auth.no_init_data")
            : error.code === "auth.no_membership"
              ? t("auth.no_membership")
              : reopen
                ? t("auth.reopen")
                : t("error.generic")}
        </h2>
        {error.message && error.code !== "tma.no_init_data" && (
          <p className="muted">{error.message}</p>
        )}
        {error.code === "tma.no_init_data" && import.meta.env.DEV && (
          <p className="muted">{t("auth.no_init_data_hint")}</p>
        )}
        {!reopen && error.code !== "auth.no_membership" && (
          <Button onClick={() => void run({})}>{t("common.retry")}</Button>
        )}
        {/* "Ilovani qayta oching" holati tugmasiz qolmasin: Telegram'da — yopish, brauzerda — yangilash. */}
        {reopen && error.code !== "tma.no_init_data" && (
          <Button
            onClick={() => {
              const wa = webApp();
              if (wa && isInTelegram()) wa.close();
              else window.location.reload();
            }}
          >
            {isInTelegram() ? t("auth.close_app") : t("common.retry")}
          </Button>
        )}
      </div>
    </Centered>
  );
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("AuthProvider yo'q");
  return ctx;
}
