import Link from "next/link";
import type { CSSProperties } from "react";

import { SmartImage } from "@/components/SmartImage";
import { mediaUrl } from "@/lib/config";
import { photoUrl } from "@/lib/content";
import { fill, formatMoney } from "@/lib/furniture";
import {
  collectionPath,
  nodePath,
  type CollectionCard as CollectionCardData,
  type FurnitureNode,
  type FurnitureProduct,
} from "@/lib/furnitureCatalog";
import type { FurnitureCatalogDictionary } from "@/lib/i18n/furniture";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locales";

import { FurniturePlaceholder } from "./FurniturePlaceholder";

export function money(amount: string, currency: string, lang: Locale): string {
  return formatMoney(amount, currency, INTL_LOCALE[lang]);
}

/** Rasm (tenant yuklagan) yoki tugallangan ko'rinishdagi siluyet. */
export function Media({
  src,
  alt,
  hint,
  sizes,
  priority = false,
  className = "",
}: {
  src: string | null | undefined;
  alt: string;
  hint: string;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const url = src ? photoUrl(src, mediaUrl) : undefined;
  return url ? (
    <SmartImage src={url} alt={alt} sizes={sizes} priority={priority} className={className} />
  ) : (
    <FurniturePlaceholder hint={hint} label={alt} className={className} />
  );
}

const CARD =
  "group relative flex h-full flex-col overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-md focus-within:ring-2 focus-within:ring-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0";

export function NodeCard({
  lang,
  node,
  dict,
  order = 0,
}: {
  lang: Locale;
  node: FurnitureNode;
  dict: FurnitureCatalogDictionary;
  order?: number;
}) {
  const counts = [
    node.collectionsCount ? fill(dict.setsCount, { count: node.collectionsCount }) : null,
    node.productsCount ? fill(dict.productsCount, { count: node.productsCount }) : null,
  ].filter(Boolean);
  return (
    <article data-reveal style={{ "--d": order % 4 } as CSSProperties} className={CARD}>
      <div className="relative aspect-[4/3] overflow-hidden">
        <Media
          src={node.image}
          alt={node.name}
          hint={`${node.code} ${node.name}`}
          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
          className="transition duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="text-base font-semibold leading-snug text-stone-ink">
          <Link
            href={`/${lang}${nodePath(node)}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {node.name}
          </Link>
        </h3>
        {counts.length ? <p className="text-xs text-stone-mid">{counts.join(" · ")}</p> : null}
      </div>
    </article>
  );
}

export function CollectionCard({
  lang,
  collection,
  dict,
  order = 0,
  className = "",
}: {
  lang: Locale;
  collection: CollectionCardData;
  dict: FurnitureCatalogDictionary;
  order?: number;
  className?: string;
}) {
  return (
    <article
      data-reveal
      style={{ "--d": order % 4 } as CSSProperties}
      className={`${CARD} ${className}`}
    >
      <div className="relative aspect-[4/3] overflow-hidden">
        <Media
          src={collection.photo}
          alt={collection.name}
          hint={`${collection.room ?? ""} ${collection.code}`}
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 85vw"
          className="transition duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
        {collection.roomName ? (
          <span className="absolute left-3 top-3 rounded-full bg-ink/70 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
            {collection.roomName}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-base font-semibold leading-snug text-stone-ink">
          <Link
            href={`/${lang}${collectionPath(collection.code)}`}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {collection.name}
          </Link>
        </h3>
        <p className="text-xs text-stone-mid">
          {fill(dict.itemsCount, { count: collection.itemsCount })}
        </p>
        <div className="mt-auto pt-2">
          {collection.priceFrom ? (
            <p className="text-lg font-semibold text-stone-ink">
              <span className="sr-only">{dict.set.priceLabel}: </span>
              {money(collection.priceFrom, collection.currency, lang)}
            </p>
          ) : (
            <p className="text-sm font-medium text-stone-mid">{dict.priceOnRequest}</p>
          )}
          {collection.installment ? (
            <p className="mt-1 inline-block rounded-md bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent-dark">
              {fill(dict.set.installment, {
                monthly: money(collection.installment.monthlyPayment, collection.currency, lang),
                months: collection.installment.months,
              })}
            </p>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function ProductTile({
  lang,
  product,
  dict,
  hint,
  order = 0,
}: {
  lang: Locale;
  product: FurnitureProduct;
  dict: FurnitureCatalogDictionary;
  hint: string;
  order?: number;
}) {
  const unit = product.unit ? (dict.units[product.unit] ?? product.unit) : "";
  return (
    <article
      id={product.sku}
      data-reveal
      style={{ "--d": order % 4 } as CSSProperties}
      className={`${CARD} scroll-mt-24`}
    >
      <div className="relative aspect-square overflow-hidden">
        <Media
          src={product.photos[0]}
          alt={product.name}
          hint={`${hint} ${product.name}`}
          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
        />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="text-sm font-semibold leading-snug text-stone-ink sm:text-base">
          {product.name}
        </h3>
        <p className="mt-auto text-base font-semibold text-stone-ink">
          {product.price ? (
            <>
              {money(product.price, product.currency, lang)}
              {unit ? (
                <span className="ml-1 text-xs font-normal text-stone-mid">
                  {fill(dict.perUnit, { unit })}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-sm font-medium text-stone-mid">{dict.priceOnRequest}</span>
          )}
        </p>
      </div>
    </article>
  );
}

export function Crumbs({
  items,
  label,
}: {
  items: { href?: string; name: string }[];
  label: string;
}) {
  return (
    <nav aria-label={label} className="mb-6 text-sm text-stone-mid">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map((item, i) => (
          <li key={`${item.name}-${i}`} className="flex items-center gap-2">
            {i > 0 ? <span aria-hidden="true">/</span> : null}
            {item.href ? (
              <Link href={item.href} className="underline-offset-4 hover:underline">
                {item.name}
              </Link>
            ) : (
              <span aria-current="page" className="text-stone-dark">
                {item.name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
