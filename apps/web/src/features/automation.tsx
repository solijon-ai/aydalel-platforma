"use client";

import * as React from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { humanize } from "@/i18n/messages";
import { localized } from "@/lib/utils";

type Json = Record<string, unknown>;

function asList(value: unknown): Json[] {
  return Array.isArray(value)
    ? value.filter((v): v is Json => Boolean(v) && typeof v === "object")
    : [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

/** Qabul qiluvchi: "owner" → "Mas'ul xodim", "role:sales_head" → "Rol: Savdo rahbari". */
export function useRecipientLabel() {
  const { t, tx } = useI18n();
  return React.useCallback(
    (target: unknown): string => {
      const v = str(target) || "owner";
      if (v === "owner" || v === "assignee") return t("automation.to.owner");
      if (v === "manager_of_owner") return t("automation.to.managerOfOwner");
      if (v.startsWith("role:")) {
        const role = v.slice(5);
        return t("automation.to.role", { role: tx(`role.${role}`, undefined, humanize(role)) });
      }
      if (v.startsWith("permission:"))
        return t("automation.to.permission", { permission: v.slice(11) });
      return v;
    },
    [t, tx],
  );
}

/** Muddat daqiqada → "5 daqiqa", "2 soat", "2 kun". */
export function useDuration() {
  const { t } = useI18n();
  return React.useCallback(
    (minutes: unknown): string => {
      const m = Number.parseInt(str(minutes) || "60", 10);
      if (m % 1440 === 0) return t("automation.days", { n: m / 1440 });
      if (m % 60 === 0) return t("automation.hours", { n: m / 60 });
      return t("automation.minutes", { n: m });
    },
    [t],
  );
}

/** Shart qiymati: oddiy son/matn, ro'yxat yoki shablondagi `{setting, times}` (sozlama × N). */
function useConditionValue() {
  const { tx } = useI18n();
  return React.useCallback(
    (value: unknown): string => {
      if (Array.isArray(value)) return value.map(str).join(", ");
      if (value && typeof value === "object") {
        const ref = value as Record<string, unknown>;
        const name = str(ref.setting);
        if (!name) return "";
        const label = tx(`settings.key.${name}`, undefined, humanize(name));
        const times = str(ref.times);
        return times && times !== "1" ? `${label} × ${times}` : label;
      }
      return str(value);
    },
    [tx],
  );
}

/** Kutish shartlari ("minutes_waiting ≥ 30") odam tilida: "30 daqiqadan ko'p kutdi". */
const WAIT_TEXT: Record<string, "automation.wait.more" | "automation.wait.less"> = {
  gt: "automation.wait.more",
  gte: "automation.wait.more",
  lt: "automation.wait.less",
  lte: "automation.wait.less",
};

/** Shartlar: bo'sh bo'lsa "Har doim", aks holda "Bosqich turi = won" kabi qatorlar. */
export function RuleConditions({ value }: { value: unknown }) {
  const { t, tf, tx } = useI18n();
  const conditionValue = useConditionValue();
  const list = asList(value);
  if (list.length === 0)
    return <span className="text-muted-foreground">{t("automation.always")}</span>;
  return (
    <ul className="flex flex-col gap-0.5 text-sm">
      {list.map((c, i) => {
        const op = str(c.op) || "eq";
        const shown = conditionValue(c.value);
        const wait = WAIT_TEXT[op];
        if (str(c.field) === "minutes_waiting" && wait && /^\d+(\.\d+)?$/.test(shown)) {
          return <li key={i}>{t(wait, { n: shown })}</li>;
        }
        return (
          <li key={i}>
            {tf(str(c.field))} {tx(`automation.op.${op}`, undefined, op)}
            {op === "exists" || op === "empty" ? null : <> {shown}</>}
          </li>
        );
      })}
    </ul>
  );
}

/** Amallar: "Vazifa «Qo'ng'iroq» → Mas'ul xodim, 5 daqiqada", "Xabar → Mas'ulning rahbari". */
export function RuleActions({ value }: { value: unknown }) {
  const { t, te, lang } = useI18n();
  const recipient = useRecipientLabel();
  const duration = useDuration();
  const list = asList(value);
  if (list.length === 0) return <>—</>;
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {list.map((a, i) => {
        const type = str(a.type);
        if (type === "create_task") {
          const title =
            a.title && typeof a.title === "object"
              ? localized(a.title as Record<string, string>, lang, "")
              : str(a.title);
          return (
            <li key={i}>
              {t("automation.action.task", {
                kind: te("taskKind", str(a.kind) || "todo"),
                to: recipient(a.assignee),
                due: duration(a.due_in_minutes),
              })}
              {title ? <span className="block text-xs text-muted-foreground">{title}</span> : null}
            </li>
          );
        }
        if (type === "notify") {
          return <li key={i}>{t("automation.action.notify", { to: recipient(a.to) })}</li>;
        }
        return (
          <li key={i} className="font-mono text-xs">
            {type || "?"}
          </li>
        );
      })}
    </ul>
  );
}
