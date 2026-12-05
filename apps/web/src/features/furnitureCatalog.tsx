"use client";

/**
 * "Mening mebelim" katalogi (panel): xonalar/modullar rasmi, bog'langan mahsulotlar, to'plam
 * rasmlari, xususiyatlar va tarkib muharriri, standart tarkib narxi.
 *
 * Rasmlar — ommaviy fayllar (`tenants/{id}/public/...`): `POST /files` (purpose `product_photo`,
 * `public=true`; server ruxsatni `catalog.manage` bo'yicha tekshiradi). Narx panelda hisoblanmaydi —
 * serverdan (`POST /furniture/collections/{id}/quote`), saytdagi bilan bir xil qoida.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ImagePlus, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { createResource, deleteResource, listAll, request, updateResource } from "@/api/client";
import type {
  CharacteristicGroup,
  FurnitureCollectionItem,
  FurnitureProductLink,
  SetQuote,
} from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Money } from "@/components/data/display";
import { LOCALIZED_LANGS, type FormField, type FormValues } from "@/components/data/fields";
import { EntityPicker } from "@/components/data/refs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge, Card, CardContent, CardHeader, CardTitle, Field } from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useFileLink } from "@/features/files";
import { useI18n } from "@/i18n/I18nProvider";
import { formatMoney } from "@/lib/money";
import { localized } from "@/lib/utils";

export const FURNITURE_NODE_KINDS = ["room", "category"] as const;

type Loc = Record<string, string>;

/** To'plamning asosiy maydonlari (ro'yxat va sahifadagi tahrir oynasi uchun umumiy). */
export const COLLECTION_FIELDS: FormField[] = [
  { name: "name", kind: "localized", required: true },
  { name: "description", kind: "localized" },
  {
    name: "room_id",
    kind: "ref",
    ref: { resource: "furniture-nodes", params: { kind: "room" } },
    hint: "page.furnitureCollections.roomHint",
  },
  { name: "delivery_note", kind: "localized", hint: "page.furnitureCollections.deliveryHint" },
  { name: "is_popular", kind: "bool", default: false },
  { name: "is_public", kind: "bool", default: true },
  { name: "active", kind: "bool", default: true },
  { name: "position", kind: "int", label: "field.sortOrder", default: 0 },
];

/** Tarjimali ixtiyoriy matn bo'shatilsa — `{}` (bazada NOT NULL, `null` yuborilmaydi). */
export function emptyLocalizedToObject(body: FormValues, names: readonly string[]): FormValues {
  const out = { ...body };
  for (const name of names) if (name in out && out[name] === null) out[name] = {};
  return out;
}

/** Miqdor chegaralari: eng kam ≤ standart ≤ eng ko'p, eng ko'p 1..99 (server ham tekshiradi). */
export function qtyBoundsValid(min: number, def: number, max: number): boolean {
  return (
    [min, def, max].every((n) => Number.isInteger(n)) &&
    min >= 0 &&
    max >= 1 &&
    max <= 99 &&
    min <= def &&
    def <= max
  );
}

/** Ro'yxatda elementni bir qadam siljitish (rasmlar tartibi). */
export function moveItem<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return [...list];
  const next = [...list];
  [next[index], next[target]] = [next[target] as T, next[index] as T];
  return next;
}

/** Bo'sh tarjimalarni olib tashlash; hammasi bo'sh bo'lsa — null. */
export function cleanLocalized(value: Loc): Loc | null {
  const out = Object.fromEntries(
    Object.entries(value)
      .map(([k, v]) => [k, v.trim()] as const)
      .filter(([, v]) => v),
  );
  return Object.keys(out).length ? out : null;
}

/** Xususiyatlar: bo'sh qator va guruhlar tashlanadi (server kamida bitta tilni talab qiladi). */
export function cleanCharacteristics(
  groups: readonly CharacteristicGroup[],
): CharacteristicGroup[] {
  const result: CharacteristicGroup[] = [];
  for (const group of groups) {
    const title = cleanLocalized(group.title);
    const items = (group.items ?? []).flatMap((item) => {
      const label = cleanLocalized(item.label);
      const value = cleanLocalized(item.value);
      return label && value ? [{ label, value }] : [];
    });
    if (title) result.push({ title, items });
  }
  return result;
}

