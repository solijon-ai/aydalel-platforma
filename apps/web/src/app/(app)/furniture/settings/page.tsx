"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Trash2 } from "lucide-react";
import * as React from "react";
import { request } from "@/api/client";
import type { FurnitureSettings, NasiyaProvider } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Money } from "@/components/data/display";
import type { FormField, FormValues } from "@/components/data/fields";
import { ConfirmDialog, ResourceForm } from "@/components/data/Form";
import { CodeRefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  Field,
  PageHeader,
} from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { FURNITURE_PAYMENTS, NASIYA_PROVIDERS } from "@/features/furniture";
import { useI18n } from "@/i18n/I18nProvider";
import { CURRENCIES } from "@/lib/enums";

const SETTINGS_KEY = ["furniture", "settings"] as const;
const NASIYA_KEY = ["furniture", "nasiya"] as const;

const FIELDS: FormField[] = [
  { name: "waste_pct", kind: "decimal", required: true, hint: "page.furnitureSettings.wasteHint" },
  { name: "kerf_mm", kind: "int", required: true, hint: "page.furnitureSettings.kerfHint" },
  { name: "trim_mm", kind: "int", required: true, hint: "page.furnitureSettings.trimHint" },
  { name: "edge_price_per_m", kind: "decimal", hint: "page.furnitureSettings.edgeHint" },
  {
    name: "labour_pct",
    kind: "decimal",
    required: true,
    hint: "page.furnitureSettings.labourHint",
  },
  {
    name: "rounding",
    kind: "decimal",
    required: true,
    hint: "page.furnitureSettings.roundingHint",
  },
  {
    name: "currency",
    kind: "select",
    options: CURRENCIES,
    optionLabels: Object.fromEntries(CURRENCIES.map((c) => [c, c])),
    hint: "page.furnitureSettings.currencyHint",
  },
  {
    name: "price_list",
    kind: "ref",
    ref: { resource: "price-lists", valueKey: "code" },
    hint: "page.furnitureSettings.priceListHint",
  },
  {
    name: "task_due_minutes",
    kind: "int",
    required: true,
    hint: "page.furnitureSettings.taskDueHint",
  },
  {
    name: "payment_methods",
    kind: "tags",
    required: true,
    options: FURNITURE_PAYMENTS,
    enumGroup: "furniturePayment",
    hint: "page.furnitureSettings.paymentHint",
    wide: true,
  },
  // Saytdagi "N so'm/oy" satri — `installment` obyekti formada tekis maydonlarga yoyiladi
  {
    name: "installment_enabled",
    kind: "bool",
    label: "page.furnitureSettings.installmentEnabled",
    hint: "page.furnitureSettings.installmentHint",
    wide: true,
  },
  {
    name: "installment_months",
    kind: "int",
    required: true,
    label: "page.furnitureSettings.installmentMonths",
  },
  {
    name: "installment_markup_percent",
    kind: "decimal",
    required: true,
    label: "field.markup_percent",
  },
];

/** Sozlama → forma qiymatlari (bo'lib to'lash bloki tekis maydonlarga). */
function settingsToForm(data: FurnitureSettings): FormValues {
  return {
    ...data,
    installment_enabled: data.installment?.enabled ?? true,
    installment_months: data.installment?.months ?? 12,
    installment_markup_percent: data.installment?.markup_percent ?? "0",
  };
}

/** Forma → PUT tanasi: to'liq sozlama, `installment` qayta yig'iladi (boshqa maydonlar saqlanadi). */
function formToSettings(body: FormValues): FormValues {
  const {
    installment_enabled: enabled,
    installment_months: months,
    installment_markup_percent: markup,
    ...rest
  } = body;
  return {
    ...rest,
    installment: { enabled: Boolean(enabled), months, markup_percent: markup },
  };
}

