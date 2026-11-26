"use client";

import { AudioFile } from "@/features/files";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useResourceItem, useResourceList } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import { DataTable } from "@/components/data/CrudPage";
import { DateText, EnumBadge } from "@/components/data/display";
import { MemberName, RefName } from "@/components/data/refs";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DescList,
  PageHeader,
} from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { Duration } from "@/features/calls";
import { StepMarks } from "@/features/salesMethod";
import { LoadMoreRow } from "@/components/data/ListState";
import { useI18n } from "@/i18n/I18nProvider";

export default function CallDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t, tf } = useI18n();
  const { hasModule } = useAuth();
  const call = useResourceItem("calls", id);
  const scores = useResourceList("call-scores", { call_id: id }, { limit: 20 });

  if (call.isPending) return <Spinner />;
  if (call.isError) return <ErrorState error={call.error} onRetry={() => void call.refetch()} />;
  const c = call.data;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`${t("nav.calls")}: ${[c.from_phone, c.to_phone].filter(Boolean).join(" → ")}`}
        actions={
          <Button variant="outline" asChild>
            <Link href="/calls">
              <ArrowLeft />
              {t("common.back")}
            </Link>
          </Button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{t("common.details")}</CardTitle>
          </CardHeader>
          <CardContent>
            <DescList
              items={[
                { label: tf("started_at"), value: <DateText value={c.started_at} time /> },
                {
                  label: tf("direction"),
                  value: <EnumBadge group="callDirection" value={c.direction} />,
                },
                { label: tf("status"), value: <EnumBadge group="callStatus" value={c.status} /> },
                { label: tf("duration_seconds"), value: <Duration seconds={c.duration_seconds} /> },
                { label: tf("line"), value: c.line || "—" },
                {
                  label: tf("contact_id"),
                  value: <RefName resource="contacts" id={c.contact_id} />,
                },
                { label: tf("membership_id"), value: <MemberName id={c.membership_id} /> },
                { label: tf("deal_id"), value: <RefName resource="deals" id={c.deal_id} /> },
              ]}
            />
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{tf("summary")}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            <AudioFile fileKey={c.recording_key} />
            <p className="whitespace-pre-wrap">{c.summary || t("page.calls.noSummary")}</p>
            <div>
              <h3 className="mb-1 text-xs font-medium uppercase text-muted-foreground">
                {tf("transcript")}
              </h3>
              <p className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-md bg-muted/50 p-3 text-xs">
                {c.transcript || t("page.calls.noTranscript")}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
      {hasModule("sales_method") || scores.items.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("nav.callScores")}</CardTitle>
          </CardHeader>
          {scores.isPending ? (
            <Spinner />
          ) : scores.isError ? (
            <ErrorState error={scores.error} />
          ) : scores.items.length === 0 ? (
            <EmptyState />
          ) : (
            <DataTable
              rows={scores.items}
              columns={[
                { key: "created_at", kind: "datetime" },
                { key: "score", kind: "int" },
                {
                  key: "steps",
                  render: (row) => (
                    <StepMarks steps={row.steps as Record<string, boolean> | null} />
                  ),
                },
                { key: "advice" },
              ]}
            />
          )}
          <LoadMoreRow list={scores} />
        </Card>
      ) : null}
    </div>
  );
}
