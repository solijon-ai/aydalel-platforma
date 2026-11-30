"use client";

import { AlertTriangle, CheckCircle2, Megaphone, Sparkles, type LucideIcon } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { InsightCard, useInsights } from "@/features/insights";
import { useI18n } from "@/i18n/I18nProvider";

/** Bo'sh holatda: xulosa qanday ko'rinishda kelishini oldindan ko'rsatadi. */
function PreviewItem({
  icon: Icon,
  tone,
  title,
  hint,
  delay,
}: {
  icon: LucideIcon;
  tone: string;
  title: string;
  hint: string;
  delay: number;
}) {
  return (
    <div
      className="flex animate-fade-up items-start gap-3 rounded-xl border bg-card/70 p-3 text-left"
      style={{ animationDelay: `${delay}ms` }}
    >
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-lg"
        style={{
          background: `color-mix(in oklch, var(${tone}) 16%, transparent)`,
          color: `color-mix(in oklch, var(${tone}) 80%, black)`,
        }}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </div>
  );
}

export default function InsightsPage() {
  const { t } = useI18n();
  const insights = useInsights();
  const items = insights.data ?? [];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.insights")} description={t("page.insights.description")} />
      {insights.isPending ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-40 rounded-2xl" />
        </div>
      ) : insights.isError ? (
        <ErrorState error={insights.error} onRetry={() => void insights.refetch()} />
      ) : items.length === 0 ? (
        <Card className="overflow-hidden">
          <div className="bg-gradient-to-b from-[var(--color-brand)]/[0.06] to-transparent px-4 pb-8">
            <EmptyState
              icon={Sparkles}
              title={t("page.insights.empty")}
              description={t("page.insights.emptyHint")}
              className="pb-4"
            />
            <p className="mb-3 text-center text-sm text-muted-foreground">
              {t("page.insights.emptyLead")}
            </p>
            <div className="mx-auto grid max-w-3xl gap-3 sm:grid-cols-2">
              <PreviewItem
                icon={Sparkles}
                tone="--color-brand"
                title={t("page.insights.preview.result")}
                hint={t("page.insights.preview.resultHint")}
                delay={100}
              />
              <PreviewItem
                icon={AlertTriangle}
                tone="--color-tone-rose"
                title={t("page.insights.preview.problems")}
                hint={t("page.insights.preview.problemsHint")}
                delay={180}
              />
              <PreviewItem
                icon={CheckCircle2}
                tone="--color-tone-teal"
                title={t("page.insights.preview.recs")}
                hint={t("page.insights.preview.recsHint")}
                delay={260}
              />
              <PreviewItem
                icon={Megaphone}
                tone="--color-tone-amber"
                title={t("page.insights.preview.ads")}
                hint={t("page.insights.preview.adsHint")}
                delay={340}
              />
            </div>
          </div>
        </Card>
      ) : (
        items.map((insight, i) => (
          <div
            key={insight.id}
            className="animate-fade-up"
            style={{ animationDelay: `${Math.min(i, 6) * 70}ms` }}
          >
            <InsightCard insight={insight} link />
          </div>
        ))
      )}
    </div>
  );
}
