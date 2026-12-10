"use client";

import { Braces, ListPlus, Plus, Trash2 } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Textarea } from "@/components/ui/input";
import { useI18n } from "@/i18n/I18nProvider";
import {
  isJsonObject,
  isLocalizedText,
  newItemFor,
  parseJson,
  removeAt,
  setAt,
  type Json,
  type JsonPath,
} from "@/lib/jsonShape";
import { cn } from "@/lib/utils";

/**
 * JSON qiymatni oddiy forma sifatida tahrirlash: obyekt — "maydon: qiymat" qatorlari, ro'yxat —
 * qo'shish/o'chirish mumkin bo'lgan elementlar, tarjimali matn — tillar bo'yicha ixcham maydonlar.
 * Qiymat tashqarida matn (JSON) ko'rinishida saqlanadi — mavjud forma mantig'i o'zgarmaydi.
 * "JSON" tugmasi xom ko'rinishga o'tkazadi (murakkab holatlar va nusxa ko'chirish uchun).
 */
export function JsonEditor({
  id,
  value,
  onChange,
  emptyKind = "object",
  invalid,
  disabled,
  itemTemplate,
  lockKeys,
  hideRawToggle,
  keyLabel,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  emptyKind?: "array" | "object";
  invalid?: boolean;
  disabled?: boolean;
  /** Ro'yxat bo'sh bo'lganda yangi element shakli (bo'lmasa — birinchi element shakli). */
  itemTemplate?: Json;
  /** Maydonlar to'plami o'zgarmaydi: "Maydon qo'shish"/o'chirish tugmalari ko'rinmaydi. */
  lockKeys?: boolean;
  /** "JSON" (xom ko'rinish) tugmasi yashiriladi — oddiy foydalanuvchi uchun. */
  hideRawToggle?: boolean;
  /** Yuqori darajadagi maydon nomi (masalan, toifa kodi o'rniga uning nomi); yo'q — `field.*`. */
  keyLabel?: (key: string, value: Json) => string | undefined;
}) {
  const { t } = useI18n();
  const fallback: Json = React.useMemo(() => (emptyKind === "array" ? [] : {}), [emptyKind]);
  const parsed = parseJson(value, fallback);
  const [raw, setRaw] = React.useState(false);
  const showRaw = raw || parsed === undefined;

  const commit = (next: Json) => onChange(JSON.stringify(next, null, 2));

  return (
    <div className={cn("rounded-md border", invalid && "border-destructive")}>
      <div
        className={cn(
          "flex items-center justify-between gap-2 border-b bg-muted/40 px-2 py-1",
          hideRawToggle && !showRaw && "hidden",
        )}
      >
        <span className="text-xs text-muted-foreground">
          {parsed === undefined ? t("json.invalid") : showRaw ? t("json.rawMode") : null}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs"
          disabled={parsed === undefined}
          aria-pressed={showRaw}
          onClick={() => setRaw((v) => !v)}
        >
          <Braces />
          {showRaw ? t("json.formMode") : t("json.rawToggle")}
        </Button>
      </div>
      {showRaw ? (
        <Textarea
          id={id}
          className="min-h-32 rounded-none border-0 font-mono text-xs shadow-none"
          spellCheck={false}
          value={value}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <div className="p-2">
          <Node
            id={id}
            value={parsed}
            path={[]}
            root={parsed}
            commit={commit}
            disabled={disabled}
            itemTemplate={itemTemplate}
            lockKeys={lockKeys}
            keyLabel={keyLabel}
          />
        </div>
      )}
    </div>
  );
}

interface NodeProps {
  id?: string;
  value: Json;
  path: JsonPath;
  root: Json;
  commit: (next: Json) => void;
  disabled?: boolean;
  itemTemplate?: Json;
  /** Ko'rinadigan yorlig'i yo'q maydon uchun (ro'yxat elementi) — ekran o'quvchiga nom */
  ariaLabel?: string;
  lockKeys?: boolean;
  keyLabel?: (key: string, value: Json) => string | undefined;
}

