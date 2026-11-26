"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import Link from "next/link";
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
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
} from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { CF_PREFIX, collectCustom, spreadCustom } from "@/features/customFields";
import { DuplicateLink, useCompanyFields } from "@/features/crm";
import { DealCreateDialog } from "@/features/deals";
import { LoadMoreRow } from "@/components/data/ListState";
import { useI18n } from "@/i18n/I18nProvider";

export default function CompanyDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t, te } = useI18n();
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

  if (company.isPending) return <Spinner />;
  if (company.isError)
    return <ErrorState error={company.error} onRetry={() => void company.refetch()} />;
  const c = company.data;

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/companies"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        {t("nav.companies")}
      </Link>
      <PageHeader
        title={c.name}
        description={c.inn ? `${t("field.inn")}: ${c.inn}` : undefined}
        actions={
          <>
            {can("deals.manage") ? (
              <Button onClick={() => setNewDeal(true)}>
                <Plus />
                {t("deals.new")}
              </Button>
            ) : null}
            {can("crm.manage") ? (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil />
                {t("common.edit")}
              </Button>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{t("common.details")}</CardTitle>
          </CardHeader>
          <CardContent>
            <DescList
              items={[
                { label: t("field.kind"), value: c.kind ? te("contactKind", c.kind) : "—" },
                { label: t("field.phone"), value: c.phone ?? "—" },
                { label: t("field.email"), value: c.email ?? "—" },
                {
                  label: t("field.website"),
                  value: c.website ? (
                    <a
                      href={c.website}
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
        <div className="flex flex-col gap-4 lg:col-span-2">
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
              <EmptyState className="py-6" />
            ) : (
              <DataTable
                rows={contacts.items}
                rowHref={(r) => `/contacts/${r.id}`}
                columns={[
                  { key: "full_name" },
                  { key: "position" },
                  { key: "phone", kind: "mono" },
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
                <EmptyState className="py-6" />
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
            const prepared = collectCustom(body, "custom_fields", c.custom_fields);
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
