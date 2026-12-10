"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CalendarClock,
  GitMerge,
  Mail,
  Pencil,
  Phone,
  PiggyBank,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import * as React from "react";
import { api, createResource, unwrap, updateResource } from "@/api/client";
import { useDeleteResource, useResourceItem, useResourceList } from "@/api/hooks";
import type { S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DataTable } from "@/components/data/CrudPage";
import { BoolText, DateText, EnumBadge, Money } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { ConfirmDialog, FormDialog } from "@/components/data/Form";
import { MemberName, RefName } from "@/components/data/refs";
import { Timeline } from "@/components/data/Timeline";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  BackLink,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  useDocumentTitle,
} from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { collectCustom, CF_PREFIX, spreadCustom } from "@/features/customFields";
import { DuplicateLink, normalizePlaceFields, useContactFields } from "@/features/crm";
import { DealAmount, DealCreateDialog } from "@/features/deals";
import { DetailHero, HERO_GHOST_BUTTON, HERO_SOLID_BUTTON, HeroStat } from "@/features/detailHero";
import { cn } from "@/lib/utils";
import { LoadMoreRow } from "@/components/data/ListState";
import { useI18n } from "@/i18n/I18nProvider";
import { formatPhone } from "@/lib/phone";
import { ENUMS } from "@/lib/enums";
import { ContactKindName } from "@/features/contactKinds";

const MERGE_FIELDS: readonly FormField[] = [
  {
    name: "into_id",
    kind: "ref",
    ref: { resource: "contacts" },
    required: true,
    hint: "page.contact.mergeHint",
  },
];

const IDENTITY_FIELDS: readonly FormField[] = [
  {
    name: "channel",
    kind: "select",
    options: ENUMS.identityChannel,
    enumGroup: "identityChannel",
    required: true,
  },
  { name: "external_id", kind: "text", required: true },
  { name: "display_name", kind: "text" },
];

