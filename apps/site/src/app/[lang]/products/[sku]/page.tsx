import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { LeadForm } from "@/components/LeadForm";
import { attributeValue, priceFromText } from "@/components/ProductCard";
import { SmartImage } from "@/components/SmartImage";
import { getCatalog, getProduct, getProfile } from "@/lib/api";
import { mediaUrl } from "@/lib/config";
import { photoUrl, pickPrice } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { isLocale, type Locale } from "@/lib/i18n/locales";
import { alternates, productJsonLd, social } from "@/lib/seo";
import { siteName } from "@/lib/site";

export const revalidate = 300;

type Params = { params: Promise<{ lang: string; sku: string }> };

/** Build paytida ma'lum SKU'lar oldindan yaratiladi; yangilari — birinchi so'rovda (ISR). */
export async function generateStaticParams({
  params,
}: {
  params: { lang: Locale };
}): Promise<{ sku: string }[]> {
  const catalog = await getCatalog(params.lang);
  return catalog.map((product) => ({ sku: product.sku }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { lang, sku: rawSku } = await params;
  if (!isLocale(lang)) return {};
  const sku = decodeURIComponent(rawSku);
  const [product, profile] = await Promise.all([getProduct(lang, sku), getProfile(lang)]);
  if (!product) return { title: getDictionary(lang).product.notFound };
  const path = `/products/${encodeURIComponent(sku)}`;
  const images = product.photos.map((p) => photoUrl(p, mediaUrl)).filter((u): u is string => !!u);
  const description = product.description.slice(0, 300) || product.name;
  return {
    title: product.name,
    description,
    alternates: alternates(lang, path),
    // Mahsulotning o'z surati; surati yo'q bo'lsa — standart ulashish rasmi
    ...social(lang, path, product.name, description, siteName(profile), images),
  };
}

export default async function ProductPage({ params }: Params) {
  const { lang, sku: rawSku } = await params;
  if (!isLocale(lang)) notFound();
  const sku = decodeURIComponent(rawSku);
  const dict = getDictionary(lang);
  const [product, profile] = await Promise.all([getProduct(lang, sku), getProfile(lang)]);
  if (!product) notFound();
  const currency = profile?.currency ?? "USD";
  const photos = product.photos.map((p) => photoUrl(p, mediaUrl)).filter((u): u is string => !!u);
  const price = priceFromText(product, currency, lang, dict);
  const attributes = product.attributes
    .map((attr) => ({ ...attr, text: attributeValue(attr.value) }))
    .filter((attr) => attr.text);

  return (
    <div className="section">
      <nav aria-label={dict.common.breadcrumb} className="mb-6 text-sm text-stone-mid">
        <Link href={`/${lang}/products`} className="underline">
          ← {dict.product.back}
        </Link>
      </nav>
      <div className="grid gap-10 lg:grid-cols-2">
        <div className="grid gap-3">
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-stone-soft">
            {photos[0] ? (
              <SmartImage
                src={photos[0]}
                alt={product.name}
                sizes="(min-width: 1024px) 50vw, 100vw"
                priority
              />
            ) : (
              <span aria-hidden className="granite absolute inset-0" />
            )}
          </div>
          {photos.length > 1 ? (
            <div className="grid grid-cols-4 gap-3">
              {photos.slice(1, 5).map((photo) => (
                <div key={photo} className="relative aspect-square overflow-hidden rounded-lg">
                  <SmartImage src={photo} alt={product.name} sizes="25vw" />
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div>
          {product.category ? (
            <p className="text-sm font-medium uppercase tracking-wide text-accent-dark">
              {product.categoryName ?? product.category}
            </p>
          ) : null}
          <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">{product.name}</h1>
          <p className="mt-1 text-sm text-stone-mid">
            {dict.product.sku}: {product.sku}
          </p>
          {price ? <p className="mt-4 text-2xl font-semibold text-accent-dark">{price}</p> : null}
          {product.availability ? (
            <p className="mt-2 inline-block rounded-full bg-surface px-3 py-1 text-sm">
              {product.availability === "in_stock" ? dict.products.inStock : dict.products.onOrder}
            </p>
          ) : null}
          {attributes.length ? (
            <section className="mt-6">
              <h2 className="mb-2 font-semibold">{dict.product.attributes}</h2>
              <dl className="divide-y divide-stone-mid/15 rounded-xl bg-surface">
                {attributes.map((attr) => (
                  <div key={attr.key} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
                    <dt className="text-stone-mid">{attr.label}</dt>
                    <dd className="text-right font-medium">{attr.text}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          {product.description ? (
            <section className="mt-6">
              <h2 className="mb-2 font-semibold">{dict.product.description}</h2>
              <p className="whitespace-pre-line text-stone-dark">{product.description}</p>
            </section>
          ) : null}
          <section id="price-form" className="mt-8 rounded-2xl bg-surface p-5 shadow-sm sm:p-6">
            <h2 className="mb-4 text-lg font-semibold">{dict.product.requestPrice}</h2>
            <LeadForm
              lang={lang}
              labels={dict.form}
              kind="price_request"
              productSkus={[product.sku]}
              fields={["quantity", "city", "message"]}
            />
          </section>
        </div>
      </div>
      <JsonLd
        data={productJsonLd({
          lang,
          sku: product.sku,
          name: product.name,
          description: product.description,
          category: product.categoryName ?? product.category,
          images: photos,
          price: pickPrice(product.price_from, currency),
          availability: product.availability,
          brand: siteName(profile),
        })}
      />
    </div>
  );
}

// Katalogdagi barcha mahsulotlar build paytida ma'lum bo'lmasligi mumkin
export const dynamicParams = true;
