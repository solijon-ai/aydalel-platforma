// Telegram orqali kirish oqimi (UI'siz, test qilinadigan):
//  - eslab qolingan kompaniya bilan urinish;
//  - 409 auth.tenant_selection_required → kompaniya tanlash;
//  - 401 auth.mfa_required → TOTP kod so'rash;
//  - eslab qolingan kompaniyada a'zolik yo'q bo'lsa → eslatmani o'chirib, bir marta qayta urinish.

import { ApiError } from "../api/client";
import type { TokenOut } from "../api/types";

export interface TenantChoice {
  id: string;
  name: string;
}

export interface LoginBody {
  init_data: string;
  tenant_id?: string | null;
  totp_code?: string | null;
}

export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface LoginDeps {
  post: (body: LoginBody) => Promise<TokenOut>;
  storage: KeyValueStore;
}

export interface LoginParams {
  initData: string;
  /** Telegram foydalanuvchi ID'si — kompaniya tanlovi shu kalit bilan saqlanadi. */
  userKey: string | null;
  tenantId?: string | null;
  totpCode?: string | null;
}

export type LoginResult =
  | { kind: "ok"; token: TokenOut }
  | { kind: "select_tenant"; tenants: TenantChoice[] }
  | { kind: "mfa_required"; tenantId: string | null; invalid: boolean }
  | { kind: "error"; error: ApiError };

export function tenantStorageKey(userKey: string | null): string {
  return `tma.tenant.${userKey ?? "anon"}`;
}

function safeGet(storage: KeyValueStore, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: KeyValueStore, key: string, value: string | null): void {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    // localStorage yopiq bo'lishi mumkin — tanlov shunchaki eslab qolinmaydi.
  }
}

function parseTenants(details: Record<string, unknown>): TenantChoice[] {
  const raw = details.tenants;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (t): t is TenantChoice =>
        typeof t === "object" &&
        t !== null &&
        typeof (t as TenantChoice).id === "string" &&
        typeof (t as TenantChoice).name === "string",
    )
    .map((t) => ({ id: t.id, name: t.name }));
}

export async function loginWithTelegram(
  deps: LoginDeps,
  params: LoginParams,
): Promise<LoginResult> {
  const key = tenantStorageKey(params.userKey);
  const remembered = safeGet(deps.storage, key);
  const explicit = params.tenantId ?? null;
  let tenantId = explicit ?? remembered;
  let retried = false;

  for (;;) {
    try {
      const token = await deps.post({
        init_data: params.initData,
        tenant_id: tenantId,
        totp_code: params.totpCode ?? null,
      });
      safeSet(deps.storage, key, token.tenant_id);
      return { kind: "ok", token };
    } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError(0, "network", "");
      if (error.code === "auth.tenant_selection_required") {
        safeSet(deps.storage, key, null);
        return { kind: "select_tenant", tenants: parseTenants(error.details) };
      }
      if (error.code === "auth.mfa_required" || error.code === "auth.mfa_invalid") {
        return {
          kind: "mfa_required",
          tenantId,
          invalid: error.code === "auth.mfa_invalid" || Boolean(params.totpCode),
        };
      }
      const staleChoice =
        !explicit &&
        !retried &&
        tenantId !== null &&
        (error.code === "auth.no_membership" ||
          error.code === "auth.tenant_inactive" ||
          error.code === "validation.invalid");
      if (staleChoice) {
        // Eslab qolingan kompaniya endi mavjud emas — tanlovsiz qayta urinamiz.
        safeSet(deps.storage, key, null);
        tenantId = null;
        retried = true;
        continue;
      }
      return { kind: "error", error };
    }
  }
}

export function forgetTenant(storage: KeyValueStore, userKey: string | null): void {
  safeSet(storage, tenantStorageKey(userKey), null);
}