/** Hisob parametrlari: chiqindi %, arra qalinligi, ish haqi %, yaxlitlash, to'lov usullari. */
function SettingsCard() {
  const { t, te } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const canManage = can("furniture.manage");
  const query = useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: () => request<FurnitureSettings>("GET", "/furniture/settings"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("page.furnitureSettings.calcTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Spinner />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : canManage ? (
          <ResourceForm
            // Saqlangandan keyin forma serverdagi (normallashgan) qiymatlardan qayta ochiladi
            key={JSON.stringify(query.data)}
            fields={FIELDS}
            source={settingsToForm(query.data)}
            mode="create"
            submitLabel={t("common.save")}
            onSubmit={async (body) => {
              // PUT — to'liq sozlama: bo'sh qoldirilgan ixtiyoriy maydon standart qiymatga qaytadi
              const saved = await request<FurnitureSettings>("PUT", "/furniture/settings", {
                body: formToSettings(body),
              });
              qc.setQueryData(SETTINGS_KEY, saved);
              toast.success(t("common.saved"));
            }}
          />
        ) : (
          <DescList
            items={[
              { label: t("field.waste_pct"), value: `${query.data.waste_pct ?? "—"}%` },
              { label: t("field.kerf_mm"), value: query.data.kerf_mm ?? "—" },
              { label: t("field.trim_mm"), value: query.data.trim_mm ?? "—" },
              {
                label: t("field.edge_price_per_m"),
                value: query.data.edge_price_per_m ? (
                  <Money value={query.data.edge_price_per_m} currency={query.data.currency} />
                ) : (
                  "—"
                ),
              },
              { label: t("field.labour_pct"), value: `${query.data.labour_pct ?? "—"}%` },
              { label: t("field.rounding"), value: query.data.rounding ?? "—" },
              { label: t("field.currency"), value: query.data.currency ?? "—" },
              {
                label: t("field.price_list"),
                value: <CodeRefName resource="price-lists" code={query.data.price_list ?? null} />,
              },
              { label: t("field.task_due_minutes"), value: query.data.task_due_minutes ?? "—" },
              {
                label: t("page.furnitureSettings.installmentTitle"),
                value: query.data.installment?.enabled
                  ? `${query.data.installment.months} × (${query.data.installment.markup_percent}%)`
                  : t("common.no"),
              },
              {
                label: t("field.payment_methods"),
                value: (query.data.payment_methods ?? [])
                  .map((m) => te("furniturePayment", m))
                  .join(", "),
              },
            ]}
          />
        )}
      </CardContent>
    </Card>
  );
}

/** Bitta Nasiya provayderi: holat, yangi kalitlar (faqat yoziladi) va kalitlarni o'chirish. */
function NasiyaProviderCard({
  provider,
  configured,
}: {
  provider: (typeof NASIYA_PROVIDERS)[number];
  configured: boolean;
}) {
  const { t, te } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [value, setValue] = React.useState("");
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: NASIYA_KEY });

  const save = useMutation({
    mutationFn: () =>
      request<void>("PUT", `/furniture/nasiya/${provider}`, {
        body: { credentials: value.trim() },
      }),
    onSuccess: async () => {
      setValue("");
      await refresh();
      toast.success(t("common.saved"));
    },
  });
  const remove = useMutation({
    mutationFn: () => request<void>("DELETE", `/furniture/nasiya/${provider}`),
    onSuccess: async () => {
      await refresh();
      toast.success(t("page.furnitureSettings.nasiyaRemoved"));
    },
  });

  const inputId = `nasiya-${provider}`;
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{te("furniturePayment", provider)}</span>
        <Badge tone={configured ? "success" : "default"}>
          {t(
            configured
              ? "page.furnitureSettings.nasiyaConfigured"
              : "page.furnitureSettings.nasiyaMissing",
          )}
        </Badge>
      </div>
      <form
        className="flex flex-col gap-3"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) save.mutate();
        }}
      >
        <Field
          label={t(
            configured
              ? "page.furnitureSettings.nasiyaReplace"
              : "page.furnitureSettings.nasiyaEnter",
          )}
          htmlFor={inputId}
          hint={t("page.furnitureSettings.nasiyaHint")}
        >
          {/* Qiymat hech qachon qaytarilmaydi va ko'rsatilmaydi: maydon doim bo'sh ochiladi */}
          <Input
            id={inputId}
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            className="font-mono"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
        <InlineError error={save.error ?? remove.error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending} disabled={!value.trim()}>
            <KeyRound />
            {t("common.save")}
          </Button>
          {configured ? (
            <Button variant="outline" onClick={() => setConfirmRemove(true)}>
              <Trash2 />
              {t("page.furnitureSettings.nasiyaRemove")}
            </Button>
          ) : null}
        </div>
      </form>
      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title={t("page.furnitureSettings.nasiyaRemove")}
        description={t("page.furnitureSettings.nasiyaRemoveText")}
        confirmLabel={t("page.furnitureSettings.nasiyaRemove")}
        destructive
        onConfirm={() => remove.mutateAsync()}
      />
    </div>
  );
}

/** Nasiya (bo'lib to'lash) merchant kalitlari — faqat `integrations.manage` bilan. */
function NasiyaCard() {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: NASIYA_KEY,
    queryFn: () => request<NasiyaProvider[]>("GET", "/furniture/nasiya"),
  });
  const configured = (p: string) => Boolean(query.data?.find((x) => x.provider === p)?.configured);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("page.furnitureSettings.nasiyaTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t("page.furnitureSettings.nasiyaText")}</p>
        {query.isPending ? (
          <Spinner />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          NASIYA_PROVIDERS.map((p) => (
            <NasiyaProviderCard key={p} provider={p} configured={configured(p)} />
          ))
        )}
      </CardContent>
    </Card>
  );
}

export default function FurnitureSettingsPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  return (
    <div>
      <PageHeader
        title={t("nav.furnitureSettings")}
        description={t("page.furnitureSettings.description")}
      />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <SettingsCard />
        {can("integrations.manage") ? <NasiyaCard /> : null}
      </div>
    </div>
  );
}
