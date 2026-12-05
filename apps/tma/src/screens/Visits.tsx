import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { invalidateLists, useList, usePagedList } from "../api/queries";
import type { RouteStop, SiteObject, SiteObjectStatus, Visit } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Icon } from "../components/icons";
import { go, Screen } from "../components/nav";
import { useToast } from "../components/toast";
import {
  Badge,
  Button,
  Chip,
  Empty,
  errorText,
  Field,
  LoadMore,
  Row,
  Section,
  Sheet,
  SoonOrError,
  Spinner,
} from "../components/ui";
import { useI18n, type MessageKey, type Params } from "../i18n";
import { distanceMeters, mapLink, routeLink, routeLinkVia, type LatLng } from "../lib/geo";
import { queueErrorKey } from "../lib/labels";
import { formatNumber, type Lang } from "../lib/money";
import { addDays, formatDateTime, toLocalInput } from "../lib/time";
import { useVisitQueue } from "../offline/useVisitQueue";
import { payloadLocationSource } from "../offline/visitLocation";
import { confirmAction, getPosition, haptic, openExternal } from "../telegram/webapp";

const STATUS_TONE: Record<SiteObjectStatus, "default" | "accent" | "warn" | "ok"> = {
  new: "default",
  visited: "accent",
  offer: "warn",
  contract: "ok",
};

