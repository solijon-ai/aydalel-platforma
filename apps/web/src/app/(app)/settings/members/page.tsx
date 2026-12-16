"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Pencil, Plus, Trash2, UserX } from "lucide-react";
import * as React from "react";
import { api, request, unwrap } from "@/api/client";
import type { Member, Page, Role } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DateText, EnumBadge } from "@/components/data/display";
import { ConfirmDialog, useUnsavedGuard } from "@/components/data/Form";
import { MemberName, MemberPicker } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Card, Field, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, InlineError, LoadMore, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { generatePassword, inviteProblem, MIN_PASSWORD_LENGTH, sortRoles } from "@/lib/members";
import { todayIso } from "@/lib/format";
import { localized } from "@/lib/utils";

function useRoles() {
  const { can } = useAuth();
  // Rollar ro'yxati faqat ruxsat bo'lsa so'raladi (aks holda jim 403)
  return useQuery({
    queryKey: ["roles"],
    queryFn: () => unwrap(api.GET("/api/v1/roles")),
    enabled: can("roles.read"),
  });
}

interface Profile {
  last_name: string;
  middle_name: string;
  birth_date: string;
  position: string;
  hired_on: string;
}

/** Bo'sh maydon — `null` (serverda tozalanadi). */
function profileBody(profile: Profile) {
  const value = (text: string) => text.trim() || null;
  return {
    last_name: value(profile.last_name),
    middle_name: value(profile.middle_name),
    birth_date: value(profile.birth_date),
    position: value(profile.position),
    hired_on: value(profile.hired_on),
  };
}

/** Ro'yxatda: Familiya Ism Otasining ismi (karta to'ldirilmagan bo'lsa — faqat ism). */
function fullName(m: Pick<Member, "last_name" | "display_name" | "middle_name">): string {
  return [m.last_name, m.display_name, m.middle_name].filter(Boolean).join(" ");
}

