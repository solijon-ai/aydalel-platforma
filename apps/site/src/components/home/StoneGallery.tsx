import Link from "next/link";
import type { CSSProperties } from "react";

import type { Product } from "@/lib/api";
import { mediaUrl } from "@/lib/config";
import { formatNumber, photoUrl, pickPrice, type ViewerVariant } from "@/lib/content";
import { format, type Dictionary } from "@/lib/i18n";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locales";
import { PEDESTAL, PEDESTAL_CLIPS, pedestalFor } from "@/lib/media";
import { graniteLook, matchVariant, stoneSurface } from "@/lib/stone";
import { groupFamilies, type ProductFamily } from "@/lib/variants";

import { attributeValue, priceFromText } from "../ProductCard";
import { SmartImage } from "../SmartImage";

import { PedestalMedia } from "./PedestalMedia";
import { SLAB_EDGE, TextureSlab } from "../TextureSlab";

/** Ko'rsatiladigan teglar: avval shu kalitlar (bo'lmasa — birinchi atributlar). */
const TAG_KEYS = ["thickness_cm", "finish", "grade"];

function productTags(product: Product, lang: Locale, dict: Dictionary): string[] {
  const preferred = TAG_KEYS.map((key) => product.attributes.find((a) => a.key === key)).filter(
    (a): a is Product["attributes"][number] => Boolean(a),
  );
  const source = preferred.length ? preferred : product.attributes.slice(0, 3);
  return source
    .map((attr) => {
      if (attr.key === "thickness_cm" && typeof attr.value === "number") {
        return `${formatNumber(attr.value, INTL_LOCALE[lang])} ${dict.units.cm ?? "cm"}`;
      }
      const value = attributeValue(attr.value);
      if (!value) return "";
      return preferred.length ? value : `${attr.label}: ${value}`;
    })
    .filter(Boolean)
    .slice(0, 3);
}

/** Namuna shakli birlikdan: m² — tik turgan plita, m — uzun brus, dona/bruschatka — blok. */
function sampleShape(unit: string | null, paving: boolean): { w: string; h: string; edge: number } {
  if (unit === "m") return { w: "78%", h: "22%", edge: 16 };
  if (unit === "pcs" || paving) return { w: "52%", h: "36%", edge: 24 };
  return { w: "52%", h: "60%", edge: 9 };
}

const TAG_POS = [
  "left-[6%] top-[20%]",
  "right-[5%] top-[34%] [animation-delay:-2.3s]",
  "left-[9%] top-[50%] [animation-delay:-4.6s]",
];

