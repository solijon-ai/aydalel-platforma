import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import type { StoneCalcOut } from "../api/types";
import { Screen } from "../components/nav";
import { Chip, ErrorBox, Field, FieldGroup, MainButton, Money, Section } from "../components/ui";
import { useI18n } from "../i18n";
import { divPow10, formatNumber, isPositive, normalizeDecimalInput } from "../lib/money";

const THICKNESS = ["1.8", "2", "3", "4", "5", "6", "8"];

/** Og'irlik va mashina kalkulyatori (7.9): m² × qalinlik → kg, paddon, mashina, konteyner. */
export default function Calculator() {
  const { t, tc, lang } = useI18n();
  const [area, setArea] = useState("");
  const [thickness, setThickness] = useState("3");
  const [exportMode, setExportMode] = useState(false);
  const calc = useMutation({
    mutationFn: (body: { area_m2: string; thickness_cm: string; export: boolean }) =>
      api.post<StoneCalcOut>("/tools/stone-calculator", body),
  });
  const a = normalizeDecimalInput(area);
  const th = normalizeDecimalInput(thickness);
  const valid = Boolean(a && th && isPositive(a) && isPositive(th));
  // Natija faqat o'zi hisoblangan kiritmalar uchun ko'rsatiladi: maydon o'zgarsa eski natija
  // (boshqa m² uchun) ekranda qolib, chalg'itmaydi.
  const current =
    calc.variables !== undefined &&
    calc.variables.area_m2 === a &&
    calc.variables.thickness_cm === th &&
    calc.variables.export === exportMode;
  const r = current ? calc.data : undefined;
  const price = (r?.price ?? {}) as Record<string, unknown>;
  const priceAmount = typeof price.amount === "string" ? price.amount : null;
  const priceCurrency = typeof price.currency === "string" ? price.currency : null;

  return (
    <Screen title={t("more.calculator")} back="/more">
      <Field label={t("calc.area")}>
        <input
          className="input input-big"
          inputMode="decimal"
          autoFocus
          placeholder="0"
          value={area}
          onChange={(e) => setArea(e.target.value)}
        />
      </Field>
      <FieldGroup label={t("calc.thickness")}>
        <div className="chips wrap">
          {THICKNESS.map((v) => (
            <Chip key={v} active={thickness === v} onClick={() => setThickness(v)}>
              {formatNumber(v, lang, 1)}
            </Chip>
          ))}
        </div>
        <input
          className="input"
          inputMode="decimal"
          aria-label={t("calc.thickness")}
          value={thickness}
          onChange={(e) => setThickness(e.target.value)}
        />
      </FieldGroup>
      <div className="chips">
        <Chip active={!exportMode} onClick={() => setExportMode(false)}>
          {t("calc.domestic")}
        </Chip>
        <Chip active={exportMode} onClick={() => setExportMode(true)}>
          {t("calc.export")}
        </Chip>
      </div>

      {current && calc.error && <ErrorBox error={calc.error} />}
      {r && (
        <Section title={t("calc.result")}>
          <div className="kv">
            <span className="muted">{t("calc.kg_per_m2")}</span>
            <span>{t("unit.kg", { n: formatNumber(r.kg_per_m2, lang) })}</span>
          </div>
          <div className="kv">
            <span className="muted">{t("calc.weight")}</span>
            <span className="bold">
              {t("unit.kg", { n: formatNumber(r.weight_kg, lang, 0) })} (
              {t("unit.t", { n: formatNumber(divPow10(r.weight_kg, 3), lang, 2) })})
            </span>
          </div>
          <div className="kv">
            <span className="muted">{t("calc.pallets")}</span>
            <span>{r.pallets}</span>
          </div>
          {r.vehicle && (
            <div className="kv">
              <span className="muted">{t("calc.vehicle")}</span>
              <span>
                {t("calc.vehicle_count", {
                  name: tc("vehicle", r.vehicle),
                  count: r.vehicles_needed,
                })}
              </span>
            </div>
          )}
          {r.containers > 0 && (
            <div className="kv">
              <span className="muted">{t("calc.containers")}</span>
              <span>{r.containers}</span>
            </div>
          )}
          {priceAmount && (
            <div className="kv">
              <span className="muted">{t("calc.price")}</span>
              <Money value={priceAmount} currency={priceCurrency} />
            </div>
          )}
        </Section>
      )}
      <MainButton
        text={t("calc.calculate")}
        disabled={!valid}
        busy={calc.isPending}
        onClick={() => a && th && calc.mutate({ area_m2: a, thickness_cm: th, export: exportMode })}
      />
    </Screen>
  );
}
