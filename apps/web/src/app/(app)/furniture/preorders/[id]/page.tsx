"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, RefreshCw, Send } from "lucide-react";
import { useParams } from "next/navigation";
import * as React from "react";
import { getResource, request, updateResource } from "@/api/client";
import type { FurniturePreorder, PatchOf } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DateText, EnumBadge, Money } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { ConfirmDialog, FormDialog } from "@/components/data/Form";
import { CodeRefName, MemberName, RefName } from "@/components/data/refs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
} from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import {
  CalcSnapshot,
  canSubmitNasiya,
  CollectionSnapshot,
  DimsText,
  FURNITURE_PREORDER_STATUSES,
  nasiyaPending,
} from "@/features/furniture";
import { useI18n } from "@/i18n/I18nProvider";
import { isRecord } from "@/lib/utils";

const RESOURCE = "furniture-preorders";

const EDIT_FIELDS: FormField[] = [
  {
    name: "status",
    kind: "select",
    required: true,
    options: FURNITURE_PREORDER_STATUSES,
    enumGroup: "furnitureStatus",
  },
  { name: "note", kind: "textarea" },
];

/**
 * Oldindan buyurtma: mijoz tanlagan o'lcham va uslub, buyurtma vaqtidagi hisob nusxasi, to'lov
 * usuli. Nasiya tanlangan bo'lsa — menejer mijoz bilan gaplashgach arizani yuboradi va holatini
 * so'raydi (chaqiruv worker'da; javob kelguncha sahifa o'zi yangilanadi).
 */
