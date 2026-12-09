"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Tag } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { useResourceAll, useResourceItem, useResourceList } from "@/api/hooks";
import type { PriceList, S } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { DataTable } from "@/components/data/CrudPage";
import { LocalizedText, Money } from "@/components/data/display";
import type { FormField } from "@/components/data/fields";
import { FormDialog } from "@/components/data/Form";
import { KeyThumb } from "@/components/data/Photos";
import { Button } from "@/components/ui/button";
import {
  BackLink,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
} from "@/components/ui/misc";
import { EmptyState, ErrorState, LoadMore, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { LoadMoreRow } from "@/components/data/ListState";
import { useI18n } from "@/i18n/I18nProvider";
import { localized } from "@/lib/utils";

export default function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useI18n();
  const { can, canViewMargin, hasModule } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const product = useResourceItem("products", id);
  const priceLists = useResourceAll("price-lists");
  const prices = useResourceAll("prices", { product_id: id });
  const history = useResourceList("price-history", { product_id: id }, { limit: 20 });
  const costs = useResourceList(
    "product-costs",
    { product_id: id },
    { enabled: canViewMargin, limit: 20 },
  );
  const stock = useResourceList(
    "stock-batches",
    { product_id: id },
    { enabled: hasModule("warehouse") && can("stock.read"), limit: 20 },
  );
  const [setting, setSetting] = React.useState<PriceList | null>(null);

  const priceFields = React.useMemo<FormField[]>(
    () => [
      { name: "amount", kind: "decimal", required: true },
      ...(canViewMargin
        ? [
            {
              name: "min_price",
              kind: "decimal" as const,
              hint: "page.product.minPriceHint" as const,
            },
          ]
        : []),
      { name: "reason", kind: "textarea", hint: "page.product.reasonHint" },
    ],
    [canViewMargin],
  );

  if (product.isPending) return <Spinner />;
  if (product.isError)
    return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;
  const p = product.data;
  const priceByList = new Map((prices.data ?? []).map((x) => [x.price_list_id, x]));

  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/catalog/products" label={t("nav.products")} />
      <PageHeader title={localized(p.name, lang)} description={p.sku ?? undefined} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>{t("common.details")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {p.photo_keys?.length ? (
              <ul className="grid grid-cols-3 gap-2">
                {p.photo_keys.map((key) => (
                  <li key={key}>
                    <KeyThumb fileKey={key} className="aspect-square h-auto w-full" />
                  </li>
                ))}
              </ul>
            ) : null}
            <DescList
              items={[
                { label: t("field.sku"), value: p.sku },
                { label: t("field.category"), value: p.category ?? "—" },
                { label: t("field.unit_code"), value: p.unit_code },
                ...Object.entries(p.attributes ?? {}).map(([k, v]) => ({
                  label: k,
                  value: Array.isArray(v) ? v.join(", ") : String(v),
                })),
                { label: t("field.description"), value: <LocalizedText value={p.description} /> },
                {
                  label: t("field.is_public"),
                  value: p.is_public ? t("common.yes") : t("common.no"),
                },
                { label: t("field.active"), value: p.active ? t("common.yes") : t("common.no") },
              ]}
            />
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t("page.product.prices")}</CardTitle>
          </CardHeader>
          {priceLists.isPending || prices.isPending ? (
            <Spinner />
          ) : priceLists.isError ? (
            <ErrorState error={priceLists.error} />
          ) : (priceLists.data ?? []).length === 0 ? (
            <EmptyState title={t("page.product.noPriceLists")} />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>{t("field.price_list_id")}</TH>
                  <TH className="text-right">{t("field.amount")}</TH>
                  {canViewMargin ? <TH className="text-right">{t("field.min_price")}</TH> : null}
                  <TH className="w-px" />
                </tr>
              </THead>
              <TBody>
                {(priceLists.data ?? []).map((pl) => {
                  const price = priceByList.get(pl.id);
                  return (
                    <TR key={pl.id}>
                      <TD>
                        {localized(pl.name, lang, pl.code ?? "")}
                        {pl.is_default ? (
                          <span className="ml-1 text-xs text-muted-foreground">
                            ({t("page.product.default")})
                          </span>
                        ) : null}
                      </TD>
                      <TD className="text-right">
                        <Money value={price?.amount} currency={price?.currency ?? pl.currency} />
                      </TD>
                      {canViewMargin ? (
                        <TD className="text-right">
                          <Money
                            value={price?.min_price}
                            currency={price?.currency ?? pl.currency}
                          />
                        </TD>
                      ) : null}
                      <TD>
                        {can("prices.manage") ? (
                          <Button variant="outline" size="sm" onClick={() => setSetting(pl)}>
                            <Tag />
                            {t("page.product.setPrice")}
                          </Button>
                        ) : null}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("nav.priceHistory")}</CardTitle>
        </CardHeader>
        {history.isPending ? (
          <Spinner />
        ) : history.isError ? (
          <ErrorState error={history.error} />
        ) : history.items.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <DataTable
              rows={history.items}
              columns={[
                { key: "created_at", kind: "datetime" },
                { key: "price_list_id", kind: "ref", ref: "price-lists" },
                { key: "old_amount", kind: "money", currencyKey: "currency" },
                { key: "new_amount", kind: "money", currencyKey: "currency" },
                { key: "change_pct", kind: "ratio" },
                { key: "created_by", kind: "member" },
              ]}
            />
            <LoadMore {...history} />
          </>
        )}
        <LoadMoreRow list={history} />
      </Card>

      {canViewMargin ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("nav.productCosts")}</CardTitle>
            <Button asChild variant="outline" size="sm">
              <Link href="/catalog/costs">{t("common.manage")}</Link>
            </Button>
          </CardHeader>
          {costs.isPending ? (
            <Spinner />
          ) : costs.isError ? (
            <ErrorState error={costs.error} onRetry={() => void costs.refetch()} className="py-6" />
          ) : costs.items.length === 0 ? (
            <EmptyState />
          ) : (
            <DataTable
              rows={costs.items}
              columns={[
                { key: "valid_from", kind: "date" },
                { key: "cost_price", kind: "money", currencyKey: "currency" },
                { key: "source" },
                { key: "batch_ref", kind: "mono" },
              ]}
            />
          )}
          <LoadMoreRow list={costs} />
        </Card>
      ) : null}

      {hasModule("warehouse") && can("stock.read") ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("nav.stock")}</CardTitle>
          </CardHeader>
          {stock.isPending ? (
            <Spinner />
          ) : stock.isError ? (
            <ErrorState error={stock.error} onRetry={() => void stock.refetch()} className="py-6" />
          ) : stock.items.length === 0 ? (
            <EmptyState />
          ) : (
            <DataTable
              rows={stock.items}
              columns={[
                { key: "batch_code", kind: "mono" },
                { key: "grade" },
                { key: "location" },
                { key: "quantity", kind: "decimal" },
                { key: "reserved", kind: "decimal" },
                { key: "unit_code", kind: "codeRef", ref: "units" },
              ]}
            />
          )}
          <LoadMoreRow list={stock} />
        </Card>
      ) : null}

      {setting ? (
        <FormDialog
          open
          onOpenChange={(v) => !v && setSetting(null)}
          title={`${t("page.product.setPrice")}: ${localized(setting.name, lang)}`}
          fields={priceFields}
          source={{
            amount: priceByList.get(setting.id)?.amount ?? "",
            min_price: priceByList.get(setting.id)?.min_price ?? "",
          }}
          mode="create"
          submitLabel={t("common.save")}
          onSubmit={async (body) => {
            const res = await unwrap(
              api.PUT("/api/v1/prices", {
                body: {
                  ...(body as Omit<S["PriceSetIn"], "price_list_id" | "product_id">),
                  price_list_id: setting.id,
                  product_id: id,
                },
              }),
            );
            await qc.invalidateQueries({ queryKey: ["prices"] });
            await qc.invalidateQueries({ queryKey: ["price-history"] });
            if (res.status === "pending_approval") toast.info(t("page.product.pendingApproval"));
            else if (res.status === "unchanged") toast.info(t("page.product.unchanged"));
            else toast.success(t("page.product.applied"));
            setSetting(null);
          }}
        />
      ) : null}
    </div>
  );
}
