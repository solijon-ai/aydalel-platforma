import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export type Localized = Partial<Record<string, string>> | null | undefined;

/** `{"uz": .., "ru": .., "en": ..}` dan joriy tilni tanlaydi (bo'lmasa — boshqasini). */
export function localized(value: unknown, lang: string, fallback = "—"): string {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") return value || fallback;
  if (typeof value !== "object") return String(value);
  const obj = value as Record<string, unknown>;
  const pick = obj[lang] ?? obj["uz"] ?? obj["en"] ?? obj["ru"] ?? Object.values(obj)[0];
  return typeof pick === "string" && pick ? pick : fallback;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
