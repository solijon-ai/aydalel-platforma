"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";
import { listResource, request } from "@/api/client";
import { useResourceAll, useResourceItem, useResourceItemBatched } from "@/api/hooks";
import { isApiError } from "@/api/http";
import type { ListParams, Member, Page, ResourceKey } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Input, Select } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nProvider";
import type { UiLang } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { cn, localized } from "@/lib/utils";

type Row = Record<string, unknown>;

interface RefSpec {
  label: (row: Row, lang: UiLang) => string;
  /** Server tomonda `q` qidiruvi bor (katta ro'yxat) */
  searchable: boolean;
  href?: (id: string) => string;
}

const str = (v: unknown) =>
  typeof v === "string" ? v : v === null || v === undefined ? "" : String(v);

export const REFS: Partial<Record<ResourceKey, RefSpec>> = {
  contacts: {
    label: (r) => [str(r.full_name), formatPhone(str(r.phone))].filter(Boolean).join(" · "),
    searchable: true,
    href: (id) => `/contacts/${id}`,
  },
  companies: { label: (r) => str(r.name), searchable: true, href: (id) => `/companies/${id}` },
  deals: { label: (r) => str(r.title), searchable: true, href: (id) => `/deals/${id}` },
  products: {
    label: (r, l) => [str(r.sku), localized(r.name, l, "")].filter(Boolean).join(" · "),
    searchable: true,
    href: (id) => `/catalog/products/${id}`,
  },
  "lead-sources": { label: (r) => str(r.name) || str(r.code), searchable: true },
  "ad-campaigns": { label: (r) => str(r.name), searchable: true },
  "ad-accounts": { label: (r) => `${str(r.name)} (${str(r.platform)})`, searchable: false },
  "ad-audiences": { label: (r) => str(r.name), searchable: false },
  "price-lists": {
    label: (r, l) => `${localized(r.name, l, str(r.code))} · ${str(r.currency)}`,
    searchable: false,
  },
  pipelines: { label: (r, l) => localized(r.name, l, str(r.code)), searchable: false },
  "pipeline-stages": { label: (r, l) => localized(r.name, l, str(r.code)), searchable: false },
  "lost-reasons": { label: (r, l) => localized(r.name, l, str(r.code)), searchable: false },
  units: { label: (r, l) => `${str(r.code)} · ${localized(r.name, l, "")}`, searchable: false },
  "expense-categories": { label: (r, l) => localized(r.name, l, str(r.code)), searchable: false },
  integrations: { label: (r) => `${str(r.name)} (${str(r.kind)})`, searchable: false },
  channels: { label: (r) => `${str(r.name)} (${str(r.kind)})`, searchable: false },
  invoices: { label: (r) => str(r.number) || str(r.id).slice(0, 8), searchable: true },
  quotes: { label: (r) => str(r.number) || str(r.id).slice(0, 8), searchable: true },
  contracts: { label: (r) => str(r.number) || str(r.id).slice(0, 8), searchable: true },
  "stock-batches": {
    label: (r) => [str(r.batch_code), str(r.grade), str(r.location)].filter(Boolean).join(" · "),
    searchable: true,
  },
  playbooks: { label: (r, l) => localized(r.name, l, str(r.code)), searchable: false },
  objections: { label: (r, l) => localized(r.title, l, str(r.code)), searchable: false },
  offers: { label: (r, l) => localized(r.title, l, str(r.code)), searchable: false },
  "site-objects": { label: (r) => str(r.name), searchable: true },
  calls: {
    label: (r) => [str(r.from_phone), str(r.to_phone)].filter(Boolean).join(" → "),
    searchable: false,
    href: (id) => `/calls/${id}`,
  },
  "content-items": {
    label: (r) =>
      truncate(str(r.hook_text) || str(r.external_id) || str(r.account_ref) || str(r.id), 60),
    searchable: true,
  },
  "content-scripts": { label: (r) => str(r.title), searchable: true },
  partners: {
    label: (r) => [str(r.code), str(r.business)].filter(Boolean).join(" · "),
    searchable: true,
  },
  tenders: { label: (r) => str(r.title), searchable: true, href: (id) => `/tenders/${id}` },
  "tender-filters": { label: (r) => str(r.name), searchable: false },
  "tender-sources": { label: (r) => str(r.name) || str(r.code), searchable: false },
  events: { label: (r) => str(r.name), searchable: true },
  "email-sequences": { label: (r) => str(r.name), searchable: false },
  "export-shipments": {
    label: (r) =>
      [str(r.destination_country), str(r.destination_port), str(r.incoterm)]
        .filter(Boolean)
        .join(" · ") || str(r.id).slice(0, 8),
    searchable: false,
    href: (id) => `/export/shipments/${id}`,
  },
  "furniture-materials": {
    label: (r, l) => `${localized(r.name, l, str(r.code))} · ${str(r.code)}`,
    searchable: true,
  },
  "furniture-templates": {
    label: (r, l) => `${localized(r.name, l, str(r.code))} · ${str(r.code)}`,
    searchable: true,
  },
  "furniture-nodes": {
    label: (r, l) => localized(r.name, l, str(r.code)),
    searchable: false,
    href: (id) => `/furniture/nodes/${id}`,
  },
  "furniture-collections": {
    label: (r, l) => localized(r.name, l, str(r.code)),
    searchable: false,
    href: (id) => `/furniture/collections/${id}`,
  },
};

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function refLabel(resource: ResourceKey, row: unknown, lang: UiLang): string {
  const spec = REFS[resource];
  if (!row || typeof row !== "object") return "—";
  const r = row as Row;
  return spec ? spec.label(r, lang) || "—" : str(r.name) || str(r.id).slice(0, 8);
}

