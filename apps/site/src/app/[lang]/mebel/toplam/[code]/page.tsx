import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { Crumbs } from "@/components/furniture/catalog/Cards";
import { SetBuilder } from "@/components/furniture/catalog/SetBuilder";
import { SetGallery } from "@/components/furniture/catalog/SetGallery";
import { getProfile } from "@/lib/api";
import { mediaUrl, siteUrl } from "@/lib/config";
import { photoUrl } from "@/lib/content";
import { fill } from "@/lib/furniture";
import { collectionJsonLd, collectionPath, MEBEL_PATH, nodePath } from "@/lib/furnitureCatalog";
import { getCollection } from "@/lib/furnitureCatalogApi";
import { getFurnitureDictionary } from "@/lib/i18n/furniture";
import { isLocale } from "@/lib/i18n/locales";
import { alternates, social } from "@/lib/seo";
import { hasModule, siteName } from "@/lib/site";

export const revalidate = 300;

type Params = { params: Promise<{ lang: string; code: string }> };

function photosOf(photos: string[]): string[] {
  return photos.map((p) => photoUrl(p, mediaUrl)).filter((p): p is string => Boolean(p));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { lang, code } = await params;
  if (!isLocale(lang)) return {};
  const collection = await getCollection(lang, code);
  if (!collection) return {};
  const t = getFurnitureDictionary(lang).catalog;
  const name = siteName(await getProfile(lang));
  const path = collectionPath(collection.code);
  const description = collection.description || fill(t.meta.set, { name: collection.name });
  const images = photosOf(collection.photos).slice(0, 1);
  return {
    title: collection.name,
    description,
    alternates: alternates(lang, path),
    ...social(lang, path, `${collection.name} — ${name}`, description, name, images),
  };
}

/**
 * To'plam sahifasi: rasmlar, tarkib (−/+), jonli narx (serverdan), bo'lib to'lash satri,
 * buyurtma, yetkazish izohi va guruhlangan xususiyatlar. Narx yo'q — "menejer aniqlaydi".
 */
export default async function CollectionPage({ params }: Params) {
  const { lang, code } = await params;
  if (!isLocale(lang)) notFound();
  const profile = await getProfile(lang);
  if (profile && !hasModule(profile, "furniture")) notFound();
  const collection = await getCollection(lang, code);
  if (!collection) notFound();
  const dict = getFurnitureDictionary(lang);
  const t = dict.catalog;
  const photos = photosOf(collection.photos);
  const hint = `${collection.room ?? ""} ${collection.code}`;
  const ld = collectionJsonLd({
    base: siteUrl,
    lang,
    collection,
    images: photos,
    brand: siteName(profile),
  });

  return (
    <article className="section">
      {ld ? <JsonLd data={ld} /> : null}
      <Crumbs
        label={t.crumbs.catalog}
        items={[
          { href: `/${lang}`, name: t.crumbs.home },
          { href: `/${lang}${MEBEL_PATH}`, name: t.crumbs.catalog },
          ...(collection.room && collection.roomName
            ? [
                {
                  href: `/${lang}${nodePath({ kind: "room", code: collection.room })}`,
                  name: collection.roomName,
                },
              ]
            : []),
          { name: collection.name },
        ]}
      />
      <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr] lg:gap-12">
        <div className="grid content-start gap-8">
          <SetGallery
            photos={photos}
            name={collection.name}
            hint={hint}
            photoLabel={t.set.photos}
          />
          {collection.description ? (
            <p className="max-w-2xl text-base leading-relaxed text-stone-dark">
              {collection.description}
            </p>
          ) : null}
        </div>
        <div className="grid content-start gap-6 lg:sticky lg:top-24 lg:self-start">
          <header>
            {collection.roomName ? <p className="eyebrow">{collection.roomName}</p> : null}
            <h1 className="font-serif text-3xl font-medium leading-tight text-stone-ink sm:text-4xl">
              {collection.name}
            </h1>
          </header>
          <SetBuilder
            lang={lang}
            code={collection.code}
            name={collection.name}
            items={collection.items}
            initialQuote={collection.quote}
            paymentMethods={collection.paymentMethods}
            currency={collection.currency}
            dict={dict}
          />
          {collection.deliveryNote ? (
            <aside className="flex gap-3 rounded-2xl bg-stone-soft p-4 text-sm text-stone-dark">
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0 fill-none stroke-current"
                strokeWidth="1.6"
              >
                <path d="M2 6h11v10H2zM13 9h4l4 4v3h-8zM6 19a2 2 0 1 0 0-.1M17 19a2 2 0 1 0 0-.1" />
              </svg>
              <p>
                <span className="sr-only">{t.set.delivery}: </span>
                {collection.deliveryNote}
              </p>
            </aside>
          ) : null}
        </div>
      </div>

      {collection.characteristics.length ? (
        <section aria-labelledby="set-specs" className="mt-16 max-w-3xl">
          <h2 id="set-specs" className="mb-6 text-2xl font-semibold text-stone-ink">
            {t.set.characteristics}
          </h2>
          <div className="grid gap-8">
            {collection.characteristics.map((group, gi) => (
              <div key={`${group.title}-${gi}`}>
                {group.title ? (
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent-dark">
                    {group.title}
                  </h3>
                ) : null}
                <dl className="divide-y divide-stone-mid/15 border-y border-stone-mid/15">
                  {group.items.map((item, ii) => (
                    <div
                      key={`${item.label}-${ii}`}
                      className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5 text-sm"
                    >
                      <dt className="text-stone-mid">{item.label}</dt>
                      <dd className="text-stone-ink">{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </article>
  );
}
