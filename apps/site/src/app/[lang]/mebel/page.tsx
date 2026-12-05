import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FurnitureConfigurator } from "@/components/furniture/FurnitureConfigurator";
import { getProfile } from "@/lib/api";
import { getFurnitureCatalog } from "@/lib/furnitureApi";
import { getFurnitureDictionary } from "@/lib/i18n/furniture";
import { isLocale } from "@/lib/i18n/locales";
import { alternates, social } from "@/lib/seo";
import { hasModule, siteName } from "@/lib/site";

export const revalidate = 300;

type Params = { params: Promise<{ lang: string }> };

const PATH = "/mebel";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = getFurnitureDictionary(lang);
  const profile = await getProfile(lang);
  const name = siteName(profile);
  return {
    title: dict.meta.title,
    description: dict.meta.description,
    alternates: alternates(lang, PATH),
    ...social(lang, PATH, `${dict.meta.title} — ${name}`, dict.meta.description, name),
  };
}

/**
 * "Mening mebelim": shablon → o'lcham va uslub → jonli hisob (listlar, taxminiy narx) →
 * oldindan buyurtma (Nasiya tanlovi bilan). Kompaniyada `furniture` moduli yoqilmagan bo'lsa — 404.
 * Sarlavha va kirish matni serverda (LCP — matn), konfigurator — mijoz komponenti.
 */
export default async function FurniturePage({ params }: Params) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const profile = await getProfile(lang);
  if (profile && !hasModule(profile, "furniture")) notFound();
  const catalog = await getFurnitureCatalog(lang);
  if (!catalog) notFound();
  const dict = getFurnitureDictionary(lang);

  return (
    <article className="section">
      <header className="max-w-3xl">
        <p className="eyebrow">{dict.eyebrow}</p>
        <h1 className="section-title">{dict.title}</h1>
        <p className="section-subtitle">{dict.subtitle}</p>
      </header>
      <div className="mt-10">
        <FurnitureConfigurator lang={lang} dict={dict} catalog={catalog} />
      </div>
    </article>
  );
}
