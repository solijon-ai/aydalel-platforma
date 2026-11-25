"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, AlertTriangle, Megaphone } from "lucide-react";
import Link from "next/link";
import { api, unwrap } from "@/api/client";
import type { Insight } from "@/api/types";
import { DateText, EnumBadge } from "@/components/data/display";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/misc";
import { useI18n } from "@/i18n/I18nProvider";
import { REC_CODES } from "./recommendations";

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

export function InsightCard({ insight, link }: { insight: Insight; link?: boolean }) {
  const { t, te } = useI18n();
  const line = useLine();
  const content = insight.content as Record<string, unknown>;
  const problems = Array.isArray(content.problems) ? content.problems : [];
  const recommendations = Array.isArray(content.recommendations) ? content.recommendations : [];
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
    <Card>
      <CardHeader>
        <CardTitle>
          {link ? (
            <Link href={`/insights/${insight.id}`} className="hover:underline">
              {title}
            </Link>
          ) : (
            title
          )}
        </CardTitle>
        <EnumBadge group="insightSource" value={insight.source} />
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {typeof content.result === "string" && content.result ? (
          <p className="whitespace-pre-wrap">{content.result}</p>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2">
          {problems.length > 0 ? (
            <section>
              <h3 className="mb-2 text-xs font-medium uppercase text-muted-foreground">
                {t("insights.problems")}
              </h3>
              <ul className="flex flex-col gap-2">
                {problems.map((p, i) => (
                  <li key={i} className="flex gap-2">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                    <span>{line(p)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {recommendations.length > 0 ? (
            <section>
              <h3 className="mb-2 text-xs font-medium uppercase text-muted-foreground">
                {t("insights.recommendations")}
              </h3>
              <ul className="flex flex-col gap-2">
                {recommendations.map((r, i) => (
                  <li key={i} className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                    <span>{line(r)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
        {ads.length > 0 ? (
          <section>
            <h3 className="mb-2 text-xs font-medium uppercase text-muted-foreground">
              {t("insights.ads")}
            </h3>
            <ul className="flex flex-col gap-2">
              {ads.map((a, i) => (
                <li key={i} className="flex flex-wrap items-start gap-2">
                  <Megaphone className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <span className="font-medium">{a.source ?? "—"}</span>
                  {a.action ? <EnumBadge group="adAction" value={a.action} /> : null}
                  {a.why ? <span className="text-muted-foreground">{a.why}</span> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="text-xs text-muted-foreground">
          <DateText value={insight.created_at} time />
        </p>
      </CardContent>
    </Card>
  );
}