export function useMyPosition(auto = true) {
  const [pos, setPos] = useState<(LatLng & { accuracy: number | null }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(auto);
  const fetchPosition = useCallback(() => {
    getPosition()
      .then((p) => {
        setPos(p);
        setError(null);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  const locate = () => {
    setLoading(true);
    setError(null);
    fetchPosition();
  };
  useEffect(() => {
    if (auto) fetchPosition();
  }, [auto, fetchPosition]);
  return { pos, error, loading, locate };
}

/** Masofa: "350 m" / "1,2 km" — birlik tarjima qilinadi (ru: "м", "км"). */
export function formatDistance(
  m: number,
  lang: Lang,
  t: (key: MessageKey, params?: Params) => string,
): string {
  return m < 1000
    ? t("unit.m", { n: Math.round(m) })
    : t("unit.km", { n: formatNumber((m / 1000).toFixed(1), lang, 1) });
}

function NewSiteObjectSheet({ onClose, pos }: { onClose: () => void; pos: LatLng | null }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const create = useMutation({
    mutationFn: () =>
      api.post<SiteObject>("/site-objects", {
        name: name.trim(),
        lat: pos!.lat,
        lng: pos!.lng,
        address: address.trim() || null,
      }),
    onSuccess: () => {
      void invalidateLists(qc, "site-objects");
      toast.show(t("visits.object_created"));
      onClose();
    },
    onError: (e) => toast.show(errorText(e, t("error.generic")), "error"),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={t("visits.new_object")}
      dirty={Boolean(name.trim() || address.trim())}
    >
      {!pos && <p className="warn-text">{t("visits.no_gps")}</p>}
      <Field label={t("visits.object_name")}>
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t("visits.address")}>
        <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} />
      </Field>
      <Button
        disabled={!name.trim() || !pos}
        busy={create.isPending}
        onClick={() => create.mutate()}
      >
        {t("common.create")}
      </Button>
    </Sheet>
  );
}

/**
 * Obyekt qatori. Ichida uchta mustaqil bosiladigan joy: tashrif yozish (chap qism), yo'l va
 * xarita (o'ng tugmalar) — yo'l/xaritani bosish tashrif formasini ochib yubormaydi.
 */
function ObjectRow({
  object: o,
  detail,
  canLog,
  order,
  planned,
}: {
  object: Pick<SiteObject, "id" | "name" | "lat" | "lng"> & { status: string };
  detail: string;
  canLog: boolean;
  /** Marshrutdagi tartib raqami. */
  order?: number;
  /** Shu kunga "tashrif" vazifasi bor. */
  planned?: boolean;
}) {
  const { t } = useI18n();
  const tone = STATUS_TONE[o.status as SiteObjectStatus] ?? "default";
  const body = (
    <>
      <span className="row-title">
        {order !== undefined && <span className="muted">{order}. </span>}
        {o.name}
      </span>
      {detail && <span className="row-sub">{detail}</span>}
      <span className="obj-badges">
        <Badge tone={tone}>{t(`site.status.${o.status}` as MessageKey)}</Badge>
        {planned && <Badge tone="accent">{t("visits.planned")}</Badge>}
      </span>
    </>
  );
  return (
    <div className="row obj-row">
      {canLog ? (
        <button
          type="button"
          className="row-main row-main-button"
          aria-label={`${o.name}. ${t("visits.log_here")}`}
          onClick={() => {
            haptic.select();
            go("/more/visits/new", { site_object_id: o.id });
          }}
        >
          {body}
        </button>
      ) : (
        <span className="row-main">{body}</span>
      )}
      <span className="obj-actions">
        <button
          type="button"
          className="obj-action"
          onClick={() => openExternal(routeLink(o.lat, o.lng))}
        >
          {t("visits.route")}
        </button>
        <button
          type="button"
          className="obj-action"
          onClick={() => openExternal(mapLink(o.lat, o.lng))}
        >
          {t("visits.map")}
        </button>
      </span>
    </div>
  );
}

export default function Visits() {
  const { t, lang } = useI18n();
  const { can, me } = useAuth();
  const toast = useToast();
  const queue = useVisitQueue();
  const { pos, locate, loading } = useMyPosition();
  const [status, setStatus] = useState<SiteObjectStatus | null>(null);
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const weekAgo = useMemo(() => addDays(new Date(), -7).toISOString(), []);
  // Sahifalab ("Ko'proq yuklash"). Holat filtri yuklanganlar ichida — oflaynda ham keshdan
  // ishlaydi (filtr almashganda yangi so'rov kerak bo'lmaydi); masofa tartibi ham shunday.
  const objects = usePagedList<SiteObject>("site-objects", { limit: 100 }, { retry: false });
  const visits = useList<Visit>(
    "visits",
    { visited_at__gte: weekAgo, limit: 50 },
    { retry: false },
  );

  // Kunlik marshrut (7.10): bugungi "tashrif" vazifalari va o'z obyektlarim, eng yaqin qo'shni
  // tartibida. Joylashuv ~100 m gacha yaxlitlanadi — har GPS tebranishida qayta so'ralmaydi.
  const today = toLocalInput(new Date()).slice(0, 10);
  const startLat = pos ? pos.lat.toFixed(3) : undefined;
  const startLng = pos ? pos.lng.toFixed(3) : undefined;
  const route = useQuery({
    queryKey: ["visits", "route", today, startLat ?? null, startLng ?? null],
    queryFn: ({ signal }) =>
      api.get<RouteStop[]>("/visits/route", { day: today, lat: startLat, lng: startLng }, signal),
    enabled: can("visits.read"),
    retry: false,
    staleTime: 5 * 60_000,
  });
  const stops = route.data ?? [];

  const sorted = useMemo(() => {
    const items = objects.items.filter((o) => !status || o.status === status);
    if (!pos) return items.map((o) => ({ o, d: null as number | null }));
    return items
      .map((o) => ({ o, d: distanceMeters(pos, o) }))
      .sort((a, b) => (a.d ?? 0) - (b.d ?? 0));
  }, [objects.items, status, pos]);

  const syncNow = async () => {
    setSyncing(true);
    try {
      const r = await queue.syncNow();
      if (r.sent) toast.show(t("visits.synced", { count: r.sent }));
      else if (r.remaining) toast.show(t("visits.still_offline"), "info");
    } finally {
      setSyncing(false);
    }
  };

  /** Navbatdagi tashrifni o'chirish: tasdiq bilan; rasmlari ham qurilmadan o'chadi. */
  const discard = async (ref: string, photoCount: number) => {
    const message = photoCount
      ? t("visits.discard_confirm_photos", { count: photoCount })
      : t("visits.discard_confirm");
    if (!(await confirmAction(message))) return;
    await queue.discard(ref);
    toast.show(t("visits.discarded"), "info");
  };

  /** Egasi noma'lum (eski) tashrifni shu kompaniyaga biriktirish — faqat tasdiq bilan. */
  const claim = async (ref: string) => {
    if (!(await confirmAction(t("visits.claim_confirm", { company: me.tenant.name })))) return;
    if (await queue.claim(ref)) void syncNow();
  };

  const errorKey = (code: string | null) => {
    const key = queueErrorKey(code);
    return key ? t(key) : null;
  };

  const statuses: SiteObjectStatus[] = ["new", "visited", "offer", "contract"];
  const canLog = can("visits.manage");

  return (
    <Screen
      title={t("more.visits")}
      back="/more"
      actions={
        can("visits.manage") && (
          <button
            type="button"
            className="icon-btn accent"
            aria-label={t("visits.new_aria")}
            onClick={() => go("/more/visits/new")}
          >
            <Icon name="plus" />
          </button>
        )
      }
    >
      {queue.items.length > 0 && (
        <Section
          title={t("visits.queue", { count: queue.items.length })}
          action={
            <button
              type="button"
              className="link-btn"
              disabled={syncing}
              onClick={() => void syncNow()}
            >
              {syncing ? "…" : t("visits.sync_now")}
            </button>
          }
        >
          {queue.items.map((q) => (
            <Row
              key={q.client_ref}
              left={<Icon name={q.status === "failed" ? "bell" : "refresh"} size={18} />}
              title={t(`visit.result.${q.payload.result}` as MessageKey)}
              subtitle={[
                formatDateTime(q.payload.visited_at, lang),
                payloadLocationSource(q.payload) === "none"
                  ? t("visits.no_location_badge")
                  : q.no_gps
                    ? t("visits.no_gps_badge")
                    : null,
                q.payload.photo_keys.length
                  ? t("visits.photos_count", { count: q.payload.photo_keys.length })
                  : null,
                errorKey(q.last_error),
              ]
                .filter(Boolean)
                .join(" · ")}
              right={
                q.status === "failed" ? (
                  <span className="row-actions-inline">
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => void queue.retry(q.client_ref)}
                    >
                      {t("common.retry")}
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      aria-label={t("visits.discard")}
                      onClick={() => void discard(q.client_ref, q.payload.photo_keys.length)}
                    >
                      ×
                    </button>
                  </span>
                ) : (
                  <Badge tone="warn">{t("visits.waiting_sync")}</Badge>
                )
              }
            />
          ))}
        </Section>
      )}

      {queue.unknown.length > 0 && (
        <Section title={t("visits.unknown_owner_title", { count: queue.unknown.length })}>
          <div className="hint" role="note">
            {t("visits.unknown_owner_hint")}
          </div>
          {queue.unknown.map((q) => (
            <Row
              key={q.client_ref}
              left={<Icon name="bell" size={18} />}
              title={t(`visit.result.${q.payload.result}` as MessageKey)}
              subtitle={[
                formatDateTime(q.payload.visited_at, lang),
                q.payload.photo_keys.length
                  ? t("visits.photos_count", { count: q.payload.photo_keys.length })
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              right={
                <span className="row-actions-inline">
                  {canLog && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => void claim(q.client_ref)}
                    >
                      {t("visits.claim")}
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label={t("visits.discard")}
                    onClick={() => void discard(q.client_ref, q.payload.photo_keys.length)}
                  >
                    ×
                  </button>
                </span>
              }
            />
          ))}
        </Section>
      )}

      {queue.otherCount > 0 && (
        <div className="hint" role="status">
          {t("visits.other_owner", { count: queue.otherCount })}
        </div>
      )}

      {can("visits.manage") && (
        <Button onClick={() => go("/more/visits/new")}>
          <Icon name="pin" size={18} /> {t("today.log_visit")}
        </Button>
      )}

      {stops.length > 0 && (
        <Section
          title={t("visits.today_route", { count: stops.length })}
          action={
            stops.length > 1 ? (
              <button
                type="button"
                className="link-btn"
                onClick={() => openExternal(routeLinkVia(stops))}
              >
                {t("visits.route_all")}
              </button>
            ) : undefined
          }
        >
          {stops.map((stop, index) => (
            <ObjectRow
              key={stop.site_object_id}
              object={{ ...stop, id: stop.site_object_id }}
              detail={
                stop.distance_km > 0 ? `+${formatDistance(stop.distance_km * 1000, lang, t)}` : ""
              }
              canLog={canLog}
              order={index + 1}
              planned={Boolean(stop.task_id)}
            />
          ))}
        </Section>
      )}

      <Section
        title={t("visits.objects")}
        action={
          <span className="row-actions-inline">
            <button type="button" className="link-btn" disabled={loading} onClick={locate}>
              {loading ? "…" : t("visits.near_me")}
            </button>
            {can("visits.manage") && (
              <button type="button" className="link-btn" onClick={() => setCreating(true)}>
                + {t("common.add")}
              </button>
            )}
          </span>
        }
      >
        <div className="chips scroll-x pad">
          <Chip active={!status} onClick={() => setStatus(null)}>
            {t("common.all")}
          </Chip>
          {statuses.map((s) => (
            <Chip key={s} active={status === s} onClick={() => setStatus(status === s ? null : s)}>
              {t(`site.status.${s}` as MessageKey)}
            </Chip>
          ))}
        </div>
        {objects.isLoading && <Spinner />}
        {objects.error && (
          <SoonOrError error={objects.error} onRetry={() => void objects.refetch()} />
        )}
        {objects.data && sorted.length === 0 && <Empty icon="🏗" text={t("visits.no_objects")} />}
        {sorted.map(({ o, d }) => (
          <ObjectRow
            key={o.id}
            object={o}
            detail={[o.address, d !== null ? formatDistance(d, lang, t) : null]
              .filter(Boolean)
              .join(" · ")}
            canLog={canLog}
          />
        ))}
        <LoadMore
          hasNext={Boolean(objects.hasNextPage)}
          loading={objects.isFetchingNextPage}
          onLoad={() => void objects.fetchNextPage()}
          shown={objects.items.length}
          total={objects.total}
          error={objects.error}
        />
      </Section>

      <Section title={t("visits.recent")}>
        {visits.isLoading && <Spinner />}
        {visits.error && <SoonOrError error={visits.error} onRetry={() => void visits.refetch()} />}
        {visits.data?.items.length === 0 && <Empty icon="📍" text={t("visits.none")} />}
        {(visits.data?.items ?? []).map((v) => (
          <Row
            key={v.id}
            title={t(`visit.result.${v.result}` as MessageKey)}
            subtitle={[formatDateTime(v.visited_at, lang), v.notes].filter(Boolean).join(" · ")}
            onClick={v.deal_id ? () => go(`/deals/${v.deal_id}`) : undefined}
          />
        ))}
      </Section>
      {creating && <NewSiteObjectSheet pos={pos} onClose={() => setCreating(false)} />}
    </Screen>
  );
}
