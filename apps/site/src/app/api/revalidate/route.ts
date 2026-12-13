/**
 * Sahifalar keshini yangilash (ichki): deploy'dan so'ng `infra/server/deploy.sh` chaqiradi.
 * Sayt Docker build paytida API'siz quriladi — sahifalar katalog va modul bo'limlarisiz chiqadi va
 * ISR ularni faqat 5 daqiqadan keyin almashtirardi. Shu manzil ularni darhol eskirgan deb belgilaydi.
 *
 * Himoya: `SITE_REVALIDATE_TOKEN` (`.env.prod`, `ensure-env.sh` yaratadi) — token sozlanmagan yoki
 * mos kelmasa 404. Caddyfile bu yo'lni tashqariga umuman o'tkazmaydi; skript uni konteyner ichidan
 * chaqiradi. Amal zararsiz (faqat kesh), lekin API'ga ortiqcha yuk bo'lmasin.
 */

import { timingSafeEqual } from "node:crypto";

import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

import { SITEMAP_PATH, warmPaths } from "@/lib/warmPaths";

export const dynamic = "force-dynamic";

function tokenMatches(given: string | null): boolean {
  const expected = process.env.SITE_REVALIDATE_TOKEN ?? "";
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function POST(request: NextRequest): NextResponse {
  if (!tokenMatches(request.headers.get("x-revalidate-token"))) {
    return new NextResponse(null, { status: 404 });
  }
  revalidatePath("/", "layout");
  revalidatePath(SITEMAP_PATH);
  // Skript shu sahifalarni ochib, keshni yangi ma'lumot bilan to'ldiradi
  return NextResponse.json({ revalidated: true, paths: warmPaths() });
}
