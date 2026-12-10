"use client";

import { Lock, Pencil, Trash2 } from "lucide-react";
import * as React from "react";
import { useDeleteResource, useResourceAll, useUpdateResource } from "@/api/hooks";
import type { OutOf, PatchOf } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { CrudPage } from "@/components/data/CrudPage";
import { DateText, EnumBadge } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { ConfirmDialog, FormDialog } from "@/components/data/Form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/misc";
import { Skeleton } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { CurrencyName } from "@/features/currencyName";
import { latestRates } from "@/features/currencyView";
import { useI18n } from "@/i18n/I18nProvider";
import { ENUMS } from "@/lib/enums";
import { todayIso } from "@/lib/format";
import { formatNumber } from "@/lib/money";

type FxRow = OutOf<"fx-rates">;

/** Ko'rsatish tartibi: asosiy valyutalar avval, qolganlari alifbo bo'yicha. */
const PRIORITY = ["USD", "EUR", "RUB", "CNY", "TRY", "KZT", "GBP"] as const;

function byPriority(a: string, b: string): number {
  const ia = (PRIORITY as readonly string[]).indexOf(a);
  const ib = (PRIORITY as readonly string[]).indexOf(b);
  if (ia !== ib) return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  return a.localeCompare(b);
}

/** Kurs: "12 650,55" (UI tili ajratgichlari bilan). Kichik kurslarda ko'proq kasr xonasi. */
function RateText({ value }: { value: string | number | null | undefined }) {
  const { lang } = useI18n();
  // Butun qismi bir xonali (masalan, 0,0823) — 4 xona; float'ga o'girilmaydi
  const intPart =
    String(value ?? "")
      .replace("-", "")
      .split(".")[0] ?? "";
  const small = intPart.length === 1;
  return <span className="tabular-nums">{formatNumber(value, lang, small ? 4 : 2)}</span>;
}

/** Rasmiy (avtomatik) manbadan kelgan kurs — faqat o'qiladi (server ham rad etadi). */
const isOfficial = (row: { source?: string | null }) => (row.source ?? "manual") !== "manual";

function CurrentRates() {
  const { t } = useI18n();
  const fx = useResourceAll("fx-rates", { day__gte: todayIso(undefined, -14) });
  const rates = [...latestRates(fx.data ?? []).entries()].sort(([a], [b]) => byPriority(a, b));
  return (
    <Card className="mb-4">
      <CardHeader>
        <div>
          <CardTitle>{t("page.fxRates.current")}</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">{t("page.fxRates.currentHint")}</p>
        </div>
      </CardHeader>
      <CardContent>
        {fx.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : rates.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("page.fxRates.noCurrent")}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {rates.map(([currency, info]) => (
              <li key={currency} className="flex flex-col gap-1 rounded-xl border p-3">
                <span className="text-xs text-muted-foreground">
                  <CurrencyName code={currency} />
                </span>
                <span className="font-display text-xl font-semibold">
                  <RateText value={info.rate} />
                </span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <DateText value={info.day} />
                  <EnumBadge group="fxSource" value={info.source} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const EDIT_FIELDS: readonly FormField[] = [
  { name: "rate", kind: "decimal", required: true, hint: "page.fxRates.rateHint" },
];

export default function FxRatesPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can("finance.manage");
  const update = useUpdateResource("fx-rates");
  const remove = useDeleteResource("fx-rates");
  const [editing, setEditing] = React.useState<FxRow | null>(null);
  const [deleting, setDeleting] = React.useState<FxRow | null>(null);

  return (
    <>
      <CrudPage
        resource="fx-rates"
        title="nav.fxRates"
        description="page.fxRates.description"
        managePermission="finance.manage"
        // Tahrirlash/o'chirish faqat qo'lda kiritilgan kursga (pastdagi amallar)
        canEdit={false}
        canDelete={false}
        filters={[
          {
            name: "currency",
            kind: "select",
            options: PRIORITY,
            enumGroup: "currency",
          },
          { name: "source", kind: "select", options: ENUMS.fxSource, enumGroup: "fxSource" },
          { name: "from", param: "day__gte", kind: "date", label: "common.dateFrom" },
        ]}
        columns={[
          { key: "day", kind: "date" },
          { key: "currency", render: (row) => <CurrencyName code={row.currency} /> },
          { key: "rate", render: (row) => <RateText value={row.rate} /> },
          { key: "source", kind: "enum", enumGroup: "fxSource" },
        ]}
        fields={[
          { name: "currency", kind: "currency", required: true },
          { name: "day", kind: "date", required: true },
          { name: "rate", kind: "decimal", required: true, hint: "page.fxRates.rateHint" },
        ]}
        extraActions={(row) =>
          !canManage ? null : isOfficial(row) ? (
            <span
              className="inline-grid size-9 place-items-center text-muted-foreground"
              title={t("page.fxRates.officialLocked")}
              aria-label={t("page.fxRates.officialLocked")}
              role="img"
            >
              <Lock className="size-4" />
            </span>
          ) : (
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("common.edit")}
                onClick={() => setEditing(row)}
              >
                <Pencil />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("common.delete")}
                onClick={() => setDeleting(row)}
              >
                <Trash2 className="text-destructive" />
              </Button>
            </>
          )
        }
      >
        <CurrentRates />
      </CrudPage>
      {editing ? (
        <FormDialog
          open
          onOpenChange={(open) => !open && setEditing(null)}
          title={`${t("nav.fxRates")} — ${editing.currency ?? ""}`}
          fields={EDIT_FIELDS}
          source={editing}
          mode="patch"
          onSubmit={async (body) => {
            if (Object.keys(body).length > 0) {
              await update.mutateAsync({
                id: String(editing.id),
                body: body as PatchOf<"fx-rates">,
              });
            }
            toast.success(t("common.saved"));
            setEditing(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("common.deleteConfirmTitle")}
        description={t("common.deleteConfirmText")}
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={async () => {
          if (deleting) await remove.mutateAsync(String(deleting.id));
          toast.success(t("common.deleted"));
        }}
      />
    </>
  );
}
