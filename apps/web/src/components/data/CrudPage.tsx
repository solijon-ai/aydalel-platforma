"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import * as React from "react";
import {
  useCreateResource,
  useDeleteResource,
  useResourceList,
  useUpdateResource,
} from "@/api/hooks";
import { deleteResource } from "@/api/client";
import type { CreateOf, ListParams, OutOf, PatchOf, ResourceKey } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { MonthInput } from "@/components/ui/calendar";
import { DateInput } from "@/components/ui/date-input";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Card, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, LoadMore, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { isSortableKind, nextSort, sortRows, type SortState } from "@/lib/tableSort";
import { cn, localized } from "@/lib/utils";
import { NAV } from "@/nav/config";
import { findNavItem, isItemVisible } from "@/nav/filter";
import { EMPTY_STATES } from "./emptyStates";
import { RowActionsMenu, type RowAction } from "./RowActions";
import {
  BoolText,
  DateText,
  EnumBadge,
  JsonPreview,
  LocalizedText,
  Money,
  MonthText,
  Num,
  Rate,
  Ratio,
} from "./display";
import type { FormField, FormValues } from "./fields";
import { ConfirmDialog, FormDialog } from "./Form";
import { formatPhone } from "@/lib/phone";
import { CodeRefName, EntityPicker, MemberName, MemberPicker, RefName } from "./refs";

type Row = Record<string, unknown>;

export type ColumnKind =
  | "text"
  | "money"
  | "decimal"
  | "int"
  | "date"
  | "datetime"
  /** Oy: "Dekabr 2026" */
  | "month"
  | "bool"
  | "enum"
  | "localized"
  | "ref"
  /** `code` bo'yicha ma'lumotnoma (birlik, xarajat turi): kod emas, nomi */
  | "codeRef"
  /** E.164 telefon: "+998 90 123 45 67" */
  | "phone"
  | "member"
  | "json"
  | "ratio"
  /** Kurs/koeffitsiyent: ortiqcha nollarsiz */
  | "rate"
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
  /** Saralashni majburan yoqish/o'chirish (standart: oddiy qiymatli ustunlar saralanadi) */
  sortable?: boolean;
  /**
   * `code` ustuni (texnik kod: owner, cash_usd, no_time) ro'yxatda standart yashiriladi — u
   * faqat yaratish/tahrirlash formasida kerak. Kod foydalanuvchi uchun ma'noli bo'lsa (hamkor
   * kodi, artikul) — `true`.
   */
  showInList?: boolean;
}

/** Ro'yxatda ko'rinadigan ustunmi: texnik `code` ustuni, aniq so'ralmasa, yashiriladi. */
export function isListColumn(column: { key: string; showInList?: boolean }): boolean {
  return column.key !== "code" || column.showInList === true;
}

export interface FilterDef {
  name: string;
  kind: "select" | "ref" | "member" | "bool" | "text" | "date" | "month";
  /** So'rov parametri nomi (standart — `name`), masalan `spent_on__gte` */
  param?: string;
  label?: MessageKey;
  options?: readonly string[];
  enumGroup?: string;
  /** select: qiymat → yorliq (masalan, sozlamadan kelgan nomlar) */
  optionLabels?: Record<string, string>;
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
          className="font-display font-semibold"
        />
      );
    case "decimal":
      return <Num value={value as string} />;
    case "int":
      return <Num value={value as number} digits={0} />;
    case "ratio":
      return <Ratio value={value as string} />;
    case "rate":
      return <Rate value={value as string} />;
    case "date":
      return <DateText value={value as string} />;
    case "datetime":
      return <DateText value={value as string} time />;
    case "month":
      return <MonthText value={value as string} />;
    case "bool":
      return <BoolText value={value as boolean} />;
    case "enum":
      return <EnumBadge group={column.enumGroup ?? column.key} value={value as string} />;
    case "localized":
      return <LocalizedText value={value} />;
    case "ref":
      return column.ref ? <RefName resource={column.ref} id={value as string} /> : null;
    case "codeRef":
      return column.ref ? (
        <CodeRefName resource={column.ref} code={(value as string | null) ?? null} />
      ) : null;
    case "member":
      return <MemberName id={value as string} />;
    case "phone":
      return value ? (
        <span className="whitespace-nowrap tabular-nums">{formatPhone(value as string)}</span>
      ) : (
        <>—</>
      );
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

const CHECKBOX_CLASS = "size-4 cursor-pointer rounded border-input accent-primary";