export default function ContactDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t, te } = useI18n();
  const { can, canViewMargin, me } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const contact = useResourceItem("contacts", id);
  const timeline = useQuery({
    queryKey: ["contacts", "timeline", id],
    queryFn: () =>
      unwrap(
        api.GET("/api/v1/contacts/{contact_id}/timeline", {
          params: { path: { contact_id: id }, query: { limit: 100 } },
        }),
      ),
  });
  const deals = useResourceList(
    "deals",
    { contact_id: id },
    { enabled: can("deals.read"), limit: 20 },
  );
  const identities = useResourceList("contact-identities", { contact_id: id });
  const removeIdentity = useDeleteResource("contact-identities");
  const removeContact = useDeleteResource("contacts");
  const fields = useContactFields();
  const [editing, setEditing] = React.useState(false);
  const [merging, setMerging] = React.useState(false);
  const [newDeal, setNewDeal] = React.useState(false);
  const [addIdentity, setAddIdentity] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [identityToDelete, setIdentityToDelete] = React.useState<string | null>(null);
  const canManage = can("crm.manage");
  useDocumentTitle(contact.data?.full_name ?? null);
  // "N kun oldin" hisobi uchun sahifa ochilgan vaqt (render paytida o'zgarmaydi)
  const [now] = React.useState(() => Date.now());

  if (contact.isPending) return <Spinner />;
  if (contact.isError)
    return <ErrorState error={contact.error} onRetry={() => void contact.refetch()} />;
  const c = contact.data;
  const custom = Object.entries(c.custom_fields ?? {});
  const memory = c.memory ?? null;

  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/contacts" label={t("nav.contacts")} />
      {c.merged_into_id ? (
        <p className="rounded-md bg-warning/15 px-3 py-2 text-sm">
          {t("page.contact.mergedInto")} <RefName resource="contacts" id={c.merged_into_id} />
        </p>
      ) : null}
      <DetailHero glow="--color-tone-violet">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar name={c.full_name ?? "?"} className="size-16 text-xl ring-4 ring-white/15" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {c.kind ? (
                  <span className="rounded-full bg-white/15 px-2.5 py-1 font-semibold ring-1 ring-white/25">
                    <ContactKindName code={c.kind} />
                  </span>
                ) : null}
                {c.retention_status ? (
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-1 font-semibold",
                      c.retention_status === "active" && "bg-[var(--color-success)] text-white",
                      c.retention_status === "new" &&
                        "bg-[var(--color-tone-sky)] text-[var(--color-ink-deep)]",
                      c.retention_status === "at_risk" &&
                        "bg-[var(--color-tone-amber)] text-[var(--color-ink-deep)]",
                      c.retention_status === "churned" &&
                        "bg-[var(--color-destructive)] text-white",
                    )}
                  >
                    {te("retention", c.retention_status)}
                  </span>
                ) : null}
              </div>
              <h1 className="mt-2 truncate text-3xl font-bold tracking-tight sm:text-4xl">
                {c.full_name}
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
                {c.company_id ? (
                  <span className="flex items-center gap-1.5">
                    <Building2 className="size-4 text-[var(--color-tone-amber)]" aria-hidden />
                    <RefName resource="companies" id={c.company_id} />
                  </span>
                ) : null}
                <span className="flex items-center gap-1.5">
                  <span className="text-white/50">{t("field.owner_id")}:</span>
                  <MemberName id={c.owner_id} />
                </span>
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
            {canManage ? (
              <>
                <Button
                  variant="outline"
                  className={HERO_GHOST_BUTTON}
                  onClick={() => setEditing(true)}
                >
                  <Pencil />
                  {t("common.edit")}
                </Button>
                <Button
                  variant="outline"
                  className={HERO_GHOST_BUTTON}
                  onClick={() => setMerging(true)}
                >
                  <GitMerge />
                  {t("page.contact.merge")}
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className={cn(HERO_GHOST_BUTTON, "hover:bg-[var(--color-destructive)]/80")}
                  aria-label={t("common.delete")}
                  onClick={() => setDeleting(true)}
                >
                  <Trash2 />
                </Button>
              </>
            ) : null}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <HeroStat
            icon={ShoppingBag}
            label={t("field.purchase_count")}
            accent="var(--color-tone-sky)"
          >
            {c.purchase_count ?? 0}
          </HeroStat>
          <HeroStat
            icon={Wallet}
            label={t("field.lifetime_revenue_base")}
            accent="var(--color-brand-soft)"
          >
            <Money
              value={c.lifetime_revenue_base as string | null}
              currency={me?.tenant.base_currency}
            />
          </HeroStat>
          {canViewMargin && c.lifetime_profit_base !== undefined ? (
            <HeroStat
              icon={PiggyBank}
              label={t("field.lifetime_profit_base")}
              accent="var(--color-tone-violet)"
            >
              <Money
                value={c.lifetime_profit_base as string | null}
                currency={me?.tenant.base_currency}
              />
            </HeroStat>
          ) : (
            <HeroStat
              icon={CalendarClock}
              label={t("field.first_purchase_at")}
              accent="var(--color-tone-violet)"
            >
              <DateText value={c.first_purchase_at} />
            </HeroStat>
          )}
          <HeroStat
            icon={CalendarClock}
            label={t("field.last_purchase_at")}
            accent="var(--color-tone-amber)"
            hint={
              c.last_purchase_at
                ? t("page.contact.daysAgo", {
                    n: Math.max(
                      0,
                      Math.floor((now - new Date(c.last_purchase_at).getTime()) / 86_400_000),
                    ),
                  })
                : undefined
            }
          >
            <DateText value={c.last_purchase_at} />
          </HeroStat>
        </div>
      </DetailHero>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>{t("common.details")}</CardTitle>
              {c.retention_status ? (
                <EnumBadge group="retention" value={c.retention_status} />
              ) : null}
            </CardHeader>
            <CardContent>
              <DescList
                items={[
                  { label: t("field.kind"), value: <ContactKindName code={c.kind} /> },
                  { label: t("field.phone"), value: formatPhone(c.phone) || "—" },
                  { label: t("field.phone2"), value: c.phone2 ?? "—" },
                  { label: t("field.email"), value: c.email ?? "—" },
                  {
                    label: t("field.company_id"),
                    value: <RefName resource="companies" id={c.company_id} />,
                  },
                  { label: t("field.position"), value: c.position ?? "—" },
                  { label: t("field.language"), value: c.language ? te("lang", c.language) : "—" },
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
                  {
                    label: t("field.consent_marketing"),
                    value: <BoolText value={c.consent_marketing} />,
                  },
                  ...custom.map(([k, v]) => ({
                    label: fields.find((f) => f.name === `${CF_PREFIX}${k}`)?.labelText ?? k,
                    value: Array.isArray(v) ? v.join(", ") : String(v ?? "—"),
                  })),
                  {
                    label: t("field.tags"),
                    value: c.tags?.length ? (
                      <span className="flex flex-wrap gap-1">
                        {c.tags.map((tag) => (
                          <Badge key={tag}>{tag}</Badge>
                        ))}
                      </span>
                    ) : (
                      "—"
                    ),
                  },
                  { label: t("field.notes"), value: c.notes ?? "—" },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("page.contact.purchases")}</CardTitle>
            </CardHeader>
            <CardContent>
              <DescList
                items={[
                  { label: t("field.purchase_count"), value: c.purchase_count ?? 0 },
                  {
                    label: t("field.first_purchase_at"),
                    value: <DateText value={c.first_purchase_at} />,
                  },
                  {
                    label: t("field.last_purchase_at"),
                    value: <DateText value={c.last_purchase_at} />,
                  },
                  {
                    label: t("field.lifetime_revenue_base"),
                    value: (
                      <Money
                        value={c.lifetime_revenue_base as string | null}
                        currency={me?.tenant.base_currency}
                      />
                    ),
                  },
                  ...(canViewMargin && c.lifetime_profit_base !== undefined
                    ? [
                        {
                          label: t("field.lifetime_profit_base"),
                          value: (
                            <Money
                              value={c.lifetime_profit_base as string | null}
                              currency={me?.tenant.base_currency}
                            />
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            </CardContent>
          </Card>

          {memory && Object.keys(memory).length ? (
            <section className="animate-fade-up overflow-hidden rounded-2xl border border-[var(--color-tone-violet)]/30 bg-gradient-to-br from-[var(--color-tone-violet)]/10 via-card to-card p-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <span className="grid size-8 place-items-center rounded-lg bg-[var(--color-tone-violet)] text-white">
                  <Sparkles className="size-4" aria-hidden />
                </span>
                {t("page.contact.memory")}
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {Object.entries(memory).map(([k, v]) => (
                  <li key={k} className="rounded-xl border bg-card px-3 py-1.5 text-xs shadow-xs">
                    <span className="text-muted-foreground">{te("memory", k)}: </span>
                    <span className="font-semibold">
                      {typeof v === "object" ? JSON.stringify(v) : String(v)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>{t("page.contact.identities")}</CardTitle>
              {canManage ? (
                <Button variant="outline" size="sm" onClick={() => setAddIdentity(true)}>
                  <Plus />
                  {t("common.add")}
                </Button>
              ) : null}
            </CardHeader>
            {identities.items.length === 0 ? (
              <EmptyState size="sm" />
            ) : (
              <ul className="divide-y text-sm">
                {identities.items.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <span>
                      <span className="font-medium">{te("identityChannel", i.channel)}</span>{" "}
                      <span className="font-mono text-xs">{i.external_id}</span>
                      {i.display_name ? (
                        <span className="text-muted-foreground"> · {i.display_name}</span>
                      ) : null}
                    </span>
                    {canManage ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("common.delete")}
                        onClick={() => setIdentityToDelete(i.id)}
                      >
                        <Trash2 className="text-destructive" />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4 xl:col-span-2">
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
                    {
                      key: "amount",
                      kind: "money",
                      currencyKey: "currency",
                      render: (r) => <DealAmount value={r.amount} currency={r.currency} />,
                    },
                    { key: "paid_amount", kind: "money", currencyKey: "currency" },
                    { key: "created_at", kind: "date" },
                  ]}
                />
              )}
              <LoadMoreRow list={deals} />
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>{t("page.contact.timeline")}</CardTitle>
            </CardHeader>
            <CardContent>
              {timeline.isPending ? (
                <Spinner />
              ) : timeline.isError ? (
                <ErrorState error={timeline.error} onRetry={() => void timeline.refetch()} />
              ) : timeline.data.length === 0 ? (
                <EmptyState />
              ) : (
                <Timeline entries={timeline.data} />
              )}
            </CardContent>
          </Card>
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
          renderErrorExtra={(error) => <DuplicateLink error={error} base="/contacts" />}
          onSubmit={async (body) => {
            const prepared = normalizePlaceFields(
              collectCustom(body, "custom_fields", c.custom_fields),
            );
            if (Object.keys(prepared).length)
              await updateResource("contacts", id, prepared as S["ContactInPatch"]);
            await qc.invalidateQueries({ queryKey: ["contacts"] });
            toast.success(t("common.saved"));
            setEditing(false);
          }}
        />
      ) : null}
      <FormDialog
        open={merging}
        onOpenChange={setMerging}
        title={t("page.contact.merge")}
        fields={MERGE_FIELDS}
        mode="create"
        submitLabel={t("page.contact.merge")}
        onSubmit={async (body) => {
          const intoId = body.into_id as string;
          await unwrap(
            api.POST("/api/v1/contacts/{contact_id}/merge", {
              params: { path: { contact_id: id } },
              body: { into_id: intoId },
            }),
          );
          await qc.invalidateQueries({ queryKey: ["contacts"] });
          toast.success(t("page.contact.merged"));
          setMerging(false);
          router.push(`/contacts/${intoId}`);
        }}
      />
      <FormDialog
        open={addIdentity}
        onOpenChange={setAddIdentity}
        title={t("page.contact.identities")}
        fields={IDENTITY_FIELDS}
        mode="create"
        onSubmit={async (body) => {
          await createResource("contact-identities", {
            ...(body as Omit<S["IdentityIn"], "contact_id">),
            contact_id: id,
          });
          await identities.refetch();
          setAddIdentity(false);
        }}
      />
      <DealCreateDialog
        open={newDeal}
        onOpenChange={setNewDeal}
        defaults={{
          contact_id: id,
          company_id: c.company_id,
          owner_id: c.owner_id ?? me?.membership_id,
        }}
        onCreated={(dealId) => router.push(`/deals/${dealId}`)}
      />
      <ConfirmDialog
        open={Boolean(identityToDelete)}
        onOpenChange={(v) => !v && setIdentityToDelete(null)}
        title={t("common.deleteConfirmTitle")}
        description={t("common.deleteConfirmText")}
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={async () => {
          if (identityToDelete) await removeIdentity.mutateAsync(identityToDelete);
          toast.success(t("common.deleted"));
        }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("common.deleteConfirmTitle")}
        description={t("common.deleteConfirmText")}
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={async () => {
          await removeContact.mutateAsync(id);
          router.push("/contacts");
        }}
      />
    </div>
  );
}
