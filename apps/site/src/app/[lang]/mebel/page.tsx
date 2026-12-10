import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { FurnitureConfigurator } from "@/components/furniture/FurnitureConfigurator";
import { Carousel } from "@/components/furniture/catalog/Carousel";
import { CollectionCard, Media, NodeCard } from "@/components/furniture/catalog/Cards";
import { getProfile } from "@/lib/api";
import { siteUrl } from "@/lib/config";
import { getFurnitureCatalog } from "@/lib/furnitureApi";
import { catalogItemList, collectionPath, MEBEL_PATH, nodePath } from "@/lib/furnitureCatalog";
import { getCollections, getFurnitureNodes } from "@/lib/furnitureCatalogApi";
import { getFurnitureDictionary } from "@/lib/i18n/furniture";
import { isLocale } from "@/lib/i18n/locales";
import { alternates, social } from "@/lib/seo";
import { hasModule, siteName } from "@/lib/site";

export const revalidate = 300;

type Params = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = getFurnitureDictionary(lang).catalog;
  const profile = await getProfile(lang);
  const name = siteName(profile);
  return {
    title: dict.meta.title,
    description: dict.meta.description,
    alternates: alternates(lang, MEBEL_PATH),
    ...social(lang, MEBEL_PATH, `${dict.meta.title} — ${name}`, dict.meta.description, name),
  };
}

/**
 * "Mening mebelim": katalog (xonalar → modullar → ommabop to'plamlar) va pastda o'lcham bo'yicha
 * konfigurator. Kompaniyada `furniture` moduli yoqilmagan bo'lsa — 404. Rasmlar tenantdan;
 * yo'q bo'lsa — siluyetli joy (sahifa tugallangan ko'rinadi). Bo'sh bo'lim ko'rsatilmaydi.
 */
export default async function FurniturePage({ params }: Params) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const profile = await getProfile(lang);
  if (profile && !hasModule(profile, "furniture")) notFound();
  const [catalog, rooms, categories, popular] = await Promise.all([
    getFurnitureCatalog(lang),
    getFurnitureNodes(lang, "room"),
    getFurnitureNodes(lang, "category"),
    getCollections(lang, { popular: true }),
  ]);
  if (!catalog) notFound();
  const dict = getFurnitureDictionary(lang);
  const t = dict.catalog;
  const list = catalogItemList(siteUrl, lang, t.meta.title, [
    ...rooms.map((n) => ({ name: n.name, path: nodePath(n) })),
    ...categories.map((n) => ({ name: n.name, path: nodePath(n) })),
    ...popular.map((c) => ({ name: c.name, path: collectionPath(c.code) })),
  ]);
  const heroTiles = rooms.slice(0, 3);

  return (
    <>
      {list ? <JsonLd data={list} /> : null}
      <section className="section grid items-center gap-10 pb-8 sm:pb-12 lg:grid-cols-[1.1fr_1fr]">
        <header>
          <p className="eyebrow">{t.hero.eyebrow}</p>
          <h1 className="section-title">{t.hero.title}</h1>
          <p className="section-subtitle">{t.hero.subtitle}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {rooms.length ? (
              <a href="#xonalar" className="btn-primary">
                {t.hero.rooms}
              </a>
            ) : null}
            <a href="#loyihalash" className="btn-ghost text-stone-ink">
              {t.hero.design}
            </a>
          </div>
        </header>
        {heroTiles.length ? (
          <div
            aria-hidden="true"
            className="hidden grid-cols-2 grid-rows-2 gap-3 lg:grid [&>*:first-child]:row-span-2"
          >
            {heroTiles.map((room, i) => (
              <div
                key={room.code}
                className={`relative overflow-hidden rounded-2xl ring-1 ring-black/5 ${i === 0 ? "min-h-72" : "min-h-34"}`}
              >
                <Media
                  src={room.image}
                  alt=""
                  hint={`${room.code} ${room.name}`}
                  sizes="25vw"
                  priority={i === 0}
                />
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {rooms.length ? (
        <section
          id="xonalar"
          aria-labelledby="mebel-rooms"
          className="section scroll-mt-24 py-10 sm:py-14"
        >
          <h2 id="mebel-rooms" className="section-title text-3xl sm:text-4xl lg:text-5xl">
            {t.rooms.title}
          </h2>
          <p className="section-subtitle">{t.rooms.subtitle}</p>
          <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            {rooms.map((node, i) => (
              <li key={node.code}>
                <NodeCard lang={lang} node={node} dict={t} order={i} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {categories.length ? (
        <section aria-labelledby="mebel-categories" className="section py-10 sm:py-14">
          <h2 id="mebel-categories" className="section-title text-3xl sm:text-4xl lg:text-5xl">
            {t.categories.title}
          </h2>
          <p className="section-subtitle">{t.categories.subtitle}</p>
          <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4 lg:grid-cols-7">
            {categories.map((node, i) => (
              <li key={node.code}>
                <NodeCard lang={lang} node={node} dict={t} order={i} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {popular.length ? (
        <section aria-labelledby="mebel-popular" className="section py-10 sm:py-14">
          <h2 id="mebel-popular" className="section-title text-3xl sm:text-4xl lg:text-5xl">
            {t.popular.title}
          </h2>
          <p className="section-subtitle mb-6">{t.popular.subtitle}</p>
          <Carousel label={t.popular.title} prevLabel={t.popular.prev} nextLabel={t.popular.next}>
            {popular.map((collection, i) => (
              <li
                key={collection.code}
                className="w-[78%] shrink-0 snap-start sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.667rem)]"
              >
                <CollectionCard lang={lang} collection={collection} dict={t} order={i} />
              </li>
            ))}
          </Carousel>
        </section>
      ) : null}

      <article id="loyihalash" className="section scroll-mt-24">
        <header className="max-w-3xl">
          <p className="eyebrow">{t.design.eyebrow}</p>
          <h2 className="section-title">{dict.title}</h2>
          <p className="section-subtitle">{dict.subtitle}</p>
        </header>
        <div className="mt-10">
          <FurnitureConfigurator lang={lang} dict={dict} catalog={catalog} />
        </div>
      </article>
    </>
  );
}
