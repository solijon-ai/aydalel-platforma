/** Bosh sahifa bo'limlari (server komponentlar; formalar — kichik client komponentlar). */

import Link from "next/link";
import type { CSSProperties } from "react";

import {
  telLink,
  whatsappLink,
  type ExportBlock,
  type FaqItem,
  type HeroBlock,
  type HouseItem,
  type MapPoint,
  type PartnersBlock,
  type SiteSettings,
} from "@/lib/content";
import { countryOptions } from "@/lib/countries";
import { format, type Dictionary } from "@/lib/i18n";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/locales";
import { photoSrc, photoSrcSet, photoWidth, type StoryPhoto } from "@/lib/media";

import { CountUp } from "./CountUp";
import { HouseStory } from "./home/HouseStory";
import { LeadForm } from "./LeadForm";
import { SmartImage } from "./SmartImage";

export function SectionHeading({
  title,
  subtitle,
  eyebrow,
  tone = "light",
  id,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  tone?: "light" | "dark";
  id?: string;
}) {
  const dark = tone === "dark";
  return (
    <div className="mb-10 sm:mb-14">
      {eyebrow ? (
        <p data-reveal className={`eyebrow ${dark ? "text-accent-light" : "text-accent-dark"}`}>
          {eyebrow}
        </p>
      ) : null}
      <h2 id={id} data-lines className="section-title">
        {title}
      </h2>
      {subtitle ? (
        <p
          data-reveal
          style={{ "--d": 2 } as CSSProperties}
          className={`section-subtitle ${dark ? "text-white/75" : "text-stone-mid"}`}
        >
          {subtitle}
        </p>
      ) : null}
    </div>
  );
}

