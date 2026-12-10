"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink, KeyRound } from "lucide-react";
import { request } from "@/api/client";
import { useAuth } from "@/auth/AuthProvider";
import type { FormField } from "@/components/data/fields";
import { CodeRefName } from "@/components/data/refs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { safeHref } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";

/** `tender_min_score` sozlamasi yo'q/o'qib bo'lmasa — server standarti bilan bir xil. */
export const DEFAULT_TENDER_MIN_SCORE = 6;

/** Sozlamadagi qiymatni 1–10 oralig'idagi butun songa keltiradi. */
export function normalizeMinScore(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_TENDER_MIN_SCORE;
  return Math.min(10, Math.max(1, Math.round(n)));
}

/**
 * Yangi lot "qaror kutayotgan" hisoblanadigan eng past baho (tenant sozlamasi
 * `tender_min_score`). Direktor ekrani va radar plitkasi: `score__gte` filtri shu qiymat bilan.
 * Pastroq baholi lotlar to'liq Tenderlar ro'yxatida qoladi.
 */
export function useTenderMinScore(): number {
  const { can } = useAuth();
  const settings = useQuery({
    queryKey: ["tenant", "settings"],
    queryFn: () => request<Record<string, unknown>>("GET", "/tenant/settings"),
    enabled: can("tenant.read"),
    staleTime: 5 * 60_000,
  });
  return normalizeMinScore(settings.data?.tender_min_score);
}

/** Manba: texnik kod ("etender_uzex") emas, nomi ("etender.uzex.uz"). */
export function TenderSourceName({ code }: { code: string | null | undefined }) {
  const { t } = useI18n();
  if (code === "manual") return <>{t("page.tenders.sourceManual")}</>;
  return <CodeRefName resource="tender-sources" code={code ?? null} />;
}

/** Qo'lda tender qo'shish / tahrirlash (yig'uvchilar o'zi to'ldiradi). */
export const TENDER_FIELDS: readonly FormField[] = [
  { name: "title", kind: "text", required: true, wide: true },
  {
    name: "external_id",
    kind: "text",
    required: true,
    createOnly: true,
    hint: "page.tenders.externalHint",
  },
  { name: "url", kind: "url" },
  { name: "customer_name", kind: "text" },
  { name: "customer_inn", kind: "text" },
  { name: "region", kind: "text" },
  { name: "quantity_text", kind: "text" },
  { name: "amount", kind: "decimal" },
  { name: "currency", kind: "currency" },
  { name: "published_at", kind: "datetime" },
  { name: "deadline_at", kind: "datetime" },
  { name: "ikpu_codes", kind: "tags", wide: true, hint: "page.tenders.ikpuHint" },
  { name: "description", kind: "textarea" },
];

/** Mos kelish bahosi 1–10. */
export function ScoreBadge({ score }: { score: number | null | undefined }) {
  if (score === null || score === undefined) return <>—</>;
  const tone = score >= 8 ? "success" : score >= 5 ? "warning" : "default";
  return (
    <Badge tone={tone} className="tabular-nums">
      {score}/10
    </Badge>
  );
}

/**
 * Lot sahifasi portalda — doim yangi oynada (panel o'z joyida qoladi, orqaga qaytish shart emas).
 * Havola xavfsiz bo'lmasa (http/https emas) — tugma chiqmaydi.
 */
export function PortalLink({
  url,
  compact = false,
}: {
  url: string | null | undefined;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const href = safeHref(url);
  if (!href) return compact ? <>—</> : null;
  return (
    <Button variant="outline" size={compact ? "sm" : "default"} asChild>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={t("page.tender.portalHint")}
        onClick={(e) => e.stopPropagation()}
      >
        <ExternalLink />
        {compact ? t("page.tender.portalShort") : t("page.tender.openPortal")}
      </a>
    </Button>
  );
}

/** Portalda ariza topshirish E-IMZO kaliti bilan: panel kalitni so'ramaydi va saqlamaydi. */
export function EimzoNote() {
  const { t } = useI18n();
  return (
    <Alert variant="info" icon={KeyRound} title={t("page.tender.eimzoTitle")}>
      {t("page.tender.eimzoText")}
    </Alert>
  );
}

/**
 * Holat: o'chiq manba yoki hali bir marta ham ishlamagani "Ishlayapti" deb ko'rinmaydi.
 * Xato bo'lsa — xatolar soni va oxirgi xato matni.
 */
export function sourceHealth(row: {
  active?: boolean | null;
  last_run_at?: string | null;
  last_success_at?: string | null;
  error_count?: number | null;
}): "disabled" | "never" | "failing" | "ok" {
  if (!row.active) return "disabled";
  if (row.error_count) return "failing";
  if (!row.last_run_at && !row.last_success_at) return "never";
  return "ok";
}