function MemberDialog({
  member,
  roles,
  onClose,
}: {
  member: Member | null;
  roles: Role[];
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = React.useState(member?.display_name ?? "");
  // Xodim kartasi (ishga qabul buyrug'idagi ma'lumot) — hammasi ixtiyoriy
  const [profile, setProfile] = React.useState<Profile>({
    last_name: member?.last_name ?? "",
    middle_name: member?.middle_name ?? "",
    birth_date: member?.birth_date ?? "",
    position: member?.position ?? "",
    hired_on: member?.hired_on ?? "",
  });
  const setField = (key: keyof Profile) => (value: string) =>
    setProfile((prev) => ({ ...prev, [key]: value }));
  const [email, setEmail] = React.useState(member?.email ?? "");
  const [phone, setPhone] = React.useState(member?.phone ?? "");
  const [telegram, setTelegram] = React.useState(
    member?.telegram_id ? String(member.telegram_id) : "",
  );
  const [selected, setSelected] = React.useState<string[]>(member?.roles ?? []);
  const [reportsTo, setReportsTo] = React.useState<string | null>(member?.reports_to_id ?? null);
  // Vaqtinchalik parol: email/telefon bilan qo'shilgan xodim veb-panelga shu bilan kiradi
  const [password, setPassword] = React.useState("");
  // Qo'shilgandan keyin kirish ma'lumotlari bir marta ko'rsatiladi (egasi xodimga yetkazadi)
  const [issued, setIssued] = React.useState<{ login: string; password: string } | null>(null);
  // Saqlanmagan o'zgarish bilan yopishda so'raladi (Esc, ×, tashqariga bosish, "Bekor qilish")
  const snapshot = JSON.stringify({
    name,
    profile,
    email,
    phone,
    telegram,
    selected,
    reportsTo,
    password,
  });
  const [initialSnapshot] = React.useState(snapshot);
  const { requestClose, bar } = useUnsavedGuard(snapshot !== initialSnapshot, onClose);

  const [error, setError] = React.useState<unknown>(null);
  const [local, setLocal] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setLocal(t("form.required"));
    if (selected.length === 0) return setLocal(t("members.roleRequired"));
    if (!member) {
      const problem = inviteProblem({ email, phone, telegram, password });
      if (problem) return setLocal(t(problem, { n: MIN_PASSWORD_LENGTH }));
    }
    setLocal(null);
    setBusy(true);
    let passwordSet = false;
    try {
      if (member) {
        // Kirish email/telefoni alohida: shaxs umumiy, server qattiqroq tekshiradi
        const contacts: { email?: string | null; phone?: string | null } = {};
        if (email.trim() !== (member.email ?? "")) contacts.email = email.trim() || null;
        if (phone.trim() !== (member.phone ?? "")) contacts.phone = phone.trim() || null;
        if (Object.keys(contacts).length > 0) {
          await unwrap(
            api.PUT("/api/v1/members/{membership_id}/contacts", {
              params: { path: { membership_id: member.id } },
              body: contacts,
            }),
          );
        }
        await unwrap(
          api.PATCH("/api/v1/members/{membership_id}", {
            params: { path: { membership_id: member.id } },
            body: {
              display_name: name.trim(),
              roles: selected,
              reports_to_id: reportsTo,
              ...profileBody(profile),
            },
          }),
        );
      } else {
        const added = await unwrap(
          api.POST("/api/v1/members", {
            body: {
              display_name: name.trim(),
              email: email.trim() || null,
              phone: phone.trim() || null,
              telegram_id: telegram.trim() ? Number.parseInt(telegram.trim(), 10) : null,
              roles: selected,
              reports_to_id: reportsTo,
              password: password || null,
              ...profileBody(profile),
            },
          }),
        );
        passwordSet = added.password_set ?? false;
      }
      await qc.invalidateQueries({ queryKey: ["members"] });
      if (!member && password && !passwordSet) {
        // Shaxs avvaldan bor: paroli o'zgarmadi — egasiga ishlamaydigan parol ko'rsatilmaydi
        toast.success(t("members.invitedExisting"));
        onClose();
        return;
      }
      toast.success(member ? t("common.saved") : t("members.invited"));
      // Kirish ma'lumoti faqat email/telefon bilan (faqat Telegram bo'lsa — login yo'q)
      const login = email.trim() || phone.trim();
      if (!member && password && login) setIssued({ login, password });
      else onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (issued) {
    return (
      <IssuedCredentials
        login={issued.login}
        password={issued.password}
        text={t("members.issuedText")}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(v) => !v && requestClose()}>
      <DialogContent
        title={member ? t("common.edit") : t("members.invite")}
        closeLabel={t("common.close")}
        wide
      >
        {bar}
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <Field label={t("field.last_name")} htmlFor="m-last">
            <Input
              id="m-last"
              value={profile.last_name}
              onChange={(e) => setField("last_name")(e.target.value)}
            />
          </Field>
          <Field label={t("field.display_name")} htmlFor="m-name" required>
            <Input id="m-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label={t("field.middle_name")} htmlFor="m-middle">
            <Input
              id="m-middle"
              value={profile.middle_name}
              onChange={(e) => setField("middle_name")(e.target.value)}
            />
          </Field>
          <Field label={t("field.birth_date")} htmlFor="m-birth">
            <DateInput
              id="m-birth"
              value={profile.birth_date}
              onChange={setField("birth_date")}
              min="1900-01-01"
              max={todayIso()}
            />
          </Field>
          <Field label={t("field.position")} htmlFor="m-position">
            <Input
              id="m-position"
              value={profile.position}
              onChange={(e) => setField("position")(e.target.value)}
            />
          </Field>
          <Field label={t("field.hired_on")} htmlFor="m-hired">
            <DateInput id="m-hired" value={profile.hired_on} onChange={setField("hired_on")} />
          </Field>
          <Field label={t("field.reports_to_id")} htmlFor="m-reports">
            <MemberPicker id="m-reports" value={reportsTo} onChange={setReportsTo} />
          </Field>
          <Field label={t("field.email")} htmlFor="m-email">
            <Input
              id="m-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label={t("field.phone")} htmlFor="m-phone" hint={t("members.phoneHint")}>
            <Input
              id="m-phone"
              type="tel"
              placeholder="+998 90 123 45 67"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
          {member ? (
            <p className="text-xs text-muted-foreground sm:col-span-2">
              {t("members.contactsEditHint")}
            </p>
          ) : null}
          {!member ? (
            <>
              <Field label={t("field.telegram_id")} htmlFor="m-tg" hint={t("members.telegramHint")}>
                <Input
                  id="m-tg"
                  inputMode="numeric"
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                />
              </Field>
              <Field
                label={t("members.password")}
                htmlFor="m-pass"
                hint={t("members.passwordHint")}
              >
                <div className="flex gap-2">
                  {/* Ochiq matn: egasi parolni xodimga yetkazishi kerak; brauzer saqlab qolmasin */}
                  <Input
                    id="m-pass"
                    className="font-mono"
                    autoComplete="off"
                    spellCheck={false}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Button
                    variant="outline"
                    className="shrink-0"
                    onClick={() => setPassword(generatePassword())}
                  >
                    <KeyRound />
                    {t("members.generate")}
                  </Button>
                </div>
              </Field>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                {t("members.contactHint")}
              </p>
            </>
          ) : null}
          <fieldset className="sm:col-span-2">
            <legend className="mb-2 text-sm font-medium">{t("nav.roles")}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {sortRoles(roles).map((r) => (
                <Checkbox
                  key={r.id}
                  checked={selected.includes(r.code)}
                  onChange={(e) =>
                    setSelected((prev) =>
                      e.target.checked ? [...prev, r.code] : prev.filter((x) => x !== r.code),
                    )
                  }
                  label={
                    <span>
                      {localized(r.name, lang, r.code)}
                      {r.requires_2fa ? (
                        <span className="ml-1 text-xs text-muted-foreground">(2FA)</span>
                      ) : null}
                    </span>
                  }
                />
              ))}
            </div>
          </fieldset>
          {local ? (
            <p className="text-sm text-destructive sm:col-span-2" role="alert">
              {local}
            </p>
          ) : null}
          <div className="sm:col-span-2">
            <InlineError error={error} />
            <DialogFooter>
              <Button variant="outline" onClick={requestClose}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" loading={busy}>
                {member ? t("common.save") : t("members.invite")}
              </Button>
            </DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Kirish ma'lumotlari — bir marta ko'rsatiladi (taklifdan yoki parol tiklashdan keyin). */
function IssuedCredentials({
  login,
  password,
  text,
  onClose,
}: {
  login: string;
  password: string;
  text: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={t("members.issuedTitle")} closeLabel={t("common.close")}>
        <p className="text-sm text-muted-foreground">{text}</p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md border bg-muted/30 p-3 text-sm">
          <dt className="text-muted-foreground">{t("login.login")}</dt>
          <dd className="break-all font-medium">{login || "—"}</dd>
          <dt className="text-muted-foreground">{t("members.password")}</dt>
          <dd className="break-all font-mono font-medium">{password}</dd>
        </dl>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(`${login}\n${password}`)
                .then(() => toast.success(t("members.copied")));
            }}
          >
            <Copy />
            {t("members.copy")}
          </Button>
          <Button onClick={onClose}>{t("common.close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Parolni unutgan xodimga vaqtinchalik parol o'rnatish. */
function ResetPasswordDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t } = useI18n();
  const [password, setPassword] = React.useState(() => generatePassword());
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  const [local, setLocal] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  if (done) {
    return (
      <IssuedCredentials
        login={member.email ?? member.phone ?? ""}
        password={password}
        text={t("members.resetDone")}
        onClose={onClose}
      />
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD_LENGTH)
      return setLocal(t("members.passwordShort", { n: MIN_PASSWORD_LENGTH }));
    setLocal(null);
    setBusy(true);
    try {
      await unwrap(
        api.POST("/api/v1/members/{membership_id}/password", {
          params: { path: { membership_id: member.id } },
          body: { password },
        }),
      );
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={t("members.resetPassword")} closeLabel={t("common.close")}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <p className="text-sm text-muted-foreground">
            {t("members.resetText", { name: member.display_name })}
          </p>
          <Field label={t("members.password")} htmlFor="rp-pass">
            <div className="flex gap-2">
              <Input
                id="rp-pass"
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button
                variant="outline"
                className="shrink-0"
                onClick={() => setPassword(generatePassword())}
              >
                <KeyRound />
                {t("members.generate")}
              </Button>
            </div>
          </Field>
          {local ? (
            <p className="text-sm text-destructive" role="alert">
              {local}
            </p>
          ) : null}
          <InlineError error={error} />
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={busy}>
              {t("members.resetPassword")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Bo'shatilayotgan xodimdan boshqa faol xodimlar ro'yxati ("o'tkazmaslik" ham mumkin). */
function TransferPicker({
  id,
  exclude,
  value,
  onChange,
}: {
  id: string;
  exclude: string | undefined;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useI18n();
  const members = useQuery({
    queryKey: ["members", "transfer-options"],
    queryFn: () => request<Page<Member>>("GET", "/members", { query: { limit: 200 } }),
  });
  const options = (members.data?.items ?? []).filter(
    (m) => m.status === "active" && m.id !== exclude,
  );
  return (
    <Select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{t("members.transferNone")}</option>
      {options.map((m) => (
        <option key={m.id} value={m.id}>
          {m.display_name}
        </option>
      ))}
    </Select>
  );
}

export default function MembersPage() {
  const { t, lang } = useI18n();
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const roles = useRoles();
  const [editing, setEditing] = React.useState<Member | "new" | null>(null);
  const [deactivating, setDeactivating] = React.useState<Member | null>(null);
  const [removing, setRemoving] = React.useState<Member | null>(null);
  const [resetting, setResetting] = React.useState<Member | null>(null);
  const [transferTo, setTransferTo] = React.useState<string | null>(null);
  const canManage = can("members.manage");
  const list = useInfiniteQuery({
    queryKey: ["members", "list"],
    queryFn: ({ pageParam }) =>
      request<Page<Member>>("GET", "/members", { query: { limit: 50, cursor: pageParam } }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const roleName = (code: string) =>
    localized(roles.data?.find((r) => r.code === code)?.name, lang, code);

  return (
    <div>
      <PageHeader
        title={t("nav.members")}
        description={t("members.description")}
        actions={
          canManage ? (
            <Button onClick={() => setEditing("new")} disabled={!roles.data}>
              <Plus />
              {t("members.invite")}
            </Button>
          ) : null
        }
      />
      <Card>
        {list.isPending ? (
          <Spinner />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>{t("field.display_name")}</TH>
                  <TH>{t("nav.roles")}</TH>
                  <TH>{t("field.status")}</TH>
                  <TH>{t("field.reports_to_id")}</TH>
                  <TH>{t("members.contacts")}</TH>
                  <TH>{t("field.created_at")}</TH>
                  {canManage ? <TH className="w-px" /> : null}
                </tr>
              </THead>
              <TBody>
                {rows.map((m) => (
                  <TR key={m.id}>
                    <TD className="font-medium">
                      {fullName(m)}
                      {m.id === me?.membership_id ? (
                        <span className="ml-1 text-xs text-muted-foreground">
                          ({t("common.me")})
                        </span>
                      ) : null}
                      {m.position ? (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {m.position}
                        </span>
                      ) : null}
                    </TD>
                    <TD>{m.roles.map(roleName).join(", ")}</TD>
                    <TD>
                      <EnumBadge group="memberStatus" value={m.status} />
                    </TD>
                    <TD>
                      <MemberName id={m.reports_to_id} />
                    </TD>
                    <TD className="text-xs">
                      {[m.email, m.phone, m.telegram_id ? `tg:${m.telegram_id}` : null]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </TD>
                    <TD>
                      <DateText value={m.created_at} />
                    </TD>
                    {canManage ? (
                      <TD className="whitespace-nowrap text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t("common.edit")}
                          onClick={() => setEditing(m)}
                        >
                          <Pencil />
                        </Button>
                        {m.status === "active" &&
                        m.id !== me?.membership_id &&
                        (m.email || m.phone) ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("members.resetPassword")}
                            title={t("members.resetPassword")}
                            onClick={() => setResetting(m)}
                          >
                            <KeyRound />
                          </Button>
                        ) : null}
                        {m.status === "active" && m.id !== me?.membership_id ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("members.deactivate")}
                            onClick={() => setDeactivating(m)}
                          >
                            <UserX className="text-destructive" />
                          </Button>
                        ) : null}
                        {m.status === "deactivated" ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("members.remove")}
                            title={t("members.remove")}
                            onClick={() => setRemoving(m)}
                          >
                            <Trash2 className="text-destructive" />
                          </Button>
                        ) : null}
                      </TD>
                    ) : null}
                  </TR>
                ))}
              </TBody>
            </Table>
            <LoadMore
              hasNextPage={list.hasNextPage}
              isFetchingNextPage={list.isFetchingNextPage}
              fetchNextPage={list.fetchNextPage}
            />
          </>
        )}
      </Card>
      {resetting ? (
        <ResetPasswordDialog member={resetting} onClose={() => setResetting(null)} />
      ) : null}
      {editing && roles.data ? (
        <MemberDialog
          member={editing === "new" ? null : editing}
          roles={roles.data}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <ConfirmDialog
        open={Boolean(deactivating)}
        onOpenChange={(v) => {
          if (!v) {
            setDeactivating(null);
            setTransferTo(null);
          }
        }}
        title={t("members.deactivate")}
        description={t("members.deactivateText", { name: deactivating?.display_name ?? "" })}
        confirmLabel={t("members.deactivate")}
        destructive
        onConfirm={async () => {
          if (!deactivating) return;
          await unwrap(
            api.POST("/api/v1/members/{membership_id}/deactivate", {
              params: { path: { membership_id: deactivating.id } },
              body: { transfer_to_id: transferTo },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["members"] });
          // O'tkazilgan mijoz, bitim va vazifalar ro'yxatlari ham yangilansin
          if (transferTo) await qc.invalidateQueries();
          toast.success(t(transferTo ? "members.transferred" : "members.deactivated"));
          setTransferTo(null);
        }}
      >
        <Field
          label={t("members.transferTo")}
          htmlFor="transfer-to"
          hint={t("members.transferHint")}
          className="mb-2"
        >
          <TransferPicker
            id="transfer-to"
            exclude={deactivating?.id}
            value={transferTo}
            onChange={setTransferTo}
          />
        </Field>
      </ConfirmDialog>
      <ConfirmDialog
        open={Boolean(removing)}
        onOpenChange={(v) => {
          if (!v) {
            setRemoving(null);
            setTransferTo(null);
          }
        }}
        title={t("members.remove")}
        description={t("members.removeText", { name: removing ? fullName(removing) : "" })}
        confirmLabel={t("members.remove")}
        destructive
        onConfirm={async () => {
          if (!removing) return;
          const path = { membership_id: removing.id };
          // Ishi hali o'tkazilmagan bo'lsa — avval o'tkaziladi (server ishi bor xodimni rad etadi)
          if (transferTo) {
            await unwrap(
              api.POST("/api/v1/members/{membership_id}/deactivate", {
                params: { path },
                body: { transfer_to_id: transferTo },
              }),
            );
          }
          await unwrap(api.DELETE("/api/v1/members/{membership_id}", { params: { path } }));
          if (transferTo) await qc.invalidateQueries();
          else await qc.invalidateQueries({ queryKey: ["members"] });
          toast.success(t("members.removed"));
          setTransferTo(null);
        }}
      >
        <Field
          label={t("members.transferTo")}
          htmlFor="remove-transfer-to"
          hint={t("members.transferHint")}
          className="mb-2"
        >
          <TransferPicker
            id="remove-transfer-to"
            exclude={removing?.id}
            value={transferTo}
            onChange={setTransferTo}
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
