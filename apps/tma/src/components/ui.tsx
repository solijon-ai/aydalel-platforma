import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { ApiError } from "../api/client";
import { shownOfTotal } from "../api/paging";
import { currentLang, translate, useI18n } from "../i18n";
import { errorMessage } from "../lib/errors";
import { formatMoney, formatMoneyShort } from "../lib/money";
import {
  haptic,
  holdClosingConfirmation,
  isInTelegram,
  pushBackHandler,
  webApp,
} from "../telegram/webapp";

export function Centered({ children }: { children: ReactNode }) {
  return <div className="centered">{children}</div>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="spinner-wrap" role="status">
      <div className="spinner" />
      {label && <div className="muted small">{label}</div>}
    </div>
  );
}

export function Button({
  children,
  onClick,
  disabled,
  variant = "primary",
  busy,
  type = "button",
  small,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger" | "plain";
  busy?: boolean;
  type?: "button" | "submit";
  small?: boolean;
}) {
  return (
    <button
      type={type}
      className={`btn btn-${variant}${small ? " btn-small" : ""}`}
      disabled={disabled || busy}
      onClick={() => {
        haptic.tap();
        onClick?.();
      }}
    >
      {busy ? <span className="spinner spinner-inline" /> : children}
    </button>
  );
}

/** Xato matni (toast uchun): tarmoq yo'q bo'lsa — "Internet aloqasi yo'q", aks holda server xabari. */
export function errorText(error: unknown, fallback: string): string {
  return errorMessage(error, fallback, translate(currentLang.value, "error.network"));
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  const network = error instanceof ApiError && error.isNetwork;
  return (
    <div className="error-box">
      <div>{network ? t("error.network") : errorText(error, t("error.generic"))}</div>
      {onRetry && (
        <Button variant="secondary" small onClick={onRetry}>
          {t("common.retry")}
        </Button>
      )}
    </div>
  );
}

/** Rejadagi endpoint hali yo'q (404) — "tez orada" xabari, aks holda oddiy xato. */
export function SoonOrError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  if (error instanceof ApiError && error.isNotFound) {
    return <Empty icon="🛠" text={t("common.coming_soon")} />;
  }
  return <ErrorBox error={error} onRetry={onRetry} />;
}

// Eski chaqiruvlar emoji beradi — bir xil uslub uchun ikonaga o'giriladi.
const EMPTY_ICON: Record<string, IconName> = {
  "✅": "check",
  "🏗": "deals",
  "💬": "chat",
  "📍": "pin",
  "📝": "edit",
  "📦": "box",
  "🔓": "lock",
  "🔔": "bell",
  "🚚": "box",
  "🛠": "calc",
  "🧱": "box",
  "🎉": "check",
  "📭": "inbox",
};

export function Empty({ text, icon = "📭" }: { text: string; icon?: string }) {
  const name = EMPTY_ICON[icon];
  return (
    <div className="empty">
      <div className="empty-icon">{name ? <Icon name={name} size={28} /> : icon}</div>
      <div className="empty-text">{text}</div>
    </div>
  );
}

export function Section({
  title,
  action,
  children,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="section">
      {(title || action) && (
        <div className="section-head">
          <span>{title}</span>
          {action}
        </div>
      )}
      <div className="list">{children}</div>
    </section>
  );
}

export function Row({
  title,
  subtitle,
  right,
  left,
  onClick,
  chevron,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  left?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
}) {
  const body = (
    <>
      {left && <span className="row-left">{left}</span>}
      <span className="row-main">
        <span className="row-title">{title}</span>
        {subtitle && <span className="row-sub">{subtitle}</span>}
      </span>
      {right && <span className="row-right">{right}</span>}
      {chevron && <span className="chevron">›</span>}
    </>
  );
  if (!onClick) return <div className="row">{body}</div>;
  return (
    <button
      type="button"
      className="row row-button"
      onClick={() => {
        haptic.select();
        onClick();
      }}
    >
      {body}
    </button>
  );
}

