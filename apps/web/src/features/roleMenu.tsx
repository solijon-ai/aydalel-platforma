"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { api, request, unwrap } from "@/api/client";
import type { Role } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { useUnsavedGuard } from "@/components/data/Form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/input";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import type { AccessInfo } from "@/lib/permissions";
import { localized } from "@/lib/utils";
import { NAV } from "@/nav/config";
import { filterNav } from "@/nav/filter";
import type { NavGroup } from "@/nav/types";

type MenuHidden = Record<string, string[]>;

export function readMenuHidden(settings: Record<string, unknown> | undefined): MenuHidden {
  const value = settings?.menu_hidden;
  return value && typeof value === "object" && !Array.isArray(value) ? (value as MenuHidden) : {};
}

/** Rol menyusida umuman bo'lishi mumkin bo'lgan bo'limlar (ruxsat va yoqilgan modul bo'yicha). */
export function roleNav(
  role: Pick<Role, "code" | "grants">,
  allPermissions: readonly string[],
  enabledModules: readonly string[],
  hasSubscription: boolean,
): NavGroup[] {
  const permissions: AccessInfo["permissions"] =
    role.code === "owner"
      ? Object.fromEntries(allPermissions.map((p) => [p, "all"]))
      : Object.fromEntries(role.grants.map((g) => [g.permission, g.scope ?? "all"]));
  return filterNav(NAV, { permissions, enabledModules, hasSubscription });
}

function MenuForm({
  role,
  groups,
  stored,
  onClose,
  closeRef,
}: {
  role: Role;
  groups: NavGroup[];
  stored: MenuHidden;
  onClose: () => void;
  /** Esc, × va tashqariga bosish ham saqlanmagan o'zgarishni so'raydi */
  closeRef: React.RefObject<(() => void) | null>;
}) {
  const { t } = useI18n();
  const { reloadMe } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [initial] = React.useState(() => [...(stored[role.code] ?? [])].sort());
  const [hidden, setHidden] = React.useState<ReadonlySet<string>>(() => new Set(initial));
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const current = [...hidden].sort();
  const { requestClose, bar } = useUnsavedGuard(current.join() !== initial.join(), onClose);
  React.useEffect(() => {
    closeRef.current = requestClose;
    return () => {
      closeRef.current = null;
    };
  }, [closeRef, requestClose]);

  const all = groups.flatMap((g) => g.items);
  const shown = all.filter((i) => !hidden.has(i.key)).length;

  function show(keys: string[], visible: boolean) {
    setHidden((prev) => {
      const next = new Set(prev);
      for (const key of keys) {
        if (visible) next.delete(key);
        else next.add(key);
      }
      return next;
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      // Boshqa rollarning sozlamasi saqlanib qoladi
      const latest = readMenuHidden(await request("GET", "/tenant/settings"));
      await request("PATCH", "/tenant/settings", {
        body: { menu_hidden: { ...latest, [role.code]: current } },
      });
      await qc.invalidateQueries({ queryKey: ["tenant", "settings"] });
      await reloadMe();
      toast.success(t("common.saved"));
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (all.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("roles.menuEmpty")}</p>;
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {bar}
      <p className="text-sm text-muted-foreground">{t("roles.menuHint")}</p>
      <p className="text-sm font-medium tabular-nums">
        {t("roles.menuCount", { shown, total: all.length })}
      </p>
      {groups.map((group) => {
        const keys = group.items.map((i) => i.key);
        const visible = keys.filter((k) => !hidden.has(k)).length;
        return (
          <fieldset key={group.key} className="rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">
              <Checkbox
                checked={visible === keys.length}
                ref={(el) => {
                  if (el) el.indeterminate = visible > 0 && visible < keys.length;
                }}
                aria-label={t("roles.menuGroup", { name: t(group.label) })}
                onChange={(e) => show(keys, e.target.checked)}
                label={t(group.label)}
              />
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {group.items.map((item) => (
                <Checkbox
                  key={item.key}
                  checked={!hidden.has(item.key)}
                  onChange={(e) => show([item.key], e.target.checked)}
                  label={t(item.label)}
                />
              ))}
            </div>
          </fieldset>
        );
      })}
      <InlineError error={error} />
      <DialogFooter>
        <Button variant="outline" onClick={requestClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" loading={busy}>
          {t("common.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Rol menyusi: qaysi bo'limlar ko'rinadi. Faqat soddalashtirish — ruxsatlar rolning o'zida. */
export function RoleMenuDialog({ role, onClose }: { role: Role; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { me } = useAuth();
  const settings = useQuery({
    queryKey: ["tenant", "settings"],
    queryFn: () => request<Record<string, unknown>>("GET", "/tenant/settings"),
  });
  const permissions = useQuery({
    queryKey: ["roles", "permissions"],
    queryFn: () => unwrap(api.GET("/api/v1/roles/permissions")),
  });
  const closeRef = React.useRef<(() => void) | null>(null);
  const failed = settings.isError ? settings : permissions.isError ? permissions : null;

  return (
    <Dialog open onOpenChange={(v) => !v && (closeRef.current ?? onClose)()}>
      <DialogContent
        title={t("roles.menuTitle", { name: localized(role.name, lang, role.code) })}
        closeLabel={t("common.close")}
        wide
      >
        {failed ? (
          <ErrorState error={failed.error} onRetry={() => void failed.refetch()} />
        ) : !settings.data || !permissions.data ? (
          <Spinner />
        ) : (
          <MenuForm
            role={role}
            groups={roleNav(
              role,
              permissions.data.map((p) => p.code),
              me?.tenant.enabled_modules ?? [],
              me?.has_subscription ?? false,
            )}
            stored={readMenuHidden(settings.data)}
            onClose={onClose}
            closeRef={closeRef}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
