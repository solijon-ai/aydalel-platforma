"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api, unwrap } from "@/api/client";
import { EnumBadge, Money } from "@/components/data/display";
import { AgingCards } from "@/features/AgingCards";
import { Card, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useI18n } from "@/i18n/I18nProvider";

export default function DebtsPage() {
  const { t } = useI18n();
  const query = useQuery({ queryKey: ["debts"], queryFn: () => unwrap(api.GET("/api/v1/debts")) });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("nav.debts")} description={t("page.debts.description")} />
      {query.isPending ? (
        <Spinner />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <AgingCards aging={query.data.aging} currency={query.data.currency} />
          <Card>
            <CardHeader>
              <CardTitle>{t("page.debts.debtors")}</CardTitle>
            </CardHeader>
            {query.data.items.length === 0 ? (
              <EmptyState title={t("page.debts.none")} />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>{t("field.contact_id")}</TH>
                    <TH className="text-right">{t("page.debts.outstanding")}</TH>
                    <TH className="text-right">{t("page.debts.overdue")}</TH>
                    <TH className="text-right">{t("page.debts.days")}</TH>
                    <TH>{t("page.debts.bucket")}</TH>
                  </tr>
                </THead>
                <TBody>
                  {query.data.items.map((row) => (
                    <TR key={row.contact_id}>
                      <TD>
                        <Link
                          href={`/contacts/${row.contact_id}`}
                          className="text-primary hover:underline"
                        >
                          {row.contact_name}
                        </Link>
                      </TD>
                      <TD className="text-right">
                        <Money value={row.outstanding_base} currency={query.data.currency} />
                      </TD>
                      <TD className="text-right font-medium text-destructive">
                        <Money value={row.overdue_base} currency={query.data.currency} />
                      </TD>
                      <TD className="text-right tabular-nums">{row.max_days_overdue}</TD>
                      <TD>
                        <EnumBadge group="aging" value={row.bucket} />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
