"use client";

/**
 * "Mening mebelim" (`furniture` moduli): umumiy ro'yxatlar, shablon xatosi tafsiloti va
 * oldindan buyurtmadagi hisob nusxasi (`calc`) ko'rinishi.
 */
import * as React from "react";
import { isApiError } from "@/api/http";
import { Money, Num } from "@/components/data/display";
import { Alert } from "@/components/ui/alert";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useI18n } from "@/i18n/I18nProvider";
import { formatMoney } from "@/lib/money";
import { isRecord, localized } from "@/lib/utils";

export const FURNITURE_MATERIAL_KINDS = [
  "ldsp",
  "plywood",
  "mdf",
  "hdf",
  "chipboard",
  "worktop",
  "other",
] as const;

export const FURNITURE_TEMPLATE_KINDS = [
  "wardrobe",
  "kitchen",
  "table",
  "shelf",
  "dresser",
  "bed",
  "sofa",
  "armchair",
  "other",
] as const;

export const FURNITURE_CALC_MODES = ["sheet", "consult"] as const;
export const FURNITURE_PAYMENTS = ["cash", "uzum_nasiya", "alif_nasiya"] as const;
export const NASIYA_PROVIDERS = ["uzum_nasiya", "alif_nasiya"] as const;
export const FURNITURE_PREORDER_STATUSES = ["new", "in_progress", "ordered", "canceled"] as const;
export const NASIYA_STATUSES = [
  "requested",
  "queued",
  "submitted",
  "approved",
  "rejected",
  "manual",
  "error",
  "not_applicable",
] as const;

/** Worker hali ishlayotgan holat: sahifa javobni kutib turadi (qayta so'rash). */
export function nasiyaPending(status: string | null | undefined): boolean {
  return status === "queued";
}

/** Ariza yuborish mumkinmi (allaqachon yuborilgan/tasdiqlangan bo'lsa — yo'q). */
export function canSubmitNasiya(status: string | null | undefined): boolean {
  return !["queued", "submitted", "approved", "not_applicable"].includes(status ?? "");
}

/**
 * Server shablon xatosining tafsilotlari: `furniture.template_invalid` — noto'g'ri maydonlar
 * yo'li (`parts.0.w`), formula xatosi — detal kodi va sabab, so'rov validatsiyasi — maydonlar.
 * Matnning o'zi (tarjima qilingan) forma tepasida `InlineError` da chiqadi.
 */
export function templateErrorLines(error: unknown): string[] {
  if (!isApiError(error)) return [];
  const details = error.details;
  const lines: string[] = [];
  if (Array.isArray(details.errors)) {
    for (const path of details.errors) if (typeof path === "string") lines.push(path);
  }
  if (Array.isArray(details.fields)) {
    for (const item of details.fields) {
      if (isRecord(item) && typeof item.field === "string") {
        lines.push(typeof item.type === "string" ? `${item.field}: ${item.type}` : item.field);
      }
    }
  }
  for (const [key, value] of Object.entries(details)) {
    if (key === "errors" || key === "fields") continue;
    if (typeof value === "string" || typeof value === "number") lines.push(`${key}: ${value}`);
  }
  return lines;
}

export function TemplateErrorDetails({ error }: { error: unknown }) {
  const { t } = useI18n();
  const lines = templateErrorLines(error);
  if (lines.length === 0) return null;
  return (
    <Alert variant="warning" title={t("page.furnitureTemplates.errorWhere")}>
      <ul className="list-inside list-disc font-mono text-xs">
        {lines.map((line, i) => (
          <li key={i} className="break-all">
            {line}
          </li>
        ))}
      </ul>
    </Alert>
  );
}

