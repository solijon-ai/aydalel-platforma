import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { LeadForm } from "@/components/LeadForm";
import { attributeValue, priceFromText, unitLabel } from "@/components/ProductCard";
import { SmartImage } from "@/components/SmartImage";
import {
  getCatalog,
  getProduct,
  getProfile,
  productLocalesWithOwnName,
  type Product,
} from "@/lib/api";
import { categoryLabel } from "@/lib/category";
import { mediaUrl, siteUrl } from "@/lib/config";
import { formatMoney, photoUrl, pickPrice } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { getLandings } from "@/lib/i18n/landings";
import { INTL_LOCALE, isLocale, type Locale } from "@/lib/i18n/locales";
import { landingForCategory, landingPath } from "@/lib/landings";
import { productFallbackImage } from "@/lib/media";
import { buildProductMeta, type ProductMeta } from "@/lib/productMeta";
import { alternates, breadcrumbJsonLd, productJsonLd, social } from "@/lib/seo";
import { siteName } from "@/lib/site";

export const revalidate = 300;

type Params = { params: Promise<{ lang: string; sku: string }> };

/** Sarlavha, meta tavsif va kirish matni — faqat API'dagi faktlar (nom, narx, birlik, kategoriya, qoldiq). */
function productMeta(product: Product, lang: Locale, currency: string, brand: string): ProductMeta {
  const dict = getDictionary(lang);
  const price = pickPrice(product.price_from, currency);
  return buildProductMeta(
    {
      name: product.name,
      description: product.description,
      price: price ? formatMoney(price.amount, price.currency, INTL_LOCALE[lang]) : null,
      unit: unitLabel(dict, product.unit),
      // Tarjima qilingan nom bo'lmasa xom kod ("boards") matnga qo'shilmaydi
      category: product.categoryName,
      availability: product.availability,
      brand,
    },
    dict.product.seo,
  );
}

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
  const [product, profile, ownLocales] = await Promise.all([
    getProduct(lang, sku),
    getProfile(lang),
    productLocalesWithOwnName(sku),
  ]);
  if (!product) return { title: getDictionary(lang).product.notFound };
  // Tarjimasiz til (nomi inglizcha nusxa) — indekslanmaydi va hreflang'da ko'rsatilmaydi
  const translated = ownLocales.includes(lang);
  const path = `/products/${encodeURIComponent(sku)}`;
  const photos = product.photos.map((p) => photoUrl(p, mediaUrl)).filter((u): u is string => !!u);
  const fallback = photos.length
    ? null
    : productFallbackImage(product, profile, lang, getDictionary(lang));
  // Mahsulotning o'z surati; bo'lmasa — kategoriya surati; u ham bo'lmasa — standart ulashish rasmi
  const images = photos.length ? photos : fallback ? [`${siteUrl}${fallback.src}`] : undefined;
  const brand = siteName(profile);
  const { title, description } = productMeta(product, lang, profile?.currency ?? "USD", brand);
  return {
    title,
    description,
    alternates: alternates(lang, path, ownLocales),
    ...(translated ? {} : { robots: { index: false, follow: true } }),
    ...social(lang, path, `${title} — ${brand}`, description, brand, images),
  };
}

export default async function ProductPage({ params }: Params) {
  const { lang, sku: rawSku } = await params;
  if (!isLocale(lang)) notFound();
  const sku = decodeURIComponent(rawSku);
  const dict = getDictionary(lang);
  const [product, profile] = await Promise.all([getProduct(lang, sku), getProfile(lang)]);
  // `null` faqat API 404 bergan bo'lsa; API ishlamasa `getProduct` xato tashlaydi va oxirgi
  // yaxshi sahifa saqlanadi (404 keshlanmaydi).
  if (!product) notFound();
  const currency = profile?.currency ?? "USD";
  const photos = product.photos.map((p) => photoUrl(p, mediaUrl)).filter((u): u is string => !!u);
  const fallback = photos.length ? null : productFallbackImage(product, profile, lang, dict);
  const price = priceFromText(product, currency, lang, dict);
  const { intro } = productMeta(product, lang, currency, siteName(profile));
  // Narxsiz mahsulotda null — Product JSON-LD umuman chiqmaydi (lib/seo.ts)
  const productLd = productJsonLd({
    lang,
    sku: product.sku,
    name: product.name,
    description: product.description,
    // Sahifada ko'rinadigan matn (intro): Google qoidasi — structured data ko'rinadigan kontentga mos bo'lsin;
    // meta description ichidagi chaqiriq (CTA) bu yerga tushmaydi
    fallbackDescription: intro,
    category: categoryLabel(product.category, product.categoryName, dict),
    // Faqat API'dagi haqiqiy suratlar: kategoriya surati aynan shu SKU/rang emas, uni
    // mahsulot surati deb da'vo qilish noto'g'ri structured data bo'lardi
    images: photos,
    price: pickPrice(product.price_from, currency),
    unit: product.unit,
    availability: product.availability,
    brand: siteName(profile),
  });
  const landing = landingForCategory(product.category);
  const landingCrumb = landing
    ? { name: getLandings(lang)[landing].nav, path: landingPath(landing, lang) }
    : null;
  const breadcrumbs = breadcrumbJsonLd(lang, [
    { name: dict.common.home, path: "" },
    { name: dict.nav.products, path: "/products" },
    ...(landingCrumb ? [landingCrumb] : []),
    { name: product.name, path: `/products/${encodeURIComponent(product.sku)}` },
  ]);
  const attributes = product.attributes
    .map((attr) => ({ ...attr, text: attributeValue(attr.value) }))
    .filter((attr) => attr.text);

  return (
    <div className="section">
      <nav aria-label={dict.common.breadcrumb} className="mb-6 text-sm text-stone-mid">
        <Link
          href={landingCrumb ? `/${lang}${landingCrumb.path}` : `/${lang}/products`}
          className="underline"
        >
          ← {landingCrumb ? landingCrumb.name : dict.product.back}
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
            ) : fallback ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={fallback.src}
                alt={product.name}
                width={fallback.width}
                height={fallback.height}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                className="absolute inset-0 size-full object-cover object-[50%_62%]"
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
              {categoryLabel(product.category, product.categoryName, dict)}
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
          {!product.description.trim() ? <p className="mt-4 text-stone-dark">{intro}</p> : null}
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
          {product.description.trim() ? (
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
      {productLd ? <JsonLd data={productLd} /> : null}
      {breadcrumbs ? <JsonLd data={breadcrumbs} /> : null}
    </div>
  );
}

// Katalogdagi barcha mahsulotlar build paytida ma'lum bo'lmasligi mumkin
export const dynamicParams = true;
