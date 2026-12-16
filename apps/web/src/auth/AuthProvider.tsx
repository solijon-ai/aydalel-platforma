"use client";

import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { api, auth, unwrap } from "@/api/client";
import type { TokenPayload } from "@/api/http";
import type { Me } from "@/api/types";
import { isUiLang, useI18n } from "@/i18n/I18nProvider";
import { setTenantCurrency, setTenantTimeZone } from "@/lib/uiContext";
import { markSessionExpired } from "./logoutIntent";
import {
  can as canFn,
  MARGIN_PERMISSION,
  moduleEnabled,
  type AccessInfo,
  type Scope,
} from "@/lib/permissions";

export type AuthStatus = "loading" | "anonymous" | "mfa_setup" | "authenticated";

interface AuthValue {
  status: AuthStatus;
  me: Me | null;
  access: AccessInfo;
  can: (permission: string, atLeast?: Scope) => boolean;
  hasModule: (module: string) => boolean;
  canViewMargin: boolean;
  /** Login javobidan keyin chaqiriladi */
  completeLogin: (token: TokenPayload) => Promise<void>;
  /** 2FA yoqilgandan keyin: token yangilanadi va /me qayta olinadi */
  finishMfaSetup: () => Promise<boolean>;
  reloadMe: () => Promise<void>;
  logout: () => Promise<void>;
}

const EMPTY_ACCESS: AccessInfo = { permissions: {}, enabledModules: [] };
const AuthContext = React.createContext<AuthValue | null>(null);

async function fetchMe(): Promise<Me> {
  return unwrap(api.GET("/api/v1/me"));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = React.useState<AuthStatus>("loading");
  const [me, setMe] = React.useState<Me | null>(null);
  const queryClient = useQueryClient();
  const { setDefaultLang } = useI18n();

  const applyMe = React.useCallback(
    (data: Me) => {
      setMe(data);
      setTenantTimeZone(data.tenant.timezone);
      setTenantCurrency(data.tenant.base_currency);
      if (data.mfa_setup_required) {
        setStatus("mfa_setup");
        return;
      }
      setStatus("authenticated");
      if (isUiLang(data.locale)) setDefaultLang(data.locale);
    },
    [setDefaultLang],
  );

  const reset = React.useCallback(() => {
    auth.setToken(null);
    setMe(null);
    setStatus("anonymous");
    queryClient.clear();
  }, [queryClient]);

  // Ilova ochilganda: refresh cookie bo'lsa sessiyani tiklash.
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await auth.refresh();
      if (cancelled) return;
      if (!ok) {
        setStatus("anonymous");
        return;
      }
      try {
        const data = await fetchMe();
        if (!cancelled) applyMe(data);
      } catch {
        if (!cancelled) reset();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyMe, reset]);

  // Sessiya tugasa (refresh ham o'tmasa) — kirish sahifasiga.
  React.useEffect(() => {
    auth.setSessionExpiredHandler(() => {
      markSessionExpired();
      reset();
    });
    return () => auth.setSessionExpiredHandler(undefined);
  }, [reset]);

  // Access token muddati tugashidan oldin yangilash.
  React.useEffect(() => {
    if (status !== "authenticated" && status !== "mfa_setup") return;
    let timer: number | undefined;
    const schedule = () => {
      const left = auth.msUntilExpiry();
      if (left === null) return;
      timer = window.setTimeout(
        async () => {
          const ok = await auth.refresh();
          if (ok) schedule();
          else {
            markSessionExpired();
            reset();
          }
        },
        Math.max(5_000, left - 60_000),
      );
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [status, reset]);

  const completeLogin = React.useCallback(
    async (token: TokenPayload) => {
      auth.setToken(token);
      queryClient.clear();
      if (token.mfa_setup_required) {
        setStatus("mfa_setup");
        try {
          setMe(await fetchMe());
        } catch {
          // /me bo'lmasa ham 2FA sozlash ekrani ishlaydi.
        }
        return;
      }
      applyMe(await fetchMe());
    },
    [applyMe, queryClient],
  );

  const finishMfaSetup = React.useCallback(async () => {
    const ok = await auth.refresh();
    if (!ok) {
      reset();
      return false;
    }
    const data = await fetchMe();
    applyMe(data);
    return !data.mfa_setup_required;
  }, [applyMe, reset]);

  const reloadMe = React.useCallback(async () => {
    applyMe(await fetchMe());
  }, [applyMe]);

  const logout = React.useCallback(async () => {
    try {
      await api.POST("/api/v1/auth/logout");
    } finally {
      reset();
    }
  }, [reset]);

  const value = React.useMemo<AuthValue>(() => {
    const access: AccessInfo = me
      ? {
          permissions: me.permissions,
          enabledModules: me.tenant.enabled_modules,
          platformAdmin: me.platform_admin ?? false,
          hasSubscription: me.has_subscription ?? false,
          hiddenSections: me.hidden_sections ?? [],
        }
      : EMPTY_ACCESS;
    return {
      status,
      me,
      access,
      can: (permission, atLeast) => canFn(access, permission, atLeast),
      hasModule: (module) => moduleEnabled(access, module),
      canViewMargin: canFn(access, MARGIN_PERMISSION),
      completeLogin,
      finishMfaSetup,
      reloadMe,
      logout,
    };
  }, [status, me, completeLogin, finishMfaSetup, reloadMe, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth: AuthProvider yo'q");
  return ctx;
}

/** Faqat kirgan foydalanuvchi sahifalarida ishlatiladi. */
export function useMe(): Me {
  const { me } = useAuth();
  if (!me) throw new Error("useMe: foydalanuvchi yo'q");
  return me;
}
