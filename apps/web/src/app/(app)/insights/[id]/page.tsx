"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import { InsightCard } from "@/features/insights";
import { useI18n } from "@/i18n/I18nProvider";

/** Xabarnoma havolasi (`/insights/{id}`). */
export default function InsightDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const insights = useQuery({
    queryKey: ["insights", "item", id],
    queryFn: () =>
      unwrap(api.GET("/api/v1/insights/{insight_id}", { params: { path: { insight_id: id } } })),
  });
  const insight = insights.data;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("nav.insights")}
        actions={
          <Button variant="outline" asChild>
            <Link href="/insights">
              <ArrowLeft />
              {t("common.back")}
            </Link>
          </Button>
        }
      />
      {insights.isPending ? (
        <Spinner />
      ) : insights.isError ? (
        <ErrorState error={insights.error} onRetry={() => void insights.refetch()} />
      ) : insight ? (
        <InsightCard insight={insight} />
      ) : (
        <Card>
          <EmptyState title={t("common.nothingFound")} />
        </Card>
      )}
    </div>
  );
}
