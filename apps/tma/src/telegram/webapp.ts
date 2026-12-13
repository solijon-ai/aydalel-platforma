// Telegram WebApp SDK (telegram-web-app.js) ustidan yupqa tiplangan qobiq.
// Telegram'dan tashqarida (brauzerda) SDK yo'q yoki initData bo'sh bo'ladi — shunda
// komponentlar o'z HTML tugmalarini ko'rsatadi (MainButton/BackButton zaxirasi).

type HapticImpact = "light" | "medium" | "heavy" | "rigid" | "soft";
type HapticNotice = "error" | "success" | "warning";

interface TgButton {
  setText(text: string): TgButton;
  show(): TgButton;
  hide(): TgButton;
  enable(): TgButton;
  disable(): TgButton;
  showProgress(leaveActive?: boolean): TgButton;
  hideProgress(): TgButton;
  onClick(cb: () => void): TgButton;
  offClick(cb: () => void): TgButton;
}

interface TgBackButton {
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

export interface TgLocationData {
  latitude: number;
  longitude: number;
  horizontal_accuracy?: number | null;
}

interface TgLocationManager {
  isInited: boolean;
  isLocationAvailable: boolean;
  isAccessRequested: boolean;
  isAccessGranted: boolean;
  init(cb?: () => void): void;
  getLocation(cb: (data: TgLocationData | null) => void): void;
  openSettings(): void;
}

interface TgWebApp {
  initData: string;
  initDataUnsafe: {
    user?: { id: number; first_name?: string; language_code?: string };
    start_param?: string;
  };
  version: string;
  platform: string;
  colorScheme: "light" | "dark";
  isVersionAtLeast(version: string): boolean;
  ready(): void;
  expand(): void;
  close(): void;
  MainButton: TgButton;
  BackButton: TgBackButton;
  HapticFeedback?: {
    impactOccurred(style: HapticImpact): void;
    notificationOccurred(type: HapticNotice): void;
    selectionChanged(): void;
  };
  LocationManager?: TgLocationManager;
  openLink(url: string, options?: { try_instant_view?: boolean }): void;
  openTelegramLink(url: string): void;
  showConfirm?(message: string, cb: (ok: boolean) => void): void;
  disableVerticalSwipes?(): void;
  enableClosingConfirmation?(): void;
  disableClosingConfirmation?(): void;
  onEvent(event: string, cb: () => void): void;
  offEvent(event: string, cb: () => void): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TgWebApp };
  }
}

export function webApp(): TgWebApp | null {
  return (typeof window !== "undefined" && window.Telegram?.WebApp) || null;
}

/** Haqiqiy Telegram ichidami (imzolangan initData bor). */
export function isInTelegram(): boolean {
  const wa = webApp();
  return Boolean(wa && wa.initData && wa.platform !== "unknown");
}

/**
 * Telegram ishga tushirish parametrlarini manzil hash'ida ham beradi (`#tgWebAppData=...`).
 * SDK skripti yuklanmasa (internet yo'q, kesh ham yo'q) shu nusxadan olinadi. Modul yuklanganda
 * o'qiladi — `main.tsx` hash'ni tozalashidan oldin. Imzoni baribir server tekshiradi.
 */
const LAUNCH_INIT_DATA = ((): string => {
  try {
    if (typeof window === "undefined") return "";
    // Faqat Telegram ichida (mobil webview proksisi, Desktop yoki web.telegram.org iframe'i).
    // Oddiy brauzerda hash'dagi initData qabul qilinmaydi: aks holda tayyorlangan havola
    // qurbonni hujumchining hisobiga kiritib qo'yardi (login CSRF).
    const w = window as Window & {
      TelegramWebviewProxy?: unknown;
      external?: { notify?: unknown };
    };
    const inTelegram =
      Boolean(w.TelegramWebviewProxy) ||
      typeof w.external?.notify === "function" ||
      window.parent !== window;
    if (!inTelegram) return "";
    return new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData") ?? "";
  } catch {
    return "";
  }
})();

/** Kirish uchun initData: Telegram'dan, bo'lmasa dev rejimida `VITE_DEV_INIT_DATA`. */
export function getInitData(): { initData: string; dev: boolean } {
  const wa = webApp();
  if (wa?.initData) return { initData: wa.initData, dev: false };
  if (LAUNCH_INIT_DATA) return { initData: LAUNCH_INIT_DATA, dev: false };
  // Faqat dev serverda: prod build'da bu qiymat o'qilmaydi (bundle'ga ham tushmaydi).
  if (import.meta.env.DEV) {
    return { initData: import.meta.env.VITE_DEV_INIT_DATA ?? "", dev: true };
  }
  return { initData: "", dev: false };
}

/** initData ichidagi Telegram foydalanuvchi ID'si (kompaniya tanlovini eslab qolish kaliti). */
export function telegramUserId(initData: string): string | null {
  try {
    const user = new URLSearchParams(initData).get("user");
    if (!user) return null;
    const parsed = JSON.parse(user) as { id?: number | string };
    return parsed.id !== undefined ? String(parsed.id) : null;
  } catch {
    return null;
  }
}

