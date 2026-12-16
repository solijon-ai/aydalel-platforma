"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  Bot,
  Calculator,
  Clock,
  Gavel,
  Handshake,
  HeartHandshake,
  type LucideIcon,
  Package,
  Settings2,
  ShoppingCart,
  Ship,
  Users,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { request } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import { JsonEditor } from "@/components/data/JsonEditor";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Card, CardContent, Field, PageHeader } from "@/components/ui/misc";
import { ErrorState, InlineError, Spinner } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/I18nProvider";
import { humanize } from "@/i18n/messages";
import { normalizeDecimalInput } from "@/lib/decimal";
import { getUiLang } from "@/lib/uiContext";
import { cn, localized } from "@/lib/utils";

type Settings = Record<string, unknown>;

/** Qiymat turi bo'yicha tahrirlash: son, mantiqiy, matn yoki JSON. */
type Draft = Record<string, string | boolean>;

interface Section {
  id: string;
  icon: LucideIcon;
  keys: string[];
  /** Modul o'chirilgan bo'lsa bo'lim ko'rinmaydi (qiymatlar saqlanib qoladi). */
  module?: string;
}

/**
 * Sozlamalar bo'limlarga ajratilgan: bitta uzun ro'yxat o'rniga mavzu bo'yicha. Bu yerda yo'q
 * kalit (yangi sozlama) "Boshqa" bo'limiga tushadi — hech narsa yo'qolmaydi.
 */
const SECTIONS: Section[] = [
  {
    id: "sales",
    icon: ShoppingCart,
    keys: [
      "max_discount_pct",
      "price_change_threshold_pct",
      "rethink_reminder_days",
      "repeat_purchase_days",
      "attribution",
      "phone_country_code",
    ],
  },
  {
    id: "speed",
    icon: Clock,
    keys: [
      "work_hours",
      "sla_minutes",
      "speed_to_lead_warn_minutes",
      "speed_to_lead_escalate_minutes",
    ],
  },
  {
    id: "team",
    icon: Users,
    keys: [
      "lead_roles",
      "smart_assignment",
      "auto_assign_unowned_days",
      "next_step_required",
      "kpi_alert_day",
      "bonus_scheme",
    ],
  },
  {
    id: "reports",
    icon: BarChart3,
    keys: ["daily_report_hour", "weekly_report_weekday", "monthly_report_hour"],
  },
  {
    id: "retention",
    icon: HeartHandshake,
    module: "retention",
    keys: [
      "risk_interval_multiplier",
      "churn_interval_multiplier",
      "retention_offer",
      "object_stages",
    ],
  },
  {
    id: "credit",
    icon: Wallet,
    module: "credit",
    keys: ["default_credit_term_days", "block_on_overdue"],
  },
  {
    id: "partners",
    icon: Handshake,
    module: "partners",
    keys: ["points_unit", "points_per_unit", "partner_levels"],
  },
  { id: "catalog", icon: Package, keys: ["product_categories"] },
  { id: "ai", icon: Bot, keys: ["ai_assistant"] },
  {
    id: "tenders",
    icon: Gavel,
    module: "radar",
    keys: [
      "own_inn",
      "tender_min_score",
      "tender_reminder_days",
      "tender_checklist",
      "event_reminder_days",
    ],
  },
  { id: "export", icon: Ship, module: "export", keys: ["export"] },
  { id: "calculators", icon: Calculator, keys: ["stone", "furniture"] },
];
const OTHER: Section = { id: "other", icon: Settings2, keys: [] };

/** Bo'lim ichidagi alohida kalit faqat shu modul yoqilganda. */
const KEY_MODULE: Record<string, string> = { stone: "stone_tools", furniture: "furniture" };
/** Boshqa sahifada tahrirlanadi (Kompaniya → logotip va sayt kontaktlari; Rollar → menyu). */
const HIDDEN_KEYS = new Set(["site", "menu_hidden"]);
/** Yangi yozuv qo'shish mantiqli bo'lgan obyektlar (toifa kodi, siyosat mavzusi). */
const OPEN_KEYS = new Set(["product_categories", "ai_assistant"]);
/** Tanlov ro'yxati bilan beriladigan qiymatlar. */
const CHOICES: Record<string, string[]> = {
  attribution: ["last_non_direct", "last_touch", "first_touch"],
  points_unit: ["quantity", "amount"],
  weekly_report_weekday: ["1", "2", "3", "4", "5", "6", "7"],
  daily_report_hour: Array.from({ length: 24 }, (_, h) => String(h)),
  monthly_report_hour: Array.from({ length: 24 }, (_, h) => String(h)),
  tender_min_score: Array.from({ length: 10 }, (_, i) => String(i + 1)),
};
/** Hali kiritilmagan tarjimali matn (null) — tillar bo'yicha bo'sh maydonlar bilan ko'rsatiladi. */
const EMPTY_TEXT: Record<string, Record<string, string>> = {
  retention_offer: { uz: "", ru: "", en: "" },
};

