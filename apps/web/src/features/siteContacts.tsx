"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import * as React from "react";
import { request } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import {
  applyDraft,
  hasDirectChannel,
  toDraft,
  type Site,
  type SiteContactsDraft,
} from "@/lib/siteContacts";

function ContactsForm({ site, lang }: { site: Site; lang: string }) {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [draft, setDraft] = React.useState(() => toDraft(site, lang));
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const readOnly = !can("tenant.manage");
  const set = (key: keyof SiteContactsDraft) => (value: string) =>
    setDraft((d) => ({ ...d, [key]: value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await request("PATCH", "/tenant/settings", {
        body: { site: applyDraft(site, draft, lang) },
      });
      await qc.invalidateQueries({ queryKey: ["tenant", "settings"] });
      await qc.invalidateQueries({ queryKey: ["onboarding"] });
      toast.success(t("common.saved"));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const text = (
    key: "whatsapp" | "telegram" | "instagram" | "facebook" | "youtube" | "email",
    hint?: string,
  ) => (
    <Field label={t(`siteContacts.${key}`)} htmlFor={`sc-${key}`} hint={hint}>
      <Input
        id={`sc-${key}`}
        type={key === "email" ? "email" : "text"}
        value={draft[key]}
        disabled={readOnly}
        onChange={(e) => set(key)(e.target.value)}
      />
    </Field>
  );

  return (
    <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
      {!hasDirectChannel(draft) ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-md bg-warning/15 px-3 py-2 text-sm sm:col-span-2"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          {t("siteContacts.missing")}
        </p>
      ) : null}
      <Field
        label={t("siteContacts.phones")}
        htmlFor="sc-phones"
        hint={t("siteContacts.phonesHint")}
      >
        <Textarea
          id="sc-phones"
          className="min-h-20"
          value={draft.phones}
          disabled={readOnly}
          inputMode="tel"
          onChange={(e) => set("phones")(e.target.value)}
        />
      </Field>
      {text("whatsapp", t("siteContacts.whatsappHint"))}
      {text("telegram", t("siteContacts.handleHint"))}
      {text("instagram", t("siteContacts.handleHint"))}
      {text("facebook", t("siteContacts.handleHint"))}
      {text("youtube", t("siteContacts.handleHint"))}
      {text("email")}
      <Field label={t("siteContacts.hours")} htmlFor="sc-hours" hint={t("siteContacts.hoursHint")}>
        <Input
          id="sc-hours"
          value={draft.hours}
          disabled={readOnly}
          onChange={(e) => set("hours")(e.target.value)}
        />
      </Field>
      <Field label={t("siteContacts.address")} htmlFor="sc-address" className="sm:col-span-2">
        <Input
          id="sc-address"
          value={draft.address}
          disabled={readOnly}
          onChange={(e) => set("address")(e.target.value)}
        />
      </Field>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <InlineError error={error} />
        {!readOnly ? (
          <div>
            <Button type="submit" loading={busy}>
              {t("common.save")}
            </Button>
          </div>
        ) : null}
      </div>
    </form>
  );
}

/** Sayt, narx taklifi va hujjatlarda ko'rinadigan aloqa ma'lumotlari (`settings.site`). */
export function SiteContactsCard({ lang }: { lang: string }) {
  const settings = useQuery({
    queryKey: ["tenant", "settings"],
    queryFn: () => request<Record<string, unknown>>("GET", "/tenant/settings"),
  });
  if (settings.isPending) return <Spinner />;
  if (settings.isError) {
    return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />;
  }
  const raw = settings.data.site;
  const site = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Site) : {};
  // Saqlangach yangi qiymatlar bilan qayta yaratiladi
  return <ContactsForm key={JSON.stringify(site)} site={site} lang={lang} />;
}