function Node({
  id,
  value,
  path,
  root,
  commit,
  disabled,
  itemTemplate,
  ariaLabel,
  lockKeys,
  keyLabel,
}: NodeProps) {
  const { t, tf } = useI18n();
  const set = (next: Json) => commit(setAt(root, path, next));

  if (typeof value === "boolean") {
    return (
      <Checkbox
        id={id}
        checked={value}
        disabled={disabled}
        onChange={(e) => set(e.target.checked)}
        label={t("common.yes")}
      />
    );
  }
  if (typeof value === "number") {
    return (
      <NumberField id={id} value={value} disabled={disabled} ariaLabel={ariaLabel} onCommit={set} />
    );
  }
  if (typeof value === "string" || value === null) {
    const text = value ?? "";
    return text.length > 70 || text.includes("\n") ? (
      <Textarea
        id={id}
        className="min-h-16"
        value={text}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => set(e.target.value)}
      />
    ) : (
      <Input
        id={id}
        value={text}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => set(e.target.value)}
      />
    );
  }
  if (isLocalizedText(value)) {
    return (
      // Har til alohida qatorda — matn to'liq ko'rinadi
      <div className="grid gap-1.5">
        {Object.entries(value).map(([code, text]) => (
          <label key={code} className="flex items-center gap-1.5">
            <span className="w-6 shrink-0 text-[11px] font-medium uppercase text-muted-foreground">
              {code}
            </span>
            <Input
              value={text ?? ""}
              disabled={disabled}
              onChange={(e) => commit(setAt(root, [...path, code], e.target.value))}
            />
          </label>
        ))}
      </div>
    );
  }
  if (Array.isArray(value)) {
    const simple = value.every((v) => typeof v !== "object" || v === null);
    return (
      <div className="flex flex-col gap-2">
        {value.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("json.emptyList")}</p>
        ) : null}
        {value.map((item, index) => (
          <div
            key={index}
            className={cn("flex items-start gap-2", !simple && "rounded-md border bg-muted/20 p-2")}
          >
            {!simple ? (
              <span className="mt-1.5 w-5 shrink-0 text-xs tabular-nums text-muted-foreground">
                {index + 1}.
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              <Node
                value={item}
                path={[...path, index]}
                root={root}
                commit={commit}
                ariaLabel={simple ? t("json.itemLabel", { n: index + 1 }) : undefined}
                disabled={disabled}
                lockKeys={lockKeys}
              />
            </div>
            {!disabled ? (
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0"
                aria-label={t("json.removeItem", { n: index + 1 })}
                onClick={() => commit(removeAt(root, [...path, index]))}
              >
                <Trash2 className="text-destructive" />
              </Button>
            ) : null}
          </div>
        ))}
        {!disabled ? (
          <div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => set([...value, newItemFor(value, itemTemplate)])}
            >
              <Plus />
              {t("common.add")}
            </Button>
          </div>
        ) : null}
      </div>
    );
  }
  if (isJsonObject(value)) {
    const entries = Object.entries(value);
    // Ro'yxat elementi ichida maydonlar to'plami andazaga bo'ysunadi: maydon qo'shish/o'chirish
    // tugmalari chalkashtirmasin (kerak bo'lsa — JSON ko'rinishi). Yuqori darajada ular bor.
    const fixedShape = lockKeys || path.some((segment) => typeof segment === "number");
    return (
      <div className="flex flex-col gap-2">
        {entries.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("json.emptyObject")}</p>
        ) : null}
        {entries.map(([key, item]) => {
          const nested = typeof item === "object" && item !== null && !isLocalizedText(item);
          const fieldId = `${id ?? "json"}-${[...path, key].join("-")}`;
          const name = (path.length === 0 ? keyLabel?.(key, item) : undefined) ?? tf(key);
          return (
            <div
              key={key}
              className={cn(
                "grid gap-1.5",
                nested
                  ? "rounded-md border p-2"
                  : fixedShape
                    ? "sm:grid-cols-[minmax(6rem,25%)_1fr]"
                    : "sm:grid-cols-[minmax(7rem,30%)_1fr_auto]",
              )}
            >
              <label
                htmlFor={nested ? undefined : fieldId}
                className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground"
                title={key}
              >
                <span className="truncate">{name}</span>
                {nested && !disabled && !fixedShape ? (
                  <RemoveKey name={name} onClick={() => commit(removeAt(root, [...path, key]))} />
                ) : null}
              </label>
              <div className="min-w-0">
                <Node
                  id={fieldId}
                  value={item}
                  path={[...path, key]}
                  root={root}
                  commit={commit}
                  disabled={disabled}
                  lockKeys={lockKeys}
                />
              </div>
              {!nested && !disabled && !fixedShape ? (
                <RemoveKey name={name} onClick={() => commit(removeAt(root, [...path, key]))} />
              ) : null}
            </div>
          );
        })}
        {!disabled && !fixedShape ? (
          <AddKey
            existing={entries.map(([k]) => k)}
            onAdd={(key) => commit(setAt(root, [...path, key], ""))}
          />
        ) : null}
      </div>
    );
  }
  return null;
}

function RemoveKey({ name, onClick }: { name: string; onClick: () => void }) {
  const { t } = useI18n();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-7 shrink-0"
      aria-label={t("json.removeField", { name })}
      onClick={onClick}
    >
      <Trash2 className="text-muted-foreground" />
    </Button>
  );
}

function AddKey({ existing, onAdd }: { existing: string[]; onAdd: (key: string) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const key = name.trim();
  const valid = key !== "" && !existing.includes(key);
  if (!open) {
    return (
      <div>
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setOpen(true)}>
          <ListPlus />
          {t("json.addField")}
        </Button>
      </div>
    );
  }
  const add = () => {
    if (!valid) return;
    onAdd(key);
    setName("");
    setOpen(false);
  };
  return (
    <div className="flex items-center gap-2">
      <Input
        autoFocus
        className="h-8 max-w-56"
        aria-label={t("json.fieldName")}
        placeholder={t("json.fieldName")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
          if (e.key === "Escape") {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      <Button variant="outline" size="sm" disabled={!valid} onClick={add}>
        {t("common.add")}
      </Button>
    </div>
  );
}

/** Son maydoni: yozish paytida matn saqlanadi, to'g'ri son bo'lgandagina qiymat yangilanadi. */
function NumberField({
  id,
  value,
  disabled,
  ariaLabel,
  onCommit,
}: {
  id?: string;
  value: number;
  disabled?: boolean;
  ariaLabel?: string;
  onCommit: (value: number) => void;
}) {
  const [text, setText] = React.useState(String(value));
  // Maydon bo'shatilgan bo'lsa bo'sh ko'rinadi (yangi son yozish uchun); aks holda joriy qiymat
  const shown =
    text.trim() === "" || Number(text.replace(",", ".")) === value ? text : String(value);
  return (
    <Input
      id={id}
      inputMode="decimal"
      className="max-w-40"
      aria-label={ariaLabel}
      value={shown}
      disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value.replace(",", "."));
        if (e.target.value.trim() !== "" && Number.isFinite(n)) onCommit(n);
      }}
    />
  );
}
