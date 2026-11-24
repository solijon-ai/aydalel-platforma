import type { uz } from "./uz";

/** O'zbekcha lug'at — asosiy; ru va en shu kalitlarning barchasini o'z ichiga olishi shart. */
export type MessageKey = keyof typeof uz;
export type Messages = Record<MessageKey, string>;

export type Params = Record<string, string | number | null | undefined>;

export function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined || value === null ? match : String(value);
  });
}

export function humanize(key: string): string {
  const text = key.replace(/_id$/, "").replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
