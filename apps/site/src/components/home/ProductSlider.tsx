import Image from "next/image";
import Link from "next/link";

import type { Product, SiteProfile } from "@/lib/api";
import { familyView, type VariantView } from "@/lib/catalogView";
import { format, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";
import { familyLead } from "@/lib/productSlider";
import { groupFamilies } from "@/lib/variants";

import { priceFromText } from "../ProductCard";
import { PaverPattern } from "../PaverPattern";
import { SmartImage } from "../SmartImage";

import { ProductLoop } from "./ProductLoop";

const CARD_SIZES = "(min-width: 640px) 19rem, 72vw";

interface Slide {
  key: string;
  name: string;
  categoryName: string | null;
  cover: VariantView;
  priceText: string | null;
  colors: { key: string; label: string; hex: string }[];
  count: number;
}

function slides(
  catalog: Product[],
  ctx: { lang: Locale; dict: Dictionary; currency: string; profile: SiteProfile | null },
): Slide[] {
  return groupFamilies(catalog).flatMap((family) => {
    const view = familyView(family, ctx);
    const lead = familyLead(family, ctx.currency);
    const cover = view.variants[lead.cover] ?? view.variants[0];
    if (!cover) return [];
    const cheapest = lead.cheapest === null ? undefined : family.variants[lead.cheapest];
    return [
      {
        key: family.key,
        name: family.name,
        categoryName: family.categoryName,
        cover,
        priceText: cheapest
          ? priceFromText(cheapest.product, ctx.currency, ctx.lang, ctx.dict)
          : null,
        colors: family.colors,
        count: family.variants.length,
      },
    ];
  });
}

/** Karta surati: mahsulot surati → kategoriya surati (+ rang sxemasi) → terish sxemasi → granit. */
function SlideMedia({ slide, dict }: { slide: Slide; dict: Dictionary }) {
  const { cover } = slide;
  const photo = cover.photos[0];
  const patternLabel = format(dict.variants.patternAlt, { name: cover.name, variant: cover.label });
  if (photo) {
    return <SmartImage src={photo} alt={slide.name} sizes={CARD_SIZES} className="slide-zoom" />;
  }
  return (
    <>
      {cover.fallback ? (
        <Image
          src={cover.fallback.src}
          alt={cover.colorHex ? "" : slide.name}
          fill
          sizes={CARD_SIZES}
          draggable={false}
          className="slide-zoom object-cover object-[50%_62%]"
        />
      ) : cover.colorHex ? null : (
        <span aria-hidden className="granite absolute inset-0" />
      )}
      {cover.colorHex ? (
        cover.fallback ? (
          <span className="absolute bottom-3 right-3 block size-[34%] overflow-hidden rounded-xl shadow-lg ring-2 ring-surface/90">
            <PaverPattern
              color={cover.colorHex}
              ratio={cover.ratio ?? 2}
              label={patternLabel}
              className="size-full"
            />
          </span>
        ) : (
          <PaverPattern
            color={cover.colorHex}
            ratio={cover.ratio ?? 2}
            label={patternLabel}
            className="slide-zoom absolute inset-0 size-full"
          />
        )
      ) : null}
    </>
  );
}

/**
 * Film va mahsulotlar orasidagi "ko'prik": katalogdagi barcha mahsulot oilalari suratli kartalar
 * bilan uzluksiz aylanadi (har biri o'z sahifasiga havola). Katalog bo'sh bo'lsa — chiqmaydi.
 */
export function ProductSlider({
  catalog,
  lang,
  dict,
  currency,
  profile,
}: {
  catalog: Product[];
  lang: Locale;
  dict: Dictionary;
  currency: string;
  profile: SiteProfile | null;
}) {
  const items = slides(catalog, { lang, dict, currency, profile });
  if (!items.length) return null;
  const labels = dict.marquee;
  return (
    <div className="bg-cream py-14 sm:py-20">
      <ProductLoop
        count={items.length}
        label={labels.label}
        roleLabel={labels.carousel}
        prevLabel={labels.prev}
        nextLabel={labels.next}
        heading={
          <div className="min-w-0">
            <p className="eyebrow mb-1 text-accent-dark">{labels.eyebrow}</p>
            <p className="font-serif text-3xl font-medium leading-tight sm:text-4xl">
              {labels.title}{" "}
              <Link
                href={`/${lang}/products`}
                className="whitespace-nowrap align-middle font-sans text-sm font-semibold text-stone-ink underline decoration-accent/50 underline-offset-4 hover:decoration-accent"
              >
                {dict.products.all} →
              </Link>
            </p>
          </div>
        }
      >
        {items.map((slide) => (
          <li key={slide.key} className="product-loop-item">
            <Link
              href={slide.cover.href}
              draggable={false}
              className="group block rounded-[1.6rem] outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-cream"
            >
              <div className="relative aspect-[4/5] overflow-hidden rounded-[1.6rem] bg-stone-soft ring-1 ring-black/5">
                <SlideMedia slide={slide} dict={dict} />
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/35 to-transparent"
                />
                {slide.categoryName ? (
                  <span className="absolute left-3 top-3 max-w-[70%] truncate rounded-full bg-surface/90 px-2.5 py-1 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-kok-deep backdrop-blur-sm">
                    {slide.categoryName}
                  </span>
                ) : null}
                {slide.count > 1 ? (
                  <span className="absolute bottom-3 left-3 rounded-full bg-ink/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                    {format(dict.variants.count, { n: slide.count })}
                  </span>
                ) : null}
              </div>
              <div className="mt-4 flex items-start justify-between gap-3 px-1">
                <div className="min-w-0">
                  <h3 className="line-clamp-2 font-serif text-2xl font-medium leading-tight text-stone-ink">
                    {slide.name}
                  </h3>
                  {slide.colors.length > 1 ? (
                    <p aria-hidden className="mt-2 flex flex-wrap gap-1">
                      {slide.colors.slice(0, 8).map((color) => (
                        <span
                          key={color.key}
                          className="inline-block size-3.5 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)]"
                          style={{ background: color.hex }}
                        />
                      ))}
                    </p>
                  ) : null}
                  <p className="mt-2 text-sm font-semibold text-accent-dark">
                    {slide.priceText ?? dict.variants.onRequest}
                  </p>
                </div>
                <span
                  aria-hidden
                  className="mt-1 grid size-10 shrink-0 place-items-center rounded-full border border-stone-ink/15 text-stone-ink transition group-hover:border-accent group-hover:bg-accent group-hover:text-white"
                >
                  →
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ProductLoop>
    </div>
  );
}
