"use client";

import { ExternalLink, KeyRound } from "lucide-react";
import type { FormField } from "@/components/data/fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/misc";
import { safeHref } from "@/features/reports";
import { useI18n } from "@/i18n/I18nProvider";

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
