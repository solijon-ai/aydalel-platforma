import { useEffect, useMemo, useRef, useState } from "react";
import { useContact, useItem, useList } from "../api/queries";
import type { Deal, SiteObject, VisitResult } from "../api/types";
import { useAuth } from "../auth/AuthProvider";
import { Icon } from "../components/icons";
import { goBack, Screen, useNavState } from "../components/nav";
import { useToast } from "../components/toast";
import {
  Button,
  Centered,
  Chip,
  Field,
  MainButton,
  Section,
  useUnsavedGuard,
} from "../components/ui";
import { useI18n, type MessageKey } from "../i18n";
import { distanceMeters } from "../lib/geo";
import { useOnline } from "../lib/online";
import { fromLocalInput, toLocalInput, tomorrowAt10 } from "../lib/time";
import { uuid } from "../lib/uuid";
import { deletePhoto, loadPhoto, savePhoto } from "../offline/photos";
import { useQueueOwner, visitQueue } from "../offline/useVisitQueue";
import { haptic } from "../telegram/webapp";
import { formatDistance, useMyPosition } from "./Visits";

const RESULTS: VisitResult[] = ["met", "not_met", "offer", "contract", "other"];
const NEAR_METERS = 500;
const MAX_PHOTOS = 5;
/** GPS yo'q paytda tanlash uchun ko'rsatiladigan obyektlar soni. */
const MAX_PICK = 20;