// --- Rasmlar ----------------------------------------------------------------------------------

/** Kalit bo'yicha kichik rasm (vaqtli havola, keshlangan). */
export function KeyThumb({
  fileKey,
  className,
}: {
  fileKey: string | null | undefined;
  className?: string;
}) {
  const link = useFileLink(fileKey);
  const box = className ?? "size-16";
  if (!fileKey) return <div className={`${box} rounded-md border bg-muted`} aria-hidden />;
  if (link.isPending) return <div className={`${box} animate-pulse rounded-md border bg-muted`} />;
  if (link.isError) return <div className={`${box} rounded-md border bg-muted`} aria-hidden />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- vaqtli imzolangan havola, optimallashtirilmaydi
    <img
      src={link.data.url}
      alt=""
      className={`${box} rounded-md border object-cover`}
      loading="lazy"
    />
  );
}

/** Ommaviy rasm yuklash tugmasi: tanlangan fayllar ketma-ket yuklanadi, kalitlari qaytadi. */
export function PublicPhotoUpload({
  onUploaded,
  multiple = false,
  label,
}: {
  onUploaded: (keys: string[]) => Promise<unknown> | void;
  multiple?: boolean;
  label: string;
}) {
  const { t } = useI18n();
  const { can } = useAuth();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const keys: string[] = [];
      for (const file of files) {
        const form = new FormData();
        form.set("purpose", "product_photo");
        form.set("public", "true");
        form.set("file", file);
        const saved = await request<{ key: string }>("POST", "/files", { form });
        keys.push(saved.key);
      }
      await onUploaded(keys);
    },
  });
  if (!can("catalog.manage")) {
    return (
      <p className="text-xs text-muted-foreground">{t("page.furnitureNode.uploadForbidden")}</p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) upload.mutate(files);
        }}
      />
      <Button
        type="button"
        variant="outline"
        loading={upload.isPending}
        onClick={() => inputRef.current?.click()}
      >
        <ImagePlus />
        {label}
      </Button>
      <InlineError error={upload.error} />
    </div>
  );
}

