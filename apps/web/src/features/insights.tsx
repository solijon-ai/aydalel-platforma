"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Megaphone, Sparkles } from "lucide-react";
import type * as React from "react";
import Link from "next/link";
import { api, unwrap } from "@/api/client";
import type { Insight, Recommendation } from "@/api/types";
import { DateText, EnumBadge } from "@/components/data/display";
import { Card } from "@/components/ui/misc";
import { useI18n } from "@/i18n/I18nProvider";
import { REC_CODES, useRecText } from "./recommendations";

export function useInsights(kind?: string) {
  return useQuery({
    queryKey: ["insights", kind ?? "all"],
    queryFn: () =>
      unwrap(api.GET("/api/v1/insights", { params: { query: { kind: kind ?? null } } })),
  });
}

interface AdAdvice {
  source?: string;
  action?: string;
  why?: string;
}

const isRecCode = (v: string): v is (typeof REC_CODES)[number] =>
  (REC_CODES as readonly string[]).includes(v);

/** AI matni yoki qoida kodi (qoidaga asoslangan xulosada — kod; tarjimasi bilan ko'rsatiladi). */
function useLine() {
  const { t } = useI18n();
  return (value: unknown): string => {
    const text = typeof value === "string" ? value : value == null ? "" : JSON.stringify(value);
    return isRecCode(text) ? t(`insights.code.${text}` as const) : text;
  };
}

const isRec = (v: unknown): v is Recommendation =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as Recommendation).code === "string" &&
  typeof (v as Recommendation).params === "object";

/**
 * Qoidaga asoslangan xulosada server xom tavsiyalarni ham saqlaydi (`content.tips`): ular
 * o'quvchining tilida, direktor ekranidagi matnlar bilan ko'rsatiladi. Bo'lmasa — saqlangan matn.
 */
function useRuleLines(content: Record<string, unknown>): {
  problems: string[];
  recommendations: string[];
} | null {
  const recText = useRecText();
  const tips = content.tips as Record<string, unknown> | undefined;
  if (!tips || typeof tips !== "object") return null;
  const currency = typeof tips.currency === "string" ? tips.currency : "";
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(isRec) : []);
  const problems = list(tips.problems)
    .map((r) => recText(r, currency)?.what)
    .filter((s): s is string => Boolean(s));
  const recommendations = list(tips.recommendations)
    .map((r) => {
      const text = recText(r, currency);
      return text?.action ?? text?.what;
    })
    .filter((s): s is string => Boolean(s));
  return recommendations.length || problems.length ? { problems, recommendations } : null;
}

export function InsightCard({ insight, link }: { insight: Insight; link?: boolean }) {
  const { t, te } = useI18n();
  const line = useLine();
  const content = insight.content as Record<string, unknown>;
  const rules = useRuleLines(content);
  const problems = rules?.problems ?? (Array.isArray(content.problems) ? content.problems : []);
  const recommendations =
    rules?.recommendations ??
    (Array.isArray(content.recommendations) ? content.recommendations : []);
  const ads = (Array.isArray(content.ads) ? content.ads : []) as AdAdvice[];
  const title = (
    <>
      {te("insightKind", insight.kind)}
      {insight.period_start ? (
        <span className="ml-2 font-normal text-muted-foreground">
          <DateText value={insight.period_start} /> – <DateText value={insight.period_end} />
        </span>
      ) : null}
    </>
  );

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-gradient-to-r from-[var(--color-brand)]/[0.08] via-transparent to-transparent px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[var(--color-brand)] to-[var(--color-brand-deep)] text-white shadow-md"
          >
            <Sparkles className="size-5" />
          </span>
          <h2 className="min-w-0 text-base font-semibold">
            {link ? (
              <Link href={`/insights/${insight.id}`} className="hover:underline">
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>
        </div>
        <EnumBadge group="insightSource" value={insight.source} />
      </div>
      <div className="flex flex-col gap-4 p-5 text-sm">
        {typeof content.result === "string" && content.result ? (
          <p className="whitespace-pre-wrap rounded-xl border-l-4 border-[var(--color-brand)] bg-[var(--color-brand)]/[0.06] px-4 py-3 leading-relaxed">
            {content.result}
          </p>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2">
          {problems.length > 0 ? (
            <Panel tone="--color-tone-rose" title={t("insights.problems")}>
              {problems.map((p, i) => (
                <li key={i} className="flex gap-2">
                  <AlertTriangle
                    className="mt-0.5 size-4 shrink-0 text-[var(--color-tone-rose)]"
                    aria-hidden
                  />
                  <span>{line(p)}</span>
                </li>
              ))}
            </Panel>
          ) : null}
          {recommendations.length > 0 ? (
            <Panel tone="--color-tone-teal" title={t("insights.recommendations")}>
              {recommendations.map((r, i) => (
                <li key={i} className="flex gap-2">
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-[var(--color-tone-teal)]"
                    aria-hidden
                  />
                  <span>{line(r)}</span>
                </li>
              ))}
            </Panel>
          ) : null}
        </div>
        {ads.length > 0 ? (
          <Panel tone="--color-tone-amber" title={t("insights.ads")}>
            {ads.map((a, i) => (
              <li key={i} className="flex flex-wrap items-start gap-2">
                <Megaphone
                  className="mt-0.5 size-4 shrink-0 text-[var(--color-tone-amber)]"
                  aria-hidden
                />
                <span className="font-medium">{a.source ?? "—"}</span>
                {a.action ? <EnumBadge group="adAction" value={a.action} /> : null}
                {a.why ? <span className="text-muted-foreground">{a.why}</span> : null}
              </li>
            ))}
          </Panel>
        ) : null}
        <p className="text-xs text-muted-foreground">
          <DateText value={insight.created_at} time />
        </p>
      </div>
    </Card>
  );
}

/** Rangli bo'lim: muammolar (pushti), tavsiyalar (yashil), reklama (sariq). */
function Panel({
  tone,
  title,
  children,
}: {
  tone: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className="rounded-xl border p-4"
      style={{
        background: `color-mix(in oklch, var(${tone}) 7%, transparent)`,
        borderColor: `color-mix(in oklch, var(${tone}) 25%, transparent)`,
      }}
    >
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <ul className="flex flex-col gap-2.5">{children}</ul>
    </section>
  );
}