export function DataTable<T extends Row>({
  columns,
  rows,
  rowHref,
  actions,
  rowKey = (r) => String(r.id),
  sortable = false,
  onSortChange,
  selected,
  onSelectedChange,
}: {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowHref?: (row: T) => string | null;
  actions?: (row: T) => React.ReactNode;
  rowKey?: (row: T) => string;
  /** Ustun sarlavhasini bosib saralash — faqat yuklangan qatorlar ichida */
  sortable?: boolean;
  onSortChange?: (sort: SortState | null) => void;
  /** Belgilangan qatorlar (ommaviy amallar uchun); berilmasa belgi ustuni chiqmaydi */
  selected?: ReadonlySet<string>;
  onSelectedChange?: (next: Set<string>) => void;
}) {
  const { t, tf } = useI18n();
  const { canViewMargin } = useAuth();
  const visible = columns.filter((c) => (!c.margin || canViewMargin) && isListColumn(c));
  const [sort, setSort] = React.useState<SortState | null>(null);
  const sortKind = sort ? visible.find((c) => c.key === sort.key)?.kind : undefined;
  const ordered = sort ? sortRows(rows, sort.key, sortKind, sort.dir) : rows;
  const changeSort = (next: SortState | null) => {
    setSort(next);
    onSortChange?.(next);
  };
  const selectable = Boolean(selected && onSelectedChange);
  const keys = ordered.map(rowKey);
  const picked = keys.filter((k) => selected?.has(k)).length;
  const allPicked = keys.length > 0 && picked === keys.length;
  return (
    <Table>
      <THead>
        <tr>
          {selectable ? (
            <TH className="w-px pr-0">
              <input
                type="checkbox"
                className={CHECKBOX_CLASS}
                aria-label={t("list.selectAll")}
                checked={allPicked}
                ref={(el) => {
                  if (el) el.indeterminate = picked > 0 && !allPicked;
                }}
                onChange={() => onSelectedChange?.(allPicked ? new Set() : new Set(keys))}
              />
            </TH>
          ) : null}
          {visible.map((c) => {
            const label = c.label ? t(c.label) : tf(c.key);
            const canSort = sortable && (c.sortable ?? (!c.render && isSortableKind(c.kind)));
            const dir = sort?.key === c.key ? sort.dir : null;
            return (
              <TH
                key={c.key}
                className={c.className}
                aria-sort={dir ? (dir === "asc" ? "ascending" : "descending") : undefined}
              >
                {canSort ? (
                  <button
                    type="button"
                    title={t("list.sortBy", { column: label })}
                    className={cn(
                      "group -mx-1 inline-flex items-center gap-1 rounded px-1 uppercase tracking-wide hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                      dir && "text-foreground",
                    )}
                    onClick={() => changeSort(nextSort(sort, c.key))}
                  >
                    {label}
                    {dir === "asc" ? (
                      <ArrowUp className="size-3.5" aria-hidden />
                    ) : dir === "desc" ? (
                      <ArrowDown className="size-3.5" aria-hidden />
                    ) : (
                      <ArrowUpDown
                        className="size-3.5 opacity-30 group-hover:opacity-100"
                        aria-hidden
                      />
                    )}
                  </button>
                ) : (
                  label
                )}
              </TH>
            );
          })}
          {actions ? <TH className="w-px text-right">{t("common.actions")}</TH> : null}
        </tr>
      </THead>
      <TBody>
        {ordered.map((row) => {
          const href = rowHref?.(row) ?? null;
          const key = rowKey(row);
          const isPicked = Boolean(selected?.has(key));
          return (
            <TR key={key} className={isPicked ? "bg-primary/5" : undefined}>
              {selectable ? (
                <TD className="w-px pr-0">
                  <input
                    type="checkbox"
                    className={CHECKBOX_CLASS}
                    aria-label={t("list.selectRow")}
                    checked={isPicked}
                    onChange={() => {
                      const next = new Set(selected);
                      if (isPicked) next.delete(key);
                      else next.add(key);
                      onSelectedChange?.(next);
                    }}
                  />
                </TD>
              ) : null}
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
                    {f.optionLabels?.[o] || te(f.enumGroup ?? f.name, o)}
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
            return wrap(<DateInput value={text} onChange={(v) => set(key, v || null)} />);
          case "month":
            return wrap(
              <MonthInput
                value={text.slice(0, 7)}
                onChange={(v) => set(key, `${v}-01`)}
                onClear={() => set(key, null)}
              />,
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

/** O'chirish tasdig'ida ko'rsatiladigan yozuv nomi (ism, sarlavha, nom yoki kod). */
export function rowLabel(row: Row, lang: string): string | null {
  for (const key of ["full_name", "title", "name", "number", "sku", "code"]) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const text = localized(value, lang, "");
      if (text) return text;
    }
  }
  return null;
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
  /** Yuklangan qatorlar o'zgarganda (masalan, qatorlararo hisob uchun) */
  onRowsChange?: (rows: readonly (OutOf<K> & Row)[]) => void;
  /** Standart tartib (yuklangan qatorlar ichida); ustun bosib saralash undan ustun turadi */
  orderRows?: (rows: readonly (OutOf<K> & Row)[]) => (OutOf<K> & Row)[];
  /** Bo'sh ro'yxat (filtrsiz) uchun o'z sarlavhasi va izohi */
  emptyTitle?: React.ReactNode;
  emptyHint?: React.ReactNode;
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
  onRowsChange,
  orderRows,
  emptyTitle,
  emptyHint,
  toFormSource,
  renderErrorExtra,
  children,
}: CrudPageProps<K>) {
  const { t, tx, lang } = useI18n();
  // "Yangi mijoz" / "Mijozni tahrirlash"; birlik nomi bo'lmasa — eski ko'rinish
  const entity = tx(`entity.${resource}`, undefined, "");
  const formTitle = (mode: "create" | "edit") =>
    entity
      ? t(mode === "create" ? "crud.createTitle" : "crud.editTitle", {
          item: entity,
          Item: entity.charAt(0).toUpperCase() + entity.slice(1),
        })
      : `${t(title)} — ${t(mode === "create" ? "common.add" : "common.edit").toLowerCase()}`;
  const toast = useToast();
  const { can, access } = useAuth();
  const canManage = can(managePermission);
  // Filtr va qidiruv URL'da saqlanadi: kartadan qaytganda, sahifa yangilanganda yoki havola
  // ulashilganda holat yo'qolmaydi. Faqat shu sahifaning filtr kalitlari o'qiladi.
  const searchParams = useSearchParams();
  const pathname = usePathname();
  // Bo'sh ro'yxat: shu bo'limning o'z matni va yozuvlar paydo bo'ladigan bo'limga havola
  const emptyConfig = EMPTY_STATES[resource];
  const emptyLinkItem = emptyConfig?.link ? findNavItem(NAV, emptyConfig.link) : undefined;
  const emptyLink =
    emptyLinkItem && emptyLinkItem.href !== pathname && isItemVisible(emptyLinkItem, access)
      ? emptyLinkItem
      : null;
  const [filterValues, setFilterValues] = React.useState<ListParams>(() =>
    urlState ? readUrlFilters(searchParams, filters) : {},
  );
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const activeFilters = Object.values(filterValues).filter(
    (v) => v !== undefined && v !== null && v !== "",
  ).length;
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
  const [picked, setPicked] = React.useState<ReadonlySet<string>>(() => new Set());
  const [bulkDeleting, setBulkDeleting] = React.useState(false);
  const [sorted, setSorted] = React.useState(false);
  const queryClient = useQueryClient();

  const params = { ...defaultParams, ...appliedFilters, q: qApplied || undefined };
  const list = useResourceList(resource, params, { withTotal: true });
  const create = useCreateResource(resource);
  const update = useUpdateResource(resource);
  const remove = useDeleteResource(resource);
  const loaded = list.items as (OutOf<K> & Row)[];
  const rows = orderRows ? orderRows(loaded) : loaded;
  React.useEffect(() => {
    onRowsChange?.(rows);
  }, [rows, onRowsChange]);
  // Bo'sh holat: filtr natija bermadimi yoki bo'limda umuman yozuv yo'qmi — matn va tugma har xil
  const narrowed = activeFilters > 0 || qApplied !== "";
  const emptyUnfiltered = !list.isPending && !list.isError && rows.length === 0 && !narrowed;
  const resetFilters = () => {
    setFilterValues({});
    setQ("");
    setQApplied("");
  };

  // Qator amallari "…" menyusida. Tahrirlash formasi bo'lmasa, lekin yozuv kartasida
  // tahrirlanadigan bo'lsa (mijoz, kompaniya, tender) — "Tahrirlash" kartaga olib boradi.
  const rowActions = (row: OutOf<K> & Row): RowAction[] => {
    const out: RowAction[] = [];
    const href = rowHref?.(row) ?? null;
    if (canEdit && fields) {
      out.push({
        key: "edit",
        label: t("common.edit"),
        icon: Pencil,
        onSelect: () => setEditing(row),
      });
    } else if (href) {
      out.push(
        fields
          ? { key: "edit", label: t("common.edit"), icon: Pencil, href }
          : { key: "open", label: t("list.openCard"), icon: ArrowUpRight, href },
      );
    }
    if (canDelete) {
      out.push({
        key: "delete",
        label: t("common.delete"),
        icon: Trash2,
        destructive: true,
        onSelect: () => setDeleting(row),
      });
    }
    return out;
  };
  const showActions =
    canManage && ((canEdit && fields) || canDelete || rowHref !== undefined || extraActions);
  // Ommaviy o'chirish: faqat hozir ko'rinib turgan qatorlar (filtr o'zgarsa, yashiringanlari tushib qoladi)
  const canBulkDelete = canManage && canDelete;
  const pickedIds = rows.map((r) => String(r.id)).filter((id) => picked.has(id));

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
        {(search || filters.length > 0) && !emptyUnfiltered ? (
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
            {filters.length > 0 ? (
              <>
                {/* Telefonda filtrlar yig'ilgan: aks holda ro'yxat ekranning pastida qolib ketadi */}
                <Button
                  variant="outline"
                  className="sm:hidden"
                  aria-expanded={filtersOpen}
                  onClick={() => setFiltersOpen((v) => !v)}
                >
                  <SlidersHorizontal />
                  {activeFilters > 0
                    ? t("list.filtersActive", { count: activeFilters })
                    : t("list.filters")}
                </Button>
                <div className={cn("contents", !filtersOpen && "max-sm:hidden")}>
                  <FilterBar filters={filters} values={filterValues} onChange={setFilterValues} />
                </div>
              </>
            ) : null}
          </div>
        ) : null}
        {list.isPending ? (
          <Spinner />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          narrowed ? (
            <EmptyState
              title={t("list.noMatches")}
              description={t("list.noMatchesHint")}
              action={
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  {t("list.resetFilters")}
                </Button>
              }
            />
          ) : (
            <EmptyState
              title={emptyTitle ?? (emptyConfig ? t(emptyConfig.title) : undefined)}
              description={
                emptyHint ??
                (emptyConfig
                  ? t(emptyConfig.hint)
                  : canManage && canCreate && fields
                    ? t("list.emptyCreateHint")
                    : t("list.emptyAutoHint"))
              }
              action={
                canManage && canCreate && fields ? (
                  <Button size="sm" onClick={() => setCreating(true)}>
                    <Plus />
                    {formTitle("create")}
                  </Button>
                ) : emptyLink && emptyHint === undefined ? (
                  <Button asChild size="sm" variant="outline">
                    <Link href={emptyLink.href}>
                      {t("list.emptyGoTo", { section: t(emptyLink.label) })}
                      <ArrowRight />
                    </Link>
                  </Button>
                ) : null
              }
            />
          )
        ) : (
          <>
            {pickedIds.length > 0 ? (
              <div
                role="status"
                className="flex flex-wrap items-center gap-2 border-b bg-primary/5 px-3 py-2 text-sm"
              >
                <span className="font-medium">
                  {t("list.selected", { count: pickedIds.length })}
                </span>
                <Button variant="destructive" size="sm" onClick={() => setBulkDeleting(true)}>
                  <Trash2 />
                  {t("list.deleteSelected")}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
                  {t("list.clearSelection")}
                </Button>
              </div>
            ) : null}
            <DataTable
              columns={columns}
              rows={rows}
              rowHref={rowHref}
              sortable
              onSortChange={(next) => setSorted(next !== null)}
              selected={canBulkDelete ? picked : undefined}
              onSelectedChange={canBulkDelete ? setPicked : undefined}
              actions={
                showActions
                  ? (row) => (
                      <>
                        {extraActions?.(row)}
                        <RowActionsMenu actions={rowActions(row)} />
                      </>
                    )
                  : extraActions
              }
            />
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
              <span>
                {list.total === null
                  ? null
                  : rows.length < list.total
                    ? t("list.shown", { shown: rows.length, total: list.total })
                    : t("list.total", { count: list.total })}
              </span>
              {sorted && list.hasNextPage ? <span>{t("list.sortLoadedOnly")}</span> : null}
            </div>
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
          title={formTitle("create")}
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
          title={formTitle("edit")}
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
        description={
          deleting && rowLabel(deleting, lang)
            ? t("list.deleteNamedText", { name: rowLabel(deleting, lang) ?? "" })
            : t("common.deleteConfirmText")
        }
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={async () => {
          if (deleting) await remove.mutateAsync(String(deleting.id));
          toast.success(t("common.deleted"));
        }}
      />
      <ConfirmDialog
        open={bulkDeleting}
        onOpenChange={setBulkDeleting}
        title={t("list.bulkDeleteTitle", { count: pickedIds.length })}
        description={t("list.bulkDeleteText")}
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={async () => {
          // Har bir yozuv alohida o'chiriladi: ruxsat va audit har biri uchun ishlaydi
          let failed = 0;
          for (const id of pickedIds) {
            try {
              await deleteResource(resource, id);
            } catch {
              failed += 1;
            }
          }
          await queryClient.invalidateQueries({ queryKey: [resource] });
          setPicked(new Set());
          const done = pickedIds.length - failed;
          if (done > 0) toast.success(t("list.bulkDeleted", { count: done }));
          if (failed > 0) toast.error(t("list.bulkFailed", { count: failed }));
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
