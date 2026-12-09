import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { ProductCard } from "@/components/ProductCard";
import { getCatalog, getProfile } from "@/lib/api";
import { categoryLabel } from "@/lib/category";
import { landingForCategory, landingPath } from "@/lib/landings";
import { getDictionary } from "@/lib/i18n";
import { isLocale } from "@/lib/i18n/locales";
import { productFallbackImage } from "@/lib/media";
import { alternates, breadcrumbJsonLd, itemListJsonLd, social } from "@/lib/seo";
import { siteName } from "@/lib/site";

export const revalidate = 300;

type Params = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = getDictionary(lang);
  const name = siteName(await getProfile(lang));
  const { catalogMetaTitle: title, catalogMetaDescription: description } = dict.product;
  return {
    title,
    description,
    alternates: alternates(lang, "/products"),
    ...social(lang, "/products", `${title} — ${name}`, description, name),
  };
}

export default async function ProductsPage({ params }: Params) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const [profile, catalog] = await Promise.all([getProfile(lang), getCatalog(lang)]);
  const currency = profile?.currency ?? "USD";
  const categories = Array.from(new Set(catalog.map((p) => p.category ?? ""))).sort();
  // Ko'rinish tartibida (kategoriya bo'yicha) — ItemList pozitsiyalari sahifadagi bilan bir xil
  const ordered = categories.flatMap((category) =>
    catalog.filter((p) => (p.category ?? "") === category),
  );
  const itemList = itemListJsonLd(
    lang,
    ordered.map((p) => ({ sku: p.sku, name: p.name })),
    dict.product.catalogH1,
  );
  const breadcrumbs = breadcrumbJsonLd(lang, [
    { name: dict.common.home, path: "" },
    { name: dict.nav.products, path: "/products" },
  ]);

  return (
    <div className="section">
      <nav aria-label={dict.common.breadcrumb} className="mb-4 text-sm text-stone-mid">
        <Link href={`/${lang}`} className="underline">
          {dict.common.home}
        </Link>
      </nav>
      <h1 className="section-title">{dict.product.catalogH1}</h1>
      <p className="section-subtitle">{dict.products.subtitle}</p>
      {catalog.length ? (
        categories.map((category) => (
          <section key={category || "_"} className="mt-10">
            {category ? (
              <h2 className="mb-4 text-xl font-semibold">
                {(() => {
                  const label = categoryLabel(
                    category,
                    catalog.find((p) => p.category === category)?.categoryName,
                    dict,
                  );
                  const landing = landingForCategory(category);
                  return landing ? (
                    <Link
                      href={`/${lang}${landingPath(landing, lang)}`}
                      className="hover:underline"
                    >
                      {label}
                    </Link>
                  ) : (
                    label
                  );
                })()}
              </h2>
            ) : null}
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {catalog
                .filter((p) => (p.category ?? "") === category)
                .map((product) => (
                  <ProductCard
                    key={product.sku}
                    product={product}
                    lang={lang}
                    dict={dict}
                    currency={currency}
                    fallback={
                      product.photos.length
                        ? null
                        : productFallbackImage(product, profile, lang, dict)
                    }
                  />
                ))}
            </div>
          </section>
        ))
      ) : (
        <p className="mt-8 rounded-2xl bg-surface p-6 text-stone-mid">{dict.products.empty}</p>
      )}
      {itemList ? <JsonLd data={itemList} /> : null}
      {breadcrumbs ? <JsonLd data={breadcrumbs} /> : null}
    </div>
  );
}
