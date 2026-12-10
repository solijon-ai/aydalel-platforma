import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { LeadForm } from "@/components/LeadForm";
import { ProductCard } from "@/components/ProductCard";
import { getCatalog, getProfile } from "@/lib/api";
import { whatsappLink, parseSiteSettings } from "@/lib/content";
import { format, getDictionary } from "@/lib/i18n";
import { getLandings } from "@/lib/i18n/landings";
import { isLocale, type Locale } from "@/lib/i18n/locales";
import {
  LANDING_CODES,
  LANDING_SLUGS,
  landingBySlug,
  landingPath,
  landingPaths,
  landingProducts,
} from "@/lib/landings";
import { productFallbackImage } from "@/lib/media";
import { realPhotosFor } from "@/lib/realPhotos";
import { alternatesByLocale, breadcrumbJsonLd, faqJsonLd, itemListJsonLd, social } from "@/lib/seo";
import { siteName } from "@/lib/site";

export const revalidate = 300;
// Noma'lum slug — 404 (`notFound`), boshqa tilning slugi — o'z tilidagi manzilga yo'naltiriladi
export const dynamicParams = true;

type Params = { params: Promise<{ lang: string; slug: string }> };

export function generateStaticParams({ params }: { params: { lang: Locale } }) {
  return LANDING_CODES.map((code) => ({ slug: LANDING_SLUGS[code][params.lang] }));
}

function resolve(lang: string, slug: string) {
  if (!isLocale(lang)) return null;
  const found = landingBySlug(lang, decodeURIComponent(slug));
  return found ? { lang, ...found } : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { lang, slug } = await params;
  const found = resolve(lang, slug);
  if (!found?.exact) return {};
  const page = getLandings(found.lang)[found.code];
  const profile = await getProfile(found.lang);
  const name = siteName(profile);
  const paths = landingPaths(found.code);
  // Ulashish rasmi — kategoriyaning birinchi haqiqiy surati (bo'lmasa standart rasm)
  const cover = realPhotosFor(found.code, profile)[0];
  return {
    title: page.title,
    description: page.description,
    alternates: alternatesByLocale(found.lang, paths),
    ...social(
      found.lang,
      paths[found.lang],
      `${page.title} — ${name}`,
      page.description,
      name,
      cover ? [cover.src] : undefined,
    ),
  };
}