/**
 * Obyektni o'qish uchun kerak ruxsat. Foydalanuvchida bo'lmasa so'rov umuman yuborilmaydi —
 * sahifa ochiq turib ichidagi so'rovlar jim 403 qaytarmaydi (masalan, omborchi bitimdagi mijozni,
 * marketolog tegishdagi bitimni ko'ra olmaydi: o'rnida "—").
 */
const READ_PERMISSION: Record<string, string> = {
  contacts: "crm.read",
  companies: "crm.read",
  "lead-sources": "crm.read",
  deals: "deals.read",
  quotes: "deals.read",
  contracts: "deals.read",
  products: "catalog.read",
  "price-lists": "catalog.read",
  "stock-batches": "stock.read",
  "ad-accounts": "ads.read",
  "ad-audiences": "marketing.read",
  "ad-campaigns": "ads.read",
  integrations: "integrations.manage",
  invoices: "finance.read",
  partners: "partners.read",
  tenders: "radar.read",
  "furniture-materials": "furniture.read",
  "furniture-templates": "furniture.read",
  "furniture-preorders": "furniture.read",
  "furniture-nodes": "furniture.read",
  "furniture-product-links": "furniture.read",
  "furniture-collections": "furniture.read",
  "furniture-collection-items": "furniture.read",
};

export function canReadRef(resource: string, can: (permission: string) => boolean): boolean {
  const permission = READ_PERMISSION[resource];
  return !permission || can(permission);
}

