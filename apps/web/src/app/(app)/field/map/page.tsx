"use client";

/**
 * Dala savdosi xaritasi (CLAUDE.md 7.10): qurilish obyektlari holat ranglarida, filtrlar,
 * obyekt kartasi va tashriflar, kunlik marshrut. Ma'lumot mavjud endpointlardan — doira
 * (own/team/all) serverda kesiladi. Leaflet faqat shu sahifada, kechiktirib yuklanadi.
 */
import { useQuery } from "@tanstack/react-query";
import { List } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import * as React from "react";
import { api, request, unwrap } from "@/api/client";
import { useResourceAll, useResourceList } from "@/api/hooks";
import { useAuth } from "@/auth/AuthProvider";
import { DateText, EnumBadge } from "@/components/data/display";
import { MemberName, MemberPicker, RefName } from "@/components/data/refs";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/misc";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import {
  SITE_STATUS_COLORS,
  SITE_STATUSES,
  fieldHints,
  mapCenterOf,
  statusCounts,
  toMapPoints,
} from "@/features/fieldMap";
import { useI18n } from "@/i18n/I18nProvider";
import { todayIso } from "@/lib/format";
import { formatNumber } from "@/lib/money";
import { cn } from "@/lib/utils";

const SitesMap = dynamic(() => import("@/features/SitesMap"), {
  ssr: false,
  loading: () => <Skeleton className="h-[min(70vh,640px)] w-full rounded-xl" />,
});

/** `listAll` ko'pi bilan 10 × 200 yozuv oladi. */
const MAX_OBJECTS = 2000;