export default async function LandingPage({ params }: Params) {
  const { lang: rawLang, slug } = await params;
  const found = resolve(rawLang, slug);
  if (!found) notFound();
  const { lang, code } = found;
  if (!found.exact) permanentRedirect(`/${lang}${landingPath(code, lang)}`);

  const dict = getDictionary(lang);
  const landings = getLandings(lang);
  const page = landings[code];
  const [profile, catalog] = await Promise.all([getProfile(lang), getCatalog(lang)]);
  const settings = parseSiteSettings(profile?.site, lang);
  const currency = profile?.currency ?? "USD";
  const products = landingProducts(code, catalog);
  const wa = whatsappLink(settings.whatsapp, page.h1);
  const path = landingPath(code, lang);
  const photos = realPhotosFor(code, profile);

  const breadcrumbs = breadcrumbJsonLd(lang, [
    { name: dict.common.home, path: "" },
    { name: dict.nav.products, path: "/products" },
    { name: page.nav, path },
  ]);
  const itemList = itemListJsonLd(
    lang,
    products.map((p) => ({ sku: p.sku, name: p.name })),
    page.h1,
  );
  const faq = faqJsonLd(page.faq);
  const related = LANDING_CODES.filter((c) => c !== code);

  return (
    <div className="section">
      <nav aria-label={dict.common.breadcrumb} className="mb-6 text-sm text-stone-mid">
        <ol className="flex flex-wrap gap-x-2 gap-y-1">
          <li>
            <Link href={`/${lang}`} className="underline">
              {dict.common.home}
            </Link>
          </li>
          <li aria-hidden>›</li>
          <li>
            <Link href={`/${lang}/products`} className="underline">
              {dict.nav.products}
            </Link>
          </li>
          <li aria-hidden>›</li>
          <li aria-current="page">{page.nav}</li>
        </ol>
      </nav>

      <header className="max-w-3xl">
        <h1 className="section-title">{page.h1}</h1>
        <p className="mt-5 text-lg text-stone-dark">{page.intro}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="#price-form" className="btn-primary">
            {dict.hero.ctaPrice}
          </a>
          {wa ? (
            <a href={wa} className="btn-whatsapp" rel="noopener" target="_blank">
              {dict.hero.ctaWhatsapp}
            </a>
          ) : null}
        </div>
      </header>

      {photos.length ? (
        <section aria-labelledby="landing-photos" className="mt-12">
          <h2 id="landing-photos" className="mb-6 text-2xl font-semibold tracking-tight">
            {format(dict.landing.photosTitle, { name: page.nav })}
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {photos.map((photo, i) => (
              <li key={photo.src}>
                <a
                  href={photo.src}
                  target="_blank"
                  rel="noopener"
                  title={dict.landing.openPhoto}
                  className="group block aspect-[4/3] overflow-hidden rounded-xl bg-surface"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- tayyor WebP srcSet */}
                  <img
                    src={photo.src}
                    srcSet={photo.srcSet}
                    sizes="(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw"
                    width={photo.width}
                    height={photo.height}
                    alt={format(dict.landing.photoAlt, { name: page.h1, n: String(i + 1) })}
                    loading={i < 4 ? "eager" : "lazy"}
                    decoding="async"
                    className="size-full object-cover transition duration-300 group-hover:scale-105"
                  />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="landing-products" className="mt-14">
        <h2 id="landing-products" className="mb-6 text-2xl font-semibold tracking-tight">
          {format(dict.landing.productsTitle, { name: page.nav })}
        </h2>
        {products.length ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <ProductCard
                key={product.sku}
                product={product}
                lang={lang}
                dict={dict}
                currency={currency}
                fallback={
                  product.photos.length ? null : productFallbackImage(product, profile, lang, dict)
                }
              />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl bg-surface p-6 text-stone-mid">{dict.landing.noProducts}</p>
        )}
      </section>

      <div className="mt-14 grid gap-12 lg:grid-cols-[1.6fr_1fr]">
        <article className="grid gap-10">
          {page.sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-2xl font-semibold tracking-tight">{section.title}</h2>
              {section.text.map((p) => (
                <p key={p} className="mt-3 text-stone-dark">
                  {p}
                </p>
              ))}
              {section.list?.length ? (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-stone-dark">
                  {section.list.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
              {section.after?.map((p) => (
                <p key={p} className="mt-3 text-stone-dark">
                  {p}
                </p>
              ))}
            </section>
          ))}
          <p>
            <Link href={`/${lang}#calculator`} className="font-medium text-accent-dark underline">
              {dict.landing.calculator} →
            </Link>
          </p>
        </article>

        <aside className="grid content-start gap-6">
          <section className="rounded-2xl bg-surface p-5 sm:p-6">
            <h2 className="text-lg font-semibold">{dict.landing.whyTitle}</h2>
            <ul className="mt-3 space-y-2 text-sm text-stone-dark">
              {dict.landing.why.map((item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden className="text-accent-dark">
                    ✓
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
          <section id="price-form" className="rounded-2xl bg-surface p-5 shadow-sm sm:p-6">
            <h2 className="mb-1 text-lg font-semibold">{dict.product.requestPrice}</h2>
            <p className="mb-4 text-sm text-stone-mid">{dict.contacts.formText}</p>
            <LeadForm
              lang={lang}
              labels={dict.form}
              kind="price_request"
              productSkus={products.map((p) => p.sku)}
              extraMessage={page.nav}
              fields={["quantity", "city", "message"]}
            />
          </section>
        </aside>
      </div>

      <section aria-labelledby="landing-faq" className="mt-16 max-w-3xl">
        <h2 id="landing-faq" className="text-2xl font-semibold tracking-tight">
          {dict.landing.faqTitle}
        </h2>
        <div className="mt-4 divide-y divide-stone-mid/20 border-y border-stone-mid/20">
          {page.faq.map((item) => (
            <details key={item.q} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                {item.q}
                <span aria-hidden className="text-accent-dark transition group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-2 text-stone-mid">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <nav aria-labelledby="landing-related" className="mt-16">
        <h2 id="landing-related" className="text-xl font-semibold tracking-tight">
          {dict.landing.related}
        </h2>
        <ul className="mt-4 flex flex-wrap gap-3">
          {related.map((c) => (
            <li key={c}>
              <Link
                href={`/${lang}${landingPath(c, lang)}`}
                className="inline-block rounded-full border border-stone-mid/30 px-4 py-2 text-sm hover:border-stone-ink"
              >
                {landings[c].nav}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {breadcrumbs ? <JsonLd data={breadcrumbs} /> : null}
      {itemList ? <JsonLd data={itemList} /> : null}
      {faq ? <JsonLd data={faq} /> : null}
    </div>
  );
}
