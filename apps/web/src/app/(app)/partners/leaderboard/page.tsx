"use client";

import { useQuery } from "@tanstack/react-query";
import { Medal } from "lucide-react";
import { api, unwrap } from "@/api/client";
import { DataTable } from "@/components/data/CrudPage";
import { Card, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { useI18n } from "@/i18n/I18nProvider";
import { cn } from "@/lib/utils";

const PODIUM = ["text-warning", "text-muted-foreground", "text-[oklch(0.55_0.1_50)]"];

export default function PartnersLeaderboardPage() {
  const { t } = useI18n();
  const board = useQuery({
    queryKey: ["partners", "leaderboard"],
    queryFn: () => unwrap(api.GET("/api/v1/partners-leaderboard")),
  });
  const rows = board.data ?? [];

  return (
    <div>
      <PageHeader
        title={t("nav.partnersLeaderboard")}
        description={t("page.leaderboard.description")}
      />
      <Card>
        {board.isPending ? (
          <Spinner />
        ) : board.isError ? (
          <ErrorState error={board.error} onRetry={() => void board.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState />
        ) : (
          <DataTable
            rowKey={(r) => r.partner_id}
            rows={rows}
            columns={[
              {
                key: "rank",
                label: "page.leaderboard.rank",
                render: (r) => (
                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums">
                    {r.rank <= 3 ? (
                      <Medal className={cn("size-4", PODIUM[r.rank - 1])} aria-hidden />
                    ) : null}
                    {r.rank}
                  </span>
                ),
              },
              { key: "name" },
              { key: "code", kind: "mono", showInList: true },
              { key: "level" },
              { key: "points_year", kind: "int" },
            ]}
          />
        )}
      </Card>
    </div>
  );
}
