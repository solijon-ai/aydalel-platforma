import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RoomFilm, type RoomItem } from "@/components/RoomFilm";
import { getCatalog, getProfile } from "@/lib/api";
import { formatMoney } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { INTL_LOCALE, isLocale } from "@/lib/i18n/locales";
import { ROOM_SCENES } from "@/lib/scenes";
import { alternates, social } from "@/lib/seo";
import { siteName } from "@/lib/site";

/**
 * "Uy quriladi" (PoC): bo'sh uchastka scroll bilan ko'z oldida tayyor uyga aylanadi, oxirida
 * har bir tosh mahsulotining jonli "...dan" narxi. Sahna — `lib/scenes.ts`, narxlar — katalog API.
 */

export const revalidate = 300;

type Params = { params: Promise<{ lang: string; code: string }> };

export function generateStaticParams() {
  return Object.keys(ROOM_SCENES).map((code) => ({ code }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { lang, code } = await params;
  const scene = ROOM_SCENES[code];
  if (!isLocale(lang) || !scene) return {};
  const dict = getDictionary(lang);
  const name = siteName(await getProfile(lang));
  const { metaTitle: title, metaDescription: description } = dict.room;
  const path = `/rooms/${code}`;
  return {
    title,
    description,
    alternates: alternates(lang, path),
    // Sinov sahifasi: qidiruvga hali chiqarilmaydi
    robots: { index: false, follow: true },
    ...social(lang, path, `${title} — ${name}`, description, name),
  };
}

export default async function RoomPage({ params }: Params) {
  const { lang, code } = await params;
  const scene = ROOM_SCENES[code];
  if (!isLocale(lang) || !scene) notFound();
  const dict = getDictionary(lang);
  const intl = INTL_LOCALE[lang];
  const [profile, catalog] = await Promise.all([getProfile(lang), getCatalog(lang)]);
  const currency = profile?.currency ?? "USD";

  // Nuqtalar katalogdan: "...dan" narxi birligi bilan (tenant valyutasida, bo'lmasa borida).
  // Mahsulot topilmasa (o'chirilgan, ommaviy emas) — nuqta ko'rsatilmaydi.
  const items: RoomItem[] = scene.hotspots.flatMap((spot) => {
    const product = catalog.find((p) => p.sku === spot.sku);
    if (!product) return [];
    const priceCurrency = product.price_from[currency]
      ? currency
      : Object.keys(product.price_from)[0];
    const amount = priceCurrency ? product.price_from[priceCurrency] : undefined;
    const unit = product.unit ? (dict.units[product.unit] ?? product.unit) : null;
    return [
      {
        sku: spot.sku,
        name: product.name,
        price:
          amount && priceCurrency
            ? `${formatMoney(amount, priceCurrency, intl)}${unit ? ` / ${unit}` : ""}`
            : null,
        x: spot.x,
        y: spot.y,
      },
    ];
  });

  return (
    <RoomFilm
      scene={scene}
      items={items}
      requestHref={`/${lang}#price-form`}
      labels={{
        eyebrow: dict.room.eyebrow,
        title: dict.room.title,
        subtitle: dict.room.subtitle,
        stageLabel: dict.room.stageLabel,
        stages: dict.room.stages,
        hint: dict.room.hint,
        itemCta: dict.room.itemCta,
        onRequest: dict.room.onRequest,
        totalTitle: dict.room.totalTitle,
        totalLine: dict.room.summaryNote,
        roomCta: dict.room.roomCta,
        close: dict.common.close,
        stillAlt: dict.room.stillAlt,
      }}
    />
  );
}
