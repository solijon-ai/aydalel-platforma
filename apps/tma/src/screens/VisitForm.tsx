import { useMemo, useRef, useState } from "react";
import { useContact, useItem, useList } from "../api/queries";
import type { Deal, SiteObject, VisitResult } from "../api/types";
import { Icon } from "../components/icons";
import { goBack, Screen, useNavState } from "../components/nav";
import { useToast } from "../components/toast";
import { Badge, Button, Chip, Field, MainButton, Section } from "../components/ui";
import { useI18n, type MessageKey } from "../i18n";
import { distanceMeters } from "../lib/geo";
import { fromLocalInput, toLocalInput, tomorrowAt10 } from "../lib/time";
import { uuid } from "../lib/uuid";
import { deletePhoto, savePhoto } from "../offline/photos";
import { visitQueue } from "../offline/useVisitQueue";
import { haptic } from "../telegram/webapp";
import { formatDistance, useMyPosition } from "./Visits";

const RESULTS: VisitResult[] = ["met", "not_met", "offer", "contract", "other"];
const NEAR_METERS = 500;

interface VisitContext extends Record<string, unknown> {
  deal_id: string | null;
  contact_id: string | null;
  site_object_id: string | null;
}

/** Dala tashrifi: GPS + natija + izoh + keyingi qadam + rasm. Internet bo'lmasa ham saqlanadi. */
export default function VisitForm() {
  const { t, lang } = useI18n();
  const toast = useToast();
  const ctx = useNavState<VisitContext>();
  // Bir forma — bitta client_ref: ikki marta bosilsa ham server takrorlamaydi.
  const [clientRef] = useState(() => uuid());
  const { pos, error: gpsError, loading: gpsLoading, locate } = useMyPosition();
  const [result, setResult] = useState<VisitResult | null>(null);
  const [notes, setNotes] = useState("");
  const [nextStep, setNextStep] = useState("");
  const [nextAt, setNextAt] = useState(() => toLocalInput(tomorrowAt10()));
  const [photos, setPhotos] = useState<string[]>([]);
  const [siteId, setSiteId] = useState<string | null>(ctx.site_object_id ?? null);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const deal = useItem<Deal>("deals", ctx.deal_id);
  const contact = useContact(ctx.contact_id ?? deal.data?.contact_id);
  const objects = useList<SiteObject>("site-objects", { limit: 200 }, { retry: false });
  const nearby = useMemo(() => {
    const all = objects.data?.items ?? [];
    if (!pos) return all.filter((o) => o.id === siteId);
    return all
      .map((o) => ({ ...o, d: distanceMeters(pos, o) }))
      .filter((o) => o.d <= NEAR_METERS || o.id === siteId)
      .sort((a, b) => a.d - b.d)
      .slice(0, 5);
  }, [objects.data, pos, siteId]);

  const addPhoto = async (files: FileList | null) => {
    if (!files) return;
    const keys: string[] = [];
    for (const f of Array.from(files).slice(0, 5 - photos.length)) keys.push(await savePhoto(f));
    setPhotos((p) => [...p, ...keys]);
  };

  const save = async () => {
    if (!pos || !result || saving) return;
    setSaving(true);
    try {
      await visitQueue.enqueue({
        client_ref: clientRef,
        deal_id: ctx.deal_id ?? null,
        contact_id: ctx.contact_id ?? deal.data?.contact_id ?? null,
        site_object_id: siteId,
        lat: pos.lat,
        lng: pos.lng,
        accuracy_m: pos.accuracy !== null ? Math.round(pos.accuracy) : null,
        result,
        notes: notes.trim() || null,
        next_step: nextStep.trim() || null,
        next_step_at: nextStep.trim() && nextAt ? fromLocalInput(nextAt) : null,
        photo_keys: photos,
        visited_at: new Date().toISOString(),
      });
      haptic.success();
      const r = await visitQueue.sync().catch(() => ({ sent: 0, failed: 0, remaining: 1 }));
      toast.show(
        r.remaining ? t("visits.saved_offline") : t("visits.saved"),
        r.remaining ? "info" : "ok",
      );
      goBack("/more/visits");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title={t("today.log_visit")} back="/more/visits">
      {(deal.data || contact.data) && (
        <div className="hero">
          {deal.data && <div className="hero-title">{deal.data.title}</div>}
          {contact.data && <div className="muted">{contact.data.full_name}</div>}
        </div>
      )}

      <Section>
        <div className="row">
          <span className="row-left">
            <Icon name="pin" />
          </span>
          <span className="row-main">
            <span className="row-title">
              {pos ? t("visits.gps_ok") : gpsLoading ? t("visits.gps_loading") : t("visits.no_gps")}
            </span>
            <span className="row-sub">
              {pos
                ? `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}${
                    pos.accuracy !== null ? ` · ±${Math.round(pos.accuracy)} m` : ""
                  }`
                : gpsError === "denied"
                  ? t("visits.gps_denied")
                  : ""}
            </span>
          </span>
          {!gpsLoading && (
            <button type="button" className="link-btn" onClick={locate}>
              {t("common.retry")}
            </button>
          )}
        </div>
      </Section>

      {nearby.length > 0 && (
        <Section title={t("visits.object")}>
          <div className="chips wrap pad">
            {nearby.map((o) => (
              <Chip
                key={o.id}
                active={siteId === o.id}
                onClick={() => setSiteId(siteId === o.id ? null : o.id)}
              >
                {o.name}
                {"d" in o ? ` · ${formatDistance(o.d as number, lang)}` : ""}
              </Chip>
            ))}
          </div>
        </Section>
      )}

      <Section title={t("visits.result")}>
        <div className="chips wrap pad">
          {RESULTS.map((r) => (
            <Chip key={r} active={result === r} onClick={() => setResult(r)}>
              {t(`visit.result.${r}` as MessageKey)}
            </Chip>
          ))}
        </div>
      </Section>

      <Field label={t("visits.notes")}>
        <textarea
          className="input"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      <Field label={t("deals.next_step")}>
        <input
          className="input"
          value={nextStep}
          placeholder={t("visits.next_step_placeholder")}
          onChange={(e) => setNextStep(e.target.value)}
        />
      </Field>
      {nextStep.trim() && (
        <input
          className="input"
          type="datetime-local"
          value={nextAt}
          onChange={(e) => setNextAt(e.target.value)}
        />
      )}

      <div className="photos">
        {photos.map((k) => (
          <Badge key={k}>
            <Icon name="camera" size={14} /> {k.slice(6, 12)}
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                void deletePhoto(k);
                setPhotos((p) => p.filter((x) => x !== k));
              }}
            >
              ×
            </button>
          </Badge>
        ))}
        {photos.length < 5 && (
          <Button variant="secondary" small onClick={() => fileRef.current?.click()}>
            <Icon name="camera" size={16} /> {t("visits.photo")}
          </Button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void addPhoto(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {!navigator.onLine && <div className="hint warn-text">{t("visits.offline_hint")}</div>}

      <MainButton
        text={t("common.save")}
        disabled={!pos || !result}
        busy={saving}
        onClick={() => void save()}
      />
    </Screen>
  );
}
