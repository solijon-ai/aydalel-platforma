"use client";

import * as React from "react";
import { useResourceAll } from "@/api/hooks";
import { DateText } from "@/components/data/display";
import { MemberName, RefName } from "@/components/data/refs";
import { useI18n } from "@/i18n/I18nProvider";
import { formatNumber } from "@/lib/money";
import { localized } from "@/lib/utils";

type Values = Record<string, unknown> | null | undefined;

/** Texnik yoki foydalanuvchiga hech narsa demaydigan kalitlar — tarixda ko'rsatilmaydi. */
const HIDDEN = new Set([
  "id",
  "item_id",
  "deal_id",
  "tenant_id",
  "kind",
  "position",
  "client_ref",
  "sessions_revoked",
]);
const MEMBER_KEYS = new Set(["owner_id", "assignee_id", "created_by", "reserved_by", "to"]);
const REF_KEYS: Record<string, "contacts" | "companies" | "products" | "lead-sources"> = {
  contact_id: "contacts",
  company_id: "companies",
  product_id: "products",
  source_id: "lead-sources",
};
/** Ro'yxatdan tanlanadigan maydonlar — kod emas, tarjimasi ko'rsatiladi ("domestic" → "Ichki bozor"). */
const ENUM_KEYS: Record<string, string> = {
  market: "market",
  approval_status: "approvalStatus",
  // Kirish usuli: "tg" → "Telegram"
  method: "loginMethod",
  channel: "channelKind",
};
/** Vaqt (ISO) — sana va soat ko'rinishida. */
const DATE_KEYS = new Set(["due_at", "scheduled_at", "next_step_at", "expected_close_on"]);
/**
 * Belgi-kalitlar: "Tizim: Ha" o'rniga butun jumla ("Avtomatik yaratildi"). Qiymat `true` bo'lsa
 * ko'rsatiladi, aks holda yashirin.
 */
const FLAG_KEYS: Record<string, "history.systemCreated"> = { system: "history.systemCreated" };
const NUMBER_KEYS = new Set([
  "quantity",
  "unit_price",
  "discount_amount",
  "total",
  "amount",
  "gross_amount",
  "cost_price",
  "delivery_cost",
  "cashback_amount",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isEmpty(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  );
}

/**
 * Audit yozuvidagi o'zgarishlarni odam o'qiydigan ko'rinishda chiqaradi: maydon nomi tarjimada,
 * bosqich/sabab/xodim/mijoz — nomi bilan, summalar formatlangan; UUID va texnik kalitlar yashirin.
 * Eski qiymat bo'lsa "Bosqich: Narx taklifi (avval: Muzokara)" ko'rinishida.
 */
export function AuditChanges({
  oldValues,
  newValues,
  limit = 6,
}: {
  oldValues?: Values;
  newValues?: Values;
  limit?: number;
}) {
  const { tf, t, te, tx, lang } = useI18n();
  const keys = Object.keys(newValues ?? {}).filter(
    (k) => !HIDDEN.has(k) && !isEmpty((newValues ?? {})[k]),
  );
  const needStages = keys.includes("stage_id");
  const needReasons = keys.includes("lost_reason_id");
  const stages = useResourceAll("pipeline-stages", {}, { enabled: needStages });
  const reasons = useResourceAll("lost-reasons", {}, { enabled: needReasons });

  const render = React.useCallback(
    (key: string, value: unknown): React.ReactNode => {
      if (isEmpty(value)) return "—";
      if (key === "stage_id") {
        const stage = (stages.data ?? []).find((s) => s.id === value);
        return stage ? localized(stage.name, lang, stage.code ?? "") : "…";
      }
      if (key === "lost_reason_id") {
        const reason = (reasons.data ?? []).find((r) => r.id === value);
        return reason ? localized(reason.name, lang, reason.code ?? "") : "…";
      }
      if (MEMBER_KEYS.has(key) && typeof value === "string") return <MemberName id={value} />;
      if (DATE_KEYS.has(key) && typeof value === "string") {
        return <DateText value={value} time={value.includes("T")} />;
      }
      // Sotuv skripti qadami: "clarify" → "Aniqlash"
      if (key === "step" && typeof value === "string") {
        return tx(`closer.${value}`, undefined, value);
      }
      const resource = REF_KEYS[key];
      if (resource && typeof value === "string") {
        return <RefName resource={resource} id={value} link={false} />;
      }
      if (key === "status" && typeof value === "string") return te("memberStatus", value);
      const enumGroup = ENUM_KEYS[key];
      if (enumGroup && typeof value === "string") return te(enumGroup, value);
      if (NUMBER_KEYS.has(key) && (typeof value === "string" || typeof value === "number")) {
        return formatNumber(value, lang);
      }
      if (typeof value === "boolean") return value ? t("common.yes") : t("common.no");
      if (Array.isArray(value)) {
        return value.every((v) => typeof v === "string" || typeof v === "number")
          ? value.join(", ")
          : String(value.length);
      }
      if (typeof value === "object") {
        const record = value as Record<string, unknown>;
        // Tarjimali nom ({uz, ru, en}) — shu tildagisi
        if (["uz", "ru", "en"].some((l) => typeof record[l] === "string")) {
          return localized(record as Record<string, string>, lang, "");
        }
        return Object.keys(record).length;
      }
      // Hal qilib bo'lmaydigan identifikator foydalanuvchiga hech narsa demaydi
      if (typeof value === "string" && UUID_RE.test(value)) return null;
      return String(value);
    },
    [stages.data, reasons.data, lang, t, te, tx],
  );

  const rows: { key: string; now: React.ReactNode; had: React.ReactNode; flag?: boolean }[] = [];
  for (const key of keys) {
    if (rows.length >= limit) break;
    const flag = FLAG_KEYS[key];
    if (flag) {
      if ((newValues ?? {})[key] === true)
        rows.push({ key, now: t(flag), had: undefined, flag: true });
      continue;
    }
    const now = render(key, (newValues ?? {})[key]);
    if (now === null) continue;
    rows.push({
      key,
      now,
      had: oldValues && key in oldValues ? render(key, oldValues[key]) : undefined,
    });
  }

  if (rows.length === 0) return null;
  return (
    <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
      {rows.map((r) => (
        <li key={r.key}>
          {r.flag ? null : <span>{tf(r.key)}: </span>}
          <span className="text-foreground">{r.now}</span>
          {r.had !== undefined && r.had !== null ? (
            <span>
              {" "}
              ({t("history.was")}: {r.had})
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