export function telegramLanguage(): string | undefined {
  const wa = webApp();
  return wa?.initDataUnsafe.user?.language_code ?? navigator.language;
}

export function initTelegram(): void {
  const wa = webApp();
  if (!wa) return;
  wa.ready();
  wa.expand();
  if (wa.isVersionAtLeast("7.7")) wa.disableVerticalSwipes?.();
  document.documentElement.dataset.scheme = wa.colorScheme;
  wa.onEvent("themeChanged", () => {
    document.documentElement.dataset.scheme = wa.colorScheme;
  });
}

export const haptic = {
  tap(): void {
    webApp()?.HapticFeedback?.impactOccurred("light");
  },
  select(): void {
    webApp()?.HapticFeedback?.selectionChanged();
  },
  success(): void {
    webApp()?.HapticFeedback?.notificationOccurred("success");
  },
  error(): void {
    webApp()?.HapticFeedback?.notificationOccurred("error");
  },
  warning(): void {
    webApp()?.HapticFeedback?.notificationOccurred("warning");
  },
};

export function openExternal(url: string): void {
  const wa = webApp();
  if (wa && isInTelegram()) wa.openLink(url);
  else window.open(url, "_blank", "noopener");
}

export function openTelegram(url: string): void {
  const wa = webApp();
  if (wa && isInTelegram()) wa.openTelegramLink(url);
  else window.open(url, "_blank", "noopener");
}

export function confirmAction(message: string): Promise<boolean> {
  const wa = webApp();
  if (wa?.showConfirm && isInTelegram()) {
    return new Promise((resolve) => wa.showConfirm!(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}

export interface Position {
  lat: number;
  lng: number;
  accuracy: number | null;
}

/** GPS: Telegram LocationManager (Bot API 8.0+), bo'lmasa navigator.geolocation. */
export async function getPosition(timeoutMs = 15000): Promise<Position> {
  const wa = webApp();
  const lm = wa && isInTelegram() && wa.isVersionAtLeast("8.0") ? wa.LocationManager : undefined;
  if (lm) {
    const viaTelegram = await new Promise<Position | null>((resolve) => {
      const ask = () => {
        if (!lm.isLocationAvailable) return resolve(null);
        lm.getLocation((data) =>
          resolve(
            data
              ? {
                  lat: data.latitude,
                  lng: data.longitude,
                  accuracy: data.horizontal_accuracy ?? null,
                }
              : null,
          ),
        );
      };
      if (lm.isInited) ask();
      else lm.init(ask);
    });
    if (viaTelegram) return viaTelegram;
  }
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("geolocation_unavailable"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
        }),
      (err) => reject(new Error(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable")),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 },
    );
  });
}

// --- "Orqaga" tugmasi: ustma-ust ishlovchilar ---
// Ekran va uning ustida ochilgan pastki oyna ikkalasi ham Telegram BackButton'ni tinglaydi.
// Faqat eng ustkisi ishlaydi: oyna ochiq bo'lsa "orqaga" uni yopadi, ekrandan chiqib ketmaydi.
const backHandlers: (() => void)[] = [];
let backAttached = false;

function dispatchBack(): void {
  backHandlers[backHandlers.length - 1]?.();
}

function syncBackButton(): void {
  const bb = webApp()?.BackButton;
  if (!bb || !isInTelegram()) return;
  if (backHandlers.length > 0 && !backAttached) {
    bb.onClick(dispatchBack);
    bb.show();
    backAttached = true;
  } else if (backHandlers.length === 0 && backAttached) {
    bb.offClick(dispatchBack);
    bb.hide();
    backAttached = false;
  }
}

/** "Orqaga" ishlovchisini qo'shadi; qaytgan funksiya uni olib tashlaydi. */
export function pushBackHandler(handler: () => void): () => void {
  backHandlers.push(handler);
  syncBackButton();
  return () => {
    const index = backHandlers.lastIndexOf(handler);
    if (index >= 0) backHandlers.splice(index, 1);
    syncBackButton();
  };
}

// --- Yopishdan oldin tasdiq ---
// Yozilgan, lekin saqlanmagan ma'lumot bor paytda Telegram ilovani yopishdan oldin so'raydi.
let unsavedHolders = 0;

/** Saqlanmagan ma'lumot borligini bildiradi; qaytgan funksiya belgini olib tashlaydi. */
export function holdClosingConfirmation(): () => void {
  const wa = webApp();
  unsavedHolders += 1;
  if (unsavedHolders === 1 && wa && isInTelegram()) wa.enableClosingConfirmation?.();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    unsavedHolders -= 1;
    if (unsavedHolders === 0 && wa && isInTelegram()) wa.disableClosingConfirmation?.();
  };
}