/** Backend 6 kasr xonagacha qabul qiladi (`VisitIn.lat/lng`: decimal_places=6). */
function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Biriktirilgan rasmning kichik ko'rinishi (qurilmadagi nusxadan) va olib tashlash tugmasi. */
function PhotoThumb({
  photoKey,
  index,
  onRemove,
}: {
  photoKey: string;
  index: number;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    void loadPhoto(photoKey)
      .then((blob) => {
        if (!alive || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      // Xotira to'lib qolmasin (arzon telefon): rasm havolasi darhol bo'shatiladi.
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoKey]);
  const label = t("visits.photo_alt", { n: index + 1 });
  return (
    <div className="photo-thumb">
      {url ? (
        <img src={url} alt={label} />
      ) : (
        <span className="photo-thumb-empty" role="img" aria-label={label}>
          <Icon name="image" />
        </span>
      )}
      <button
        type="button"
        className="photo-remove"
        aria-label={`${t("visits.photo_remove")}: ${label}`}
        onClick={onRemove}
      >
        ×
      </button>
    </div>
  );
}

interface VisitContext extends Record<string, unknown> {
  deal_id: string | null;
  contact_id: string | null;
  site_object_id: string | null;
}

/** Dala tashrifi: faqat `visits.manage` ruxsati bilan (deep link va to'g'ridan-to'g'ri yo'l ham). */
export default function VisitForm() {
  const { can } = useAuth();
  const { t } = useI18n();
  if (!can("visits.manage")) {
    return (
      <Screen title={t("today.log_visit")} back="/more/visits">
        <Centered>
          <div className="notice">
            <div className="notice-icon">🔒</div>
            <p className="muted">{t("visits.no_permission")}</p>
          </div>
        </Centered>
      </Screen>
    );
  }
  return <VisitFormInner />;
}

/** Dala tashrifi: GPS + natija + izoh + keyingi qadam + rasm. Internet bo'lmasa ham saqlanadi. */
function VisitFormInner() {
  const { t, lang } = useI18n();
  const owner = useQueueOwner();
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
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const online = useOnline();
  // Yozilgan tashrif saqlanmasdan ilova yopilsa — Telegram avval so'raydi.
  useUnsavedGuard(
    !saving && Boolean(result || notes.trim() || nextStep.trim() || photos.length > 0),
  );

  const deal = useItem<Deal>("deals", ctx.deal_id);
  const contact = useContact(ctx.contact_id ?? deal.data?.contact_id);
  const objects = useList<SiteObject>("site-objects", { limit: 200 }, { retry: false });
  const nearby = useMemo(() => {
    const all = objects.data?.items ?? [];
    // GPS yo'q: obyektni qo'lda tanlash mumkin bo'lsin (tashrif uning joylashuvi bilan yoziladi).
    if (!pos) {
      const selected = all.filter((o) => o.id === siteId);
      return [...selected, ...all.filter((o) => o.id !== siteId)].slice(0, MAX_PICK);
    }
    return all
      .map((o) => ({ ...o, d: distanceMeters(pos, o) }))
      .filter((o) => o.d <= NEAR_METERS || o.id === siteId)
      .sort((a, b) => a.d - b.d)
      .slice(0, 5);
  }, [objects.data, pos, siteId]);

  const addPhoto = async (files: FileList | null) => {
    if (!files) return;
    const keys: string[] = [];
    try {
      for (const f of Array.from(files).slice(0, MAX_PHOTOS - photos.length)) {
        keys.push(await savePhoto(f));
      }
    } catch {
      // IndexedDB yopiq/to'lgan — saqlanganlari qoladi, foydalanuvchiga aytiladi.
      toast.show(t("visits.photo_save_failed"), "error");
    }
    if (keys.length) setPhotos((p) => [...p, ...keys]);
  };

  // Joylashuv: GPS, bo'lmasa tanlangan obyektniki (backend koordinatasiz tashrifni qabul qilmaydi).
  const selectedObject = (objects.data?.items ?? []).find((o) => o.id === siteId) ?? null;
  const location = pos
    ? { lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy, noGps: false }
    : selectedObject
      ? { lat: selectedObject.lat, lng: selectedObject.lng, accuracy: null, noGps: true }
      : null;

  const save = async () => {
    if (!location || !result || saving) return;
    setSaving(true);
    try {
      await visitQueue.enqueue(
        {
          client_ref: clientRef,
          deal_id: ctx.deal_id ?? null,
          contact_id: ctx.contact_id ?? deal.data?.contact_id ?? null,
          site_object_id: siteId,
          lat: round6(location.lat),
          lng: round6(location.lng),
          accuracy_m: location.accuracy !== null ? Math.round(location.accuracy) : null,
          result,
          notes: notes.trim() || null,
          next_step: nextStep.trim() || null,
          next_step_at: nextStep.trim() && nextAt ? fromLocalInput(nextAt) : null,
          photo_keys: photos,
          visited_at: new Date().toISOString(),
        },
        owner,
        { noGps: location.noGps },
      );
    } catch {
      toast.show(t("visits.save_failed"), "error");
      setSaving(false);
      return;
    }
    try {
      haptic.success();
      await visitQueue.sync().catch(() => undefined);
      const pending = await visitQueue.has(clientRef).catch(() => true);
      toast.show(pending ? t("visits.saved_offline") : t("visits.saved"), pending ? "info" : "ok");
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
                    pos.accuracy !== null
                      ? ` · ±${t("unit.m", { n: Math.round(pos.accuracy) })}`
                      : ""
                  }`
                : selectedObject
                  ? t("visits.no_gps_object")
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
                {"d" in o ? ` · ${formatDistance(o.d as number, lang, t)}` : ""}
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
        <Field label={t("visits.next_step_at")}>
          <input
            className="input"
            type="datetime-local"
            value={nextAt}
            onChange={(e) => setNextAt(e.target.value)}
          />
        </Field>
      )}

      <div className="photos">
        {photos.map((k, index) => (
          <PhotoThumb
            key={k}
            photoKey={k}
            index={index}
            onRemove={() => {
              void deletePhoto(k);
              setPhotos((p) => p.filter((x) => x !== k));
            }}
          />
        ))}
        {photos.length < MAX_PHOTOS && (
          <>
            <Button variant="secondary" small onClick={() => cameraRef.current?.click()}>
              <Icon name="camera" size={16} /> {t("visits.photo_camera")}
            </Button>
            <Button variant="secondary" small onClick={() => galleryRef.current?.click()}>
              <Icon name="image" size={16} /> {t("visits.photo_gallery")}
            </Button>
          </>
        )}
        {/* Ikki yo'l: kamera (darhol suratga olish) va galereya (oldin olingan rasmlar). */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void addPhoto(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void addPhoto(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {!location && !gpsLoading && result && (
        <div className="hint warn-text" role="status">
          {t("visits.need_location")}
        </div>
      )}
      {!online && (
        <div className="hint warn-text" role="status">
          {t("visits.offline_hint")}
        </div>
      )}

      <MainButton
        text={t("common.save")}
        disabled={!location || !result}
        busy={saving}
        onClick={() => void save()}
      />
    </Screen>
  );
}
