import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { TelegramBotLink, TelegramIcon } from "@/components/TelegramBotLink";
import { YardPlanner } from "@/components/yard/YardPlanner";
import { getProfile } from "@/lib/api";
import { getYardDictionary } from "@/lib/i18n/yard";
import { isLocale } from "@/lib/i18n/locales";
import { alternates, social } from "@/lib/seo";
import { hasModule, siteName } from "@/lib/site";
import { YARD_PATH } from "@/lib/yard";
import { getYardConfig } from "@/lib/yardApi";

export const revalidate = 300;

type Params = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const t = getYardDictionary(lang).meta;
  const name = siteName(await getProfile(lang));
  return {
    title: t.title,
    description: t.description,
    alternates: alternates(lang, YARD_PATH),
    ...social(lang, YARD_PATH, `${t.title} — ${name}`, t.description, name),
  };
}

/**
 * «Mening hovlim»: saytda va mijozlar botining Mini App tugmasida bir xil sahifa. Zonalar va
 * mahsulotlar kompaniya sozlamasi va katalogidan; modul yoki zonalar yo'q bo'lsa — 404.
 */
export default async function YardPage({ params }: Params) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const profile = await getProfile(lang);
  if (profile && !hasModule(profile, "stone_tools")) notFound();
  const config = await getYardConfig(lang);
  if (!config) notFound();
  const dict = getYardDictionary(lang);

  return (
    <section className="section grid gap-10 pt-10 sm:pt-14">
      <header className="max-w-3xl" data-print-hide>
        <p className="eyebrow">{dict.eyebrow}</p>
        <h1 className="section-title">{dict.title}</h1>
        <p className="section-subtitle">{dict.subtitle}</p>
        {profile?.client_bot ? (
          <TelegramBotLink
            username={profile.client_bot}
            page="yard"
            className="btn mt-6 bg-[#16679a] text-white hover:brightness-110"
          >
            <TelegramIcon />
            {dict.telegram}
          </TelegramBotLink>
        ) : null}
      </header>
      <YardPlanner lang={lang} config={config} dict={dict} />
    </section>
  );
}
