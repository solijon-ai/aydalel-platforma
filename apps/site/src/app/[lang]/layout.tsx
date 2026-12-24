import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import "../globals.css";

import { Analytics } from "@/components/Analytics";
import { AttributionCapture } from "@/components/AttributionCapture";
import { ConsentBanner } from "@/components/ConsentBanner";
import { Motion } from "@/components/Motion";
import { ScrollReveal } from "@/components/ScrollReveal";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { getProfile } from "@/lib/api";
import { gtagId, metaPixelId, siteUrl } from "@/lib/config";
import { fontVariables } from "@/lib/fonts";
import { parseSiteSettings } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { isLocale, LOCALES, type Locale } from "@/lib/i18n/locales";
import { siteName } from "@/lib/site";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { alternates, organizationJsonLd, siteVerification, social } from "@/lib/seo";
import { optimizedSrc } from "@/components/SmartImage";
import { PageLoader } from "@/components/PageLoader";
import { LOADER_INIT_SCRIPT } from "@/lib/loader";

// `dynamicParams = false` bu yerda qo'yilmaydi: Next uni butun yo'lga qo'llaydi va build'dan
// keyin qo'shilgan mahsulot sahifalari (`/products/[sku]`) 404 bo'lib qoladi. Noma'lum til
// quyidagi `notFound()` bilan rad etiladi.
export const revalidate = 300;

export function generateStaticParams(): { lang: Locale }[] {
  return LOCALES.map((lang) => ({ lang }));
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#121417",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = getDictionary(lang);
  const profile = await getProfile(lang);
  const name = siteName(profile);
  // Bosh sahifa: avval mahsulot kalit so'zlari, brend oxirida (SERP'da qisqarib ketmasin)
  const homeTitle = `${dict.meta.title} | ${name}`;
  // Panelda yuklangan logotip — brauzer belgisi ham (yo'q bo'lsa standart icon.svg)
  const logoUrl = parseSiteSettings(profile?.site, lang).logoUrl;
  return {
    ...(logoUrl
      ? { icons: { icon: optimizedSrc(logoUrl, 64), apple: optimizedSrc(logoUrl, 256) } }
      : {}),
    metadataBase: new URL(siteUrl),
    title: { default: homeTitle, template: `%s — ${name}` },
    description: dict.meta.description,
    alternates: alternates(lang, ""),
    // Standart ulashish rasmi shu yerda; ichki sahifalar o'z `social(...)` ini beradi
    ...social(lang, "", homeTitle, dict.meta.description, name),
    formatDetection: { telephone: false },
    verification: siteVerification(),
  };
}

export default async function LangLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const profile = await getProfile(lang);
  const settings = parseSiteSettings(profile?.site, lang);
  const name = siteName(profile);
  // `yard` — modul emas, profil belgisi: menyuda «Mening hovlim» havolasi uchun
  const modules = [...(profile?.modules ?? []), ...(profile?.yard ? ["yard"] : [])];

  return (
    <html lang={lang} className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Kun/tun rejimi sahifa chizilishidan oldin (miltillamaydi) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* Birinchi tashrifdagi yuklanish pardasi (sessiyada bir marta) */}
        <script dangerouslySetInnerHTML={{ __html: LOADER_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh font-sans">
        <PageLoader name={name} logoUrl={settings.logoUrl} />
        {/* Klaviatura foydalanuvchisi uchun: Tab bosilganda chiqadi, menyuni chetlab o'tadi */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-surface focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-stone-ink focus:shadow-lg"
        >
          {dict.common.skipToContent}
        </a>
        {/* DOM'da boshida (klaviatura bilan darhol yetib boriladi), ko'rinishda — pastda */}
        <ConsentBanner lang={lang} labels={dict.consent} />
        <Header
          lang={lang}
          dict={dict}
          name={name}
          logoUrl={settings.logoUrl}
          modules={modules}
          clientBot={profile?.client_bot ?? null}
        />
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <Footer lang={lang} dict={dict} name={name} settings={settings} modules={modules} />
        <Analytics pixelId={metaPixelId} gtagId={gtagId} />
        <AttributionCapture />
        <ScrollReveal />
        <Motion />
        <JsonLd data={organizationJsonLd(name, settings, lang)} />
      </body>
    </html>
  );
}