function Arch({
  product,
  family,
  order,
  lang,
  dict,
  currency,
  variants,
}: {
  product: Product;
  /** Mahsulot oilasi (rang/o'lcham variantlari) — kartada oila nomi va rang namunalari. */
  family?: ProductFamily<Product>;
  /** Tartib raqami — kartalar navbat bilan chiqadi. */
  order: number;
  lang: Locale;
  dict: Dictionary;
  currency: string;
  variants: ViewerVariant[];
}) {
  const photo = product.photos.map((p) => photoUrl(p, mediaUrl)).find(Boolean);
  const surface = stoneSurface(product, variants);
  // Mahsulot surati bo'lmasa — mos postament surati (haqiqiy plita); u ham bo'lmasa — CSS plita
  const pedestalKey = photo ? null : pedestalFor(product, variants);
  const pedestal = pedestalKey ? PEDESTAL[pedestalKey] : null;
  const tags = productTags(product, lang, dict);
  const price = priceFromText(product, currency, lang, dict);
  const shape = sampleShape(product.unit, surface.kind === "paving");
  const href = `/${lang}/products/${encodeURIComponent(product.sku)}`;
  const grouped = family && family.variants.length > 1 ? family : null;
  const title = grouped ? grouped.name : product.name;
  return (
    <article
      data-reveal
      style={{ "--d": order % 4 } as CSSProperties}
      className="group relative flex w-[78%] shrink-0 snap-center flex-col sm:w-auto"
    >
      <div className="arch-niche relative aspect-[3/4] overflow-hidden rounded-b-2xl rounded-t-[999px]">
        {pedestal ? (
          // Parallaks — o'ram ustida (rasmning o'z "hover" kattalashishi bilan to'qnashmaydi)
          <div data-parallax="5" className="absolute inset-x-0 -inset-y-[6%]">
            <PedestalMedia
              src={pedestal.src}
              clip={pedestalKey ? PEDESTAL_CLIPS[pedestalKey] : undefined}
              alt={format(dict.products.sampleAlt, { name: product.name })}
              width={pedestal.width}
              height={pedestal.height}
            />
          </div>
        ) : (
          <>
            {/* Postament (travertin) */}
            <div aria-hidden className="absolute inset-x-[14%] bottom-0 h-[20%]">
              <div className="pedestal-top absolute inset-x-0 top-0 h-[22%] rounded-t-sm" />
              <div className="pedestal-front absolute inset-x-0 bottom-0 top-[22%]" />
            </div>
            {/* Postamentdagi yumshoq kontakt soya */}
            <span
              aria-hidden
              className="absolute bottom-[17.5%] left-1/2 h-[5%] w-[64%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgb(46_32_18/0.5),rgb(46_32_18/0.18)_60%,transparent)] transition duration-700 group-hover:w-[58%] group-hover:opacity-80"
            />
            {/* Namuna */}
            <div
              className="absolute bottom-[19%] left-1/2 -translate-x-1/2 transition duration-700 ease-out group-hover:-translate-y-2"
              style={{ width: shape.w, height: shape.h, perspective: "700px" }}
            >
              <div
                className="relative size-full rounded-[3px]"
                style={{
                  transform: "rotateY(-16deg) rotateX(3deg)",
                  // Qalinlik qirrasi + yumshoq soya
                  boxShadow: `${shape.edge}px ${Math.round(shape.edge / 2)}px 0 -1px ${SLAB_EDGE[surface.kind]}, 20px 26px 30px -14px rgb(40 30 18 / 0.55)`,
                }}
              >
                {photo ? (
                  <div className="absolute inset-0 overflow-hidden rounded-[3px]">
                    <SmartImage
                      src={photo}
                      alt={product.name}
                      sizes="(min-width: 1024px) 18vw, (min-width: 640px) 30vw, 60vw"
                    />
                  </div>
                ) : (
                  <TextureSlab surface={surface} className="absolute inset-0 rounded-[3px]" />
                )}
                <span
                  aria-hidden
                  className="absolute inset-0 rounded-[3px] shadow-[inset_1px_1px_0_rgb(255_255_255/0.28),inset_-1px_-1px_0_rgb(0_0_0/0.25)]"
                />
              </div>
            </div>
          </>
        )}
        {/* Suzib yuruvchi teglar */}
        {tags.length ? (
          <ul className="absolute inset-0" aria-label={product.name}>
            {tags.map((tag, i) => (
              <li
                key={tag}
                className={`absolute ${TAG_POS[i] ?? ""} animate-float rounded-full bg-surface/85 px-2.5 py-1 text-xs font-medium text-stone-ink shadow-sm ring-1 ring-black/5 backdrop-blur`}
              >
                {tag}
              </li>
            ))}
          </ul>
        ) : null}
        {product.availability === "in_stock" ? (
          <span className="absolute left-1/2 top-[6%] -translate-x-1/2 whitespace-nowrap rounded-full bg-surface/85 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-kok-deep shadow-sm backdrop-blur-sm">
            {dict.products.inStock}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col pt-5 text-center">
        {product.categoryName ? (
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-kok-deep">
            {product.categoryName}
          </p>
        ) : null}
        <h3 className="mt-2 font-serif text-2xl font-medium leading-tight">
          <Link
            href={href}
            className="after:absolute after:inset-0 after:rounded-b-2xl after:rounded-t-[999px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-accent"
          >
            {title}
          </Link>
        </h3>
        {grouped ? (
          <p className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs text-stone-mid">
            {grouped.colors.slice(0, 8).map((color) => (
              <span
                key={color.key}
                title={color.label}
                className="inline-block size-3.5 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)]"
                style={{ background: color.hex }}
              />
            ))}
            <span className={grouped.colors.length ? "ml-1" : undefined}>
              {format(dict.variants.count, { n: grouped.variants.length })}
              {grouped.sizes.length ? ` · ${grouped.sizes.map((s) => s.label).join(", ")}` : ""}
            </span>
          </p>
        ) : null}
        {price ? <p className="mt-2 font-semibold text-accent-dark">{price}</p> : null}
        <span
          aria-hidden
          className="mt-3 text-sm font-medium text-stone-ink underline decoration-accent/50 underline-offset-4 group-hover:decoration-accent"
        >
          {dict.products.details} →
        </span>
      </div>
    </article>
  );
}

/**
 * "Tanlov" kartasi: arkadagi postamentdagi haqiqiy plita surati (ko'k-kulrang granit) va shu
 * tosh turidagi eng arzon plita (m²). Mos mahsulot bo'lmasa — chiqmaydi.
 */
function Featured({
  products,
  lang,
  dict,
  currency,
  variants,
}: {
  products: Product[];
  lang: Locale;
  dict: Dictionary;
  currency: string;
  variants: ViewerVariant[];
}) {
  const variant = variants.find((v) => graniteLook(v.color).texture === "ks");
  if (!variant) return null;
  const matching = products.filter(
    (p) => p.unit === "m2" && stoneSurface(p, variants).kind === "ks" && matchVariant(p, [variant]),
  );
  const amount = (p: Product) => Number(pickPrice(p.price_from, currency)?.amount ?? Infinity);
  const product = [...matching].sort((a, b) => amount(a) - amount(b))[0];
  if (!product) return null;
  const price = priceFromText(product, currency, lang, dict);
  const href = `/${lang}/products/${encodeURIComponent(product.sku)}`;
  return (
    <article
      data-reveal
      className="group relative mb-14 grid overflow-hidden rounded-[2rem] bg-sand ring-1 ring-black/5 sm:mb-20 lg:grid-cols-[1.05fr_1fr]"
    >
      <div className="relative aspect-[4/5] overflow-hidden sm:aspect-[4/3] lg:aspect-[4/5]">
        <div data-parallax="6" className="absolute inset-x-0 -inset-y-[7%]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={PEDESTAL.ks.src}
            alt={format(dict.products.featuredAlt, { name: variant.name })}
            width={PEDESTAL.ks.width}
            height={PEDESTAL.ks.height}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover object-[50%_58%] transition duration-[1600ms] ease-out group-hover:scale-[1.03]"
          />
        </div>
      </div>
      <div className="flex flex-col justify-center gap-5 p-7 sm:p-10 lg:p-14">
        <p className="eyebrow mb-0 text-accent-dark">{dict.products.featured}</p>
        <h3 className="display text-5xl text-stone-ink sm:text-6xl lg:text-7xl">
          <Link
            href={href}
            className="after:absolute after:inset-0 after:rounded-[2rem] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-accent"
          >
            {variant.name}
          </Link>
        </h3>
        <p className="max-w-md text-lg leading-relaxed text-stone-mid">
          {dict.products.featuredText}
        </p>
        {price ? <p className="font-serif text-3xl font-medium text-accent-dark">{price}</p> : null}
        <span
          aria-hidden
          className="text-sm font-medium text-stone-ink underline decoration-accent/50 underline-offset-4 group-hover:decoration-accent"
        >
          {dict.products.details} →
        </span>
      </div>
    </article>
  );
}

/** Mahsulotlar galereyasi: "tanlov" kartasi + arkalar ichida postamentdagi namunalar. */
export function StoneGallery({
  products,
  lang,
  dict,
  currency,
  variants,
  limit = 8,
}: {
  products: Product[];
  lang: Locale;
  dict: Dictionary;
  currency: string;
  variants: ViewerVariant[];
  /** Nechta karta (oila) ko'rsatiladi. */
  limit?: number;
}) {
  // Kategoriya bo'yicha guruhlash (birinchi uchragan tartibda), guruh ichida API tartibi;
  // bir mahsulotning rang/o'lcham variantlari — bitta karta (lib/variants.ts)
  const order = new Map<string, number>();
  products.forEach((p) => {
    const key = p.categoryName ?? p.category ?? "";
    if (!order.has(key)) order.set(key, order.size);
  });
  const sorted = products
    .map((p, i) => ({ p, i }))
    .sort(
      (a, b) =>
        (order.get(a.p.categoryName ?? a.p.category ?? "") ?? 0) -
          (order.get(b.p.categoryName ?? b.p.category ?? "") ?? 0) || a.i - b.i,
    )
    .map(({ p }) => p);
  const families = groupFamilies(sorted).slice(0, limit);
  return (
    <>
      <Featured
        products={products}
        lang={lang}
        dict={dict}
        currency={currency}
        variants={variants}
      />
      <div className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 [scrollbar-width:thin] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-x-6 sm:gap-y-14 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
        {families.map((family, order) => (
          <Arch
            key={family.key}
            order={order}
            product={family.variants[0]?.product as Product}
            family={family}
            lang={lang}
            dict={dict}
            currency={currency}
            variants={variants}
          />
        ))}
      </div>
    </>
  );
}
