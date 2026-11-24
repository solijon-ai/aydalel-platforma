/**
 * Tilsiz yo'llarni (`/`, `/products/x`) brauzer tiliga (yoki tanlangan til cookie'siga) yo'naltiradi.
 * Query (UTM, click ID, `?src=`) saqlanadi — kuzatuv yo'qolmasligi uchun.
 */

import { NextResponse, type NextRequest } from "next/server";

import { LOCALE_COOKIE, negotiateLocale, splitLocalePath } from "@/lib/i18n/locales";

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (splitLocalePath(pathname).locale) return NextResponse.next();

  const locale = negotiateLocale(request.headers.get("accept-language"), {
    cookie: request.cookies.get(LOCALE_COOKIE)?.value ?? null,
  });
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  const response = NextResponse.redirect(url, 307);
  response.headers.set("Vary", "Accept-Language, Cookie");
  return response;
}

export const config = {
  matcher: ["/((?!_next/|api/|favicon.ico|robots.txt|sitemap.xml|.*\\.[\\w]+$).*)"],
};