/** Bo'lim surati (16:9): ekranga mos o'lcham, kechiktirib yuklanadi, joyi oldindan band (CLS yo'q). */
export function SectionPhoto({
  name,
  alt,
  sizes,
  className = "",
  imgClassName = "",
}: {
  name: StoryPhoto;
  alt: string;
  sizes: string;
  className?: string;
  imgClassName?: string;
}) {
  const width = photoWidth(name);
  return (
    <figure className={`relative overflow-hidden ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        srcSet={photoSrcSet(name)}
        sizes={sizes}
        src={photoSrc(name)}
        alt={alt}
        width={width}
        height={Math.round((width * 9) / 16)}
        loading="lazy"
        decoding="async"
        className={`absolute inset-0 size-full object-cover ${imgClassName}`}
      />
    </figure>
  );
}

/**
 * Hero matni (sarlavha serverda — LCP). Fon yo'q: u sayohat sahnasining ustida turadi.
 * Sarlavha (`z-10`) 3D tosh qatlami (`z-20`) ORTIDA qoladi — tosh harflarni to'sib, chuqurlik
 * beradi; qolgan matn va tugmalar (`z-30`) tosh ustida.
 * Telefonda (tik ekran, < 640 px) tugmalar sarlavhadan keyin, uzun matndan OLDIN turadi va
 * birinchi ekranga sig'adi (`.hero-copy` — globals.css); DOM tartibi va desktop o'zgarmaydi.
 */
export function HeroCopy({
  hero,
  settings,
  eyebrow,
  scrollLabel,
  priceHref,
  intlLocale,
}: {
  hero: HeroBlock;
  settings: SiteSettings;
  eyebrow: string;
  scrollLabel: string;
  priceHref: string;
  /** Ishonch raqamlari sanab chiqishi uchun (CountUp). */
  intlLocale: string;
}) {
  const wa = whatsappLink(settings.whatsapp);
  return (
    <section id="hero" aria-labelledby="hero-title" className="relative text-white">
      <div className="hero-copy mx-auto flex min-h-[calc(100svh-4rem)] max-w-6xl flex-col justify-end px-4 pb-12 pt-[50svh] sm:px-6 sm:pb-16 [@media(min-aspect-ratio:6/5)]:pt-24">
        <p data-hero-item className="eyebrow relative z-30 text-accent-light">
          {eyebrow}
        </p>
        {/* H1 = shior + kalit so'zli qator (SEO: mahsulot turlari sarlavhada). Stacking context
            ochilmasin (z-index yo'q) — shior tosh ortida, kalit qator tosh ustida qoladi. */}
        <h1 id="hero-title" className="max-w-4xl text-white">
          <span
            data-hero-title
            className="display relative z-10 block text-[clamp(3.25rem,11vw,8.5rem)]"
          >
            {hero.title}
          </span>{" "}
          <span
            data-hero-item
            className="relative z-30 mt-4 block max-w-xl text-base font-semibold leading-snug text-white/90 [text-shadow:0_2px_18px_rgb(0_0_0/0.55)] sm:text-lg"
          >
            {hero.keywords}
          </span>
        </h1>
        <p
          data-hero-item
          data-hero-sub
          className="relative z-30 mt-6 max-w-xl text-lg leading-relaxed text-white/80 [text-shadow:0_2px_18px_rgb(0_0_0/0.55)] sm:text-xl"
        >
          {hero.subtitle}
        </p>
        <div data-hero-item data-hero-cta className="relative z-30 mt-9 flex flex-wrap gap-3">
          <a href={priceHref} className="btn-primary">
            {hero.ctaPrice}
          </a>
          {wa ? (
            <a href={wa} target="_blank" rel="noopener" className="btn-whatsapp">
              {hero.ctaWhatsapp}
            </a>
          ) : null}
        </div>
        <div
          data-hero-item
          data-hero-foot
          className="relative z-30 mt-12 flex flex-wrap items-end justify-between gap-8 border-t border-white/15 pt-6"
        >
          {settings.trust.length ? (
            <dl className="grid max-w-3xl grow grid-cols-2 gap-6 sm:grid-cols-4">
              {settings.trust.map((item) => (
                <div key={item.label} className="flex flex-col-reverse">
                  <dt className="text-sm text-white/70">{item.label}</dt>
                  <dd className="font-serif text-4xl font-semibold text-accent-light">
                    <CountUp value={item.value} locale={intlLocale} />
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <span />
          )}
          <a
            href="#story"
            className="group flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.22em] text-white/75 hover:text-white"
          >
            {scrollLabel}
            <span
              aria-hidden
              className="scroll-cue relative block h-10 w-px overflow-hidden bg-white/25 after:absolute after:inset-x-0 after:top-0 after:h-1/2 after:bg-accent-light"
            />
          </a>
        </div>
      </div>
    </section>
  );
}

export interface MarqueeItem {
  label: string;
  href?: string;
}

/** Lenta bir aylanishda kamida shuncha element bo'lsin — keng ekranda ham bo'shliq qolmaydi. */
const MARQUEE_MIN_ITEMS = 10;

/**
 * Kinetik lenta (film va mahsulotlar orasidagi "ko'prik"):
 *  - yuqori qator — katalogdagi BARCHA mahsulotlar (joriy tilda), har biri o'z sahifasiga havola.
 *    Uzluksiz CSS animatsiya (chok sezilmaydi: ro'yxat nusxalari ketma-ket), sichqon ustida yoki
 *    klaviatura fokusida to'xtaydi; fokusda oddiy suriladigan qatorga aylanadi (fokuslangan havola
 *    ko'rinadi). "Harakatni kamaytirish"da — animatsiyasiz, barmoq/scroll bilan suriladigan qator.
 *    Katalog bo'sh bo'lsa — lug'atdagi so'zlar (havolasiz).
 *  - pastki qator — kontur so'zlar, scroll bilan qarama-qarshi tomonga suriladi (bezak).
 */
export function ProductMarquee({
  items,
  outline,
  label,
}: {
  items: MarqueeItem[];
  outline: string[];
  label: string;
}) {
  const copies = Math.max(2, Math.ceil(MARQUEE_MIN_ITEMS / Math.max(items.length, 1)) + 1);
  const line = (words: string[]) => [...words, ...words, ...words];
  const entry = (item: MarqueeItem, copy: number, index: number) => {
    const hidden = copy > 0;
    const content = (
      <>
        {item.label}
        <span
          aria-hidden
          className="inline-block size-[0.16em] shrink-0 rounded-full bg-accent/70"
        />
      </>
    );
    return (
      <li
        key={`${copy}-${index}`}
        aria-hidden={hidden || undefined}
        className="shrink-0 pr-[0.6em]"
      >
        {item.href ? (
          <Link
            href={item.href}
            tabIndex={hidden ? -1 : undefined}
            className="marquee-link flex items-center gap-[0.6em] rounded-full px-[0.3em] text-stone-ink/90 decoration-accent decoration-2 underline-offset-[0.18em] transition-colors hover:text-accent-dark hover:underline focus-visible:text-accent-dark"
          >
            {content}
          </Link>
        ) : (
          <span className="flex items-center gap-[0.6em] px-[0.3em] text-stone-ink/90">
            {content}
          </span>
        )}
      </li>
    );
  };
  return (
    <div data-band className="overflow-hidden bg-cream py-10 font-serif leading-none sm:py-16">
      <nav
        aria-label={label}
        className="marquee"
        style={
          {
            "--copies": copies,
            // Bir aylanish (bitta nusxa) — har mahsulotga ~3,5 s: ro'yxat uzunligidan qat'i nazar bir xil tezlik
            "--marquee-duration": `${Math.max(items.length, 4) * 3.5}s`,
          } as CSSProperties
        }
      >
        <ul className="marquee-track flex w-max items-center whitespace-nowrap text-[clamp(2.25rem,6vw,5.5rem)] font-medium tracking-[0.005em]">
          {Array.from({ length: copies }, (_, copy) =>
            items.map((item, i) => entry(item, copy, i)),
          )}
        </ul>
      </nav>
      {outline.length ? (
        <div
          aria-hidden
          data-band-row="right"
          className="band-outline mt-4 flex w-max gap-[0.5em] whitespace-nowrap text-[clamp(3rem,9vw,8.5rem)] font-medium uppercase tracking-[0.01em] text-transparent"
        >
          {line(outline).map((word, i) => (
            <span key={`${word}-${i}`} className="flex items-center gap-[0.5em]">
              {word}
              <span className="inline-block size-[0.14em] rounded-full bg-accent/70" />
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Obyektlar xaritasi: faqat joylashuv (rasm va tashqi kalitlarsiz) — oddiy SVG proyeksiya. */
export function ProjectsMap({
  title,
  subtitle,
  eyebrow,
  items,
}: {
  title: string;
  subtitle: string;
  eyebrow: string;
  items: MapPoint[];
}) {
  if (!items.length) return null;
  const lats = items.map((p) => p.lat);
  const lngs = items.map((p) => p.lng);
  const pad = 0.15;
  let minLat = Math.min(...lats);
  let maxLat = Math.max(...lats);
  let minLng = Math.min(...lngs);
  let maxLng = Math.max(...lngs);
  const spanLat = Math.max(maxLat - minLat, 0.5);
  const spanLng = Math.max(maxLng - minLng, 0.5);
  minLat -= spanLat * pad;
  maxLat += spanLat * pad;
  minLng -= spanLng * pad;
  maxLng += spanLng * pad;
  const width = 1000;
  const height = 560;
  const x = (lng: number) => ((lng - minLng) / (maxLng - minLng)) * width;
  const y = (lat: number) => height - ((lat - minLat) / (maxLat - minLat)) * height;
  const cities = Array.from(new Set(items.map((p) => p.city).filter(Boolean)));

  return (
    <section id="projects" className="bg-ink text-white">
      <div className="section">
        <SectionHeading title={title} subtitle={subtitle} eyebrow={eyebrow} tone="dark" />
        <div className="overflow-hidden rounded-3xl bg-graphite ring-1 ring-white/10">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={title}
            className="block h-auto w-full"
          >
            <defs>
              <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">
                <path d="M50 0H0V50" fill="none" stroke="rgb(255 255 255 / 0.06)" />
              </pattern>
            </defs>
            <rect width={width} height={height} fill="url(#grid)" />
            {items.map((point, index) => (
              <g key={`${point.lat}-${point.lng}-${index}`}>
                <circle cx={x(point.lng)} cy={y(point.lat)} r="14" fill="rgb(176 118 58 / 0.25)" />
                <circle cx={x(point.lng)} cy={y(point.lat)} r="6" fill="#d9a06a">
                  <title>{[point.name, point.city].filter(Boolean).join(" — ")}</title>
                </circle>
              </g>
            ))}
          </svg>
        </div>
        {cities.length ? (
          <ul className="mt-4 flex flex-wrap gap-2 text-sm text-white/75">
            {cities.map((city) => (
              <li key={city} className="rounded-full bg-white/10 px-3 py-1">
                {city}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

export function Houses({
  lang,
  dict,
  title,
  subtitle,
  items,
}: {
  lang: Locale;
  dict: Dictionary;
  title: string;
  subtitle: string;
  items: HouseItem[];
}) {
  return (
    <section id="houses" aria-labelledby="houses-title" className="bg-cream">
      {/* Uy ko'z oldida quriladi: poydevor → bloklar → armatura → beton → tom → tayyor uy */}
      <HouseStory
        eyebrow={dict.houses.build.eyebrow}
        title={title}
        subtitle={subtitle}
        stages={dict.houses.build.stages}
        stageLabel={dict.story.stage}
        photoAlt={dict.houses.imageAlt}
      />
      <div className="section pt-0 sm:pt-0">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((house, index) => (
            <article
              key={house.name}
              data-reveal
              style={{ "--d": index % 3 } as CSSProperties}
              className="overflow-hidden rounded-3xl bg-stone-paper ring-1 ring-black/5"
            >
              <div className="relative aspect-[16/10]">
                {house.imageUrl ? (
                  <SmartImage
                    src={house.imageUrl}
                    alt={house.name}
                    sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                  />
                ) : (
                  <span aria-hidden className="granite absolute inset-0 opacity-80" />
                )}
              </div>
              <div className="p-6">
                <h3 className="font-serif text-2xl font-medium">{house.name}</h3>
                {house.text ? <p className="mt-1 text-sm text-stone-mid">{house.text}</p> : null}
                <dl className="mt-3 grid gap-1 text-sm">
                  {house.area ? (
                    <div className="flex justify-between gap-2">
                      <dt className="text-stone-mid">{dict.houses.area}</dt>
                      <dd>
                        {house.area} {dict.units.m2}
                      </dd>
                    </div>
                  ) : null}
                  {house.price ? (
                    <div className="flex justify-between gap-2">
                      <dt className="text-stone-mid">{dict.houses.from}</dt>
                      <dd className="font-semibold text-accent-dark">{house.price}</dd>
                    </div>
                  ) : null}
                  {house.installment ? (
                    <div className="flex justify-between gap-2">
                      <dt className="text-stone-mid">{dict.houses.installment}</dt>
                      <dd>{house.installment}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </article>
          ))}
        </div>
        <div className="mt-10 max-w-2xl rounded-3xl bg-stone-paper p-6 ring-1 ring-black/5 sm:p-8">
          <h3 className="mb-4 font-serif text-2xl font-medium">{dict.houses.formTitle}</h3>
          <LeadForm
            lang={lang}
            labels={dict.form}
            kind="house_request"
            fields={["city", "message"]}
          />
        </div>
      </div>
    </section>
  );
}

export function Partners({
  lang,
  dict,
  block,
}: {
  lang: Locale;
  dict: Dictionary;
  block: PartnersBlock;
}) {
  return (
    <section id="partners" className="bg-stone-paper">
      <div className="section grid gap-10 lg:grid-cols-2">
        <div>
          <SectionHeading
            title={block.title}
            subtitle={block.text}
            eyebrow={dict.eyebrows.partners}
          />
          <ul className="grid gap-4">
            {block.perks.map((perk, index) => (
              <li
                key={perk}
                data-reveal
                style={{ "--d": index } as CSSProperties}
                className="flex items-baseline gap-4 border-t border-stone-mid/20 pt-4"
              >
                <span aria-hidden className="font-serif text-2xl text-accent-dark">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="text-lg">{perk}</span>
              </li>
            ))}
          </ul>
          <SectionPhoto
            name="craftsman"
            alt={dict.partners.imageAlt}
            sizes="(min-width: 1024px) 540px, calc(100vw - 2rem)"
            className="mt-10 aspect-[16/9] rounded-3xl bg-stone-soft ring-1 ring-black/5"
          />
        </div>
        <div className="h-fit rounded-3xl bg-surface p-6 shadow-sm ring-1 ring-black/5 sm:p-8">
          <h3 className="mb-4 font-serif text-2xl font-medium">{dict.partners.formTitle}</h3>
          <LeadForm
            lang={lang}
            labels={dict.form}
            kind="partner_request"
            fields={["city", "message"]}
            submitLabel={block.cta}
          />
        </div>
      </div>
    </section>
  );
}

export function Export({
  lang,
  dict,
  block,
}: {
  lang: Locale;
  dict: Dictionary;
  block: ExportBlock;
}) {
  return (
    <section id="export" className="bg-ink text-white">
      <div className="section grid gap-10 lg:grid-cols-2">
        <div>
          <SectionHeading
            title={block.title}
            subtitle={block.text}
            eyebrow={dict.eyebrows.export}
            tone="dark"
          />
          <dl className="grid grid-cols-2 gap-4">
            <div data-reveal className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
              <dt className="text-sm text-white/70">{dict.export.minOrder}</dt>
              <dd className="mt-1 font-serif text-3xl font-medium">{block.minOrder}</dd>
            </div>
            <div
              data-reveal
              style={{ "--d": 1 } as CSSProperties}
              className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10"
            >
              <dt className="text-sm text-white/70">{dict.export.container}</dt>
              <dd className="mt-1 font-serif text-3xl font-medium">
                {format(dict.export.containerValue, { m2: block.containerM2, t: block.containerT })}
              </dd>
            </div>
          </dl>
          {block.markets.length ? (
            <ul className="mt-4 flex flex-wrap gap-2 text-sm">
              {block.markets.map((market) => (
                <li key={market} className="rounded-full bg-white/10 px-3 py-1">
                  {market}
                </li>
              ))}
            </ul>
          ) : null}
          <SectionPhoto
            name="export"
            alt={dict.export.imageAlt}
            sizes="(min-width: 1024px) 540px, calc(100vw - 2rem)"
            className="mt-8 aspect-[16/9] rounded-3xl bg-graphite ring-1 ring-white/10"
          />
        </div>
        <div className="rounded-3xl bg-white/5 p-6 ring-1 ring-white/10 sm:p-8">
          <h3 className="mb-4 font-serif text-2xl font-medium">{dict.export.formTitle}</h3>
          <LeadForm
            lang={lang}
            labels={dict.form}
            tone="dark"
            kind={[
              { kind: "sample_request", label: dict.export.sample },
              { kind: "export_inquiry", label: dict.export.inquiry },
            ]}
            fields={["email", "company", "country", "quantity", "message"]}
            // Davlat nomlari serverda sahifa tilida tuziladi (brauzerlarda `uz` nomlari to'liq emas)
            countries={countryOptions(INTL_LOCALE[lang])}
          />
        </div>
      </div>
    </section>
  );
}

export function Faq({
  title,
  eyebrow,
  items,
}: {
  title: string;
  eyebrow: string;
  items: FaqItem[];
}) {
  return (
    <section id="faq" className="bg-cream">
      <div className="section grid gap-10 lg:grid-cols-[1fr_1.6fr]">
        <SectionHeading title={title} eyebrow={eyebrow} />
        <div className="divide-y divide-stone-mid/20 border-y border-stone-mid/20">
          {items.map((item, index) => (
            <details
              key={item.q}
              data-reveal
              style={{ "--d": Math.min(index, 4) } as CSSProperties}
              className="group py-5"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-serif text-xl font-medium sm:text-2xl">
                {item.q}
                <span
                  aria-hidden
                  className="grid size-8 shrink-0 place-items-center rounded-full border border-accent/50 font-sans text-base text-accent-dark transition group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-2xl text-stone-mid">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Contacts({
  lang,
  dict,
  settings,
}: {
  lang: Locale;
  dict: Dictionary;
  settings: SiteSettings;
}) {
  const wa = whatsappLink(settings.whatsapp);
  const messengers = [
    wa ? { href: wa, label: "WhatsApp" } : null,
    settings.telegramUrl ? { href: settings.telegramUrl, label: "Telegram" } : null,
    settings.instagramUrl ? { href: settings.instagramUrl, label: "Instagram" } : null,
    settings.facebookUrl ? { href: settings.facebookUrl, label: "Facebook" } : null,
  ].filter((m): m is { href: string; label: string } => m !== null);
  const map = settings.map;
  const delta = map ? 0.6 / 2 ** (map.zoom - 10) : 0;
  const mapSrc = map
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${map.lng - delta}%2C${map.lat - delta}%2C${map.lng + delta}%2C${map.lat + delta}&layer=mapnik&marker=${map.lat}%2C${map.lng}`
    : null;

  return (
    <section id="contacts" className="bg-stone-paper" data-configurator-hide>
      <div className="section grid gap-10 lg:grid-cols-2">
        <div>
          <SectionHeading
            title={dict.contacts.title}
            subtitle={dict.contacts.subtitle}
            eyebrow={dict.eyebrows.contacts}
          />
          <dl className="grid gap-5">
            {settings.phones.length ? (
              <div>
                <dt className="text-sm text-stone-mid">{dict.contacts.phones}</dt>
                {settings.phones.map((phone) => (
                  <dd key={phone}>
                    <a
                      href={telLink(phone)}
                      className="font-serif text-3xl font-medium hover:text-accent-dark"
                    >
                      {phone}
                    </a>
                  </dd>
                ))}
              </div>
            ) : null}
            {settings.address ? (
              <div>
                <dt className="text-sm text-stone-mid">{dict.contacts.address}</dt>
                <dd>{settings.address}</dd>
              </div>
            ) : null}
            {settings.email ? (
              <div>
                <dt className="text-sm text-stone-mid">{dict.contacts.email}</dt>
                <dd>
                  <a href={`mailto:${settings.email}`} className="hover:text-accent-dark">
                    {settings.email}
                  </a>
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-sm text-stone-mid">{dict.contacts.hours}</dt>
              <dd>{settings.hours ?? dict.contacts.always}</dd>
            </div>
            {messengers.length ? (
              <div>
                <dt className="mb-2 text-sm text-stone-mid">{dict.contacts.messengers}</dt>
                <dd className="flex flex-wrap gap-2">
                  {messengers.map((m) => (
                    <a
                      key={m.label}
                      href={m.href}
                      target="_blank"
                      rel="noopener"
                      className="btn border border-stone-mid/30 bg-surface py-2 text-sm"
                    >
                      {m.label}
                    </a>
                  ))}
                </dd>
              </div>
            ) : null}
          </dl>
          {mapSrc ? (
            <iframe
              title={dict.contacts.map}
              src={mapSrc}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="mt-6 aspect-[4/3] w-full rounded-3xl border-0 bg-stone-soft"
            />
          ) : null}
        </div>
        <div
          id="price-form"
          className="h-fit rounded-3xl bg-surface p-6 shadow-sm ring-1 ring-black/5 sm:p-8"
        >
          <h3 className="font-serif text-3xl font-medium">{dict.contacts.formTitle}</h3>
          <p className="mb-5 mt-1 text-sm text-stone-mid">{dict.contacts.formText}</p>
          <LeadForm
            lang={lang}
            labels={dict.form}
            kind="price_request"
            fields={["city", "quantity", "message"]}
          />
        </div>
      </div>
    </section>
  );
}
