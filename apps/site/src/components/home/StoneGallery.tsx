import Link from "next/link";

import type { Product } from "@/lib/api";
import { mediaUrl } from "@/lib/config";
import { formatNumber, photoUrl, type ViewerVariant } from "@/lib/content";
import type { Dictionary } from "@/lib/i18n";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locales";
import { stoneLook } from "@/lib/stone";

import { attributeValue, priceFromText } from "../ProductCard";
import { SmartImage } from "../SmartImage";
import { GraniteSurface } from "./GraniteSurface";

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

/** Namuna shakli birlikdan: m² — tik turgan plita, m — uzun brus, dona — blok. */
function sampleShape(unit: string | null): { w: string; h: string; edge: number } {
  if (unit === "m") return { w: "78%", h: "24%", edge: 16 };
  if (unit === "pcs") return { w: "56%", h: "34%", edge: 26 };
  return { w: "54%", h: "62%", edge: 10 };
}

const TAG_POS = [
  "left-[6%] top-[20%]",
  "right-[5%] top-[34%] [animation-delay:-2.3s]",
  "left-[9%] top-[50%] [animation-delay:-4.6s]",
];

function Arch({
  product,
  lang,
  dict,
  currency,
  variants,
}: {
  product: Product;
  lang: Locale;
  dict: Dictionary;
  currency: string;
  variants: ViewerVariant[];
}) {
  const photo = product.photos.map((p) => photoUrl(p, mediaUrl)).find(Boolean);
  const look = stoneLook(product, variants);
  const tags = productTags(product, lang, dict);
  const price = priceFromText(product, currency, lang, dict);
  const shape = sampleShape(product.unit);
  const href = `/${lang}/products/${encodeURIComponent(product.sku)}`;
  return (
    <article className="group relative flex w-[78%] shrink-0 snap-center flex-col sm:w-auto">
      <div className="arch-niche relative aspect-[3/4] overflow-hidden rounded-t-[999px] rounded-b-2xl">
        {/* Postament */}
        <div aria-hidden className="absolute inset-x-[14%] bottom-0 h-[20%]">
          <div className="pedestal-top absolute inset-x-0 top-0 h-[22%] rounded-t-sm" />
          <div className="pedestal-front absolute inset-x-0 bottom-0 top-[22%] shadow-[0_-1px_0_rgb(0_0_0/0.06)_inset]" />
        </div>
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
              boxShadow: `${shape.edge}px ${Math.round(shape.edge / 2)}px 0 -1px ${look.speckle}, 22px 30px 34px -14px rgb(40 30 18 / 0.5)`,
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
              <GraniteSurface
                color={look.color}
                speckle={look.speckle}
                seed={look.seed}
                className="absolute inset-0 rounded-[3px]"
              />
            )}
            <span
              aria-hidden
              className="absolute inset-0 rounded-[3px] bg-[linear-gradient(120deg,rgb(255_255_255/0.28),transparent_40%,rgb(0_0_0/0.12))]"
            />
          </div>
        </div>
        {/* Suzib yuruvchi teglar */}
        {tags.length ? (
          <ul className="absolute inset-0" aria-label={product.name}>
            {tags.map((tag, i) => (
              <li
                key={tag}
                className={`absolute ${TAG_POS[i] ?? ""} animate-float rounded-full bg-white/85 px-2.5 py-1 text-xs font-medium text-stone-ink shadow-sm ring-1 ring-black/5 backdrop-blur`}
              >
                {tag}
              </li>
            ))}
          </ul>
        ) : null}
        {product.availability === "in_stock" ? (
          <span className="absolute left-1/2 top-[7%] -translate-x-1/2 whitespace-nowrap text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-kok-deep">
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
            className="after:absolute after:inset-0 after:rounded-t-[999px] after:rounded-b-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-accent"
          >
            {product.name}
          </Link>
        </h3>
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

/** Mahsulotlar galereyasi: arkalar ichida postamentdagi namunalar (kategoriya bo'yicha tartiblangan). */
export function StoneGallery({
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
  // Kategoriya bo'yicha guruhlash (birinchi uchragan tartibda), guruh ichida API tartibi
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
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 [scrollbar-width:thin] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-x-6 sm:gap-y-14 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
      {sorted.map((product) => (
        <Arch
          key={product.sku}
          product={product}
          lang={lang}
          dict={dict}
          currency={currency}
          variants={variants}
        />
      ))}
    </div>
  );
}
