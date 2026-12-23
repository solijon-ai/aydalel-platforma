/** Bosh sahifa bo'limlari (server komponentlar; formalar — kichik client komponentlar). */

import type { CSSProperties, ReactNode } from "react";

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

import { HousePlanner } from "./home/HousePlanner";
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
/** Hero afzalliklari belgilari (eyebrow qismlari tartibida): kon, zavod, narx. */
const HERO_ICONS = [
  // Tog' / kon
  "M3 20h18L14.5 8l-3.5 6-2.5-3.5L3 20Z",
  // Zavod
  "M3 20V9l5 3V9l5 3V9l5 3V4h3v16H3Zm4-4h2m3 0h2m3 0h2",
  // Narx yorlig'i
  "M3 12V4h8l10 10-8 8L3 12Zm5-4.5h.01",
];

function HeroIcon({ index }: { index: number }) {
  const d = HERO_ICONS[index];
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {d ? <path d={d} /> : <circle cx="12" cy="12" r="3" />}
    </svg>
  );
}

/**
 * Birinchi ekran. Keng ekranda matn chap ustunda (tosh filmi o'ngda, ular ustma-ust tushmaydi);
 * telefonda tosh tepada, matn pastda. H1 = kalit so'zli qator (mahsulot turlari, SEO) + shior.
 * Pastda: ishonch raqamlari (sozlamada bo'lsa) yoki afzalliklar, va "pastga" belgisi.
 */
