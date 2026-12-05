import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { LeadForm } from "@/components/LeadForm";
import { attributeValue, priceFromText, unitLabel } from "@/components/ProductCard";
import { VariantMedia } from "@/components/ProductFamilyCard";
import { ProductGallery } from "@/components/ProductGallery";
import {
  getCatalog,
  getProduct,
  getProfile,
  productLocalesWithOwnName,
  type Product,
} from "@/lib/api";
import { categoryLabel } from "@/lib/category";
import { familyView, productHref, type FamilyView } from "@/lib/catalogView";
import { mediaUrl, siteUrl } from "@/lib/config";
import { formatMoney, formatNumber, photoUrl, pickPrice } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { INTL_LOCALE, isLocale, type Locale } from "@/lib/i18n/locales";
import { productFallbackImage } from "@/lib/media";
import { buildProductMeta, type ProductMeta } from "@/lib/productMeta";
import { alternates, productJsonLd, social } from "@/lib/seo";
import { siteName } from "@/lib/site";
import { groupFamilies, pickVariant, piecesPerM2, type ProductFamily } from "@/lib/variants";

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
  const [product, profile, catalog] = await Promise.all([
    getProduct(lang, sku),
    getProfile(lang),
    getCatalog(lang),
  ]);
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
  const attributes = product.attributes
    .map((attr) => ({ ...attr, text: attributeValue(attr.value) }))
    .filter((attr) => attr.text);
  // Shu mahsulotning oilasi (rang/o'lcham variantlari) — bitta bo'lsa jadval chiqmaydi
  const family = groupFamilies(catalog).find((f) => f.variants.some((v) => v.product.sku === sku));
  const variants = family && family.variants.length > 1 ? family : null;
  const view = family ? familyView(family, { lang, dict, currency, profile }) : null;
  const currentView = view?.variants.find((v) => v.sku === sku) ?? null;

  return (
    <div className="section">
      <nav aria-label={dict.common.breadcrumb} className="mb-6 text-sm text-stone-mid">
        <Link href={`/${lang}/products`} className="underline">
          ← {dict.product.back}
        </Link>
      </nav>
      <div className="grid gap-10 lg:grid-cols-2">
        <div>
          {photos.length ? (
            <ProductGallery photos={photos} name={product.name} labels={dict.variants} />
          ) : (
            <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-stone-soft">
              {currentView?.colorHex ? (
                // Surat yo'q: kategoriya surati + tanlangan rang va o'lchamdagi terish sxemasi
                <VariantMedia variant={currentView} labels={dict.variants} />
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
          )}
          {variants && view ? (
            <VariantTable
              lang={lang}
              family={variants}
              view={view}
              current={sku}
              intlLocale={INTL_LOCALE[lang]}
              currency={currency}
              unit={unitLabel(dict, product.unit)}
              labels={dict.variants}
              pcsLabel={dict.units.pcs ?? "pcs"}
            />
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
          {variants && currentView ? (
            <VariantLinks
              family={variants}
              view={view}
              current={sku}
              lang={lang}
              labels={dict.variants}
            />
          ) : null}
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
    </div>
  );
}

/** Rang namunalari va o'lcham tugmalari — qo'shni variant sahifalariga havolalar (JS'siz ishlaydi). */
function VariantLinks({
  family,
  view,
  current,
  lang,
  labels,
}: {
  family: ProductFamily<Product>;
  view: FamilyView | null;
  current: string;
  lang: Locale;
  labels: ReturnType<typeof getDictionary>["variants"];
}) {
  const selected = family.variants.find((v) => v.product.sku === current);
  if (!selected || !view) return null;
  const link = (want: { colorKey?: string | null; sizeKey?: string | null }) => {
    const target = pickVariant(family, {
      colorKey: want.colorKey !== undefined ? want.colorKey : selected.colorKey,
      sizeKey: want.sizeKey !== undefined ? want.sizeKey : selected.sizeKey,
    });
    return target ? productHref(lang, target.product.sku) : productHref(lang, current);
  };
  const plain = !view.colors.length && !view.sizes.length;
  return (
    <div className="mt-5 grid gap-4">
      {view.colors.length ? (
        <div>
          <p className="mb-2 text-sm text-stone-mid">
            {labels.color}:{" "}
            <span className="font-medium text-stone-ink">{selected.colorLabel}</span>
          </p>
          <ul className="flex flex-wrap gap-2">
            {view.colors.map((color) => {
              const active = color.key === selected.colorKey;
              return (
                <li key={color.key}>
                  <Link
                    href={link({ colorKey: color.key })}
                    aria-current={active ? "page" : undefined}
                    aria-label={color.label}
                    title={color.label}
                    scroll={false}
                    className={`grid size-9 place-items-center rounded-full transition ${
                      active
                        ? "ring-2 ring-accent ring-offset-2 ring-offset-stone-paper"
                        : "ring-1 ring-stone-mid/30 hover:ring-stone-mid/60"
                    }`}
                  >
                    <span
                      aria-hidden
                      className="size-7 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]"
                      style={{ background: color.hex }}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {view.sizes.length || plain ? (
        <div>
          {view.sizes.length ? (
            <p className="mb-2 text-sm text-stone-mid">{labels.sizeMm}</p>
          ) : null}
          <ul className="flex flex-wrap gap-2">
            {(plain
              ? view.variants.map((v) => ({
                  key: v.sku,
                  label: v.label,
                  href: v.href,
                  active: v.sku === current,
                }))
              : view.sizes.map((s) => ({
                  key: s.key,
                  label: s.label,
                  href: link({ sizeKey: s.key }),
                  active: s.key === selected.sizeKey,
                }))
            ).map((chip) => (
              <li key={chip.key}>
                <Link
                  href={chip.href}
                  aria-current={chip.active ? "page" : undefined}
                  scroll={false}
                  className={`inline-block rounded-full px-3.5 py-2 text-sm font-medium tabular-nums transition ${
                    chip.active
                      ? "bg-stone-ink text-stone-paper"
                      : "bg-surface text-stone-ink ring-1 ring-black/5 hover:bg-stone-soft"
                  }`}
                >
                  {chip.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Oilaning barcha variantlari: rang, o'lcham, 1 m² dagi dona (geometriya) va narx. */
function VariantTable({
  lang,
  family,
  view,
  current,
  intlLocale,
  currency,
  unit,
  labels,
  pcsLabel,
}: {
  lang: Locale;
  family: ProductFamily<Product>;
  view: FamilyView;
  current: string;
  intlLocale: string;
  currency: string;
  unit: string;
  labels: ReturnType<typeof getDictionary>["variants"];
  pcsLabel: string;
}) {
  const showPerM2 = family.unit === "m2" && family.variants.some((v) => piecesPerM2(v.dims));
  const assumed = family.variants.some((v) => v.dims?.assumedUnit);
  const hasColor = view.colors.length > 0;
  return (
    <section className="mt-8">
      <h2 className="mb-3 font-semibold">{labels.table}</h2>
      <div className="overflow-x-auto rounded-xl bg-surface ring-1 ring-black/5">
        <table className="w-full min-w-[28rem] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-stone-mid">
            <tr>
              {hasColor ? <th className="px-4 py-3 font-medium">{labels.color}</th> : null}
              <th className="px-4 py-3 font-medium">
                {view.sizes.length || !hasColor ? labels.sizeMm : labels.size}
              </th>
              {showPerM2 ? <th className="px-4 py-3 font-medium">{labels.perM2}</th> : null}
              <th className="px-4 py-3 text-right font-medium">{labels.price}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-mid/15">
            {family.variants.map((v, i) => {
              if (!view.variants[i]) return null;
              const active = v.product.sku === current;
              const perM2 = piecesPerM2(v.dims);
              const priced = pickPrice(v.product.price_from, currency);
              return (
                <tr key={v.product.sku} className={active ? "bg-stone-soft/70" : undefined}>
                  {hasColor ? (
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2">
                        <span
                          aria-hidden
                          className="size-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)]"
                          style={{ background: v.colorHex ?? undefined }}
                        />
                        {v.colorLabel}
                      </span>
                    </td>
                  ) : null}
                  <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">
                    <Link
                      href={productHref(lang, v.product.sku)}
                      aria-current={active ? "page" : undefined}
                      className="underline decoration-stone-mid/40 underline-offset-4 hover:decoration-accent"
                    >
                      {v.sizeLabel && (view.sizes.length || !hasColor) ? v.sizeLabel : v.label}
                    </Link>
                    {v.note ? <span className="text-stone-mid"> · {v.note}</span> : null}
                  </td>
                  {showPerM2 ? (
                    <td className="whitespace-nowrap px-4 py-2.5 tabular-nums">
                      {perM2
                        ? `≈ ${formatNumber(perM2.toFixed(2), intlLocale, 2)} ${pcsLabel}`
                        : "—"}
                    </td>
                  ) : null}
                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums text-accent-dark">
                    {priced
                      ? `${formatMoney(priced.amount, priced.currency, intlLocale)}${unit ? ` / ${unit}` : ""}`
                      : labels.onRequest}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {showPerM2 ? <p className="mt-2 text-xs text-stone-mid">{labels.perM2Note}</p> : null}
      {assumed ? <p className="mt-1 text-xs text-stone-mid">{labels.assumedUnit}</p> : null}
    </section>
  );
}

// Katalogdagi barcha mahsulotlar build paytida ma'lum bo'lmasligi mumkin
export const dynamicParams = true;