/** Bog'langan obyekt nomi (keshlangan GET /{resource}/{id}). */
export function RefName({
  resource,
  id,
  link = true,
}: {
  resource: ResourceKey;
  id: string | null | undefined;
  link?: boolean;
}) {
  const { lang, t } = useI18n();
  const { can } = useAuth();
  const allowed = canReadRef(resource, can);
  const query = useResourceItemBatched(resource, id, { enabled: allowed });
  if (!id || !allowed) return <>—</>;
  if (query.isPending) return <span className="text-muted-foreground">…</span>;
  if (query.isError) {
    // 404: o'chirilgan YOKI shu xodimga ko'rinmaydi (menejer boshqaning mijozini ko'rmaydi) —
    // server ikkisini ajratmaydi (ma'lumot sizmasin), shuning uchun "o'chirilgan" deb yozilmaydi.
    if (isApiError(query.error) && query.error.status === 404)
      return (
        <span className="text-xs italic text-muted-foreground" title={t("ref.goneHint")}>
          {t("ref.gone")}
        </span>
      );
    return <span className="font-mono text-xs text-muted-foreground">{id.slice(0, 8)}</span>;
  }
  const text = refLabel(resource, query.data, lang);
  const href = REFS[resource]?.href?.(id);
  return link && href ? (
    <Link href={href} className="text-primary hover:underline">
      {text}
    </Link>
  ) : (
    <>{text}</>
  );
}

/** `code` bo'yicha bog'langan ma'lumotnoma nomi (masalan xarajat turi): kod emas, nomi ko'rinadi. */
export function CodeRefName({ resource, code }: { resource: ResourceKey; code: string | null }) {
  const { lang } = useI18n();
  const { can } = useAuth();
  const allowed = canReadRef(resource, can);
  const query = useResourceAll(resource, {}, { enabled: allowed && Boolean(code) });
  if (!code) return <>—</>;
  const row = ((query.data ?? []) as Row[]).find((r) => r.code === code);
  // Kod allaqachon ma'lum — faqat nomi ("m²", "Reklama"); nomi bo'lmasa — ro'yxatdagi yorliq
  return row ? (
    <>{localized(row.name, lang, "") || refLabel(resource, row, lang)}</>
  ) : (
    <span className="font-mono text-xs">{code}</span>
  );
}

export interface EntityPickerProps {
  resource: ResourceKey;
  value: string | null | undefined;
  onChange: (value: string | null, row?: Row) => void;
  /** Qiymat sifatida qaysi maydon saqlanadi (birliklar, kategoriyalar — `code`) */
  valueKey?: "id" | "code";
  params?: ListParams;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
}

export function EntityPicker(props: EntityPickerProps) {
  const spec = REFS[props.resource];
  if (spec?.searchable && (props.valueKey ?? "id") === "id") return <SearchPicker {...props} />;
  return <SelectPicker {...props} />;
}