type Row = Record<string, unknown>;

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/** Buyurtma vaqtidagi hisob nusxasi: materiallar (listlar), detallar, furnitura, ogohlantirishlar. */
export function CalcSnapshot({ calc, currency }: { calc: Row; currency: string | null }) {
  const { t, te, lang } = useI18n();
  const cur = currency ?? text(calc.currency);
  const materials = rows(calc.materials);
  const parts = rows(calc.parts);
  const extras = rows(calc.extras);
  const warnings = rows(calc.warnings);
  const name = (r: Row) => localized(r.name, lang, text(r.code));
  return (
    <div className="flex flex-col gap-4">
      {calc.price_complete === false ? (
        <Alert variant="warning">{t("page.furniturePreorder.priceIncomplete")}</Alert>
      ) : null}
      {warnings.length > 0 ? (
        <Alert variant="warning" title={t("page.furniturePreorder.warnings")}>
          <ul className="list-inside list-disc text-sm">
            {warnings.map((w, i) => (
              <li key={i}>
                {te("furnitureWarning", text(w.code))}
                {w.material || w.extra ? (
                  <span className="font-mono text-xs"> · {text(w.material ?? w.extra)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <section>
        <h3 className="mb-2 text-sm font-semibold">{t("page.furniturePreorder.materials")}</h3>
        {materials.length === 0 ? (
          <p className="text-sm text-muted-foreground">—</p>
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>{t("field.name")}</TH>
                <TH className="text-right">{t("page.furniturePreorder.sheets")}</TH>
                <TH className="text-right">{t("page.furniturePreorder.area")}</TH>
                <TH className="text-right">{t("page.furniturePreorder.utilization")}</TH>
                <TH className="text-right">{t("field.price")}</TH>
                <TH className="text-right">{t("field.total")}</TH>
              </tr>
            </THead>
            <TBody>
              {materials.map((m, i) => (
                <TR key={i}>
                  <TD>
                    {name(m)}{" "}
                    <span className="font-mono text-xs text-muted-foreground">{text(m.code)}</span>
                  </TD>
                  <TD className="text-right">
                    <Num value={text(m.sheets)} digits={0} />
                  </TD>
                  <TD className="text-right">
                    <Num value={text(m.parts_area_m2)} />
                  </TD>
                  <TD className="text-right tabular-nums">
                    {text(m.utilization_pct) ? `${text(m.utilization_pct)}%` : "—"}
                  </TD>
                  <TD className="text-right">
                    {m.unit_price ? <Money value={text(m.unit_price)} currency={cur} /> : "—"}
                  </TD>
                  <TD className="text-right">
                    {m.subtotal ? <Money value={text(m.subtotal)} currency={cur} /> : "—"}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      {parts.length > 0 ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold">
            {t("page.furniturePreorder.parts", { count: text(calc.parts_count) || parts.length })}
          </h3>
          <Table>
            <THead>
              <tr>
                <TH>{t("field.name")}</TH>
                <TH>{t("page.furniturePreorder.material")}</TH>
                <TH className="text-right">{t("page.furniturePreorder.size")}</TH>
                <TH className="text-right">{t("page.furniturePreorder.count")}</TH>
              </tr>
            </THead>
            <TBody>
              {parts.map((p, i) => (
                <TR key={i}>
                  <TD>{name(p)}</TD>
                  <TD className="font-mono text-xs">{text(p.material)}</TD>
                  <TD className="text-right tabular-nums">
                    {text(p.w)} × {text(p.h)}
                  </TD>
                  <TD className="text-right tabular-nums">{text(p.count)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </section>
      ) : null}

      {extras.length > 0 ? (
        <section>
          <h3 className="mb-2 text-sm font-semibold">{t("page.furniturePreorder.extras")}</h3>
          <Table>
            <TBody>
              {extras.map((e, i) => (
                <TR key={i}>
                  <TD>{name(e)}</TD>
                  <TD className="text-right tabular-nums">{text(e.count)}</TD>
                  <TD className="text-right">
                    {e.subtotal ? <Money value={text(e.subtotal)} currency={cur} /> : "—"}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </section>
      ) : null}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">{t("page.furniturePreorder.edge")}</dt>
        <dd className="tabular-nums">
          {text(calc.edge_m) || "—"} m
          {calc.edge_cost ? (
            <>
              {" · "}
              <Money value={text(calc.edge_cost)} currency={cur} />
            </>
          ) : null}
        </dd>
        <dt className="text-muted-foreground">{t("page.furniturePreorder.labour")}</dt>
        <dd>{calc.labour_cost ? <Money value={text(calc.labour_cost)} currency={cur} /> : "—"}</dd>
        <dt className="font-medium">{t("field.total")}</dt>
        <dd className="font-semibold">
          {calc.total ? <Money value={text(calc.total)} currency={cur} /> : "—"}
        </dd>
      </dl>
    </div>
  );
}

/** To'plam buyurtmasi nusxasi (`calc.mode == "collection"`): tanlangan mahsulotlar va jami. */
export function CollectionSnapshot({ calc, currency }: { calc: Row; currency: string | null }) {
  const { t, lang } = useI18n();
  const cur = currency ?? text(calc.currency);
  const lines = rows(calc.lines).filter((l) => Number(l.qty) > 0);
  const installment = isRecord(calc.installment) ? calc.installment : null;
  return (
    <div className="flex flex-col gap-3">
      {calc.price_complete === false ? (
        <Alert variant="warning">{t("page.furniturePreorder.priceIncomplete")}</Alert>
      ) : null}
      <h3 className="text-sm font-semibold">{t("page.furniturePreorder.setLines")}</h3>
      <Table>
        <THead>
          <tr>
            <TH>{t("field.name")}</TH>
            <TH className="text-right">{t("page.furniturePreorder.count")}</TH>
            <TH className="text-right">{t("page.furniturePreorder.unitPrice")}</TH>
            <TH className="text-right">{t("page.furniturePreorder.lineTotal")}</TH>
          </tr>
        </THead>
        <TBody>
          {lines.map((line, i) => (
            <TR key={i}>
              <TD>
                {text(line.name)}{" "}
                <span className="font-mono text-xs text-muted-foreground">{text(line.sku)}</span>
              </TD>
              <TD className="text-right tabular-nums">{text(line.qty)}</TD>
              <TD className="text-right">
                {line.unit_price ? <Money value={text(line.unit_price)} currency={cur} /> : "—"}
              </TD>
              <TD className="text-right">
                {line.line_total ? <Money value={text(line.line_total)} currency={cur} /> : "—"}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="font-medium">{t("field.total")}</dt>
        <dd className="font-semibold">
          {calc.total ? <Money value={text(calc.total)} currency={cur} /> : "—"}
        </dd>
        {installment ? (
          <>
            <dt className="text-muted-foreground">
              {t("page.furnitureSettings.installmentTitle")}
            </dt>
            <dd>
              {t("page.furnitureCollection.installment", {
                monthly: formatMoney(text(installment.monthly_payment), cur, lang),
                months: text(installment.months),
                total: formatMoney(text(installment.total), cur, lang),
              })}
            </dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}

/** `React.ReactNode` ga aylantirilgan o'lchamlar: "U 2000 × B 2400 × Ch 600". */
export function DimsText({ params }: { params: Record<string, number> | null | undefined }) {
  if (!params) return <>—</>;
  const { L, H, D } = params;
  return (
    <span className="tabular-nums">
      {[L, H, D].map((v) => (v === undefined ? "?" : String(v))).join(" × ")} mm
    </span>
  );
}
