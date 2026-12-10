"use client";

import { CrudPage } from "@/components/data/CrudPage";
import { Badge } from "@/components/ui/misc";
import { sourceHealth } from "@/features/tenders";
import { useI18n } from "@/i18n/I18nProvider";

function HealthCell({
  row,
}: {
  row: Parameters<typeof sourceHealth>[0] & { last_error?: string | null };
}) {
  const { t } = useI18n();
  const health = sourceHealth(row);
  const errors = row.error_count ?? 0;
  const lastError = row.last_error;
  if (health === "disabled")
    return (
      <Badge tone="default" title={t("page.tenderSources.disabledHint")}>
        {t("page.tenderSources.disabled")}
      </Badge>
    );
  if (health === "never")
    return (
      <Badge tone="warning" title={t("page.tenderSources.neverRunHint")}>
        {t("page.tenderSources.neverRun")}
      </Badge>
    );
  if (health === "ok") return <Badge tone="success">{t("page.tenderSources.ok")}</Badge>;
  return (
    <span className="flex flex-col gap-0.5">
      <Badge tone="danger">{t("page.tenderSources.errors", { count: errors })}</Badge>
      {lastError ? (
        <span className="line-clamp-2 max-w-xs text-xs text-muted-foreground">{lastError}</span>
      ) : null}
    </span>
  );
}

export default function TenderSourcesPage() {
  return (
    <CrudPage
      resource="tender-sources"
      title="nav.tenderSources"
      description="page.tenderSources.description"
      managePermission="radar.manage"
      wideForm
      filters={[{ name: "active", kind: "bool" }]}
      columns={[
        { key: "name" },
        { key: "base_url", kind: "mono" },
        { key: "min_interval_minutes", kind: "int" },
        { key: "last_run_at", kind: "datetime" },
        { key: "last_success_at", kind: "datetime" },
        {
          key: "error_count",
          render: (row) => <HealthCell row={row} />,
        },
        { key: "active", kind: "bool" },
        { key: "code", kind: "mono" },
      ]}
      fields={[
        { name: "name", kind: "text", required: true },
        { name: "code", kind: "text", required: true, createOnly: true, hint: "page.codeHint" },
        { name: "base_url", kind: "url", required: true, wide: true },
        {
          name: "min_interval_minutes",
          kind: "int",
          default: "90",
          hint: "page.tenderSources.intervalHint",
        },
        {
          name: "settings",
          kind: "json",
          jsonEmpty: "object",
          hint: "page.tenderSources.settingsHint",
        },
        { name: "active", kind: "bool", default: true },
      ]}
    />
  );
}