/** To'plam rasmlari: yuklash, tartib, olib tashlash (birinchisi — kartada). */
export function PhotoListEditor({
  keys,
  canManage,
  onChange,
}: {
  keys: readonly string[];
  canManage: boolean;
  onChange: (keys: string[]) => Promise<unknown>;
}) {
  const { t } = useI18n();
  const save = useMutation({ mutationFn: onChange });
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t("page.furnitureCollection.photosHint")}</p>
      {keys.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("page.furnitureCollection.noPhotos")}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {keys.map((key, index) => (
            <li key={key} className="flex flex-col gap-1.5">
              <KeyThumb fileKey={key} className="h-28 w-full" />
              {canManage ? (
                <div className="flex justify-between gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={index === 0 || save.isPending}
                    aria-label={t("page.furnitureCollection.moveLeft")}
                    onClick={() => save.mutate(moveItem(keys, index, -1))}
                  >
                    <ArrowLeft />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={save.isPending}
                    aria-label={t("page.furnitureCollection.removePhoto")}
                    onClick={() => save.mutate(keys.filter((k) => k !== key))}
                  >
                    <Trash2 />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={index === keys.length - 1 || save.isPending}
                    aria-label={t("page.furnitureCollection.moveRight")}
                    onClick={() => save.mutate(moveItem(keys, index, 1))}
                  >
                    <ArrowRight />
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <InlineError error={save.error} />
      {canManage && keys.length < 20 ? (
        <PublicPhotoUpload
          multiple
          label={t("page.furnitureCollection.addPhoto")}
          onUploaded={(added) => save.mutateAsync([...keys, ...added].slice(0, 20))}
        />
      ) : null}
    </div>
  );
}

// --- Xususiyatlar -----------------------------------------------------------------------------

function LocalizedInputs({
  value,
  onChange,
  label,
  idPrefix,
  disabled,
}: {
  value: Loc;
  onChange: (value: Loc) => void;
  label: string;
  idPrefix: string;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {LOCALIZED_LANGS.map((lang) => (
        <Field key={lang} label={`${label} (${lang})`} htmlFor={`${idPrefix}-${lang}`}>
          <Input
            id={`${idPrefix}-${lang}`}
            value={value[lang] ?? ""}
            disabled={disabled}
            maxLength={2000}
            onChange={(e) => onChange({ ...value, [lang]: e.target.value })}
          />
        </Field>
      ))}
    </div>
  );
}

/** Guruhlangan xususiyatlar muharriri (saqlash — bitta PATCH). */
export function CharacteristicsEditor({
  value,
  canManage,
  onSave,
}: {
  value: readonly CharacteristicGroup[];
  canManage: boolean;
  onSave: (groups: CharacteristicGroup[]) => Promise<unknown>;
}) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [groups, setGroups] = React.useState<CharacteristicGroup[]>(() =>
    value.map((g) => ({ title: { ...g.title }, items: (g.items ?? []).map((i) => ({ ...i })) })),
  );
  const save = useMutation({
    mutationFn: () => onSave(cleanCharacteristics(groups)),
    onSuccess: () => toast.success(t("common.saved")),
  });
  const update = (index: number, next: CharacteristicGroup) =>
    setGroups((list) => list.map((g, i) => (i === index ? next : g)));

  if (!canManage) {
    if (value.length === 0)
      return (
        <p className="text-sm text-muted-foreground">
          {t("page.furnitureCollection.noCharacteristics")}
        </p>
      );
    return (
      <div className="flex flex-col gap-3">
        {value.map((g, gi) => (
          <div key={gi}>
            <p className="font-medium">{localized(g.title, lang)}</p>
            <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              {(g.items ?? []).map((item, ii) => (
                <React.Fragment key={ii}>
                  <dt className="text-muted-foreground">{localized(item.label, lang)}</dt>
                  <dd>{localized(item.value, lang)}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{t("page.furnitureCollection.charHint")}</p>
      {groups.map((group, gi) => (
        <div key={gi} className="flex flex-col gap-3 rounded-xl border p-3">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <LocalizedInputs
                idPrefix={`group-${gi}`}
                label={t("page.furnitureCollection.groupTitle")}
                value={group.title}
                onChange={(title) => update(gi, { ...group, title })}
              />
            </div>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={t("page.furnitureCollection.removeGroup")}
              onClick={() => setGroups((list) => list.filter((_, i) => i !== gi))}
            >
              <Trash2 />
            </Button>
          </div>
          {(group.items ?? []).map((item, ii) => (
            <div key={ii} className="flex items-start gap-2 border-l-2 pl-3">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <LocalizedInputs
                  idPrefix={`row-${gi}-${ii}-label`}
                  label={t("page.furnitureCollection.rowLabel")}
                  value={item.label}
                  onChange={(label) =>
                    update(gi, {
                      ...group,
                      items: (group.items ?? []).map((x, i) => (i === ii ? { ...x, label } : x)),
                    })
                  }
                />
                <LocalizedInputs
                  idPrefix={`row-${gi}-${ii}-value`}
                  label={t("page.furnitureCollection.rowValue")}
                  value={item.value}
                  onChange={(v) =>
                    update(gi, {
                      ...group,
                      items: (group.items ?? []).map((x, i) => (i === ii ? { ...x, value: v } : x)),
                    })
                  }
                />
              </div>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={t("page.furnitureCollection.removeRow")}
                onClick={() =>
                  update(gi, { ...group, items: (group.items ?? []).filter((_, i) => i !== ii) })
                }
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                update(gi, {
                  ...group,
                  items: [...(group.items ?? []), { label: {}, value: {} }],
                })
              }
            >
              <Plus />
              {t("page.furnitureCollection.addRow")}
            </Button>
          </div>
        </div>
      ))}
      <InlineError error={save.error} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={groups.length >= 12}
          onClick={() => setGroups((list) => [...list, { title: {}, items: [] }])}
        >
          <Plus />
          {t("page.furnitureCollection.addGroup")}
        </Button>
        <Button type="button" loading={save.isPending} onClick={() => save.mutate()}>
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}

// --- Bog'langan mahsulotlar (xona/modul) -------------------------------------------------------

export function NodeProductsCard({ nodeId, canManage }: { nodeId: string; canManage: boolean }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const queryKey = ["furniture-product-links", "node", nodeId] as const;
  const [picked, setPicked] = React.useState<string | null>(null);
  const query = useQuery({
    queryKey,
    queryFn: () => listAll("furniture-product-links", { node_id: nodeId }),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["furniture-product-links"] });
  const add = useMutation({
    mutationFn: (productId: string) =>
      createResource("furniture-product-links", {
        node_id: nodeId,
        product_id: productId,
        position: (query.data?.length ?? 0) * 10,
      }),
    onSuccess: async () => {
      setPicked(null);
      await refresh();
      toast.success(t("common.saved"));
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteResource("furniture-product-links", id),
    onSuccess: refresh,
  });
  const reorder = useMutation({
    mutationFn: ({ id, position }: { id: string; position: number }) =>
      updateResource("furniture-product-links", id, { position }),
    onSuccess: refresh,
  });

  const rows: FurnitureProductLink[] = [...(query.data ?? [])].sort(
    (a, b) =>
      (a.position ?? 0) - (b.position ?? 0) ||
      (a.product_sku ?? "").localeCompare(b.product_sku ?? ""),
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("page.furnitureNode.products")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("page.furnitureNode.productsHint")}</p>
        {query.isPending ? (
          <Spinner />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("page.furnitureNode.noProducts")}</p>
        ) : (
          <Table>
            <THead>
              <TR>
                <TH />
                <TH>{t("field.product_id")}</TH>
                <TH>{t("field.sortOrder")}</TH>
                {canManage ? <TH /> : null}
              </TR>
            </THead>
            <TBody>
              {rows.map((row) => (
                <TR key={row.id}>
                  <TD className="w-14">
                    <KeyThumb fileKey={row.product_photo} className="size-10" />
                  </TD>
                  <TD>
                    <div className="font-medium">{localized(row.product_name, lang)}</div>
                    <div className="font-mono text-xs text-muted-foreground">{row.product_sku}</div>
                  </TD>
                  <TD className="w-28">
                    {canManage ? (
                      <Input
                        type="number"
                        min={0}
                        max={10000}
                        defaultValue={row.position ?? 0}
                        aria-label={t("field.sortOrder")}
                        onBlur={(e) => {
                          const position = Number(e.target.value);
                          if (Number.isInteger(position) && position !== (row.position ?? 0))
                            reorder.mutate({ id: row.id, position });
                        }}
                      />
                    ) : (
                      row.position
                    )}
                  </TD>
                  {canManage ? (
                    <TD className="w-12 text-right">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t("common.delete")}
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(row.id)}
                      >
                        <Trash2 />
                      </Button>
                    </TD>
                  ) : null}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
        <InlineError error={add.error ?? remove.error ?? reorder.error} />
        {canManage ? (
          <div className="flex flex-wrap items-end gap-2">
            <Field
              label={t("page.furnitureNode.addProduct")}
              htmlFor="node-add-product"
              className="min-w-64 flex-1"
            >
              <EntityPicker
                id="node-add-product"
                resource="products"
                value={picked}
                onChange={(value) => setPicked(value)}
              />
            </Field>
            <Button
              type="button"
              disabled={!picked}
              loading={add.isPending}
              onClick={() => picked && add.mutate(picked)}
            >
              <Plus />
              {t("common.add")}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// --- To'plam tarkibi ----------------------------------------------------------------------------

interface QtyDraft {
  default_qty: number;
  min_qty: number;
  max_qty: number;
  position: number;
}

function ItemRow({
  row,
  canManage,
  onSaved,
}: {
  row: FurnitureCollectionItem;
  canManage: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const { t, lang } = useI18n();
  const initial: QtyDraft = {
    default_qty: row.default_qty ?? 0,
    min_qty: row.min_qty ?? 0,
    max_qty: row.max_qty ?? 1,
    position: row.position ?? 0,
  };
  const [draft, setDraft] = React.useState<QtyDraft>(initial);
  const dirty = (Object.keys(initial) as (keyof QtyDraft)[]).some((k) => draft[k] !== initial[k]);
  const valid = qtyBoundsValid(draft.min_qty, draft.default_qty, draft.max_qty);
  const save = useMutation({
    mutationFn: () => updateResource("furniture-collection-items", row.id, draft),
    onSuccess: onSaved,
  });
  const remove = useMutation({
    mutationFn: () => deleteResource("furniture-collection-items", row.id),
    onSuccess: onSaved,
  });
  const numberInput = (key: keyof QtyDraft, label: string, max = 99) => (
    <Input
      type="number"
      min={0}
      max={max}
      className="w-20"
      aria-label={label}
      aria-invalid={!valid && key !== "position"}
      value={draft[key]}
      disabled={!canManage}
      onChange={(e) => setDraft((d) => ({ ...d, [key]: Number(e.target.value) }))}
    />
  );
  return (
    <TR>
      <TD className="w-14">
        <KeyThumb fileKey={row.product_photo} className="size-10" />
      </TD>
      <TD>
        <div className="font-medium">{localized(row.product_name, lang)}</div>
        <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
          {row.product_sku}
          {draft.min_qty === 0 ? <Badge>{t("page.furnitureCollection.optional")}</Badge> : null}
        </div>
        {!valid ? (
          <p className="mt-1 text-xs text-destructive" role="alert">
            {t("page.furnitureCollection.qtyInvalid")}
          </p>
        ) : null}
        <InlineError error={save.error ?? remove.error} />
      </TD>
      <TD>{numberInput("min_qty", t("field.min_qty"))}</TD>
      <TD>{numberInput("default_qty", t("field.default_qty"))}</TD>
      <TD>{numberInput("max_qty", t("field.max_qty"))}</TD>
      <TD>{numberInput("position", t("field.sortOrder"), 10000)}</TD>
      {canManage ? (
        <TD className="whitespace-nowrap text-right">
          <Button
            size="sm"
            disabled={!dirty || !valid}
            loading={save.isPending}
            onClick={() => save.mutate()}
          >
            {t("common.save")}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label={t("common.delete")}
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            <Trash2 />
          </Button>
        </TD>
      ) : null}
    </TR>
  );
}

export function CollectionItemsCard({
  collectionId,
  canManage,
}: {
  collectionId: string;
  canManage: boolean;
}) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const queryKey = ["furniture-collection-items", "collection", collectionId] as const;
  const query = useQuery({
    queryKey,
    queryFn: () => listAll("furniture-collection-items", { collection_id: collectionId }),
  });
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["furniture-collection-items"] }),
      qc.invalidateQueries({ queryKey: ["furniture-collections", "quote", collectionId] }),
    ]);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState({ min_qty: 0, default_qty: 1, max_qty: 1 });
  const valid = qtyBoundsValid(draft.min_qty, draft.default_qty, draft.max_qty);
  const rows = [...(query.data ?? [])].sort(
    (a, b) =>
      (a.position ?? 0) - (b.position ?? 0) ||
      (a.product_sku ?? "").localeCompare(b.product_sku ?? ""),
  );
  const add = useMutation({
    mutationFn: (productId: string) =>
      createResource("furniture-collection-items", {
        collection_id: collectionId,
        product_id: productId,
        ...draft,
        position: rows.length ? Math.max(...rows.map((r) => r.position ?? 0)) + 1 : 0,
      }),
    onSuccess: async () => {
      setPicked(null);
      await refresh();
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("page.furnitureCollection.items")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("page.furnitureCollection.itemsHint")}</p>
        {query.isPending ? (
          <Spinner />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <Alert variant="warning">{t("page.furnitureCollection.noItems")}</Alert>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <THead>
                <TR>
                  <TH />
                  <TH>{t("field.product_id")}</TH>
                  <TH>{t("field.min_qty")}</TH>
                  <TH>{t("field.default_qty")}</TH>
                  <TH>{t("field.max_qty")}</TH>
                  <TH>{t("field.sortOrder")}</TH>
                  {canManage ? <TH /> : null}
                </TR>
              </THead>
              <TBody>
                {rows.map((row) => (
                  <ItemRow
                    // Saqlangandan keyin qoralama serverdagi qiymatdan qayta boshlanadi
                    key={`${row.id}:${row.updated_at ?? ""}`}
                    row={row}
                    canManage={canManage}
                    onSaved={refresh}
                  />
                ))}
              </TBody>
            </Table>
          </div>
        )}
        {canManage ? (
          <div className="flex flex-col gap-2 rounded-xl border p-3">
            <div className="flex flex-wrap items-end gap-2">
              <Field
                label={t("page.furnitureCollection.addItem")}
                htmlFor="collection-add-product"
                className="min-w-64 flex-1"
              >
                <EntityPicker
                  id="collection-add-product"
                  resource="products"
                  value={picked}
                  onChange={(value) => setPicked(value)}
                />
              </Field>
              {(["min_qty", "default_qty", "max_qty"] as const).map((key) => (
                <Field key={key} label={t(`field.${key}`)} htmlFor={`new-${key}`}>
                  <Input
                    id={`new-${key}`}
                    type="number"
                    min={0}
                    max={99}
                    className="w-20"
                    aria-invalid={!valid}
                    value={draft[key]}
                    onChange={(e) => setDraft((d) => ({ ...d, [key]: Number(e.target.value) }))}
                  />
                </Field>
              ))}
              <Button
                type="button"
                disabled={!picked || !valid}
                loading={add.isPending}
                onClick={() => picked && add.mutate(picked)}
              >
                <Plus />
                {t("common.add")}
              </Button>
            </div>
            {!valid ? (
              <p className="text-xs text-destructive" role="alert">
                {t("page.furnitureCollection.qtyInvalid")}
              </p>
            ) : null}
            <InlineError error={add.error} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// --- Standart tarkib narxi ---------------------------------------------------------------------

export function CollectionQuoteCard({ collectionId }: { collectionId: string }) {
  const { t, lang } = useI18n();
  const query = useQuery({
    queryKey: ["furniture-collections", "quote", collectionId],
    queryFn: () =>
      request<SetQuote>("POST", `/furniture/collections/${collectionId}/quote`, {
        body: { items: [], lang },
      }),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("page.furnitureCollection.quote")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">{t("page.furnitureCollection.quoteHint")}</p>
        {query.isPending ? (
          <Spinner />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <>
            <p className="text-sm">
              {t("page.furnitureCollection.itemsCount", { n: query.data.items_count })}
            </p>
            {query.data.total ? (
              <Money
                value={query.data.total}
                currency={query.data.currency}
                className="text-2xl font-semibold tabular-nums"
              />
            ) : query.data.items_count > 0 ? (
              <Alert variant="warning">{t("page.furnitureCollection.priceMissing")}</Alert>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("page.furnitureCollection.noItems")}
              </p>
            )}
            {query.data.installment ? (
              <p className="text-sm text-muted-foreground">
                {t("page.furnitureCollection.installment", {
                  monthly: formatMoney(
                    query.data.installment.monthly_payment,
                    query.data.currency,
                    lang,
                  ),
                  months: query.data.installment.months,
                  total: formatMoney(query.data.installment.total, query.data.currency, lang),
                })}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
