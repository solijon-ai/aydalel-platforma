"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { api, unwrap } from "@/api/client";
import { BoolText, DateText } from "@/components/data/display";
import { Button } from "@/components/ui/button";
import { MonthInput, useMonthLabel } from "@/components/ui/calendar";
import { Card, CardContent, Field, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, InlineError, Skeleton } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useAuth } from "@/auth/AuthProvider";
import { useI18n } from "@/i18n/I18nProvider";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function previousMonth(): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Holat: qanday yaratilgan (avtomatik / qo'lda) va Telegram'ga yuborilganmi. Qo'lda yaratilgani
 * yuborilmaydi — unga "yuborilmadi" deyilmaydi.
 */
function ReportStatus({ trigger, sentAt }: { trigger: string; sentAt?: string | null }) {
  const { t } = useI18n();
  const auto = trigger === "schedule";
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="rounded-full bg-muted px-2 py-0.5 font-medium">
        {auto ? t("page.monthly.statusAuto") : t("page.monthly.statusManual")}
      </span>
      {sentAt ? (
        <span className="rounded-full bg-success/12 px-2 py-0.5 font-medium text-success">
          {t("page.monthly.statusSent")} · <DateText value={sentAt} time />
        </span>
      ) : auto ? (
        <span className="rounded-full bg-warning/15 px-2 py-0.5 font-medium text-[oklch(0.5_0.12_70)] dark:text-warning">
          {t("page.monthly.statusNotSent")}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Oylik PDF hisobot (7.6): ro'yxat, tanlangan oy uchun yaratish va vaqtli imzolangan
 * havola orqali yuklab olish. Marjali versiyani faqat `finance.view_margin` egasi ko'radi
 * (server tomonda kesiladi).
 */
export default function MonthlyReportsPage() {
  const { t } = useI18n();
  const monthLabel = useMonthLabel();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [month, setMonth] = React.useState(previousMonth);
  const [linkError, setLinkError] = React.useState<unknown>(null);
  const [opening, setOpening] = React.useState<string | null>(null);

  const list = useQuery({
    queryKey: ["reports", "monthly"],
    queryFn: () => unwrap(api.GET("/api/v1/reports/monthly")),
  });

  const create = useMutation({
    mutationFn: () => unwrap(api.POST("/api/v1/reports/monthly", { body: { month } })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["reports", "monthly"] });
    },
  });

  async function download(id: string) {
    setLinkError(null);
    setOpening(id);
    try {
      const out = await unwrap(
        api.GET("/api/v1/reports/monthly/{report_id}/download", {
          params: { path: { report_id: id } },
        }),
      );
      window.open(out.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setLinkError(err);
    } finally {
      setOpening(null);
    }
  }

  const valid = MONTH_RE.test(month);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.monthlyReports")} description={t("page.monthly.description")} />
      {can("reports.manage") ? (
        <Card>
          <CardContent>
            <form
              className="flex flex-wrap items-end gap-3"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (valid) create.mutate();
              }}
            >
              <Field label={t("page.monthly.month")} htmlFor="mr-month" required>
                <MonthInput id="mr-month" value={month} max={currentMonth()} onChange={setMonth} />
              </Field>
              <Button type="submit" loading={create.isPending} disabled={!valid}>
                {t("page.monthly.generate")}
              </Button>
              <div className="basis-full">
                <InlineError error={create.error} />
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
      <p className="text-xs text-muted-foreground">{t("page.monthly.autoHint")}</p>
      <InlineError error={linkError} />
      {list.isLoading ? (
        <Skeleton className="h-40" />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data?.length ? (
        <EmptyState title={t("page.monthly.empty")} description={t("page.monthly.emptyHint")} />
      ) : (
        <Card>
          <Table>
            <THead>
              <TR>
                <TH>{t("page.monthly.month")}</TH>
                <TH>{t("page.monthly.margin")}</TH>
                <TH>{t("page.monthly.status")}</TH>
                <TH>{t("page.monthly.createdAt")}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {list.data.map((r) => (
                <TR key={r.id}>
                  <TD className="whitespace-nowrap">{monthLabel(r.month) || r.month}</TD>
                  <TD>
                    <BoolText value={r.includes_margin} />
                  </TD>
                  <TD>
                    <ReportStatus trigger={r.trigger} sentAt={r.sent_at} />
                  </TD>
                  <TD>
                    <DateText value={r.created_at} time />
                  </TD>
                  <TD className="text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      loading={opening === r.id}
                      onClick={() => void download(r.id)}
                    >
                      {t("page.monthly.download")}
                    </Button>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
