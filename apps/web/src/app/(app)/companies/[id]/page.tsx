"use client";

import { safeHref } from "@/features/reports";
import { useQueryClient } from "@tanstack/react-query";
import {
  Briefcase,
  Globe,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  UserRound,
  Users,
} from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import * as React from "react";
import { updateResource } from "@/api/client";
import { useResourceItem, useResourceList } from "@/api/hooks";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DataTable } from "@/components/data/CrudPage";
import { FormDialog } from "@/components/data/Form";
import { MemberName, RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import {
  BackLink,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  useDocumentTitle,
} from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { CF_PREFIX, collectCustom, spreadCustom } from "@/features/customFields";
import { DuplicateLink, normalizePlaceFields, useCompanyFields } from "@/features/crm";
import { DealCreateDialog } from "@/features/deals";
import { DetailHero, HERO_GHOST_BUTTON, HERO_SOLID_BUTTON, HeroStat } from "@/features/detailHero";
import { LoadMoreRow } from "@/components/data/ListState";
import { useI18n } from "@/i18n/I18nProvider";
import { formatPhone } from "@/lib/phone";
import { ContactKindName } from "@/features/contactKinds";

export default function CompanyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t } = useI18n();
  const { can, me } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const company = useResourceItem("companies", id);
  const contacts = useResourceList("contacts", { company_id: id }, { limit: 50 });
  const deals = useResourceList(
    "deals",
    { company_id: id },
    { enabled: can("deals.read"), limit: 20 },
  );
  const fields = useCompanyFields();
  const [editing, setEditing] = React.useState(false);
  const [newDeal, setNewDeal] = React.useState(false);
  useDocumentTitle(company.data?.name ?? null);

  if (company.isPending) return <Spinner />;
  if (company.isError)
    return <ErrorState error={company.error} onRetry={() => void company.refetch()} />;
  const c = company.data;

  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/companies" label={t("nav.companies")} />
      <DetailHero glow="--color-tone-sky">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <span
              aria-hidden
              className="grid size-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[var(--color-tone-sky)] to-[var(--color-brand)] text-xl font-bold text-white shadow-lg ring-4 ring-white/15"
            >
              {String(c.name ?? "?")
                .trim()
                .slice(0, 2)
                .toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {c.kind ? (
                  <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold ring-1 ring-white/25">
                    <ContactKindName code={c.kind} />
                  </span>
                ) : null}
                {c.inn ? (
                  <span className="rounded-full bg-white/10 px-2.5 py-1 font-mono">
                    {t("field.inn")}: {c.inn}
                  </span>
                ) : null}
              </div>
              <h1 className="mt-2 truncate text-3xl font-bold tracking-tight sm:text-4xl">
                {c.name}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-white/80 [&_a]:font-medium [&_a]:text-white [&_a:hover]:underline">
                {c.phone ? (
                  <a href={`tel:${c.phone}`} className="flex items-center gap-1.5">
                    <Phone className="size-4 text-[var(--color-tone-teal)]" aria-hidden />
                    {formatPhone(c.phone)}
                  </a>
                ) : null}
                {c.email ? (
                  <a href={`mailto:${c.email}`} className="flex items-center gap-1.5">
                    <Mail className="size-4 text-[var(--color-tone-sky)]" aria-hidden />
                    {c.email}
                  </a>
                ) : null}
                {c.website ? (
                  <a
                    href={safeHref(c.website)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5"
                  >
                    <Globe className="size-4 text-[var(--color-tone-violet)]" aria-hidden />
                    {c.website.replace(/^https?:\/\//, "")}
                  </a>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {can("deals.manage") ? (
              <Button className={HERO_SOLID_BUTTON} onClick={() => setNewDeal(true)}>
                <Plus />
                {t("deals.new")}
              </Button>
            ) : null}
            {can("crm.manage") ? (
              <Button
                variant="outline"
                className={HERO_GHOST_BUTTON}
                onClick={() => setEditing(true)}
              >
                <Pencil />
                {t("common.edit")}
              </Button>
            ) : null}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <HeroStat icon={Users} label={t("nav.contacts")} accent="var(--color-tone-sky)">
            {contacts.isPending ? "…" : contacts.items.length}
          </HeroStat>
          {can("deals.read") ? (
            <HeroStat icon={Briefcase} label={t("nav.deals")} accent="var(--color-brand-soft)">
              {deals.isPending ? "…" : deals.items.length}
            </HeroStat>
          ) : null}
          <HeroStat icon={MapPin} label={t("field.city")} accent="var(--color-tone-amber)">
            {[c.city, c.country].filter(Boolean).join(", ") || "—"}
          </HeroStat>
          <HeroStat icon={UserRound} label={t("field.owner_id")} accent="var(--color-tone-teal)">
            <MemberName id={c.owner_id} />
          </HeroStat>
        </div>
      </DetailHero>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{t("common.details")}</CardTitle>
          </CardHeader>
          <CardContent>
            <DescList
              items={[
                { label: t("field.kind"), value: <ContactKindName code={c.kind} /> },
                { label: t("field.phone"), value: formatPhone(c.phone) || "—" },
                { label: t("field.email"), value: c.email ?? "—" },
                {
                  label: t("field.website"),
                  value: c.website ? (
                    <a
                      href={safeHref(c.website)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      {c.website}
                    </a>
                  ) : (
                    "—"
                  ),
                },
                {
                  label: t("field.city"),
                  value: [c.city, c.country].filter(Boolean).join(", ") || "—",
                },
                { label: t("field.address"), value: c.address ?? "—" },
                { label: t("field.owner_id"), value: <MemberName id={c.owner_id} /> },
                {
                  label: t("field.source_id"),
                  value: <RefName resource="lead-sources" id={c.source_id} link={false} />,
                },
                ...Object.entries(c.custom_fields ?? {}).map(([k, v]) => ({
                  label: fields.find((f) => f.name === `${CF_PREFIX}${k}`)?.labelText ?? k,
                  value: Array.isArray(v) ? v.join(", ") : String(v ?? "—"),
                })),
                { label: t("field.tags"), value: c.tags?.join(", ") || "—" },
                { label: t("field.notes"), value: c.notes ?? "—" },
              ]}
            />
          </CardContent>
        </Card>
        <div className="flex flex-col gap-4 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("nav.contacts")}</CardTitle>
            </CardHeader>
            {contacts.isPending ? (
              <Spinner />
            ) : contacts.isError ? (
              <ErrorState
                error={contacts.error}
                onRetry={() => void contacts.refetch()}
                className="py-6"
              />
            ) : contacts.items.length === 0 ? (
              <EmptyState size="sm" />
            ) : (
              <DataTable
                rows={contacts.items}
                rowHref={(r) => `/contacts/${r.id}`}
                columns={[
                  { key: "full_name" },
                  { key: "position" },
                  { key: "phone", kind: "phone" },
                  { key: "email" },
                ]}
              />
            )}
            <LoadMoreRow list={contacts} />
          </Card>
          {can("deals.read") ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("nav.deals")}</CardTitle>
              </CardHeader>
              {deals.isPending ? (
                <Spinner />
              ) : deals.isError ? (
                <ErrorState
                  error={deals.error}
                  onRetry={() => void deals.refetch()}
                  className="py-6"
                />
              ) : deals.items.length === 0 ? (
                <EmptyState size="sm" />
              ) : (
                <DataTable
                  rows={deals.items}
                  rowHref={(r) => `/deals/${r.id}`}
                  columns={[
                    { key: "title" },
                    { key: "stage_id", kind: "ref", ref: "pipeline-stages" },
                    { key: "amount", kind: "money", currencyKey: "currency" },
                    { key: "created_at", kind: "date" },
                  ]}
                />
              )}
              <LoadMoreRow list={deals} />
            </Card>
          ) : null}
        </div>
      </div>
      {editing ? (
        <FormDialog
          open
          onOpenChange={(v) => !v && setEditing(false)}
          title={t("common.edit")}
          wide
          fields={fields}
          source={spreadCustom(c, "custom_fields")}
          mode="patch"
          renderErrorExtra={(error) => <DuplicateLink error={error} base="/companies" />}
          onSubmit={async (body) => {
            const prepared = normalizePlaceFields(
              collectCustom(body, "custom_fields", c.custom_fields),
            );
            if (Object.keys(prepared).length)
              await updateResource("companies", id, prepared as S["CompanyInPatch"]);
            await qc.invalidateQueries({ queryKey: ["companies"] });
            toast.success(t("common.saved"));
            setEditing(false);
          }}
        />
      ) : null}
      <DealCreateDialog
        open={newDeal}
        onOpenChange={setNewDeal}
        defaults={{ company_id: id, owner_id: c.owner_id ?? me?.membership_id }}
        onCreated={(dealId) => router.push(`/deals/${dealId}`)}
      />
    </div>
  );
}
