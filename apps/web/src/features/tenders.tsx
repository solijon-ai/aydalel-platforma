"use client";

import type { FormField } from "@/components/data/fields";
import { Badge } from "@/components/ui/misc";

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
