import Link from "next/link";
import type { CSSProperties } from "react";

import type { Product } from "@/lib/api";
import { mediaUrl } from "@/lib/config";
import { formatMoney, photoUrl, pickPrice } from "@/lib/content";
import { format, type Dictionary } from "@/lib/i18n";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locales";
import type { PedestalImage } from "@/lib/media";

import { SmartImage } from "./SmartImage";

export function unitLabel(dict: Dictionary, unit: string | null): string {
  return unit ? (dict.units[unit] ?? unit) : "";
}

export function priceFromText(
  product: Product,
  currency: string,
  lang: Locale,
  dict: Dictionary,
): string | null {
  const price = pickPrice(product.price_from, currency);
  if (!price) return null;
  const amount = formatMoney(price.amount, price.currency, INTL_LOCALE[lang]);
  const unit = unitLabel(dict, product.unit);
  return `${format(dict.products.from, { price: amount })}${unit ? ` ${format(dict.products.perUnit, { unit })}` : ""}`;
}

export function attributeValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(attributeValue).join(", ");
  if (typeof value === "object") return "";
  return String(value);
}

export function ProductCard({
  product,
  lang,
  dict,
  currency,
  fallback = null,
  order = 0,
}: {
  product: Product;
  lang: Locale;
  dict: Dictionary;
  currency: string;
  /** Mahsulot surati bo'lmasa — kategoriya surati (`productFallbackImage`). */
  fallback?: PedestalImage | null;
  /** Tartib raqami — kartalar ekranga navbat bilan chiqadi (ScrollReveal). */
  order?: number;
}) {
  const photo = product.photos.map((p) => photoUrl(p, mediaUrl)).find(Boolean);
  const price = priceFromText(product, currency, lang, dict);
  const href = `/${lang}/products/${encodeURIComponent(product.sku)}`;
  return (
    <article
      data-reveal
      style={{ "--d": order % 3 } as CSSProperties}
      className="group flex flex-col overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-black/5 transition hover:shadow-md"
    >
      <Link href={href} className="relative block aspect-[4/3] overflow-hidden">
        {photo ? (
          <SmartImage
            src={photo}
            alt={product.name}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="transition duration-500 group-hover:scale-105"
          />
        ) : fallback ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={fallback.src}
            alt={product.name}
            width={fallback.width}
            height={fallback.height}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover object-[50%_62%] transition duration-500 group-hover:scale-105"
          />
        ) : (
          <span aria-hidden className="granite absolute inset-0" />
        )}
        {product.availability ? (
          <span className="absolute left-3 top-3 rounded-full bg-surface/90 px-2.5 py-1 text-xs font-medium">
            {product.availability === "in_stock" ? dict.products.inStock : dict.products.onOrder}
          </span>
        ) : null}
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-lg font-semibold leading-snug">
          <Link href={href}>{product.name}</Link>
        </h3>
        {product.attributes.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {product.attributes.slice(0, 3).map((attr) => {
              const value = attributeValue(attr.value);
              return value ? (
                <li key={attr.key} className="rounded bg-stone-soft px-2 py-0.5 text-xs">
                  {attr.label}: {value}
                </li>
              ) : null;
            })}
          </ul>
        ) : null}
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <p className="font-semibold text-accent-dark">{price ?? ""}</p>
          <Link href={href} className="shrink-0 text-sm font-medium underline">
            {dict.products.details}
          </Link>
        </div>
      </div>
    </article>
  );
}