export function HeroCopy({
  hero,
  settings,
  eyebrow,
  scrollLabel,
  priceHref,
  productsLabel,
}: {
  hero: HeroBlock;
  settings: SiteSettings;
  eyebrow: string;
  scrollLabel: string;
  priceHref: string;
  productsLabel: string;
}) {
  const wa = whatsappLink(settings.whatsapp);
  const perks = eyebrow
    .split("·")
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 3);
  const column = "[@media(min-aspect-ratio:6/5)]:max-w-[min(38rem,47vw)]";
  return (
    <section id="hero" aria-labelledby="hero-title" className="relative text-white">
      <div className="hero-copy mx-auto flex min-h-[calc(100svh-4rem)] max-w-6xl flex-col justify-end px-4 pb-10 pt-[50svh] sm:px-6 sm:pb-14 [@media(min-aspect-ratio:6/5)]:justify-center [@media(min-aspect-ratio:6/5)]:pb-16 [@media(min-aspect-ratio:6/5)]:pt-16">
        <h1 id="hero-title" className={`relative z-30 max-w-xl ${column}`}>
          <span
            data-hero-item
            className="mb-5 flex items-center gap-3 text-xs font-semibold uppercase leading-snug tracking-[0.18em] text-accent-light sm:text-sm"
          >
            <span aria-hidden className="h-px w-8 shrink-0 bg-current" />
            {hero.keywords}
          </span>{" "}
          <span
            data-hero-title
            className="display block text-[clamp(2.75rem,11vw,4.25rem)] text-white sm:text-[clamp(3.25rem,7vw,5.25rem)] [@media(min-aspect-ratio:6/5)]:text-[clamp(3rem,5.2vw,5.5rem)]"
          >
            {hero.title}
          </span>
        </h1>
        <p
          data-hero-item
          data-hero-sub
          className={`relative z-30 mt-6 max-w-xl text-lg leading-relaxed text-white/75 sm:text-xl ${column}`}
        >
          {hero.subtitle}
        </p>
        <div
          data-hero-item
          data-hero-cta
          className="relative z-30 mt-8 flex flex-wrap items-center gap-3"
        >
          <a href={priceHref} className="btn-primary group">
            {hero.ctaPrice}
            <svg
              aria-hidden
              viewBox="0 0 20 20"
              className="size-4 transition-transform group-hover:translate-x-0.5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path d="M4 10h11m-4-5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
          {wa ? (
            <a href={wa} target="_blank" rel="noopener" className="btn-whatsapp">
              {hero.ctaWhatsapp}
            </a>
          ) : null}
          <a
            href="#products"
            className="btn border border-white/20 bg-white/5 text-white hover:border-white/40 hover:bg-white/10"
          >
            {productsLabel}
          </a>
        </div>
        <div
          data-hero-item
          data-hero-foot
          className={`relative z-30 mt-10 flex flex-wrap items-end justify-between gap-6 border-t border-white/12 pt-6 ${column}`}
        >
          {settings.trust.length ? (
            <dl className="grid grow grid-cols-2 gap-6 sm:grid-cols-4">
              {settings.trust.map((item) => (
                <div key={item.label} className="flex flex-col-reverse">
                  <dt className="text-sm text-white/65">{item.label}</dt>
                  <dd className="font-display text-3xl font-bold tracking-tight text-accent-light sm:text-4xl">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : perks.length ? (
            <ul className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium text-white/80">
              {perks.map((perk, i) => (
                <li key={perk} className="flex items-center gap-2.5">
                  <span className="grid size-9 place-items-center rounded-full border border-white/15 bg-white/5 text-accent-light">
                    <HeroIcon index={i} />
                  </span>
                  {perk}
                </li>
              ))}
            </ul>
          ) : (
            <span />
          )}
          <a
            href="#story"
            aria-label={scrollLabel}
            className="group hidden items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-white/60 hover:text-white sm:flex"
          >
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

/**
 * Kinetik lenta: katta so'zlar ikki qatorda, scroll bilan qarama-qarshi tomonga suriladi
 * (yuqorisi — to'liq, pastkisi — kontur). Film va mahsulotlar orasidagi "ko'prik".
 */
export function KineticBand({ rows }: { rows: [string[], string[]] }) {
  const line = (words: string[]) => [...words, ...words, ...words];
  return (
    <div
      data-band
      aria-hidden
      className="overflow-hidden bg-cream py-10 font-display uppercase leading-none sm:py-16"
    >
      {rows.map((words, r) => (
        <div
          key={r}
          data-band-row={r === 0 ? "left" : "right"}
          className={`flex w-max gap-[0.5em] whitespace-nowrap text-[clamp(3rem,9vw,8.5rem)] font-medium tracking-[0.01em] ${
            r === 0 ? "text-stone-ink/90" : "band-outline mt-2 text-transparent"
          }`}
        >
          {line(words).map((word, i) => (
            <span key={`${word}-${i}`} className="flex items-center gap-[0.5em]">
              {word}
              <span className="inline-block size-[0.14em] rounded-full bg-accent/70" />
            </span>
          ))}
        </div>
      ))}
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
      {/* Uy ko'z oldida quriladi: poydevor → armatura → qolip → beton quyish → tom → tayyor uy */}
      <HouseStory
        eyebrow={dict.houses.build.eyebrow}
        title={title}
        subtitle={subtitle}
        stages={dict.houses.build.stages}
        stageLabel={dict.story.stage}
        photoAlt={dict.houses.imageAlt}
        cta={{ href: "#price-form", label: dict.houses.planner.cta }}
        markers={dict.houses.build.markers}
      />
      {/* Film tugagach suhbat oynasi (3 savol) o'zi ochiladi */}
      <HousePlanner lang={lang} labels={dict.form} planner={dict.houses.planner} />
      {items.length ? (
        <div className="section pt-0 sm:pt-0">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((house) => (
              <article
                key={house.name}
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
                  <h3 className="font-display text-2xl font-semibold tracking-tight">
                    {house.name}
                  </h3>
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
        </div>
      ) : null}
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
                className="flex items-baseline gap-4 border-t border-stone-mid/20 pt-4"
              >
                <span aria-hidden className="font-display text-2xl text-accent-dark">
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
          <h3 className="mb-4 font-display text-2xl font-semibold tracking-tight">
            {dict.partners.formTitle}
          </h3>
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
            <div className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
              <dt className="text-sm text-white/70">{dict.export.minOrder}</dt>
              <dd className="mt-1 font-display text-3xl font-semibold tracking-tight">
                {block.minOrder}
              </dd>
            </div>
            <div className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
              <dt className="text-sm text-white/70">{dict.export.container}</dt>
              <dd className="mt-1 font-display text-3xl font-semibold tracking-tight">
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
          <h3 className="mb-4 font-display text-2xl font-semibold tracking-tight">
            {dict.export.formTitle}
          </h3>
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
        {/* Namunadan hujjatlargacha — to'rt qadam */}
        <div className="lg:col-span-2">
          <h3 className="mb-5 font-display text-2xl font-semibold tracking-tight">
            {dict.export.stepsTitle}
          </h3>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {dict.export.steps.map((step, i) => (
              <li key={step.title} className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10">
                <span className="font-display text-sm font-semibold tracking-[0.2em] text-accent-light">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <p className="mt-3 font-display text-xl font-semibold tracking-tight">
                  {step.title}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-white/70">
                  {format(step.text, { m2: block.containerM2, t: block.containerT })}
                </p>
              </li>
            ))}
          </ol>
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
          {items.map((item) => (
            <details key={item.q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-xl font-semibold tracking-tight sm:text-2xl">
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
    settings.youtubeUrl ? { href: settings.youtubeUrl, label: "YouTube" } : null,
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
          <dl className="grid gap-3">
            {settings.phones.length ? (
              <ContactRow icon="phone" label={dict.contacts.phones}>
                {settings.phones.map((phone) => (
                  <dd key={phone}>
                    <a
                      href={telLink(phone)}
                      className="font-display text-2xl font-semibold tracking-tight hover:text-accent-dark sm:text-3xl"
                    >
                      {phone}
                    </a>
                  </dd>
                ))}
              </ContactRow>
            ) : null}
            {settings.address ? (
              <ContactRow icon="pin" label={dict.contacts.address}>
                <dd className="font-medium">{settings.address}</dd>
              </ContactRow>
            ) : null}
            {settings.email ? (
              <ContactRow icon="mail" label={dict.contacts.email}>
                <dd>
                  <a
                    href={`mailto:${settings.email}`}
                    className="font-medium hover:text-accent-dark"
                  >
                    {settings.email}
                  </a>
                </dd>
              </ContactRow>
            ) : null}
            <ContactRow icon="clock" label={dict.contacts.hours}>
              <dd className="font-medium">{settings.hours ?? dict.contacts.always}</dd>
            </ContactRow>
            {messengers.length ? (
              <ContactRow icon="chat" label={dict.contacts.messengers}>
                <dd className="mt-1 flex flex-wrap gap-2">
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
              </ContactRow>
            ) : null}
          </dl>
          {/* So'rovdan keyingi uch qadam — mijoz nima kutishini biladi */}
          <div className="mt-8">
            <h3 className="mb-4 font-display text-xl font-semibold tracking-tight">
              {dict.contacts.nextTitle}
            </h3>
            <ol className="grid gap-4">
              {dict.contacts.next.map((step, i) => (
                <li key={step.title} className="flex gap-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink font-display text-sm font-semibold text-white">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-semibold">{step.title}</p>
                    <p className="text-sm leading-relaxed text-stone-mid">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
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
          className="h-fit rounded-3xl bg-surface p-6 shadow-sm ring-1 ring-black/5 sm:p-8 lg:sticky lg:top-24"
        >
          <h3 className="font-display text-3xl font-semibold tracking-tight">
            {dict.contacts.formTitle}
          </h3>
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

const CONTACT_ICONS = {
  phone:
    "M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  pin: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  mail: "M4 6h16v12H4zm0 0 8 7 8-7",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-13v4l3 2",
  chat: "M4 5h16v11H9l-5 4z",
} as const;

/** Aloqa qatori: belgi + yorliq + qiymat(lar) (`dd`). */
function ContactRow({
  icon,
  label,
  children,
}: {
  icon: keyof typeof CONTACT_ICONS;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-4 rounded-2xl bg-surface/70 p-4 ring-1 ring-black/5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-light/25 text-accent-dark">
        <svg
          viewBox="0 0 24 24"
          aria-hidden
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={CONTACT_ICONS[icon]} />
        </svg>
      </span>
      <div className="min-w-0">
        <dt className="text-sm text-stone-mid">{label}</dt>
        {children}
      </div>
    </div>
  );
}
