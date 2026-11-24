/** Bosh sahifa bo'limlari (server komponentlar; formalar — kichik client komponentlar). */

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
  type Step,
} from "@/lib/content";
import { format, type Dictionary } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n/locales";

import { HeroVideo } from "./HeroVideo";
import { LeadForm } from "./LeadForm";
import { SmartImage } from "./SmartImage";

export function SectionHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-8">
      <h2 className="section-title">{title}</h2>
      {subtitle ? <p className="section-subtitle">{subtitle}</p> : null}
    </div>
  );
}

export function Hero({ hero, settings }: { hero: HeroBlock; settings: SiteSettings }) {
  const wa = whatsappLink(settings.whatsapp);
  return (
    <section className="relative isolate overflow-hidden bg-stone-ink text-white">
      <div aria-hidden className="absolute inset-0 -z-10">
        <div className="granite absolute inset-0 opacity-60" />
        {hero.posterUrl && !hero.videoUrl ? (
          <SmartImage src={hero.posterUrl} alt="" sizes="100vw" priority />
        ) : null}
        {hero.videoUrl ? <HeroVideo src={hero.videoUrl} poster={hero.posterUrl} /> : null}
        <div className="hero-shade absolute inset-0" />
      </div>
      <div className="mx-auto flex min-h-[78svh] max-w-6xl flex-col justify-end px-4 pb-14 pt-24 sm:px-6 sm:pb-20">
        <h1 className="max-w-3xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
          {hero.title}
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-white/80">{hero.subtitle}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="#price-form" className="btn-primary">
            {hero.ctaPrice}
          </a>
          {wa ? (
            <a href={wa} target="_blank" rel="noopener" className="btn-whatsapp">
              {hero.ctaWhatsapp}
            </a>
          ) : null}
        </div>
        {settings.trust.length ? (
          <dl className="mt-12 grid max-w-3xl grid-cols-2 gap-6 border-t border-white/15 pt-6 sm:grid-cols-4">
            {settings.trust.map((item) => (
              <div key={item.label} className="flex flex-col-reverse">
                <dt className="text-sm text-white/70">{item.label}</dt>
                <dd className="text-3xl font-bold text-accent">{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </section>
  );
}

export function Steps({ title, items }: { title: string; items: Step[] }) {
  return (
    <section id="steps" className="bg-white">
      <div className="section">
        <SectionHeading title={title} />
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((step, index) => (
            <li key={step.title} className="rounded-2xl bg-stone-paper p-5">
              <span className="text-sm font-bold text-accent">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="mt-2 text-lg font-semibold">{step.title}</h3>
              <p className="mt-1 text-sm text-stone-mid">{step.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Obyektlar xaritasi: faqat joylashuv (rasm va tashqi kalitlarsiz) — oddiy SVG proyeksiya. */
export function ProjectsMap({
  title,
  subtitle,
  items,
}: {
  title: string;
  subtitle: string;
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
    <section id="projects" className="bg-stone-ink text-white">
      <div className="section">
        <SectionHeading title={title} subtitle={subtitle} />
        <div className="overflow-hidden rounded-2xl bg-stone-dark ring-1 ring-white/10">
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
                <circle cx={x(point.lng)} cy={y(point.lat)} r="6" fill="#b0763a">
                  <title>{[point.name, point.city].filter(Boolean).join(" — ")}</title>
                </circle>
              </g>
            ))}
          </svg>
        </div>
        {cities.length ? (
          <ul className="mt-4 flex flex-wrap gap-2 text-sm text-white/70">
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
    <section id="houses" className="bg-white">
      <div className="section">
        <SectionHeading title={title} subtitle={subtitle} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((house) => (
            <article key={house.name} className="overflow-hidden rounded-2xl bg-stone-paper">
              <div className="relative aspect-[16/10]">
                {house.imageUrl ? (
                  <SmartImage
                    src={house.imageUrl}
                    alt={house.name}
                    sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                  />
                ) : (
                  <span aria-hidden className="granite absolute inset-0 opacity-70" />
                )}
              </div>
              <div className="p-5">
                <h3 className="text-lg font-semibold">{house.name}</h3>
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
        <div className="mt-8 max-w-2xl rounded-2xl bg-stone-paper p-5 sm:p-6">
          <h3 className="mb-4 text-lg font-semibold">{dict.houses.formTitle}</h3>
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
      <div className="section grid gap-8 lg:grid-cols-2">
        <div>
          <SectionHeading title={block.title} subtitle={block.text} />
          <ul className="grid gap-3">
            {block.perks.map((perk) => (
              <li key={perk} className="flex gap-3">
                <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full bg-accent" />
                <span>{perk}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl bg-white p-5 shadow-sm sm:p-6">
          <h3 className="mb-4 text-lg font-semibold">{dict.partners.formTitle}</h3>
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
    <section id="export" className="bg-stone-ink text-white">
      <div className="section grid gap-8 lg:grid-cols-2">
        <div>
          <SectionHeading title={block.title} subtitle={block.text} />
          <dl className="grid grid-cols-2 gap-4">
            <div className="rounded-xl bg-white/5 p-4">
              <dt className="text-sm text-white/60">{dict.export.minOrder}</dt>
              <dd className="mt-1 text-xl font-semibold">{block.minOrder}</dd>
            </div>
            <div className="rounded-xl bg-white/5 p-4">
              <dt className="text-sm text-white/60">{dict.export.container}</dt>
              <dd className="mt-1 text-xl font-semibold">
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
        </div>
        <div className="rounded-2xl bg-white/5 p-5 ring-1 ring-white/10 sm:p-6">
          <h3 className="mb-4 text-lg font-semibold">{dict.export.formTitle}</h3>
          <LeadForm
            lang={lang}
            labels={dict.form}
            tone="dark"
            kind={[
              { kind: "sample_request", label: dict.export.sample },
              { kind: "export_inquiry", label: dict.export.inquiry },
            ]}
            fields={["email", "company", "country", "quantity", "message"]}
          />
        </div>
      </div>
    </section>
  );
}

export function Faq({ title, items }: { title: string; items: FaqItem[] }) {
  return (
    <section id="faq" className="bg-white">
      <div className="section max-w-3xl">
        <SectionHeading title={title} />
        <div className="divide-y divide-stone-mid/15 rounded-2xl bg-stone-paper">
          {items.map((item) => (
            <details key={item.q} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                {item.q}
                <span aria-hidden className="text-accent transition group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 text-stone-mid">{item.a}</p>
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
    <section id="contacts" className="bg-stone-paper">
      <div className="section grid gap-8 lg:grid-cols-2">
        <div>
          <SectionHeading title={dict.contacts.title} />
          <dl className="grid gap-5">
            {settings.phones.length ? (
              <div>
                <dt className="text-sm text-stone-mid">{dict.contacts.phones}</dt>
                {settings.phones.map((phone) => (
                  <dd key={phone}>
                    <a href={telLink(phone)} className="text-xl font-semibold hover:text-accent">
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
                  <a href={`mailto:${settings.email}`} className="hover:text-accent">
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
                      className="btn border border-stone-mid/30 bg-white py-2 text-sm"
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
              className="mt-6 aspect-[4/3] w-full rounded-2xl border-0 bg-stone-soft"
            />
          ) : null}
        </div>
        <div id="price-form" className="h-fit rounded-2xl bg-white p-5 shadow-sm sm:p-6">
          <h3 className="text-xl font-semibold">{dict.contacts.formTitle}</h3>
          <p className="mb-4 mt-1 text-sm text-stone-mid">{dict.contacts.formText}</p>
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