function toDraft(settings: Settings): Draft {
  const out: Draft = {};
  for (const [k, v] of Object.entries(settings)) {
    if (k.startsWith("_") || HIDDEN_KEYS.has(k)) continue;
    if (typeof v === "boolean") out[k] = v;
    else if (typeof v === "number" || typeof v === "string") out[k] = String(v);
    else out[k] = JSON.stringify(v ?? EMPTY_TEXT[k] ?? {}, null, 2);
  }
  return out;
}

function fromDraft(original: unknown, value: string | boolean): { ok: boolean; value?: unknown } {
  if (typeof original === "boolean") return { ok: true, value: Boolean(value) };
  const text = String(value);
  if (typeof original === "number") {
    const normalized = normalizeDecimalInput(text, getUiLang());
    const n = Number(normalized);
    return normalized !== null && Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
  }
  if (typeof original === "string") return { ok: true, value: text };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

function SettingsForm({ settings }: { settings: Settings }) {
  const { t, tx, lang } = useI18n();
  const { can, hasModule } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [draft, setDraft] = React.useState<Draft>(() => toDraft(settings));
  const initial = React.useMemo(() => toDraft(settings), [settings]);
  const [invalid, setInvalid] = React.useState<string[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState(false);
  const readOnly = !can("tenant.manage");

  const sections = React.useMemo(() => {
    const present = new Set(Object.keys(initial));
    const placed = new Set<string>();
    const visible: Section[] = [];
    for (const section of SECTIONS) {
      if (section.module && !hasModule(section.module)) {
        section.keys.forEach((k) => placed.add(k));
        continue;
      }
      const keys = section.keys.filter((k) => {
        placed.add(k);
        return present.has(k) && (!KEY_MODULE[k] || hasModule(KEY_MODULE[k]));
      });
      if (keys.length) visible.push({ ...section, keys });
    }
    const rest = [...present].filter((k) => !placed.has(k));
    if (rest.length) visible.push({ ...OTHER, keys: rest });
    return visible;
  }, [initial, hasModule]);

  const [active, setActive] = React.useState(() => sections[0]?.id ?? "other");
  const current = sections.find((s) => s.id === active) ?? sections[0];
  const changed = Object.keys(draft).filter((k) => draft[k] !== initial[k]);
  const changedIn = (section: Section) => section.keys.filter((k) => changed.includes(k)).length;

  async function save() {
    const patch: Settings = {};
    const bad: string[] = [];
    for (const k of changed) {
      const parsed = fromDraft(settings[k], draft[k] as string | boolean);
      if (!parsed.ok) bad.push(k);
      else patch[k] = parsed.value;
    }
    setInvalid(bad);
    if (bad.length) {
      const first = bad[0];
      const where = first ? sections.find((s) => s.keys.includes(first)) : undefined;
      if (where) setActive(where.id);
      return;
    }
    if (Object.keys(patch).length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await request("PATCH", "/tenant/settings", { body: patch });
      await qc.invalidateQueries({ queryKey: ["tenant", "settings"] });
      toast.success(t("common.saved"));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setDraft(initial);
    setInvalid([]);
    setError(null);
  }

  const set = (k: string, value: string | boolean) => setDraft((d) => ({ ...d, [k]: value }));

  function renderField(k: string) {
    const original = settings[k];
    const id = `s-${k}`;
    const label = tx(`settings.key.${k}`, undefined, humanize(k));
    const hint = tx(`settings.hint.${k}`, undefined, "") || undefined;
    const err = invalid.includes(k) ? t("form.invalidValue") : null;
    const isChanged = changed.includes(k);
    const labelNode = (
      <span className="inline-flex items-center gap-1.5">
        {label}
        {isChanged ? (
          <span className="size-1.5 rounded-full bg-primary" title={t("settings.changed")} />
        ) : null}
      </span>
    );
    if (typeof original === "boolean") {
      return (
        <Field key={k} label={labelNode} htmlFor={id} hint={hint}>
          <Checkbox
            id={id}
            checked={Boolean(draft[k])}
            disabled={readOnly}
            onChange={(e) => set(k, e.target.checked)}
            label={t("settings.enabled")}
          />
        </Field>
      );
    }
    const choices = CHOICES[k];
    if (choices) {
      return (
        <Field key={k} label={labelNode} htmlFor={id} hint={hint} error={err}>
          <Select
            id={id}
            value={String(draft[k])}
            disabled={readOnly}
            onChange={(e) => set(k, e.target.value)}
          >
            {choices.map((value) => (
              <option key={value} value={value}>
                {k.endsWith("_hour")
                  ? `${value.padStart(2, "0")}:00`
                  : tx(`settings.choice.${k}.${value}`, undefined, value)}
              </option>
            ))}
          </Select>
        </Field>
      );
    }
    if (typeof original === "number" || typeof original === "string") {
      return (
        <Field key={k} label={labelNode} htmlFor={id} hint={hint} error={err}>
          <Input
            id={id}
            inputMode={typeof original === "number" ? "decimal" : undefined}
            value={String(draft[k])}
            disabled={readOnly}
            aria-invalid={Boolean(err) || undefined}
            onChange={(e) => set(k, e.target.value)}
          />
        </Field>
      );
    }
    return (
      <Field
        key={k}
        label={labelNode}
        htmlFor={id}
        hint={hint}
        error={err}
        className="md:col-span-2"
      >
        <JsonEditor
          id={id}
          value={String(draft[k])}
          emptyKind={Array.isArray(original) ? "array" : "object"}
          disabled={readOnly}
          invalid={Boolean(err)}
          lockKeys={!OPEN_KEYS.has(k)}
          hideRawToggle
          keyLabel={(key, value) => {
            // Toifa kodi (granite, curb...) o'rniga uning o'z nomi
            if (k === "product_categories") return localized(value, lang, key);
            return tx(`settings.nested.${k}.${key}`, undefined, "") || undefined;
          }}
          onChange={(value) => set(k, value)}
        />
      </Field>
    );
  }

  if (!current) return <p className="text-sm text-muted-foreground">{t("settings.empty")}</p>;

  return (
    <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav
        aria-label={t("settings.sections")}
        className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:sticky lg:top-20 lg:mx-0 lg:flex-col lg:self-start lg:overflow-visible lg:px-0"
      >
        {sections.map((section) => {
          const Icon = section.icon;
          const count = changedIn(section);
          const selected = section.id === current.id;
          return (
            <button
              key={section.id}
              type="button"
              aria-current={selected ? "page" : undefined}
              onClick={() => setActive(section.id)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors",
                selected
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="whitespace-nowrap lg:whitespace-normal">
                {tx(`settings.section.${section.id}`, undefined, section.id)}
              </span>
              {count ? (
                <span className="ml-auto rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardContent className="flex flex-col gap-5">
            <div>
              <h2 className="text-lg font-semibold">
                {tx(`settings.section.${current.id}`, undefined, current.id)}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {tx(`settings.sectionDesc.${current.id}`, undefined, "")}
              </p>
            </div>
            <div className="grid gap-5 md:grid-cols-2">{current.keys.map(renderField)}</div>
          </CardContent>
        </Card>

        {current.id === "catalog" ? (
          <p className="text-sm text-muted-foreground">
            {t("settings.siteMoved")}{" "}
            <Link
              href="/settings/company"
              className="text-primary underline-offset-4 hover:underline"
            >
              {t("nav.company")}
            </Link>
          </p>
        ) : null}

        <InlineError error={error} />

        {!readOnly && changed.length > 0 ? (
          <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background/95 px-4 py-3 shadow-lg backdrop-blur">
            <span className="text-sm">{t("settings.unsaved", { n: changed.length })}</span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={reset} disabled={busy}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => void save()} loading={busy}>
                {t("common.save")}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function TenantSettingsPage() {
  const { t } = useI18n();
  const query = useQuery({
    queryKey: ["tenant", "settings"],
    queryFn: () => request<Settings>("GET", "/tenant/settings"),
  });
  return (
    <div>
      <PageHeader title={t("nav.tenantSettings")} description={t("settings.generalDescription")} />
      {query.isPending ? (
        <Spinner />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <SettingsForm key={JSON.stringify(query.data)} settings={query.data} />
      )}
    </div>
  );
}
