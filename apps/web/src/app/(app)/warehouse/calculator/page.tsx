"use client";

import { useMutation } from "@tanstack/react-query";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { Money, Num } from "@/components/data/display";
import { Button } from "@/components/ui/button";
import { Checkbox, Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  Field,
  PageHeader,
} from "@/components/ui/misc";
import { InlineError } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { isDecimal, normalizeDecimalInput } from "@/lib/decimal";
import { getUiLang } from "@/lib/uiContext";

const norm = (v: string) => normalizeDecimalInput(v, getUiLang()) ?? v.trim();

export default function StoneCalculatorPage() {
  const { t, te } = useI18n();
  const [area, setArea] = React.useState("");
  const [thickness, setThickness] = React.useState("3");
  const [density, setDensity] = React.useState("");
  const [sku, setSku] = React.useState("");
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
    if (ok) calc.mutate();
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
              <Field label={t("field.sku")} htmlFor="sku" hint={t("page.calculator.skuHint")}>
                <Input id="sku" value={sku} onChange={(e) => setSku(e.target.value)} />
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
              <p className="text-sm text-muted-foreground">{t("page.calculator.empty")}</p>
            ) : (
              <DescList
                items={[
                  { label: t("page.calculator.kgPerM2"), value: <Num value={r.kg_per_m2} /> },
                  { label: t("page.calculator.weight"), value: <Num value={r.weight_kg} /> },
                  { label: t("page.calculator.pallets"), value: r.pallets },
                  {
                    label: t("page.calculator.vehicle"),
                    value: r.vehicle ? `${te("vehicle", r.vehicle)} × ${r.vehicles_needed}` : "—",
                  },
                  ...(isExport
                    ? [{ label: t("page.calculator.containers"), value: r.containers }]
                    : []),
                  ...Object.entries(r.price ?? {}).map(([k, v]) => ({
                    label: t("page.calculator.priceFrom", { currency: k }),
                    value: <Money value={v} currency={k} />,
                  })),
                ]}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
