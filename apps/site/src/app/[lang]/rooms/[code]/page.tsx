import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { RoomFilm, type RoomItem } from "@/components/RoomFilm";
import { getCatalog, getFurnitureNode, getProfile } from "@/lib/api";
import { formatMoney } from "@/lib/content";
import { format, getDictionary } from "@/lib/i18n";
import { INTL_LOCALE, isLocale } from "@/lib/i18n/locales";
import { ROOM_SCENES } from "@/lib/scenes";
import { alternates, social } from "@/lib/seo";
import { siteName } from "@/lib/site";

/**
 * "Xona to'ladi" (PoC): bo'sh xona scroll bilan ko'z oldida tayyor bo'ladi, oxirida har bir
 * buyumning jonli narxi va butun xona to'plami. Sahna — `lib/scenes.ts`, narxlar — API.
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
  const [profile, catalog, room] = await Promise.all([
    getProfile(lang),
    getCatalog(lang),
    getFurnitureNode(lang, scene.room).catch(() => null),
  ]);
  const currency = profile?.currency ?? "USD";

  // Nuqtalar: avval mebel xonasidan, bo'lmasa asosiy katalogdan ("...dan boshlab", birligi bilan).
  // Mahsulot topilmasa (o'chirilgan, modul yoqilmagan) — nuqta ko'rsatilmaydi.
  const items: RoomItem[] = scene.hotspots.flatMap((spot) => {
    const furniture = room?.products.find((p) => p.sku === spot.sku);
    if (furniture) {
      return [
        {
          sku: spot.sku,
          name: furniture.name,
          price: furniture.price ? formatMoney(furniture.price, furniture.currency, intl) : null,
          x: spot.x,
          y: spot.y,
        },
      ];
    }
    const product = catalog.find((p) => p.sku === spot.sku);
    if (!product) return [];
    const amount = product.price_from[currency] ?? Object.values(product.price_from)[0];
    const priceCurrency = product.price_from[currency]
      ? currency
      : Object.keys(product.price_from)[0];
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

  const set = room?.collections[0];
  const total = set ? formatMoney(set.price_from, set.currency, intl) : null;
  const totalLine = set
    ? set.installment
      ? format(dict.room.totalLine, {
          total: total ?? "",
          monthly: formatMoney(set.installment.monthly_payment, set.currency, intl),
          months: set.installment.months,
        })
      : format(dict.room.totalOnly, { total: total ?? "" })
    : null;

  return (
    <RoomFilm
      scene={scene}
      items={items}
      requestHref={`/${lang}#price-form`}
      labels={{
        eyebrow: room?.name ?? dict.room.eyebrow,
        title: dict.room.title,
        subtitle: dict.room.subtitle,
        stageLabel: dict.room.stageLabel,
        stages: dict.room.stages,
        hint: dict.room.hint,
        itemCta: dict.room.itemCta,
        onRequest: dict.room.onRequest,
        totalTitle: dict.room.totalTitle,
        totalLine,
        roomCta: dict.room.roomCta,
        close: dict.common.close,
        stillAlt: dict.room.stillAlt,
      }}
    />
  );
}