function SelectPicker({
  resource,
  value,
  onChange,
  valueKey = "id",
  params,
  id,
  disabled,
  required,
  className,
}: EntityPickerProps) {
  const { lang, t } = useI18n();
  const { can } = useAuth();
  const allowed = canReadRef(resource, can);
  const query = useResourceAll(resource, params, { enabled: allowed });
  const rows = (query.data ?? []) as Row[];
  return (
    <Select
      id={id}
      className={className}
      value={value ?? ""}
      disabled={disabled || !allowed || query.isPending}
      required={required}
      onChange={(e) => {
        const v = e.target.value || null;
        onChange(
          v,
          rows.find((r) => str(r[valueKey]) === v),
        );
      }}
    >
      <option value="">{query.isPending ? t("common.loading") : t("common.choose")}</option>
      {rows.map((row) => (
        <option key={str(row.id)} value={str(row[valueKey])}>
          {refLabel(resource, row, lang)}
        </option>
      ))}
    </Select>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [state, setState] = React.useState(value);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setState(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return state;
}

function SearchPicker({
  resource,
  value,
  onChange,
  params,
  id,
  disabled,
  required,
  placeholder,
  className,
}: EntityPickerProps) {
  const { lang, t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  const [active, setActive] = React.useState(0);
  const q = useDebounced(text, 250);
  const listId = React.useId();
  const selected = useResourceItem(resource, value);
  const results = useQuery({
    queryKey: [resource, "search", q, params],
    queryFn: () => listResource(resource, { ...params, q: q || undefined, limit: 20 }),
    enabled: open,
  });
  const rows = (results.data?.items ?? []) as Row[];
  const selectedLabel = value && selected.data ? refLabel(resource, selected.data, lang) : "";

  function choose(row: Row | null) {
    onChange(row ? str(row.id) : null, row ?? undefined);
    setOpen(false);
    setText("");
  }

  return (
    <div className={cn("relative", className)}>
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        disabled={disabled}
        required={required && !value}
        placeholder={selectedLabel || placeholder || t("common.searchPlaceholder")}
        value={open ? text : selectedLabel}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, rows.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && open && rows[active]) {
            e.preventDefault();
            choose(rows[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-card py-1 text-sm shadow-lg"
        >
          {value && !required ? (
            <li
              role="option"
              aria-selected={false}
              className="cursor-pointer px-3 py-1.5 text-muted-foreground hover:bg-muted"
              onMouseDown={(e) => {
                e.preventDefault();
                choose(null);
              }}
            >
              {t("common.clear")}
            </li>
          ) : null}
          {results.isPending ? (
            <li className="px-3 py-2 text-muted-foreground">{t("common.loading")}</li>
          ) : rows.length === 0 ? (
            <li className="px-3 py-2 text-muted-foreground">{t("common.nothingFound")}</li>
          ) : (
            rows.map((row, i) => (
              <li
                key={str(row.id)}
                role="option"
                aria-selected={str(row.id) === value}
                className={cn(
                  "cursor-pointer px-3 py-1.5",
                  i === active ? "bg-muted" : "hover:bg-muted",
                )}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(row);
                }}
              >
                {refLabel(resource, row, lang)}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

// --- Xodimlar (a'zolar): /members alohida endpoint ---

export function useMembers() {
  const { can } = useAuth();
  return useQuery({
    queryKey: ["members", "all"],
    queryFn: async () => {
      const items: Member[] = [];
      let cursor: string | null | undefined;
      for (let i = 0; i < 10; i++) {
        const page = await request<Page<Member>>("GET", "/members", {
          // Olib tashlangan xodim ham kerak: tarixda (audit, bitim) uning ismi ko'rinsin
          query: { limit: 200, cursor, include_removed: true },
        });
        items.push(...page.items);
        cursor = page.next_cursor;
        if (!cursor) break;
      }
      return items;
    },
    enabled: can("members.read"),
    staleTime: 120_000,
  });
}

export function MemberName({ id }: { id: string | null | undefined }) {
  const { me } = useAuth();
  const members = useMembers();
  if (!id) return <>—</>;
  if (me && id === me.membership_id) return <>{me.display_name}</>;
  const found = members.data?.find((m) => m.id === id);
  return found ? (
    <>{found.display_name}</>
  ) : (
    <span className="font-mono text-xs text-muted-foreground">{id.slice(0, 8)}</span>
  );
}

export function MemberPicker({
  value,
  onChange,
  id,
  disabled,
  required,
  allowEmpty = true,
}: {
  value: string | null | undefined;
  onChange: (value: string | null) => void;
  id?: string;
  disabled?: boolean;
  required?: boolean;
  allowEmpty?: boolean;
}) {
  const { me } = useAuth();
  const { t } = useI18n();
  const members = useMembers();
  const options = React.useMemo(() => {
    const list = (members.data ?? []).filter((m) => m.status === "active" || m.id === value);
    if (me && !list.some((m) => m.id === me.membership_id)) {
      list.unshift({ id: me.membership_id, display_name: me.display_name } as Member);
    }
    return list;
  }, [members.data, me, value]);
  return (
    <Select
      id={id}
      value={value ?? ""}
      disabled={disabled}
      required={required}
      onChange={(e) => onChange(e.target.value || null)}
    >
      {allowEmpty ? <option value="">{t("common.choose")}</option> : null}
      {options.map((m) => (
        <option key={m.id} value={m.id}>
          {m.display_name}
          {me && m.id === me.membership_id ? ` (${t("common.me")})` : ""}
        </option>
      ))}
    </Select>
  );
}
