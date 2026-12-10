"use client";

import { useMutation } from "@tanstack/react-query";
import { Container, Layers, Package, Scale, Truck, type LucideIcon } from "lucide-react";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { Money, Num } from "@/components/data/display";
import { EntityPicker } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, Field, PageHeader } from "@/components/ui/misc";
import { EmptyState, InlineError } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { isDecimal, normalizeDecimalInput } from "@/lib/decimal";
import { formatNumber } from "@/lib/money";
import { getUiLang } from "@/lib/uiContext";

const norm = (v: string) => normalizeDecimalInput(v, getUiLang()) ?? v.trim();

function ResultTile({
  icon: Icon,
  tone,
  label,
  children,
  wide,
}: {
  icon: LucideIcon;
  tone: string;
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={
        "flex animate-fade-up flex-col gap-2 rounded-2xl border p-4 " +
        (wide ? "sm:col-span-2" : "")
      }
      style={{
        background: `color-mix(in oklch, var(${tone}) 8%, var(--color-card))`,
        borderColor: `color-mix(in oklch, var(${tone}) 28%, transparent)`,
      }}
    >
      <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <span
          aria-hidden
          className="grid size-8 place-items-center rounded-lg text-white"
          style={{ background: `var(${tone})` }}
        >
          <Icon className="size-4" />
        </span>
        {label}
      </span>
      <span className="font-display text-2xl font-bold tabular-nums">{children}</span>
    </div>
  );
}

export default function StoneCalculatorPage() {
  const { t, te, lang } = useI18n();
  const [area, setArea] = React.useState("");
  const [thickness, setThickness] = React.useState("3");
  const [density, setDensity] = React.useState("");
  const [productId, setProductId] = React.useState<string | null>(null);
  const [sku, setSku] = React.useState("");
  // Narx so'ralgan (mahsulot tanlangan) hisob — natijada narx bo'lmasa, sababi ko'rsatiladi
  const [priced, setPriced] = React.useState(false);
  const [isExport, setIsExport] = React.useState(false);
  const [invalid, setInvalid] = React.useState(false);

  const calc = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/api/v1/tools/stone-calculator", {
          body: {
            area_m2: norm(area),
            thickness_cm: norm(thickness),
            density_t_m3: density ? norm(density) : null,
            sku: sku || null,
            export: isExport,
          },
        }),
      ),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const ok =
      isDecimal(norm(area)) && isDecimal(norm(thickness)) && (!density || isDecimal(norm(density)));
    setInvalid(!ok);
    if (ok) {
      setPriced(Boolean(sku));
      calc.mutate();
    }
  }

  const r = calc.data;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.calculator")} description={t("page.calculator.description")} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent>
            <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
              <Field label={t("page.calculator.area")} htmlFor="area" required>
                <Input
                  id="area"
                  inputMode="decimal"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                />
              </Field>
              <Field label={t("page.calculator.thickness")} htmlFor="thickness" required>
                <Input
                  id="thickness"
                  inputMode="decimal"
                  value={thickness}
                  onChange={(e) => setThickness(e.target.value)}
                />
              </Field>
              <Field
                label={t("page.calculator.density")}
                htmlFor="density"
                hint={t("page.calculator.densityHint")}
              >
                <Input
                  id="density"
                  inputMode="decimal"
                  value={density}
                  onChange={(e) => setDensity(e.target.value)}
                />
              </Field>
              <Field
                label={t("page.calculator.product")}
                htmlFor="calc-product"
                hint={t("page.calculator.productHint")}
              >
                {/* Ro'yxatdan qidirib tanlanadi (SKU qo'lda yozilmaydi); hisob SKU bo'yicha */}
                <EntityPicker
                  id="calc-product"
                  resource="products"
                  params={{ active: true }}
                  value={productId}
                  onChange={(v, row) => {
                    setProductId(v);
                    setSku(typeof row?.sku === "string" ? row.sku : "");
                  }}
                />
              </Field>
              <Checkbox
                className="sm:col-span-2"
                checked={isExport}
                onChange={(e) => setIsExport(e.target.checked)}
                label={t("page.calculator.export")}
              />
              {invalid ? (
                <p className="text-sm text-destructive sm:col-span-2" role="alert">
                  {t("form.invalidNumber")}
                </p>
              ) : null}
              <div className="sm:col-span-2">
                <InlineError error={calc.error} />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" loading={calc.isPending}>
                  {t("page.calculator.calculate")}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("page.calculator.result")}</CardTitle>
          </CardHeader>
          <CardContent>
            {!r ? (
              <EmptyState
                size="sm"
                icon={Truck}
                title={t("page.calculator.result")}
                description={t("page.calculator.empty")}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <ResultTile
                  icon={Scale}
                  tone="--color-brand"
                  label={t("page.calculator.weight")}
                  wide
                >
                  <Num value={r.weight_kg} />
                </ResultTile>
                <ResultTile
                  icon={Layers}
                  tone="--color-tone-violet"
                  label={t("page.calculator.kgPerM2")}
                >
                  <Num value={r.kg_per_m2} />
                </ResultTile>
                <ResultTile
                  icon={Package}
                  tone="--color-tone-amber"
                  label={t("page.calculator.pallets")}
                >
                  {r.pallets}
                </ResultTile>
                <ResultTile
                  icon={Truck}
                  tone="--color-tone-sky"
                  label={t("page.calculator.vehicle")}
                >
                  {r.vehicle ? `${te("vehicle", r.vehicle)} × ${r.vehicles_needed}` : "—"}
                </ResultTile>
                {isExport ? (
                  <ResultTile
                    icon={Container}
                    tone="--color-tone-teal"
                    label={t("page.calculator.containers")}
                  >
                    {r.containers}
                  </ResultTile>
                ) : null}
                {Object.entries(r.price ?? {}).length > 0 ? (
                  <div className="flex flex-col gap-3 rounded-2xl border bg-muted/40 p-4 sm:col-span-2">
                    {Object.entries(r.price ?? {}).map(([currency, total]) => (
                      <div key={currency} className="grid gap-2 sm:grid-cols-2">
                        <span className="flex flex-col text-sm">
                          <span className="text-muted-foreground">
                            {t("page.calculator.unitPrice")}
                          </span>
                          <Money
                            value={r.unit_price?.[currency]}
                            currency={currency}
                            className="font-display text-lg font-semibold tabular-nums"
                          />
                        </span>
                        <span className="flex flex-col text-sm sm:items-end">
                          <span className="text-muted-foreground">
                            {t("page.calculator.totalPrice")} ({formatNumber(r.area_m2, lang)} m²)
                          </span>
                          <Money
                            value={total}
                            currency={currency}
                            className="font-display text-2xl font-bold tabular-nums"
                          />
                        </span>
                      </div>
                    ))}
                  </div>
                ) : priced ? (
                  <p className="text-sm text-muted-foreground sm:col-span-2">
                    {t("page.calculator.noPrice")}
                  </p>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
