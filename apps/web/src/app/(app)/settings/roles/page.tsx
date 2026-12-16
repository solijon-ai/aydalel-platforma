"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PanelLeft, Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { Role, S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { ConfirmDialog, useUnsavedGuard } from "@/components/data/Form";
import { RowActionsMenu, type RowAction } from "@/components/data/RowActions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Badge, Card, Field, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { sortRoles } from "@/lib/members";
import { localized } from "@/lib/utils";
import { RoleMenuDialog } from "@/features/roleMenu";

type Scope = "own" | "team" | "all";
type Permission = S["PermissionOut"];

function RoleDialog({
  role,
  permissions,
  onClose,
}: {
  role: Role | null;
  permissions: Permission[];
  onClose: () => void;
}) {
  const { t, te, tx } = useI18n();
  const { access } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const names = (role?.name ?? {}) as Record<string, string>;
  const [code, setCode] = React.useState(role?.code ?? "");
  const [nameUz, setNameUz] = React.useState(names.uz ?? "");
  const [nameRu, setNameRu] = React.useState(names.ru ?? "");
  const [nameEn, setNameEn] = React.useState(names.en ?? "");
  const [requires2fa, setRequires2fa] = React.useState(role?.requires_2fa ?? false);
  const mfaLocked = Boolean(role?.is_system && role.requires_2fa);

  const [grants, setGrants] = React.useState<Record<string, Scope>>(() =>
    Object.fromEntries(
      (role?.grants ?? []).map((g) => [g.permission, (g.scope ?? "all") as Scope]),
    ),
  );
  // Saqlanmagan o'zgarish bilan yopishda so'raladi (Esc, ×, tashqariga bosish, "Bekor qilish")
  const snapshot = JSON.stringify({ code, nameUz, nameRu, nameEn, requires2fa, grants });
  const [initialSnapshot] = React.useState(snapshot);
  const { requestClose, bar } = useUnsavedGuard(snapshot !== initialSnapshot, onClose);
  const [error, setError] = React.useState<unknown>(null);
  const [local, setLocal] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const byModule = React.useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const p of permissions) map.set(p.module, [...(map.get(p.module) ?? []), p]);
    return [...map.entries()];
  }, [permissions]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!nameUz.trim() || !nameRu.trim() || !nameEn.trim() || (!role && !code.trim())) {
      return setLocal(t("form.required"));
    }
    setLocal(null);
    const body = {
      name: { uz: nameUz.trim(), ru: nameRu.trim(), en: nameEn.trim() },
      ...(mfaLocked ? {} : { requires_2fa: requires2fa }),
      grants: Object.entries(grants).map(([permission, scope]) => ({ permission, scope })),
    };
    setBusy(true);
    try {
      if (role) {
        await unwrap(
          api.PATCH("/api/v1/roles/{role_id}", { params: { path: { role_id: role.id } }, body }),
        );
      } else {
        await unwrap(api.POST("/api/v1/roles", { body: { ...body, code: code.trim() } }));
      }
      await qc.invalidateQueries({ queryKey: ["roles"] });
      toast.success(t("common.saved"));
      onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && requestClose()}>
      <DialogContent
        title={role ? t("roles.edit") : t("roles.create")}
        closeLabel={t("common.close")}
        wide
      >
        {bar}
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("field.code")} htmlFor="r-code" required>
              <Input
                id="r-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                disabled={Boolean(role)}
              />
            </Field>
            <Checkbox
              className="self-end"
              checked={requires2fa}
              // Tizim rolida 2FA majburiy bo'lsa yumshatib bo'lmaydi (server ham rad etadi)
              disabled={mfaLocked}
              title={mfaLocked ? t("roles.mfaLockedHint") : undefined}
              onChange={(e) => setRequires2fa(e.target.checked)}
              label={t("roles.requires2fa")}
            />
            <Field label={`${t("field.name")} (UZ)`} htmlFor="r-uz" required>
              <Input id="r-uz" value={nameUz} onChange={(e) => setNameUz(e.target.value)} />
            </Field>
            <Field label={`${t("field.name")} (RU)`} htmlFor="r-ru" required>
              <Input id="r-ru" value={nameRu} onChange={(e) => setNameRu(e.target.value)} />
            </Field>
            <Field label={`${t("field.name")} (EN)`} htmlFor="r-en" required>
              <Input id="r-en" value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">{t("roles.grantHint")}</p>
          <div className="flex flex-col gap-4">
            {byModule.map(([module, perms]) => (
              <fieldset key={module} className="rounded-md border p-3">
                <legend className="px-1 text-sm font-medium">
                  {te("module", module)}
                  {perms[0] && !perms[0].module_enabled ? (
                    <Badge className="ml-2">{t("roles.moduleDisabled")}</Badge>
                  ) : null}
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {perms.map((p) => {
                    const own = access.permissions[p.code];
                    return (
                      <label
                        key={p.code}
                        className="flex items-center justify-between gap-2 text-sm"
                      >
                        <span className="min-w-0">
                          <span className="block leading-snug">
                            {tx(`perm.${p.code}`, undefined, p.code)}
                          </span>
                          <span className="block font-mono text-[11px] text-muted-foreground">
                            {p.code}
                          </span>
                        </span>
                        <Select
                          className="h-8 w-32 shrink-0 text-xs"
                          value={grants[p.code] ?? ""}
                          disabled={!own}
                          title={!own ? t("roles.cannotGrant") : undefined}
                          onChange={(e) => {
                            const v = e.target.value as Scope | "";
                            setGrants((g) => {
                              const next = { ...g };
                              if (v) next[p.code] = v;
                              else delete next[p.code];
                              return next;
                            });
                          }}
                        >
                          <option value="">—</option>
                          <option value="own">{te("scope", "own")}</option>
                          <option value="team">{te("scope", "team")}</option>
                          <option value="all">{te("scope", "all")}</option>
                        </Select>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
          {local ? (
            <p className="text-sm text-destructive" role="alert">
              {local}
            </p>
          ) : null}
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
      </DialogContent>
    </Dialog>
  );
}

export default function RolesPage() {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const qc = useQueryClient();
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => unwrap(api.GET("/api/v1/roles")) });
  const permissions = useQuery({
    queryKey: ["roles", "permissions"],
    queryFn: () => unwrap(api.GET("/api/v1/roles/permissions")),
  });
  const [editing, setEditing] = React.useState<Role | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<Role | null>(null);
  const [menuOf, setMenuOf] = React.useState<Role | null>(null);
  const canManage = can("roles.manage");
  // Menyu — kompaniya sozlamasi (ruxsat emas), shuning uchun egasi roli uchun ham sozlanadi
  const canMenu = can("tenant.manage");

  return (
    <div>
      <PageHeader
        title={t("nav.roles")}
        description={t("roles.description")}
        actions={
          canManage ? (
            <Button onClick={() => setEditing("new")} disabled={!permissions.data}>
              <Plus />
              {t("roles.create")}
            </Button>
          ) : null
        }
      />
      <Card>
        {roles.isPending ? (
          <Spinner />
        ) : roles.isError ? (
          <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />
        ) : roles.data.length === 0 ? (
          <EmptyState />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>{t("field.name")}</TH>
                <TH>{t("roles.grants")}</TH>
                <TH>2FA</TH>
                {canManage || canMenu ? <TH className="w-px" /> : null}
              </tr>
            </THead>
            <TBody>
              {sortRoles(roles.data).map((r) => (
                <TR key={r.id}>
                  <TD className="font-medium">
                    {localized(r.name, lang, r.code)}
                    {r.is_system ? <Badge className="ml-2">{t("roles.system")}</Badge> : null}
                  </TD>
                  <TD className="tabular-nums">
                    {r.code === "owner" ? t("roles.allGrants") : r.grants.length}
                  </TD>
                  <TD>{r.requires_2fa ? t("common.yes") : t("common.no")}</TD>
                  {canManage || canMenu ? (
                    <TD className="whitespace-nowrap text-right">
                      <RowActionsMenu
                        actions={[
                          ...(canManage && r.code !== "owner"
                            ? [
                                {
                                  key: "edit",
                                  label: t("common.edit"),
                                  icon: Pencil,
                                  onSelect: () => setEditing(r),
                                } satisfies RowAction,
                              ]
                            : []),
                          ...(canMenu
                            ? [
                                {
                                  key: "menu",
                                  label: t("roles.menu"),
                                  icon: PanelLeft,
                                  onSelect: () => setMenuOf(r),
                                } satisfies RowAction,
                              ]
                            : []),
                          ...(canManage && !r.is_system
                            ? [
                                {
                                  key: "delete",
                                  label: t("common.delete"),
                                  icon: Trash2,
                                  destructive: true,
                                  onSelect: () => setDeleting(r),
                                } satisfies RowAction,
                              ]
                            : []),
                        ]}
                      />
                    </TD>
                  ) : null}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
      {editing && permissions.data ? (
        <RoleDialog
          role={editing === "new" ? null : editing}
          permissions={permissions.data}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {menuOf ? <RoleMenuDialog role={menuOf} onClose={() => setMenuOf(null)} /> : null}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={t("common.deleteConfirmTitle")}
        description={
          deleting
            ? t("list.deleteNamedText", { name: localized(deleting.name, lang, deleting.code) })
            : t("common.deleteConfirmText")
        }
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          await unwrap(
            api.DELETE("/api/v1/roles/{role_id}", { params: { path: { role_id: deleting.id } } }),
          );
          await qc.invalidateQueries({ queryKey: ["roles"] });
        }}
      />
    </div>
  );
}