export default function FieldMapPage() {
  const { t, te, lang } = useI18n();
  const { me, can } = useAuth();
  const [status, setStatus] = React.useState<string | null>(null);
  const [owner, setOwner] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [day, setDay] = React.useState(() => todayIso(me?.tenant.timezone));
  const [showRoute, setShowRoute] = React.useState(false);

  // Holat filtri mijoz tomonida: sanoq (raqam + tavsiya) barcha holatlar bo'yicha qoladi.
  const objects = useResourceAll("site-objects", owner ? { owner_id: owner } : {});
  const all = React.useMemo(() => toMapPoints(objects.data ?? []), [objects.data]);
  const counts = React.useMemo(() => statusCounts(all), [all]);
  const points = React.useMemo(
    () => (status ? all.filter((p) => p.status === status) : all),
    [all, status],
  );
  const hints = fieldHints(counts);

  const route = useQuery({
    queryKey: ["visits", "route", day],
    queryFn: () => unwrap(api.GET("/api/v1/visits/route", { params: { query: { day } } })),
    enabled: Boolean(day),
  });
  const routePoints = React.useMemo(
    () =>
      showRoute
        ? (route.data ?? []).map((s) => ({ lat: Number(s.lat), lng: Number(s.lng) }))
        : null,
    [route.data, showRoute],
  );
  const picked = (objects.data ?? []).find((o) => o.id === selected) ?? null;
  // Obyekt hali yo'q bo'lsa xarita kompaniya sozlamasidagi joydan ochiladi (butun dunyo emas)
  const tenantSettings = useQuery({
    queryKey: ["tenant", "settings"],
    queryFn: () => request<Record<string, unknown>>("GET", "/tenant/settings"),
    enabled: can("tenant.read"),
    staleTime: 10 * 60_000,
  });
  const center = React.useMemo(() => mapCenterOf(tenantSettings.data), [tenantSettings.data]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("nav.fieldMap")}
        description={t("page.fieldMap.description")}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/field/objects">
              <List className="size-4" aria-hidden />
              {t("page.fieldMap.openList")}
            </Link>
          </Button>
        }
      />

      {/* Raqam → tavsiya */}
      <Card>
        <CardContent className="flex flex-col gap-3 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStatus(null)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium ring-1 ring-border",
                status === null ? "bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              {t("common.all")} · {formatNumber(all.length, lang, 0)}
            </button>
            {SITE_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={status === s}
                onClick={() => setStatus(status === s ? null : s)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ring-border",
                  status === s ? "bg-muted ring-2 ring-primary" : "hover:bg-muted",
                )}
              >
                <span
                  aria-hidden
                  className="size-2.5 rounded-full"
                  style={{ background: SITE_STATUS_COLORS[s] }}
                />
                {te("siteObjectStatus", s)} · {formatNumber(counts[s], lang, 0)}
              </button>
            ))}
            <label className="ml-auto flex min-w-48 flex-col gap-1 text-xs text-muted-foreground">
              {t("field.owner_id")}
              <MemberPicker value={owner} onChange={setOwner} />
            </label>
          </div>
          <ul className="flex flex-col gap-1 text-sm">
            {hints.map((h) => (
              <li key={h.key} className="text-muted-foreground">
                {t(h.key, { count: formatNumber(h.count, lang, 0) })}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {objects.isError ? (
        <ErrorState error={objects.error} onRetry={() => void objects.refetch()} />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex flex-col gap-2">
            {objects.isPending ? (
              <Skeleton className="h-[min(70vh,640px)] w-full rounded-xl" />
            ) : (
              <SitesMap
                points={points}
                selectedId={selected}
                onSelect={setSelected}
                route={routePoints}
                attribution={t("page.fieldMap.attribution")}
                center={center}
              />
            )}
            <p className="text-xs text-muted-foreground">
              {t("page.fieldMap.count", { count: formatNumber(points.length, lang, 0) })}
            </p>
            {(objects.data?.length ?? 0) >= MAX_OBJECTS ? (
              <Alert variant="warning">
                {t("page.fieldMap.truncated", { count: formatNumber(MAX_OBJECTS, lang, 0) })}
              </Alert>
            ) : null}
          </div>

          <div className="flex flex-col gap-4">
            <Card>
              {picked ? (
                <SiteCard site={picked} />
              ) : (
                <CardContent className="pt-4 text-sm text-muted-foreground">
                  {t("page.fieldMap.pick")}
                </CardContent>
              )}
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t("page.fieldMap.route")}</CardTitle>
                <p className="text-xs text-muted-foreground">{t("page.fieldMap.routeHint")}</p>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-wrap items-end gap-2">
                  <DateInput value={day} onChange={(v) => setDay(v || todayIso())} />
                  <label className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={showRoute}
                      onChange={(e) => setShowRoute(e.target.checked)}
                    />
                    {t("page.fieldMap.showRoute")}
                  </label>
                </div>
                {route.isPending ? (
                  <Skeleton className="h-16 w-full" />
                ) : route.isError ? (
                  <ErrorState error={route.error} onRetry={() => void route.refetch()} />
                ) : (route.data ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("page.fieldMap.routeEmpty")}</p>
                ) : (
                  <ol className="flex flex-col gap-1.5 text-sm">
                    {(route.data ?? []).map((stop, i) => (
                      <li key={`${stop.site_object_id}-${i}`}>
                        <button
                          type="button"
                          onClick={() => setSelected(stop.site_object_id)}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-muted"
                        >
                          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                            {i + 1}
                          </span>
                          <span className="flex-1 truncate">{stop.name}</span>
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {t("page.fieldMap.km", {
                              km: formatNumber(stop.distance_km, lang, 1),
                            })}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

type Site = NonNullable<ReturnType<typeof useResourceAll<"site-objects">>["data"]>[number];

function SiteCard({ site }: { site: Site }) {
  const { t } = useI18n();
  const visits = useResourceList("visits", { site_object_id: site.id }, { limit: 20 });
  return (
    <>
      <CardHeader>
        <CardTitle className="flex items-start justify-between gap-2">
          <span className="min-w-0 break-words">{site.name}</span>
          <EnumBadge group="siteObjectStatus" value={site.status} />
        </CardTitle>
        {site.address ? <p className="text-xs text-muted-foreground">{site.address}</p> : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted-foreground">{t("field.owner_id")}</dt>
          <dd>
            <MemberName id={site.owner_id} />
          </dd>
          <dt className="text-muted-foreground">{t("field.contact_id")}</dt>
          <dd>
            <RefName resource="contacts" id={site.contact_id} />
          </dd>
          <dt className="text-muted-foreground">{t("field.deal_id")}</dt>
          <dd>
            <RefName resource="deals" id={site.deal_id} />
          </dd>
        </dl>
        {site.notes ? <p className="whitespace-pre-line">{site.notes}</p> : null}
        <div className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("page.fieldMap.visits")}
          </h3>
          {visits.isPending ? (
            <Skeleton className="h-12 w-full" />
          ) : visits.isError ? (
            <ErrorState error={visits.error} onRetry={() => void visits.refetch()} />
          ) : visits.items.length === 0 ? (
            <EmptyState title={t("page.fieldMap.noVisits")} />
          ) : (
            <ul className="flex flex-col divide-y">
              {visits.items.map((v) => (
                <li key={v.id} className="flex flex-col gap-0.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <EnumBadge group="visitResult" value={v.result} />
                    <span className="text-xs text-muted-foreground">
                      <DateText value={v.visited_at} time />
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    <MemberName id={v.membership_id} />
                  </span>
                  {v.notes ? <p>{v.notes}</p> : null}
                  {v.next_step ? (
                    <p className="text-xs">
                      <span className="font-medium">{t("page.fieldMap.nextStep")}: </span>
                      {v.next_step}
                      {v.next_step_at ? (
                        <>
                          {" · "}
                          <DateText value={v.next_step_at} time />
                        </>
                      ) : null}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {visits.hasNextPage ? (
            <Button
              variant="ghost"
              size="sm"
              loading={visits.isFetchingNextPage}
              onClick={() => void visits.fetchNextPage()}
            >
              {t("common.loadMore")}
            </Button>
          ) : null}
        </div>
      </CardContent>
    </>
  );
}