export default function FurniturePreorderPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const canManage = can("furniture.manage");
  const [editing, setEditing] = React.useState(false);
  const [confirmSubmit, setConfirmSubmit] = React.useState(false);
  const itemKey = [RESOURCE, "item", id] as const;

  const query = useQuery({
    queryKey: itemKey,
    queryFn: () => getResource(RESOURCE, id),
    enabled: Boolean(id),
    // Ariza navbatda (worker hali yubormagan) — natija kelguncha vaqti-vaqti bilan so'raladi
    refetchInterval: (q) => (nasiyaPending(q.state.data?.nasiya_status) ? 4000 : false),
  });

  const apply = (data: FurniturePreorder) => {
    qc.setQueryData(itemKey, data);
    void qc.invalidateQueries({ queryKey: [RESOURCE], exact: false, refetchType: "inactive" });
  };

  const nasiya = useMutation({
    mutationFn: (action: "submit" | "check") =>
      request<FurniturePreorder>("POST", `/furniture-preorders/${id}/nasiya-${action}`),
    onSuccess: (data, action) => {
      apply(data);
      toast.success(
        t(
          action === "submit"
            ? "page.furniturePreorder.submitted"
            : "page.furniturePreorder.checking",
        ),
      );
    },
  });

  if (query.isPending) return <Spinner />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  const p = query.data;
  const isNasiya = Boolean(p.payment_method && p.payment_method !== "cash");
  const calc = isRecord(p.calc) ? p.calc : null;
  // To'plam buyurtmasi: o'lcham yo'q, hisob — tanlangan mahsulotlar ro'yxati
  const isSet = Boolean(p.collection_id) || calc?.mode === "collection";

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        back={{ href: "/furniture/preorders", label: t("nav.furniturePreorders") }}
        title={
          isSet ? (
            <RefName resource="furniture-collections" id={p.collection_id} />
          ) : (
            <>
              <CodeRefName resource="furniture-templates" code={p.template_code ?? null} />
              {p.style_code ? (
                <span className="text-muted-foreground"> · {p.style_code}</span>
              ) : null}
            </>
          )
        }
        description={isSet ? t("page.furniturePreorder.setOrder") : <DimsText params={p.params} />}
        actions={
          canManage ? (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil />
              {t("common.edit")}
            </Button>
          ) : null
        }
      />
      <div className="grid items-start gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{t("common.details")}</CardTitle>
          </CardHeader>
          <CardContent>
            <DescList
              items={[
                {
                  label: t("field.status"),
                  value: <EnumBadge group="furnitureStatus" value={p.status} />,
                },
                {
                  label: t("field.total"),
                  value: p.total ? (
                    <Money value={p.total} currency={p.currency} className="font-semibold" />
                  ) : (
                    t("page.furniturePreorder.noTotal")
                  ),
                },
                {
                  label: t("field.payment_method"),
                  value: <EnumBadge group="furniturePayment" value={p.payment_method} />,
                },
                {
                  label: t("field.contact_id"),
                  value: <RefName resource="contacts" id={p.contact_id} />,
                },
                { label: t("field.deal_id"), value: <RefName resource="deals" id={p.deal_id} /> },
                { label: t("field.owner_id"), value: <MemberName id={p.owner_id} /> },
                { label: t("field.created_at"), value: <DateText value={p.created_at} time /> },
                { label: t("field.note"), value: p.note || "—" },
              ]}
            />
          </CardContent>
        </Card>

        {isNasiya ? (
          <Card>
            <CardHeader>
              <CardTitle>{t("page.furniturePreorder.nasiya")}</CardTitle>
              <EnumBadge group="nasiyaStatus" value={p.nasiya_status} />
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <DescList
                items={[
                  {
                    label: t("field.nasiya_application_id"),
                    value: p.nasiya_application_id ? (
                      <span className="font-mono text-xs">{p.nasiya_application_id}</span>
                    ) : (
                      "—"
                    ),
                  },
                  {
                    label: t("field.nasiya_checked_at"),
                    value: <DateText value={p.nasiya_checked_at} time />,
                  },
                ]}
              />
              {p.nasiya_status === "manual" || p.nasiya_status === "error" ? (
                <Alert variant="warning">
                  {t(
                    p.nasiya_status === "manual"
                      ? "page.furniturePreorder.manualHint"
                      : "page.furniturePreorder.errorHint",
                  )}
                </Alert>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t("page.furniturePreorder.nasiyaHint")}
                </p>
              )}
              <InlineError error={nasiya.error} />
              {canManage ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={!canSubmitNasiya(p.nasiya_status) || nasiya.isPending}
                    loading={nasiya.isPending && nasiya.variables === "submit"}
                    onClick={() => setConfirmSubmit(true)}
                  >
                    <Send />
                    {t("page.furniturePreorder.submit")}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!p.nasiya_application_id || nasiya.isPending}
                    loading={nasiya.isPending && nasiya.variables === "check"}
                    onClick={() => nasiya.mutate("check")}
                  >
                    <RefreshCw />
                    {t("page.furniturePreorder.check")}
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        <Card className={isNasiya ? "xl:col-span-3" : "xl:col-span-2"}>
          <CardHeader>
            <CardTitle>{t("page.furniturePreorder.calc")}</CardTitle>
          </CardHeader>
          <CardContent>
            {calc && isSet ? (
              <CollectionSnapshot calc={calc} currency={p.currency ?? null} />
            ) : calc ? (
              <CalcSnapshot calc={calc} currency={p.currency ?? null} />
            ) : (
              <p className="text-sm text-muted-foreground">{t("page.furniturePreorder.noCalc")}</p>
            )}
          </CardContent>
        </Card>
      </div>

      {editing ? (
        <FormDialog
          open={editing}
          onOpenChange={setEditing}
          title={t("common.edit")}
          fields={EDIT_FIELDS}
          source={p}
          mode="patch"
          onSubmit={async (body) => {
            if (Object.keys(body).length > 0) {
              apply(await updateResource(RESOURCE, id, body as PatchOf<typeof RESOURCE>));
            }
            toast.success(t("common.saved"));
            setEditing(false);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={confirmSubmit}
        onOpenChange={setConfirmSubmit}
        title={t("page.furniturePreorder.submit")}
        description={t("page.furniturePreorder.submitConfirm")}
        confirmLabel={t("page.furniturePreorder.submit")}
        onConfirm={async () => {
          await nasiya.mutateAsync("submit");
        }}
      />
    </div>
  );
}
