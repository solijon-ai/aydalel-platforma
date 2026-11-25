import Link from "next/link";
import { notFound } from "next/navigation";

import { Calculator } from "@/components/Calculator";
import { LeadForm } from "@/components/LeadForm";
import { ProductCard } from "@/components/ProductCard";
import {
  Contacts,
  Export,
  Faq,
  Hero,
  Houses,
  Partners,
  ProjectsMap,
  SectionHeading,
  Steps,
} from "@/components/sections";
import { TileViewer } from "@/components/TileViewer";
import { getCatalog, getProfile } from "@/lib/api";
import {
  calculatorBlock,
  exportBlock,
  faqBlock,
  heroBlock,
  housesBlock,
  parseSiteSettings,
  partnersBlock,
  projectsBlock,
  sectionText,
  stepsBlock,
  viewerBlock,
} from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { INTL_LOCALE, isLocale } from "@/lib/i18n/locales";
import { hasModule } from "@/lib/site";

export const revalidate = 300;

const HOME_PRODUCTS = 9;

export default async function HomePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const [profile, catalog] = await Promise.all([getProfile(lang), getCatalog(lang)]);
  const content = profile?.content ?? {};
  const settings = parseSiteSettings(profile?.site, lang);
  const currency = profile?.currency ?? "USD";
  const products = sectionText(content, "home.products", lang, {
    title: dict.products.title,
    subtitle: dict.products.subtitle,
  });
  const calculator = calculatorBlock(content, lang, dict);
  const viewer = viewerBlock(content, lang, dict);
  const steps = stepsBlock(content, lang, dict);
  const projects = projectsBlock(content, lang, dict, settings.projects);
  const faq = faqBlock(content, lang, dict);

  return (
    <>
      <Hero hero={heroBlock(content, lang, dict)} settings={settings} />

      <section id="products" className="section">
        <SectionHeading title={products.title} subtitle={products.subtitle} />
        {catalog.length ? (
          <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {catalog.slice(0, HOME_PRODUCTS).map((product) => (
                <ProductCard
                  key={product.sku}
                  product={product}
                  lang={lang}
                  dict={dict}
                  currency={currency}
                />
              ))}
            </div>
            {catalog.length > HOME_PRODUCTS ? (
              <div className="mt-8 text-center">
                <Link href={`/${lang}/products`} className="btn border border-stone-ink">
                  {dict.products.all}
                </Link>
              </div>
            ) : null}
          </>
        ) : (
          <p className="rounded-2xl bg-white p-6 text-stone-mid">{dict.products.empty}</p>
        )}
        <div className="mt-10 grid gap-6 rounded-2xl bg-stone-soft p-5 sm:p-6 lg:grid-cols-[1fr_1.4fr] lg:items-center">
          <div>
            <h3 className="text-xl font-semibold">{dict.products.catalogTitle}</h3>
            <p className="mt-1 text-stone-mid">{dict.products.catalogText}</p>
          </div>
          <LeadForm
            lang={lang}
            labels={dict.form}
            kind="catalog_download"
            fields={["email"]}
            submitLabel={dict.products.catalogCta}
            successLink={
              settings.catalogUrl
                ? { href: settings.catalogUrl, label: dict.products.catalogLink }
                : undefined
            }
          />
        </div>
      </section>

      {hasModule(profile, "stone_tools") ? (
        <section id="calculator" className="bg-stone-soft/60">
          <div className="section">
            <SectionHeading title={calculator.title} subtitle={calculator.subtitle} />
            <Calculator
              lang={lang}
              intlLocale={INTL_LOCALE[lang]}
              currency={currency}
              labels={dict.calculator}
              formLabels={dict.form}
              kgLabel={dict.units.kg ?? "kg"}
              thicknesses={calculator.thicknesses}
              finishes={calculator.finishes}
              products={catalog
                // Kalkulyator maydon (m²) bo'yicha hisoblaydi: dona va metr mahsulotlari mos emas.
                .filter((p) => p.unit === "m2")
                .map((p) => ({ sku: p.sku, name: p.name }))
                .slice(0, 100)}
            />
          </div>
        </section>
      ) : null}

      <section id="viewer" className="section">
        <SectionHeading title={viewer.title} subtitle={viewer.subtitle} />
        <TileViewer
          labels={dict.viewer}
          variants={viewer.variants}
          finishes={calculator.finishes}
          thicknesses={calculator.thicknesses}
        />
      </section>

      <Steps title={steps.title} items={steps.items} />
      <ProjectsMap title={projects.title} subtitle={projects.subtitle} items={projects.items} />

      {hasModule(profile, "modular_houses") ? (
        <Houses lang={lang} dict={dict} {...housesBlock(content, lang, dict)} />
      ) : null}
      {hasModule(profile, "partners") ? (
        <Partners lang={lang} dict={dict} block={partnersBlock(content, lang, dict)} />
      ) : null}
      {hasModule(profile, "export") ? (
        <Export lang={lang} dict={dict} block={exportBlock(content, lang, dict)} />
      ) : null}

      <Faq title={faq.title} items={faq.items} />
      <Contacts lang={lang} dict={dict} settings={settings} />
    </>
  );
}
