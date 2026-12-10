"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/input";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Field,
  PageHeader,
} from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { CompanyLogoCard } from "@/features/companyLogo";
import { currencyChoices, useCurrencyLabel } from "@/features/currencyName";
import { SiteContactsCard } from "@/features/siteContacts";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";

function TenantForm({ tenant }: { tenant: S["TenantOut"] }) {
  const { t, te } = useI18n();
  const { can, reloadMe } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [name, setName] = React.useState(tenant.name);
  const [languages, setLanguages] = React.useState<string[]>(tenant.languages);
  const [defaultLanguage, setDefaultLanguage] = React.useState(tenant.default_language);
  const [timezone, setTimezone] = React.useState(tenant.timezone);
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const readOnly = !can("tenant.manage");
  const currencyLabel = useCurrencyLabel();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unwrap(
        api.PATCH("/api/v1/tenant", {
          body: { name, languages, default_language: defaultLanguage, timezone },
        }),
      );
      await qc.invalidateQueries({ queryKey: ["tenant"] });
      await reloadMe();
      toast.success(t("common.saved"));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("field.name")} htmlFor="t-name" required>
        <Input
          id="t-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={readOnly}
          required
        />
      </Field>
      <Field label={t("settings.slug")} htmlFor="t-slug">
        <Input id="t-slug" value={tenant.slug} disabled />
      </Field>
      <fieldset className="flex flex-col gap-2 sm:col-span-2">
        <legend className="mb-1 text-sm font-medium">{t("settings.languages")}</legend>
        <div className="flex flex-wrap gap-4">
          {ENUMS.contentLang.map((l) => (
            <Checkbox
              key={l}
              label={te("lang", l)}
              checked={languages.includes(l)}
              disabled={readOnly}
              onChange={(e) =>
                setLanguages((prev) =>
                  e.target.checked ? [...prev, l] : prev.filter((x) => x !== l),
                )
              }
            />
          ))}
        </div>
      </fieldset>
      <Field label={t("settings.defaultLanguage")} htmlFor="t-lang">
        <Select
          id="t-lang"
          value={defaultLanguage}
          onChange={(e) => setDefaultLanguage(e.target.value)}
          disabled={readOnly}
        >
          {languages.map((l) => (
            <option key={l} value={l}>
              {te("lang", l)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("settings.timezone")} htmlFor="t-tz" hint="Asia/Tashkent">
        <Input
          id="t-tz"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          disabled={readOnly}
        />
      </Field>
      <Field
        label={t("settings.baseCurrency")}
        htmlFor="t-cur"
        hint={t("settings.baseCurrencyHint")}
      >
        {/* Asosiy valyuta kompaniya ochilganda belgilanadi: to'lovlar shu valyutada qotirilgan
            summalar bilan saqlanadi, shuning uchun bu yerda faqat ko'rsatiladi (nomi bilan). */}
        <Select id="t-cur" value={tenant.base_currency} disabled>
          {currencyChoices(tenant.base_currency).map((code) => (
            <option key={code} value={code}>
              {currencyLabel(code)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("settings.template")} htmlFor="t-tpl">
        <Input id="t-tpl" value={te("template", tenant.template_key)} disabled />
      </Field>
      <div className="sm:col-span-2">
        <InlineError error={error} />
      </div>
      {!readOnly ? (
        <div className="sm:col-span-2">
          <Button type="submit" loading={busy}>
            {t("common.save")}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

function ModulesCard() {
  const { t, te } = useI18n();
  const { can, reloadMe } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const modules = useQuery({
    queryKey: ["tenant", "modules"],
    queryFn: () => unwrap(api.GET("/api/v1/tenant/modules")),
  });
  const [edited, setDraft] = React.useState<Set<string> | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const readOnly = !can("tenant.manage");

  if (modules.isPending) return <Spinner />;
  if (modules.isError) return <ErrorState error={modules.error} />;
  const draft = edited ?? new Set(modules.data.filter((m) => m.enabled).map((m) => m.key));

  const optional = modules.data.filter((m) => !m.core);
  const missing = (key: string) =>
    modules.data
      .find((m) => m.key === key)
      ?.depends_on.filter((dep) => {
        const depModule = modules.data.find((m) => m.key === dep);
        return depModule && !depModule.core && !draft.has(dep);
      }) ?? [];

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await unwrap(api.PATCH("/api/v1/tenant", { body: { enabled_modules: [...draft] } }));
      await qc.invalidateQueries({ queryKey: ["tenant"] });
      await reloadMe();
      setDraft(null);
      toast.success(t("common.saved"));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="grid gap-2 sm:grid-cols-2">
        {optional.map((m) => {
          const deps = missing(m.key);
          return (
            <li key={m.key} className="flex flex-col gap-1 rounded-md border p-3">
              <Checkbox
                label={<span className="font-medium">{te("module", m.key)}</span>}
                checked={draft.has(m.key)}
                disabled={readOnly}
                onChange={(e) => {
                  const next = new Set(draft);
                  if (e.target.checked) next.add(m.key);
                  else next.delete(m.key);
                  setDraft(next);
                }}
              />
              {m.depends_on.length ? (
                <p className="text-xs text-muted-foreground">
                  {t("settings.dependsOn")}: {m.depends_on.map((d) => te("module", d)).join(", ")}
                </p>
              ) : null}
              {draft.has(m.key) && deps.length ? (
                <p className="text-xs text-destructive">
                  {t("settings.missingDeps")}: {deps.map((d) => te("module", d)).join(", ")}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        {t("settings.coreModules")}:{" "}
        {modules.data
          .filter((m) => m.core)
          .map((m) => (
            <Badge key={m.key} className="mr-1">
              {te("module", m.key)}
            </Badge>
          ))}
      </p>
      <InlineError error={error} />
      {!readOnly ? (
        <Button className="self-start" loading={busy} onClick={() => void save()}>
          {t("common.save")}
        </Button>
      ) : null}
    </div>
  );
}

export default function CompanySettingsPage() {
  const { t } = useI18n();
  const tenant = useQuery({
    queryKey: ["tenant"],
    queryFn: () => unwrap(api.GET("/api/v1/tenant")),
  });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.company")} />
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.company")}</CardTitle>
        </CardHeader>
        <CardContent>
          {tenant.isPending ? (
            <Spinner />
          ) : tenant.isError ? (
            <ErrorState error={tenant.error} onRetry={() => void tenant.refetch()} />
          ) : (
            <TenantForm tenant={tenant.data} />
          )}
        </CardContent>
      </Card>
      <Card id="company-logo">
        <CardHeader>
          <CardTitle>{t("companyLogo.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <CompanyLogoCard />
        </CardContent>
      </Card>
      <Card id="site-contacts">
        <CardHeader>
          <div>
            <CardTitle>{t("siteContacts.title")}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">{t("siteContacts.description")}</p>
          </div>
        </CardHeader>
        <CardContent>
          <SiteContactsCard lang={tenant.data?.default_language ?? "uz"} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.modules")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ModulesCard />
        </CardContent>
      </Card>
    </div>
  );
}
