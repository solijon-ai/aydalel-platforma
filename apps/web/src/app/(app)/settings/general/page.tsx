"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { request } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { JsonEditor } from "@/components/data/JsonEditor";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/input";
import { Card, CardContent, Field, PageHeader } from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { humanize } from "@/i18n/messages";
import { normalizeDecimalInput } from "@/lib/decimal";
import { getUiLang } from "@/lib/uiContext";

type Settings = Record<string, unknown>;

/** Qiymat turi bo'yicha tahrirlash: son, mantiqiy, matn yoki JSON. */
type Draft = Record<string, string | boolean>;

function toDraft(settings: Settings): Draft {
  const out: Draft = {};
  for (const [k, v] of Object.entries(settings)) {
    if (k.startsWith("_")) continue;
    if (typeof v === "boolean") out[k] = v;
    else if (typeof v === "number" || typeof v === "string") out[k] = String(v);
    else out[k] = JSON.stringify(v, null, 2);
  }
  return out;
}

function fromDraft(original: unknown, value: string | boolean): { ok: boolean; value?: unknown } {
  if (typeof original === "boolean") return { ok: true, value: Boolean(value) };
  const text = String(value);
  if (typeof original === "number") {
    const normalized = normalizeDecimalInput(text, getUiLang());
    const n = Number(normalized);
    return normalized !== null && Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
  }
  if (typeof original === "string") return { ok: true, value: text };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

function SettingsForm({ settings }: { settings: Settings }) {
  const { t, tx } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [draft, setDraft] = React.useState<Draft>(() => toDraft(settings));
  const initial = React.useMemo(() => toDraft(settings), [settings]);
  const [invalid, setInvalid] = React.useState<string[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const readOnly = !can("tenant.manage");
  const keys = Object.keys(draft);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const patch: Settings = {};
    const bad: string[] = [];
    for (const k of keys) {
      if (draft[k] === initial[k]) continue;
      const parsed = fromDraft(settings[k], draft[k] as string | boolean);
      if (!parsed.ok) bad.push(k);
      else patch[k] = parsed.value;
    }
    setInvalid(bad);
    if (bad.length || Object.keys(patch).length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await request("PATCH", "/tenant/settings", { body: patch });
      await qc.invalidateQueries({ queryKey: ["tenant", "settings"] });
      toast.success(t("common.saved"));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
      {keys.map((k) => {
        const original = settings[k];
        const id = `s-${k}`;
        const label = tx(`settings.key.${k}`, undefined, humanize(k));
        const hint = tx(`settings.hint.${k}`, undefined, "") || undefined;
        const err = invalid.includes(k) ? t("form.invalidValue") : null;
        if (typeof original === "boolean") {
          return (
            <Field key={k} label={label} htmlFor={id} hint={hint}>
              <Checkbox
                id={id}
                checked={Boolean(draft[k])}
                disabled={readOnly}
                onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.checked }))}
                label={t("common.yes")}
              />
            </Field>
          );
        }
        if (typeof original === "number" || typeof original === "string") {
          return (
            <Field key={k} label={label} htmlFor={id} hint={hint} error={err}>
              <Input
                id={id}
                inputMode={typeof original === "number" ? "decimal" : undefined}
                value={String(draft[k])}
                disabled={readOnly}
                aria-invalid={Boolean(err) || undefined}
                onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
              />
            </Field>
          );
        }
        return (
          <Field
            key={k}
            label={label}
            htmlFor={id}
            hint={hint}
            error={err}
            className="md:col-span-2"
          >
            <JsonEditor
              id={id}
              value={String(draft[k])}
              emptyKind={Array.isArray(original) ? "array" : "object"}
              disabled={readOnly}
              invalid={Boolean(err)}
              onChange={(value) => setDraft((d) => ({ ...d, [k]: value }))}
            />
          </Field>
        );
      })}
      <div className="md:col-span-2">
        <InlineError error={error} />
      </div>
      {!readOnly ? (
        <div className="md:col-span-2">
          <Button type="submit" loading={busy}>
            {t("common.save")}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

export default function TenantSettingsPage() {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ["tenant", "settings"],
    queryFn: () => request<Settings>("GET", "/tenant/settings"),
  });
  return (
    <div>
      <PageHeader title={t("nav.tenantSettings")} description={t("settings.generalDescription")} />
      <Card>
        <CardContent>
          {query.isPending ? (
            <Spinner />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : (
            <SettingsForm key={JSON.stringify(query.data)} settings={query.data} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
