import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { invalidateLists, useList } from "../api/queries";
import type { SiteObject, SiteObjectStatus, Visit } from "../api/types";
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
  Row,
  Section,
  Sheet,
  SoonOrError,
  Spinner,
} from "../components/ui";
import { useI18n, type MessageKey } from "../i18n";
import { distanceMeters, mapLink, routeLink, type LatLng } from "../lib/geo";
import { formatNumber } from "../lib/money";
import { addDays, formatDateTime } from "../lib/time";
import { useVisitQueue } from "../offline/useVisitQueue";
import { getPosition, openExternal } from "../telegram/webapp";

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

export function formatDistance(m: number, lang: "uz" | "ru" | "en"): string {
  return m < 1000 ? `${Math.round(m)} m` : `${formatNumber((m / 1000).toFixed(1), lang, 1)} km`;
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
    <Sheet open onClose={onClose} title={t("visits.new_object")}>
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

export default function Visits() {
  const { t, lang } = useI18n();
  const { can } = useAuth();
  const toast = useToast();
  const queue = useVisitQueue();
  const { pos, locate, loading } = useMyPosition();
  const [status, setStatus] = useState<SiteObjectStatus | null>(null);
  const [creating, setCreating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const weekAgo = useMemo(() => addDays(new Date(), -7).toISOString(), []);
  const objects = useList<SiteObject>("site-objects", { limit: 200 }, { retry: false });
  const visits = useList<Visit>(
    "visits",
    { visited_at__gte: weekAgo, limit: 50 },
    { retry: false },
  );

  const sorted = useMemo(() => {
    const items = (objects.data?.items ?? []).filter((o) => !status || o.status === status);
    if (!pos) return items.map((o) => ({ o, d: null as number | null }));
    return items
      .map((o) => ({ o, d: distanceMeters(pos, o) }))
      .sort((a, b) => (a.d ?? 0) - (b.d ?? 0));
  }, [objects.data, status, pos]);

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

  const statuses: SiteObjectStatus[] = ["new", "visited", "offer", "contract"];

  return (
    <Screen
      title={t("more.visits")}
      back="/more"
      actions={
        can("visits.manage") && (
          <button type="button" className="icon-btn accent" onClick={() => go("/more/visits/new")}>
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
              subtitle={`${formatDateTime(q.payload.visited_at, lang)}${
                q.last_error ? ` · ${q.last_error}` : ""
              }`}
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
                      className="link-btn danger-text"
                      onClick={() => void queue.discard(q.client_ref)}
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

      {can("visits.manage") && (
        <Button onClick={() => go("/more/visits/new")}>
          <Icon name="pin" size={18} /> {t("today.log_visit")}
        </Button>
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
          <Row
            key={o.id}
            title={o.name}
            subtitle={[o.address, d !== null ? formatDistance(d, lang) : null]
              .filter(Boolean)
              .join(" · ")}
            right={
              <span className="stack-right">
                <Badge tone={STATUS_TONE[o.status] ?? "default"}>
                  {t(`site.status.${o.status}` as MessageKey)}
                </Badge>
                <span className="row-actions-inline">
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => openExternal(routeLink(o.lat, o.lng))}
                  >
                    {t("visits.route")}
                  </button>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => openExternal(mapLink(o.lat, o.lng))}
                  >
                    {t("visits.map")}
                  </button>
                </span>
              </span>
            }
            onClick={
              can("visits.manage")
                ? () => go("/more/visits/new", { site_object_id: o.id })
                : undefined
            }
          />
        ))}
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
