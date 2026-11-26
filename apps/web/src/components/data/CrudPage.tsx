"use client";

import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import * as React from "react";
import {
  useCreateResource,
  useDeleteResource,
  useResourceList,
  useUpdateResource,
} from "@/api/hooks";
import type { CreateOf, ListParams, OutOf, PatchOf, ResourceKey } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Card, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, LoadMore, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { cn } from "@/lib/utils";
import {
  BoolText,
  DateText,
  EnumBadge,
  JsonPreview,
  LocalizedText,
  Money,
  Num,
  Ratio,
} from "./display";
import type { FormField, FormValues } from "./fields";
import { ConfirmDialog, FormDialog } from "./Form";
import { EntityPicker, MemberName, MemberPicker, RefName } from "./refs";

type Row = Record<string, unknown>;

export type ColumnKind =
  | "text"
  | "money"
  | "decimal"
  | "int"
  | "date"
  | "datetime"
  | "bool"
  | "enum"
  | "localized"
  | "ref"
  | "member"
  | "json"
  | "ratio"
  | "mono";

export interface Column<T> {
  key: string;
  label?: MessageKey;
  kind?: ColumnKind;
  enumGroup?: string;
  /** Pul ustuni uchun valyuta maydoni */
  currencyKey?: string;
  ref?: ResourceKey;
  render?: (row: T) => React.ReactNode;
  className?: string;
  /** Faqat `finance.view_margin` bo'lsa ko'rinadi */
  margin?: boolean;
}

export interface FilterDef {
  name: string;
  kind: "select" | "ref" | "member" | "bool" | "text" | "date";
  /** So'rov parametri nomi (standart — `name`), masalan `spent_on__gte` */
  param?: string;
  label?: MessageKey;
  options?: readonly string[];
  enumGroup?: string;
  ref?: { resource: ResourceKey; valueKey?: "id" | "code"; params?: ListParams };
}

export function CellValue<T extends Row>({ column, row }: { column: Column<T>; row: T }) {
  if (column.render) return <>{column.render(row)}</>;
  const value = row[column.key];
  switch (column.kind) {
    case "money":
      return (
        <Money
          value={value as string}
          currency={column.currencyKey ? (row[column.currencyKey] as string) : undefined}
        />
      );
    case "decimal":
      return <Num value={value as string} />;
    case "int":
      return <Num value={value as number} digits={0} />;
    case "ratio":
      return <Ratio value={value as string} />;
    case "date":
      return <DateText value={value as string} />;
    case "datetime":
      return <DateText value={value as string} time />;
    case "bool":
      return <BoolText value={value as boolean} />;
    case "enum":
      return <EnumBadge group={column.enumGroup ?? column.key} value={value as string} />;
    case "localized":
      return <LocalizedText value={value} />;
    case "ref":
      return column.ref ? <RefName resource={column.ref} id={value as string} /> : null;
    case "member":
      return <MemberName id={value as string} />;
    case "json":
      return <JsonPreview value={value} />;
    case "mono":
      return (
        <span className="font-mono text-xs">
          {value === null || value === undefined ? "—" : String(value)}
        </span>
      );
    default:
      if (value === null || value === undefined || value === "") return <>—</>;
      if (Array.isArray(value)) return <>{value.join(", ") || "—"}</>;
      return <>{String(value)}</>;
  }
}

