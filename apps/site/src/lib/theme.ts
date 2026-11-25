/**
 * Sayt rejimi: kunduzgi / tungi / avtomatik (tizim sozlamasi). Tanlov brauzerda saqlanadi;
 * `<html data-theme="dark|light">` — `globals.css` dagi tun ranglari shunga tayanadi.
 */

export type ThemeChoice = "system" | "light" | "dark";
export const THEME_ORDER: readonly ThemeChoice[] = ["system", "light", "dark"];
export const THEME_KEY = "site.theme";

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "system" || value === "light" || value === "dark";
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): "light" | "dark" {
  if (choice === "system") return systemDark ? "dark" : "light";
  return choice;
}

/** Tugma bosilganda keyingi rejim: avtomatik → kunduzgi → tungi → avtomatik. */
export function nextTheme(choice: ThemeChoice): ThemeChoice {
  const i = THEME_ORDER.indexOf(choice);
  return THEME_ORDER[(i + 1) % THEME_ORDER.length] ?? "system";
}

/** `<head>` dagi inline skript: rejim sahifa chizilishidan oldin qo'yiladi (miltillamaydi). */
export const THEME_INIT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_KEY}");var d=c==="dark"||(c!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";}catch(_){}})();`;