export function Badge({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "accent" | "danger" | "warn" | "ok";
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Chip({
  children,
  active,
  onClick,
  tone,
  disabled,
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  tone?: "won" | "lost" | "open";
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`chip${active ? " chip-active" : ""}${tone ? ` chip-${tone}` : ""}`}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      onClick={() => {
        haptic.select();
        onClick?.();
      }}
    >
      {children}
    </button>
  );
}

export function Money({
  value,
  currency,
  short,
}: {
  value: string | null | undefined;
  currency: string | null | undefined;
  short?: boolean;
}) {
  const { lang } = useI18n();
  return (
    <span className="money">
      {short ? formatMoneyShort(value, currency, lang) : formatMoney(value, currency, lang)}
    </span>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="search">
      <span className="search-icon" aria-hidden="true">
        <Icon name="search" size={18} />
      </span>
      <input
        className="search-input"
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          className="search-clear"
          aria-label={t("common.clear")}
          onClick={() => onChange("")}
        >
          ×
        </button>
      )}
    </div>
  );
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** Pastdan chiqadigan oyna (bitta qo'l bilan ishlash uchun). */
export function Sheet({
  open,
  onClose,
  title,
  children,
  dirty,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  /** Ichida yozilgan, saqlanmagan ma'lumot bor: Telegram ilovani yopishdan oldin so'raydi. */
  dirty?: boolean;
}) {
  const titleId = useId();
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    // Telegram "orqaga" (Android'da tizim tugmasi ham) oynani yopadi, ekrandan chiqmaydi.
    const releaseBack = pushBackHandler(() => close.current());
    const releaseScroll = lockBodyScroll();
    return () => {
      window.removeEventListener("keydown", onKey);
      releaseBack();
      releaseScroll();
    };
  }, [open]);

  useUnsavedGuard(open && Boolean(dirty));

  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-handle" aria-hidden="true" />
        {title && (
          <div className="sheet-title" id={titleId}>
            {title}
          </div>
        )}
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

// Ustma-ust oynalar uchun hisoblagich: oxirgisi yopilgandagina sahifa yana aylanadi.
let scrollLocks = 0;

function lockBodyScroll(): () => void {
  scrollLocks += 1;
  if (scrollLocks === 1) document.body.classList.add("scroll-locked");
  return () => {
    scrollLocks -= 1;
    if (scrollLocks === 0) document.body.classList.remove("scroll-locked");
  };
}

/** Saqlanmagan ma'lumot bor paytda Telegram ilovani yopishdan oldin tasdiq so'raydi. */
export function useUnsavedGuard(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    return holdClosingConfirmation();
  }, [active]);
}

/**
 * Asosiy amal tugmasi: Telegram ichida — native MainButton, brauzerda — pastki HTML tugma.
 * Bir ekranda bittadan ko'p ishlatilmaydi.
 */
export function MainButton({
  text,
  onClick,
  disabled,
  busy,
}: {
  text: string;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const native = isInTelegram();
  const handler = useRef(onClick);
  useEffect(() => {
    handler.current = onClick;
  }, [onClick]);

  useEffect(() => {
    const mb = webApp()?.MainButton;
    if (!native || !mb) return;
    const cb = () => {
      haptic.tap();
      handler.current();
    };
    mb.setText(text).show().onClick(cb);
    return () => {
      mb.offClick(cb);
      mb.hideProgress().hide();
    };
  }, [native, text]);

  useEffect(() => {
    const mb = webApp()?.MainButton;
    if (!native || !mb) return;
    if (disabled || busy) mb.disable();
    else mb.enable();
    if (busy) mb.showProgress(false);
    else mb.hideProgress();
  }, [native, disabled, busy]);

  if (native) return null;
  return (
    <>
      <div className="mainbutton-spacer" />
      <div className="mainbutton-bar">
        <Button onClick={onClick} disabled={disabled} busy={busy}>
          {text}
        </Button>
      </div>
    </>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

/**
 * Bir nechta boshqaruv elementi (chiplar + maydon) uchun umumiy sarlavha. `<label>` emas:
 * aks holda sarlavhani bosish ichidagi birinchi tugmani (chipni) bosgan bo'lardi.
 */
export function FieldGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="field" role="group" aria-labelledby={id}>
      <span className="field-label" id={id}>
        {label}
      </span>
      {children}
    </div>
  );
}

export function Progress({ value }: { value: number | null }) {
  const pct = Math.max(0, Math.min(100, value ?? 0));
  const tone = pct >= 100 ? "ok" : pct >= 70 ? "accent" : "warn";
  return (
    <div className="progress">
      <div className={`progress-bar progress-${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * Keyingi sahifa: ro'yxat oxiriga yetganda o'zi yuklaydi (infinite scroll), tugma ham bor.
 * Oflayn yoki xato bo'lsa avtomatik urinmaydi — faqat tugma (cheksiz qayta so'rov bo'lmasin).
 */
export function LoadMore({
  hasNext,
  loading,
  onLoad,
  shown,
  total,
  error,
}: {
  hasNext: boolean;
  loading: boolean;
  onLoad: () => void;
  shown: number;
  total: number | null;
  error?: unknown;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const load = useRef(onLoad);
  useEffect(() => {
    load.current = onLoad;
  }, [onLoad]);
  useEffect(() => {
    const el = ref.current;
    if (!hasNext || loading || error || !el || typeof IntersectionObserver === "undefined") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) load.current();
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNext, loading, error]);
  if (!hasNext) return null;
  const counter = shownOfTotal(shown, total);
  return (
    <div ref={ref} className="load-more">
      <Button variant="plain" busy={loading} onClick={onLoad}>
        {t("common.load_more")}
        {counter ? ` · ${counter}` : ""}
      </Button>
    </div>
  );
}
