/**
 * Kun / tun rejimi: `light`, `dark` yoki `system` (operatsion tizim sozlamasiga ergashadi).
 * Tanlov brauzerda saqlanadi; `<html>` ga `.dark` klassi qo'yiladi (Tailwind `dark:` varianti va
 * `globals.css` dagi tun ranglari shunga tayanadi).
 */

export type ThemeChoice = "system" | "light" | "dark";
export const THEMES: readonly ThemeChoice[] = ["system", "light", "dark"];
export const THEME_KEY = "panel.theme";

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "system" || value === "light" || value === "dark";
}

/** Tanlov + tizim sozlamasi → haqiqiy rejim. */
export function resolveTheme(choice: ThemeChoice, systemDark: boolean): "light" | "dark" {
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}

/**
 * Sahifa chizilishidan oldin (`<head>` dagi inline skript) rejimni qo'yadi — yorug' fondan
 * qorong'iga "miltillash" bo'lmaydi. Mantiq `resolveTheme` bilan bir xil.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_KEY}");var d=c==="dark"||(c!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;e.classList.toggle("dark",d);e.style.colorScheme=d?"dark":"light";}catch(_){}})();`;

const DARK_QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();

export function readThemeChoice(): ThemeChoice {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return isThemeChoice(value) ? value : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(choice: ThemeChoice): void {
  const dark = resolveTheme(choice, window.matchMedia(DARK_QUERY).matches) === "dark";
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    window.localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Saqlab bo'lmasa — faqat shu sahifada.
  }
  applyTheme(choice);
  listeners.forEach((l) => l());
}

/** `useSyncExternalStore` uchun: tanlov (boshqa oynada ham) yoki tizim rejimi o'zgarganda. */
export function subscribeTheme(callback: () => void): () => void {
  const media = window.matchMedia(DARK_QUERY);
  const onSystem = () => {
    applyTheme(readThemeChoice());
    callback();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY) onSystem();
  };
  listeners.add(callback);
  media.addEventListener("change", onSystem);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(callback);
    media.removeEventListener("change", onSystem);
    window.removeEventListener("storage", onStorage);
  };
}
