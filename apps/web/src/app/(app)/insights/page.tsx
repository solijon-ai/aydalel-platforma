"use client";

import { Card, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { InsightCard, useInsights } from "@/features/insights";
import { useI18n } from "@/i18n/I18nProvider";

export default function InsightsPage() {
  const { t } = useI18n();
  const insights = useInsights();
  const items = insights.data ?? [];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.insights")} description={t("page.insights.description")} />
      {insights.isPending ? (
        <Spinner />
      ) : insights.isError ? (
        <ErrorState error={insights.error} onRetry={() => void insights.refetch()} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState title={t("page.insights.empty")} description={t("page.insights.emptyHint")} />
        </Card>
      ) : (
        items.map((insight) => <InsightCard key={insight.id} insight={insight} link />)
      )}
    </div>
  );
}
