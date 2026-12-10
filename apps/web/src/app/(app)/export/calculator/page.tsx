"use client";

import { useMutation } from "@tanstack/react-query";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { Money, Num } from "@/components/data/display";
import { EntityPicker } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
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
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useI18n } from "@/i18n/I18nProvider";
import { countryOptions } from "@/lib/countries";
import { isDecimal, normalizeDecimalInput } from "@/lib/decimal";
import { getUiLang } from "@/lib/uiContext";

const COUNTRY_RE = /^[A-Z]{2}$/;
const norm = (v: string) => normalizeDecimalInput(v, getUiLang()) ?? v.trim();

export default function ExportCalculatorPage() {
  const { t, tx, lang } = useI18n();
  const countries = React.useMemo(() => countryOptions(lang), [lang]);
  const [product, setProduct] = React.useState<string | null>(null);
  const [area, setArea] = React.useState("");
  const [thickness, setThickness] = React.useState("");
  const [country, setCountry] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);

  const calc = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/api/v1/export/price", {
          body: {
            product_id: product as string,
            area_m2: norm(area),
            destination_country: country.trim().toUpperCase(),
            thickness_cm: thickness ? norm(thickness) : null,
          },
        }),
      ),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const ok =
      Boolean(product) &&
      isDecimal(norm(area)) &&
      (!thickness || isDecimal(norm(thickness))) &&
      COUNTRY_RE.test(country.trim().toUpperCase());
    setInvalid(!ok);
    if (ok) calc.mutate();
  }

  const r = calc.data;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("nav.exportCalculator")}
        description={t("page.exportCalc.description")}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardContent>
            <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
              <Field
                label={t("field.product_id")}
                htmlFor="ex-product"
                required
                className="sm:col-span-2"
              >
                <EntityPicker
                  id="ex-product"
                  resource="products"
                  value={product}
                  onChange={(v) => setProduct(v)}
                />
              </Field>
              <Field label={t("page.calculator.area")} htmlFor="ex-area" required>
                <Input
                  id="ex-area"
                  inputMode="decimal"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                />
              </Field>
              <Field
                label={t("page.calculator.thickness")}
                htmlFor="ex-thickness"
                hint={t("page.exportCalc.thicknessHint")}
              >
                <Input
                  id="ex-thickness"
                  inputMode="decimal"
                  value={thickness}
                  onChange={(e) => setThickness(e.target.value)}
                />
              </Field>
              <Field label={t("field.destination_country")} htmlFor="ex-country" required>
                {/* Davlat nomi bilan tanlanadi (2 harfli kodni yodlash shart emas) */}
                <Select
                  id="ex-country"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                >
                  <option value="">{t("common.choose")}</option>
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </Select>
              </Field>
              {invalid ? (
                <p className="text-sm text-destructive sm:col-span-2" role="alert">
                  {t("page.exportCalc.invalid")}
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
          {!r ? (
            <CardContent>
              <p className="text-sm text-muted-foreground">{t("page.calculator.empty")}</p>
            </CardContent>
          ) : (
            <>
              <CardContent>
                <DescList
                  items={[
                    { label: t("field.product_id"), value: r.product },
                    { label: t("page.calculator.area"), value: <Num value={r.area_m2} /> },
                    { label: t("page.calculator.containers"), value: r.containers },
                    {
                      label: t("page.exportCalc.factory"),
                      value: <Money value={r.components_per_m2.factory} currency={r.currency} />,
                    },
                    {
                      label: t("page.exportCalc.packaging"),
                      value: <Money value={r.components_per_m2.packaging} currency={r.currency} />,
                    },
                    {
                      label: t("page.exportCalc.freight"),
                      value: <Money value={r.components_per_m2.freight} currency={r.currency} />,
                    },
                    {
                      label: t("page.exportCalc.insurance"),
                      value: <Money value={r.components_per_m2.insurance} currency={r.currency} />,
                    },
                  ]}
                />
              </CardContent>
              <Table>
                <THead>
                  <tr>
                    <TH>{t("page.exportCalc.variant")}</TH>
                    <TH className="text-right">{t("page.exportCalc.perM2")}</TH>
                    <TH className="text-right">{t("page.exportCalc.total")}</TH>
                  </tr>
                </THead>
                <TBody>
                  {r.variants.map((v) => (
                    <TR key={v.code}>
                      <TD>
                        <span className="font-mono text-xs">{v.code}</span>{" "}
                        {tx(`page.exportCalc.variant.${v.code}`, undefined, v.label)}
                      </TD>
                      <TD className="text-right">
                        <Money value={v.per_m2} currency={r.currency} />
                      </TD>
                      <TD className="text-right font-medium">
                        <Money value={v.total} currency={r.currency} />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
