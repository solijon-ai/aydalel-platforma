"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api, unwrap } from "@/api/client";
import { Money } from "@/components/data/display";
import { Avatar } from "@/components/ui/avatar";
import { AdvicePanel } from "@/features/advice";
import { AGING_COLORS, AgingCards } from "@/features/AgingCards";
import { Card, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { useI18n } from "@/i18n/I18nProvider";
import { cn } from "@/lib/utils";

export default function DebtsPage() {
  const { t, te } = useI18n();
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
          <AdvicePanel screen="debts" />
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
                          className="flex items-center gap-2.5 font-medium hover:text-primary hover:underline"
                        >
                          <Avatar name={row.contact_name ?? ""} className="size-8 text-[11px]" />
                          {row.contact_name}
                        </Link>
                      </TD>
                      <TD className="text-right">
                        <Money
                          value={row.outstanding_base}
                          currency={query.data.currency}
                          className="font-display font-semibold"
                        />
                      </TD>
                      <TD className="text-right">
                        <Money
                          value={row.overdue_base}
                          currency={query.data.currency}
                          className={cn(
                            "font-display",
                            Number(row.overdue_base) > 0
                              ? "font-bold text-destructive"
                              : "text-muted-foreground",
                          )}
                        />
                        <span
                          className={cn(
                            "mt-1 ml-auto h-1 w-24 overflow-hidden rounded-full bg-muted",
                            Number(row.overdue_base) > 0 ? "block" : "hidden",
                          )}
                        >
                          <span
                            className="block h-full rounded-full bg-destructive"
                            style={{
                              width: `${
                                Number(row.outstanding_base) > 0
                                  ? Math.min(
                                      100,
                                      (Number(row.overdue_base) / Number(row.outstanding_base)) *
                                        100,
                                    )
                                  : 0
                              }%`,
                            }}
                          />
                        </span>
                      </TD>
                      <TD className="text-right">
                        <span
                          className="inline-block min-w-10 rounded-full px-2 py-0.5 text-center text-xs font-bold tabular-nums text-white"
                          style={{
                            background:
                              AGING_COLORS[row.bucket as keyof typeof AGING_COLORS] ??
                              "var(--color-brand)",
                          }}
                        >
                          {row.max_days_overdue}
                        </span>
                      </TD>
                      <TD>
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
                          style={{
                            background: `color-mix(in oklch, ${AGING_COLORS[row.bucket as keyof typeof AGING_COLORS] ?? "var(--color-brand)"} 15%, transparent)`,
                          }}
                        >
                          <span
                            aria-hidden
                            className="size-2 rounded-full"
                            style={{
                              background:
                                AGING_COLORS[row.bucket as keyof typeof AGING_COLORS] ??
                                "var(--color-brand)",
                            }}
                          />
                          {te("aging", row.bucket)}
                        </span>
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
