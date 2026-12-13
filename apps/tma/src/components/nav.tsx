import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { navigate as hashNavigate } from "wouter/use-hash-location";
import { useInboxUnread } from "../api/inbox";
import { useAuth } from "../auth/AuthProvider";
import { useI18n, type MessageKey } from "../i18n";
import { haptic, isInTelegram, pushBackHandler } from "../telegram/webapp";
import { Icon, type IconName } from "./icons";

// Ilova ichidagi chuqurlik: "orqaga" tarixda ilova sahifasi bo'lsa history.back(),
// aks holda (masalan, havola orqali to'g'ridan-to'g'ri ochilgan) ota sahifaga o'tiladi.
let depth = 0;

/** O'tish. `state` — sahifaga qo'shimcha kontekst (masalan, tashrif uchun bitim), tarixda saqlanadi. */
export function go(path: string, state?: Record<string, unknown>): void {
  depth += 1;
  hashNavigate(path, { state: state ?? null });
}

/** `go(path, state)` bilan berilgan kontekst (sahifa ochilganda bir marta o'qiladi). */
export function useNavState<T extends Record<string, unknown>>(): Partial<T> {
  const [state] = useState<Partial<T>>(() => {
    const s: unknown = window.history.state;
    return s && typeof s === "object" ? (s as Partial<T>) : {};
  });
  return state;
}

export function goTab(path: string): void {
  depth = 0;
  hashNavigate(path, { replace: true });
}

export function goBack(fallback: string): void {
  if (depth > 0) {
    depth -= 1;
    window.history.back();
  } else {
    hashNavigate(fallback, { replace: true });
  }
}

export function useBackButton(fallback: string | undefined): (() => void) | undefined {
  const cb = useCallback(() => {
    haptic.tap();
    if (fallback) goBack(fallback);
  }, [fallback]);
  useEffect(() => {
    if (!fallback) return;
    // Umumiy navbat orqali: ustida pastki oyna ochiq bo'lsa "orqaga" avval uni yopadi.
    return pushBackHandler(cb);
  }, [fallback, cb]);
  return fallback ? cb : undefined;
}

export function Screen({
  title,
  back,
  actions,
  children,
  tabs = !back,
}: {
  title: ReactNode;
  /** Ota sahifa yo'li — berilsa "orqaga" ko'rsatiladi. */
  back?: string;
  actions?: ReactNode;
  children: ReactNode;
  tabs?: boolean;
}) {
  const { t } = useI18n();
  const onBack = useBackButton(back);
  const showArrow = onBack && !isInTelegram();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <div className={`screen${tabs ? " with-tabs" : ""}`}>
      <header className="header">
        {showArrow && (
          <button
            type="button"
            className="header-back"
            onClick={onBack}
            aria-label={t("common.back")}
          >
            <span className="header-back-icon">
              <Icon name="chevron" size={22} />
            </span>
          </button>
        )}
        <h1 className="header-title">{title}</h1>
        {actions && <div className="header-actions">{actions}</div>}
      </header>
      <main className="content">{children}</main>
      {tabs && <TabBar />}
    </div>
  );
}

/** Ombor bo'limi kimga ko'rinadi: modul yoqilgan va yuk chiqarish/qoldiqni boshqara oladi. */
export function warehouseVisible(
  can: (permission: string) => boolean,
  hasModule: (module: string) => boolean,
): boolean {
  return (
    hasModule("warehouse") && can("stock.read") && (can("deliveries.manage") || can("stock.manage"))
  );
}

interface Tab {
  path: string;
  icon: IconName;
  label: MessageKey;
  visible: boolean;
  badge?: number;
}

export function TabBar() {
  const [location] = useLocation();
  const { t } = useI18n();
  const { can, hasModule } = useAuth();
  const inboxVisible = hasModule("inbox") && can("inbox.read");
  const inboxBadge = useInboxUnread(inboxVisible);
  const tabs: Tab[] = [
    { path: "/", icon: "today", label: "tab.today", visible: true },
    {
      path: "/deals",
      icon: "deals",
      label: "tab.deals",
      // Savdo bilan ishlaydiganlarga; omborchi bitimni faqat ma'lumot sifatida o'qiydi
      visible: can("deals.read") && (can("crm.read") || can("deals.manage")),
    },
    { path: "/contacts", icon: "contacts", label: "tab.contacts", visible: can("crm.read") },
    {
      path: "/inbox",
      icon: "inbox",
      label: "tab.inbox",
      visible: inboxVisible,
      badge: inboxBadge,
    },
    {
      path: "/warehouse",
      icon: "box",
      label: "tab.warehouse",
      // Ombor xodimi uchun (yuk chiqarish yoki qoldiqni yurituvchi); menejerda narx/qoldiq bor.
      visible: warehouseVisible(can, hasModule),
    },
    { path: "/more", icon: "more", label: "tab.more", visible: true },
  ];
  const active = (path: string) =>
    path === "/" ? location === "/" : location === path || location.startsWith(path + "/");
  return (
    <nav className="tabbar">
      {tabs
        .filter((tab) => tab.visible)
        .map((tab) => (
          <button
            key={tab.path}
            type="button"
            className={`tab${active(tab.path) ? " tab-active" : ""}`}
            onClick={() => {
              haptic.select();
              goTab(tab.path);
            }}
          >
            <span className="tab-icon">
              <Icon name={tab.icon} active={active(tab.path)} />
            </span>
            <span className="tab-label">{t(tab.label)}</span>
            {tab.badge ? (
              <span className="tab-badge">{tab.badge > 99 ? "99+" : tab.badge}</span>
            ) : null}
          </button>
        ))}
    </nav>
  );
}
