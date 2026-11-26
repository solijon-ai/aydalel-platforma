import { ApiError } from "../api/client";

/**
 * Foydalanuvchiga ko'rsatiladigan xato matni:
 * - tarmoq yo'q (status 0) → `networkText` ("Internet aloqasi yo'q");
 * - server tarjima qilingan xabar bergan bo'lsa → o'sha;
 * - tuzilmagan javob (`http.502`, brauzerning inglizcha statusText'i) yoki boshqa xato → `fallback`.
 */
export function errorMessage(error: unknown, fallback: string, networkText: string): string {
  if (!(error instanceof ApiError)) return fallback;
  if (error.isNetwork) return networkText;
  if (error.code.startsWith("http.")) return fallback;
  return error.message || fallback;
}

/** Ekran bo'lagi (lazy chunk) yuklanmadi — odatda internet uzilganda. Brauzerlar matni turlicha. */
export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /dynamically imported module|module script failed|ChunkLoadError|Failed to fetch|Load failed|error loading/i.test(
    message,
  );
}