export function DataTable<T extends Row>({
  columns,
  rows,
  rowHref,
  actions,
  rowKey = (r) => String(r.id),
}: {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowHref?: (row: T) => string | null;
  actions?: (row: T) => React.ReactNode;
  rowKey?: (row: T) => string;
}) {
  const { t, tf } = useI18n();
  const { canViewMargin } = useAuth();
  const visible = columns.filter((c) => !c.margin || canViewMargin);
  return (
    <Table>
      <THead>
        <tr>
          {visible.map((c) => (
            <TH key={c.key} className={c.className}>
              {c.label ? t(c.label) : tf(c.key)}
            </TH>
          ))}
          {actions ? <TH className="w-px text-right">{t("common.actions")}</TH> : null}
        </tr>
      </THead>
      <TBody>
        {rows.map((row) => {
          const href = rowHref?.(row) ?? null;
          return (
            <TR key={rowKey(row)}>
              {visible.map((c, i) => (
                <TD key={c.key} className={c.className}>
                  {i === 0 && href ? (
                    <Link href={href} className="font-medium text-primary hover:underline">
                      <CellValue column={c} row={row} />
                    </Link>
                  ) : (
                    <CellValue column={c} row={row} />
                  )}
                </TD>
              ))}
              {actions ? (
                <TD className="whitespace-nowrap text-right">
                  <div className="flex justify-end gap-1">{actions(row)}</div>
                </TD>
              ) : null}
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}

export function FilterBar({
  filters,
  values,
  onChange,
}: {
  filters: readonly FilterDef[];
  values: ListParams;
  onChange: (values: ListParams) => void;
}) {
  const { t, te, tf } = useI18n();
  const set = (key: string, v: string | boolean | null) =>
    onChange({ ...values, [key]: v ?? undefined });
  return (
    <>
      {filters.map((f) => {
        const key = f.param ?? f.name;
        const label = f.label ? t(f.label) : tf(f.name);
        const current = values[key];
        const text = typeof current === "string" ? current : "";
        const wrap = (child: React.ReactNode) => (
          <label key={key} className="flex min-w-40 flex-col gap-1 text-xs text-muted-foreground">
            {label}
            {child}
          </label>
        );
        switch (f.kind) {
          case "select":
            return wrap(
              <Select value={text} onChange={(e) => set(key, e.target.value || null)}>
                <option value="">{t("common.all")}</option>
                {(f.options ?? []).map((o) => (
                  <option key={o} value={o}>
                    {te(f.enumGroup ?? f.name, o)}
                  </option>
                ))}
              </Select>,
            );
          case "bool":
            return wrap(
              <Select
                value={current === undefined ? "" : String(current)}
                onChange={(e) => set(key, e.target.value === "" ? null : e.target.value)}
              >
                <option value="">{t("common.all")}</option>
                <option value="true">{t("common.yes")}</option>
                <option value="false">{t("common.no")}</option>
              </Select>,
            );
          case "ref":
            return f.ref
              ? wrap(
                  <EntityPicker
                    resource={f.ref.resource}
                    valueKey={f.ref.valueKey}
                    params={f.ref.params}
                    value={text || null}
                    onChange={(v) => set(key, v)}
                  />,
                )
              : null;
          case "member":
            return wrap(<MemberPicker value={text || null} onChange={(v) => set(key, v)} />);
          case "date":
            return wrap(
              <Input type="date" value={text} onChange={(e) => set(key, e.target.value || null)} />,
            );
          default:
            return wrap(<Input value={text} onChange={(e) => set(key, e.target.value || null)} />);
        }
      })}
    </>
  );
}

/** URL'dan faqat shu sahifaning filtrlarini o'qiydi (begona parametrlar so'rovga qo'shilmaydi). */
export function readUrlFilters(
  searchParams: { forEach: (fn: (value: string, key: string) => void) => void },
  filters: readonly { name: string; param?: string }[],
): ListParams {
  const known = new Set(filters.map((f) => f.param ?? f.name));
  const out: ListParams = {};
  searchParams.forEach((value, key) => {
    if (value !== "" && (known.has(key) || known.has(key.split("__")[0] ?? key))) out[key] = value;
  });
  return out;
}

function useDebouncedValue<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

export interface CrudPageProps<K extends ResourceKey> {
  resource: K;
  title: MessageKey;
  description?: MessageKey;
  /** Yozish ruxsati (yaratish/tahrirlash/o'chirish tugmalari) */
  managePermission: string;
  /** Filtr va qidiruvni URL'da saqlash (bitta sahifada ikkita ro'yxat bo'lsa — o'chiriladi). */
  urlState?: boolean;
  columns: readonly Column<OutOf<K> & Row>[];
  /** Yaratish/tahrirlash formasi maydonlari */
  fields?: readonly FormField[];
  /** Tahrirlash uchun boshqa maydonlar (bo'lmasa `fields`) */
  editFields?: readonly FormField[];
  filters?: readonly FilterDef[];
  search?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  defaultParams?: ListParams;
  rowHref?: (row: OutOf<K> & Row) => string | null;
  extraActions?: (row: OutOf<K> & Row) => React.ReactNode;
  headerActions?: React.ReactNode;
  /** Forma tanasini API'ga yuborishdan oldin o'zgartirish */
  prepare?: (body: FormValues, mode: "create" | "patch", source?: OutOf<K> & Row) => FormValues;
  /** Tahrirlash formasi uchun boshlang'ich qiymatlarni tayyorlash */
  toFormSource?: (row: OutOf<K> & Row) => FormValues;
  renderErrorExtra?: (error: unknown) => React.ReactNode;
  /** Yaratish o'rniga maxsus amal (masalan, `POST /payments`) */
  onCreate?: (body: FormValues) => Promise<unknown>;
  createDefaults?: FormValues;
  wideForm?: boolean;
  children?: React.ReactNode;
}

export function CrudPage<K extends ResourceKey>({
  resource,
  title,
  description,
  managePermission,
  columns,
  fields,
  editFields,
  filters = [],
  search = false,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  defaultParams,
  urlState = true,
  rowHref,
  extraActions,
  headerActions,
  prepare,
  onCreate,
  createDefaults,
  wideForm,
  toFormSource,
  renderErrorExtra,
  children,
}: CrudPageProps<K>) {
  const { t } = useI18n();
  const toast = useToast();
  const { can } = useAuth();
  const canManage = can(managePermission);
  // Filtr va qidiruv URL'da saqlanadi: kartadan qaytganda, sahifa yangilanganda yoki havola
  // ulashilganda holat yo'qolmaydi. Faqat shu sahifaning filtr kalitlari o'qiladi.
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [filterValues, setFilterValues] = React.useState<ListParams>(() =>
    urlState ? readUrlFilters(searchParams, filters) : {},
  );
  const [q, setQ] = React.useState(() => (urlState ? (searchParams.get("q") ?? "") : ""));
  const [qApplied, setQApplied] = React.useState(q);
  // Matn yozilayotganda har harfda so'rov ketmaydi
  const appliedFilters = useDebouncedValue(filterValues, 350);
  React.useEffect(() => {
    if (!urlState) return;
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(appliedFilters)) {
      if (value !== undefined && value !== null && value !== "") next.set(key, String(value));
    }
    if (qApplied) next.set("q", qApplied);
    const query = next.toString();
    const url = query ? `${pathname}?${query}` : pathname;
    if (url !== window.location.pathname + window.location.search) {
      window.history.replaceState(window.history.state, "", url);
    }
  }, [appliedFilters, qApplied, pathname, urlState]);
  const [editing, setEditing] = React.useState<(OutOf<K> & Row) | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [deleting, setDeleting] = React.useState<(OutOf<K> & Row) | null>(null);

  const params = { ...defaultParams, ...appliedFilters, q: qApplied || undefined };
  const list = useResourceList(resource, params);
  const create = useCreateResource(resource);
  const update = useUpdateResource(resource);
  const remove = useDeleteResource(resource);
  const rows = list.items as (OutOf<K> & Row)[];

  const showActions = canManage && ((canEdit && fields) || canDelete || extraActions);

  return (
    <div>
      <PageHeader
        title={t(title)}
        description={description ? t(description) : undefined}
        actions={
          <>
            {headerActions}
            {canManage && canCreate && fields ? (
              <Button onClick={() => setCreating(true)}>
                <Plus />
                {t("common.add")}
              </Button>
            ) : null}
          </>
        }
      />
      {children}
      <Card>
        {search || filters.length > 0 ? (
          <div className="flex flex-wrap items-end gap-3 border-b p-3">
            {search ? (
              <form
                className="flex min-w-56 flex-1 items-end gap-2"
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  setQApplied(q.trim());
                }}
              >
                <label className="flex flex-1 flex-col gap-1 text-xs text-muted-foreground">
                  {t("common.search")}
                  <Input
                    type="search"
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      if (!e.target.value) setQApplied("");
                    }}
                    placeholder={t("common.searchPlaceholder")}
                  />
                </label>
                <Button type="submit" variant="outline" size="icon" aria-label={t("common.search")}>
                  <Search />
                </Button>
              </form>
            ) : null}
            <FilterBar filters={filters} values={filterValues} onChange={setFilterValues} />
          </div>
        ) : null}
        {list.isPending ? (
          <Spinner />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={rows}
              rowHref={rowHref}
              actions={
                showActions
                  ? (row) => (
                      <>
                        {extraActions?.(row)}
                        {canEdit && fields ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("common.edit")}
                            onClick={() => setEditing(row)}
                          >
                            <Pencil />
                          </Button>
                        ) : null}
                        {canDelete ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={t("common.delete")}
                            onClick={() => setDeleting(row)}
                          >
                            <Trash2 className="text-destructive" />
                          </Button>
                        ) : null}
                      </>
                    )
                  : extraActions
              }
            />
            <LoadMore
              hasNextPage={list.hasNextPage}
              isFetchingNextPage={list.isFetchingNextPage}
              fetchNextPage={list.fetchNextPage}
            />
          </>
        )}
      </Card>

      {fields ? (
        <FormDialog
          open={creating}
          onOpenChange={setCreating}
          title={`${t(title)} — ${t("common.add").toLowerCase()}`}
          wide={wideForm}
          fields={fields}
          source={createDefaults}
          renderErrorExtra={renderErrorExtra}
          mode="create"
          onSubmit={async (body) => {
            const prepared = prepare ? prepare(body, "create") : body;
            if (onCreate) await onCreate(prepared);
            else await create.mutateAsync(prepared as CreateOf<K>);
            await list.refetch();
            toast.success(t("common.created"));
            setCreating(false);
          }}
        />
      ) : null}
      {fields && editing ? (
        <FormDialog
          open={Boolean(editing)}
          onOpenChange={(v) => !v && setEditing(null)}
          title={`${t(title)} — ${t("common.edit").toLowerCase()}`}
          wide={wideForm}
          fields={editFields ?? fields}
          source={toFormSource ? toFormSource(editing) : editing}
          renderErrorExtra={renderErrorExtra}
          mode="patch"
          onSubmit={async (body) => {
            const prepared = prepare ? prepare(body, "patch", editing) : body;
            if (Object.keys(prepared).length > 0) {
              await update.mutateAsync({ id: String(editing.id), body: prepared as PatchOf<K> });
            }
            toast.success(t("common.saved"));
            setEditing(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={t("common.deleteConfirmTitle")}
        description={t("common.deleteConfirmText")}
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={async () => {
          if (deleting) await remove.mutateAsync(String(deleting.id));
          toast.success(t("common.deleted"));
        }}
      />
    </div>
  );
}

/** Kichik yordamchi: yoqish/o'chirish belgisi. */
export function ToggleCell({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <Checkbox
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={label}
      className={cn(disabled && "opacity-60")}
    />
  );
}
