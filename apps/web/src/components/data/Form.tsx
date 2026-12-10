"use client";

import { MonthInput } from "@/components/ui/calendar";
import { DateInput, DateTimeInput } from "@/components/ui/date-input";
import { JsonEditor } from "./JsonEditor";
import { MultiChoice } from "./MultiChoice";
import { PhotosInput } from "./Photos";
import * as React from "react";
import { isApiError } from "@/api/http";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/misc";
import { InlineError } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import type { MessageKey } from "@/i18n/messages";
import { cn } from "@/lib/utils";
import {
  initialValues,
  LOCALIZED_LANGS,
  toBody,
  type ConvertResult,
  type FormField,
  type FormValues,
} from "./fields";
import { EntityPicker, MemberPicker } from "./refs";

export function FieldInput({
  field,
  value,
  onChange,
  id,
  invalid,
  values,
}: {
  field: FormField;
  values?: FormValues;
  value: unknown;
  onChange: (value: unknown) => void;
  id: string;
  invalid?: boolean;
}) {
  const { t, te } = useI18n();
  const text = typeof value === "string" ? value : "";
  const common = {
    id,
    "aria-invalid": invalid || undefined,
    "aria-required": field.required || undefined,
    // Xato matni maydonga bog'lanadi (ekran o'quvchi o'qiydi)
    "aria-describedby": invalid ? `${id}-error` : undefined,
  };
  switch (field.kind) {
    case "textarea":
      return <Textarea {...common} value={text} onChange={(e) => onChange(e.target.value)} />;
    case "json":
      return (
        <JsonEditor
          id={id}
          value={text}
          onChange={onChange}
          emptyKind={field.jsonEmpty}
          itemTemplate={field.jsonTemplate}
          invalid={invalid}
        />
      );
    case "bool":
      return (
        <Checkbox
          id={id}
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
          label={t("common.yes")}
        />
      );
    case "select":
      return (
        <Select {...common} value={text} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t("common.choose")}</option>
          {(field.options ?? []).map((o) => (
            <option key={o} value={o}>
              {field.optionLabels?.[o] || (field.enumGroup ? te(field.enumGroup, o) : o)}
            </option>
          ))}
        </Select>
      );
    case "ref":
      if (!field.ref) return null;
      return (
        <EntityPicker
          id={id}
          resource={field.ref.resource}
          valueKey={field.ref.valueKey}
          params={
            field.ref.paramsFrom && values
              ? { ...field.ref.params, ...field.ref.paramsFrom(values) }
              : field.ref.params
          }
          value={text || null}
          required={field.required}
          onChange={(v) => onChange(v ?? "")}
        />
      );
    case "member":
      return <MemberPicker id={id} value={text || null} onChange={(v) => onChange(v ?? "")} />;
    case "localized": {
      const obj = (value ?? {}) as Record<string, string>;
      return (
        <div className="grid gap-2 sm:grid-cols-3">
          {LOCALIZED_LANGS.map((l) => (
            <Input
              key={l}
              id={l === "uz" ? id : `${id}-${l}`}
              aria-label={`${l.toUpperCase()}`}
              placeholder={l.toUpperCase()}
              value={obj[l] ?? ""}
              onChange={(e) => onChange({ ...obj, [l]: e.target.value })}
            />
          ))}
        </div>
      );
    }
    case "password":
      return (
        <Input
          {...common}
          type="password"
          autoComplete="new-password"
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "int":
    case "decimal":
      return (
        <Input
          {...common}
          inputMode="decimal"
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    case "currency":
      return (
        <Input
          {...common}
          maxLength={3}
          className="uppercase"
          value={text}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
        />
      );
    case "date":
      return (
        <DateInput
          id={id}
          value={text}
          onChange={onChange}
          invalid={invalid}
          describedBy={common["aria-describedby"]}
        />
      );
    case "month":
      return (
        <MonthInput
          id={id}
          value={text.slice(0, 7)}
          onChange={(month) => onChange(`${month}-01`)}
        />
      );
    case "datetime":
      return (
        <DateTimeInput
          id={id}
          value={text}
          onChange={onChange}
          invalid={invalid}
          describedBy={common["aria-describedby"]}
        />
      );
    case "photos":
      return (
        <PhotosInput
          id={id}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange}
        />
      );
    case "tags":
      // Variantlar berilgan bo'lsa — ro'yxatdan tanlanadi (kod/ID qo'lda yozilmaydi)
      if (field.options || field.ref) {
        return (
          <MultiChoice
            id={id}
            value={text}
            onChange={onChange}
            options={field.options}
            enumGroup={field.enumGroup}
            resource={field.ref?.resource}
            valueKey={field.ref?.valueKey}
            params={field.ref?.params}
          />
        );
      }
      return <Input {...common} value={text} onChange={(e) => onChange(e.target.value)} />;
    case "text":
      if (field.suggestions?.length) {
        return (
          <>
            <Input
              {...common}
              list={`${id}-suggestions`}
              autoComplete="off"
              value={text}
              onChange={(e) => onChange(e.target.value)}
            />
            <datalist id={`${id}-suggestions`}>
              {field.suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </>
        );
      }
      return <Input {...common} value={text} onChange={(e) => onChange(e.target.value)} />;
    default:
      return (
        <Input
          {...common}
          type={
            field.kind === "email"
              ? "email"
              : field.kind === "tel"
                ? "tel"
                : field.kind === "url"
                  ? "url"
                  : "text"
          }
          {...(field.kind === "tel"
            ? { inputMode: "tel" as const, placeholder: "+998 90 123 45 67", autoComplete: "tel" }
            : {})}
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

const ERROR_KEYS: Record<ConvertResult["errors"][string], MessageKey> = {
  required: "form.required",
  invalid_number: "form.invalidNumber",
  invalid_phone: "form.invalidPhone",
  invalid_int: "form.invalidInt",
  invalid_json: "form.invalidJson",
};

export interface ResourceFormProps {
  fields: readonly FormField[];
  source?: FormValues | null;
  mode: "create" | "patch";
  submitLabel?: string;
  onSubmit: (body: FormValues) => Promise<unknown>;
  onCancel?: () => void;
  extraFooter?: React.ReactNode;
  /** Server xatosiga qo'shimcha (masalan, dublikatga havola) */
  renderErrorExtra?: (error: unknown) => React.ReactNode;
  /** Foydalanuvchi biror maydonni o'zgartirdimi (dialog yopilishini qo'riqlash uchun). */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Maydonlar ro'yxatidan forma (validatsiya + server xatolari). */
export function ResourceForm({
  fields,
  source,
  mode,
  submitLabel,
  onSubmit,
  onCancel,
  extraFooter,
  renderErrorExtra,
  onDirtyChange,
}: ResourceFormProps) {
  const { t, tf } = useI18n();
  const formId = React.useId();
  const initial = React.useMemo(() => initialValues(fields, source), [fields, source]);
  const [values, setValues] = React.useState<FormValues>(initial);
  const [errors, setErrors] = React.useState<ConvertResult["errors"]>({});
  const [serverError, setServerError] = React.useState<unknown>(null);
  const [fieldServerErrors, setFieldServerErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const dirty = React.useMemo(
    () => JSON.stringify(values) !== JSON.stringify(initial),
    [values, initial],
  );
  React.useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const result = toBody(fields, values, mode, mode === "patch" ? initial : undefined);
    setErrors(result.errors);
    setServerError(null);
    setFieldServerErrors({});
    if (Object.keys(result.errors).length > 0) return;
    setBusy(true);
    try {
      await onSubmit(result.body);
    } catch (err) {
      setServerError(err);
      if (
        isApiError(err) &&
        err.code === "validation.invalid" &&
        Array.isArray(err.details.fields)
      ) {
        const map: Record<string, string> = {};
        for (const item of err.details.fields as { field?: string; type?: string }[]) {
          const name = (item.field ?? "").split(".")[0] ?? "";
          if (name) map[name] = item.type ?? "invalid";
        }
        setFieldServerErrors(map);
      }
    } finally {
      setBusy(false);
    }
  }

  const visible = fields.filter(
    (f) => (!f.visible || f.visible(values)) && !(mode === "patch" && f.createOnly),
  );
  const main = visible.filter((f) => !f.advanced);
  const advanced = visible.filter((f) => f.advanced);
  // Qo'shimcha bo'lim: unda xato yoki to'ldirilgan qiymat bo'lsa ochiq turadi
  const advancedHasData = advanced.some((f) => {
    const v = initial[f.name];
    return (
      errors[f.name] || fieldServerErrors[f.name] || (typeof v === "string" ? v !== "" : Boolean(v))
    );
  });
  const [advancedToggled, setAdvancedOpen] = React.useState<boolean | null>(null);
  const advancedOpen = advancedToggled ?? advancedHasData;

  const renderField = (f: FormField) => {
    const id = `${formId}-${f.name}`;
    const err = errors[f.name];
    const serverErr = fieldServerErrors[f.name];
    return (
      <Field
        key={f.name}
        htmlFor={id}
        label={f.labelText ?? (f.label ? t(f.label) : tf(f.name))}
        required={f.required}
        hint={
          f.hint
            ? t(f.hint)
            : // Ro'yxatdan tanlanadigan teglarda "vergul bilan" eslatmasi kerak emas
              f.kind === "tags" && !f.options && !f.ref
              ? t("form.tagsHint")
              : undefined
        }
        error={err ? t(ERROR_KEYS[err]) : serverErr ? t("form.invalidValue") : null}
        className={cn(
          (f.wide ||
            f.kind === "localized" ||
            f.kind === "json" ||
            f.kind === "textarea" ||
            f.kind === "photos") &&
            "sm:col-span-2",
        )}
      >
        <FieldInput
          field={f}
          id={id}
          value={values[f.name]}
          values={values}
          invalid={Boolean(err || serverErr)}
          onChange={(v) => setValues((prev) => ({ ...prev, [f.name]: v }))}
        />
      </Field>
    );
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">{main.map(renderField)}</div>
      {advanced.length > 0 ? (
        <details
          open={advancedOpen}
          onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
          className="rounded-md border"
        >
          <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground">
            {t("form.advanced", { count: advanced.length })}
          </summary>
          <div className="grid gap-4 border-t p-3 sm:grid-cols-2">{advanced.map(renderField)}</div>
        </details>
      ) : null}
      <InlineError error={serverError} />
      {serverError && renderErrorExtra ? renderErrorExtra(serverError) : null}
      <div className="flex flex-wrap justify-end gap-2">
        {extraFooter}
        {onCancel ? (
          <Button variant="outline" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        ) : null}
        <Button type="submit" loading={busy}>
          {submitLabel ?? (mode === "create" ? t("common.create") : t("common.save"))}
        </Button>
      </div>
    </form>
  );
}

/**
 * Saqlanmagan o'zgarish bilan yopishni qo'riqlash (qo'lda yozilgan dialoglar uchun):
 * `requestClose` — Esc/×/"Bekor qilish" uchun; `bar` — "saqlanmagan" so'rovi (dialog tepasida).
 */
export function useUnsavedGuard(dirty: boolean, close: () => void) {
  const { t } = useI18n();
  const [asking, setAsking] = React.useState(false);
  const requestClose = () => {
    if (dirty) setAsking(true);
    else close();
  };
  const bar = asking ? (
    <div
      role="alertdialog"
      aria-label={t("form.unsavedTitle")}
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm"
    >
      <span>{t("form.unsavedTitle")}</span>
      <span className="flex gap-2">
        <Button size="sm" variant="outline" autoFocus onClick={() => setAsking(false)}>
          {t("form.keepEditing")}
        </Button>
        <Button size="sm" variant="destructive" onClick={close}>
          {t("form.discard")}
        </Button>
      </span>
    </div>
  ) : null;
  return { requestClose, bar };
}

function FormDialogInner({
  open,
  onOpenChange,
  title,
  wide,
  ...form
}: ResourceFormProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  wide?: boolean;
}) {
  const { t } = useI18n();
  const [dirty, setDirty] = React.useState(false);
  const [confirmClose, setConfirmClose] = React.useState(false);
  // Esc, tashqariga bosish, "×" yoki "Bekor qilish": o'zgarish bo'lsa avval so'raladi.
  // Muvaffaqiyatli saqlangach chaqiruvchi `onOpenChange(false)` ni o'zi chaqiradi — so'ralmaydi.
  const requestClose = (next: boolean) => {
    if (!next && dirty) setConfirmClose(true);
    else onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={requestClose}>
      {open ? (
        <DialogContent title={title} closeLabel={t("common.close")} wide={wide}>
          {confirmClose ? (
            <div
              role="alertdialog"
              aria-label={t("form.unsavedTitle")}
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm"
            >
              <span>{t("form.unsavedTitle")}</span>
              <span className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  autoFocus
                  onClick={() => setConfirmClose(false)}
                >
                  {t("form.keepEditing")}
                </Button>
                <Button size="sm" variant="destructive" onClick={() => onOpenChange(false)}>
                  {t("form.discard")}
                </Button>
              </span>
            </div>
          ) : null}
          <ResourceForm {...form} onDirtyChange={setDirty} onCancel={() => requestClose(false)} />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/**
 * Forma dialogi. Har ochilganda yangidan yaratiladi (`key`) — "o'zgartirilgan" belgisi va
 * yopish so'rovi oldingi ochilishdan qolib ketmaydi.
 */
export function FormDialog(props: React.ComponentProps<typeof FormDialogInner>) {
  return <FormDialogInner key={props.open ? "open" : "closed"} {...props} />;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<unknown>;
  /** Tasdiq matni ostida qo'shimcha maydon (masalan, kimga o'tkazish). */
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setError(null);
        onOpenChange(v);
      }}
    >
      {open ? (
        <DialogContent title={title} description={description} closeLabel={t("common.close")}>
          {children}
          <InlineError error={error} />
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={destructive ? "destructive" : "default"}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await onConfirm();
                  onOpenChange(false);
                } catch (err) {
                  setError(err);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {confirmLabel ?? t("common.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
