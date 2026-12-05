import Link from "next/link";
import { notFound } from "next/navigation";

import type { CalculatorProduct } from "@/components/Calculator";
import { ConfiguratorBar } from "@/components/home/ConfiguratorBar";
import { ObjectSection } from "@/components/home/ObjectSection";
import { StoneGallery } from "@/components/home/StoneGallery";
import { StoneFilm } from "@/components/home/StoneFilm";
import { JsonLd } from "@/components/JsonLd";
import { LeadForm } from "@/components/LeadForm";
import {
  Contacts,
  Export,
  Faq,
  HeroCopy,
  Houses,
  Partners,
  ProductMarquee,
  ProjectsMap,
  SectionHeading,
} from "@/components/sections";
import { TileViewer } from "@/components/TileViewer";
import { getCatalog, getProfile, type Product } from "@/lib/api";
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
  storyBlock,
  viewerBlock,
} from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { INTL_LOCALE, isLocale } from "@/lib/i18n/locales";
import { productHref } from "@/lib/catalogView";
import { faqJsonLd } from "@/lib/seo";
import { hasModule } from "@/lib/site";
import { MY_HOME_ANCHOR } from "@/lib/siteDefaults";
import { yardOptions } from "@/lib/yardOptions";

export const revalidate = 300;

const HOME_PRODUCTS = 8;

/** Kalkulyator maydon (m²) bo'yicha hisoblaydi: dona va metr mahsulotlari mos emas. */
function calculatorProducts(catalog: Product[]): CalculatorProduct[] {
  return catalog
    .filter((p) => p.unit === "m2")
    .slice(0, 100)
    .map((p) => {
      const option: CalculatorProduct = { sku: p.sku, name: p.name };
      const thickness = p.attributes.find((a) => a.key === "thickness_cm")?.raw;
      if (typeof thickness === "number" && thickness > 0) option.thickness = thickness;
      const finish = p.attributes.find((a) => a.key === "finish")?.raw;
      if (typeof finish === "string") option.finish = finish;
      return option;
    });
}

export default async function HomePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const [profile, catalog] = await Promise.all([getProfile(lang), getCatalog(lang)]);
  const content = profile?.content ?? {};
  const settings = parseSiteSettings(profile?.site, lang);
  const currency = profile?.currency ?? "USD";
  const intlLocale = INTL_LOCALE[lang];
  const products = sectionText(content, "home.products", lang, {
    title: dict.products.title,
    subtitle: dict.products.subtitle,
  });
  const calculator = calculatorBlock(content, lang, dict);
  const viewer = viewerBlock(content, lang, dict);
  const story = storyBlock(content, lang, dict);
  const hero = heroBlock(content, lang, dict);
  const projects = projectsBlock(content, lang, dict, settings.projects);
  const faq = faqBlock(content, lang, dict);
  const stoneTools = hasModule(profile, "stone_tools");
  const calcProducts = calculatorProducts(catalog);
  const yard = yardOptions(catalog, currency);
  const hasYard = yard.pavers.length > 0;
  const furnitureHref = `/${lang}/mebel`;

  return (
    <>
      <StoneFilm
        hero={
          <HeroCopy
            hero={hero}
            settings={settings}
            eyebrow={dict.hero.eyebrow}
            scrollLabel={dict.hero.scroll}
            intlLocale={intlLocale}
            priceHref={hasYard || stoneTools ? "#calculator" : "#price-form"}
          />
        }
        // "Obyekt" bosqichi ostida: o'z uyingiz yoki mebelingiz hisobiga o'tish
        finale={
          <>
            {hasYard ? (
              <a href={`#${MY_HOME_ANCHOR}`} className="btn-primary">
                {dict.obyekt.myHome}
              </a>
            ) : null}
            <Link
              href={furnitureHref}
              className="btn border border-white/40 text-white hover:border-white"
            >
              {dict.obyekt.myFurniture}
            </Link>
          </>
        }
        eyebrow={story.eyebrow}
        title={story.title}
        subtitle={story.subtitle}
        // Filmdagi besh bosqich: kon, kesish, ishlov, yotqizish, obyekt
        stages={story.stages}
        stageLabel={dict.story.stage}
      />

      {/* Film va mahsulotlar orasidagi "ko'prik": katalogdagi barcha mahsulotlar (havola bilan) */}
      <ProductMarquee
        label={dict.marquee.label}
        items={
          catalog.length
            ? catalog.map((p) => ({ label: p.name, href: productHref(lang, p.sku) }))
            : dict.story.band.map((label) => ({ label }))
        }
        outline={viewer.variants.length ? viewer.variants.map((v) => v.name) : dict.story.band}
      />

      <section id="products" className="bg-cream">
        <div className="section">
          <SectionHeading
            title={products.title}
            subtitle={products.subtitle}
            eyebrow={dict.products.eyebrow}
          />
          {catalog.length ? (
            <>
              <StoneGallery
                products={catalog}
                limit={HOME_PRODUCTS}
                lang={lang}
                dict={dict}
                currency={currency}
                variants={viewer.variants}
              />
              <div className="mt-12 text-center">
                <Link href={`/${lang}/products`} className="btn border border-stone-ink">
                  {dict.products.all}
                </Link>
              </div>
            </>
          ) : (
            <p className="rounded-3xl bg-stone-paper p-6 text-stone-mid">{dict.products.empty}</p>
          )}
          <div className="mt-16 grid gap-6 rounded-3xl bg-stone-paper p-6 ring-1 ring-black/5 sm:p-8 lg:grid-cols-[1fr_1.4fr] lg:items-center">
            <div>
              <h3 className="font-serif text-3xl font-medium">{dict.products.catalogTitle}</h3>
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
        </div>
      </section>

      {/* "Obyekt": "Mening uyim" (hovli kalkulyatori) va "Mening mebelim" (konfigurator) */}
      <ObjectSection
        heading={
          <SectionHeading
            title={dict.obyekt.title}
            subtitle={dict.obyekt.subtitle}
            eyebrow={dict.obyekt.eyebrow}
          />
        }
        labels={dict.obyekt}
        furnitureHref={furnitureHref}
        calculator={
          hasYard
            ? {
                lang,
                intlLocale,
                labels: dict.yard,
                variantLabels: dict.variants,
                calcLabels: dict.calculator,
                formLabels: dict.form,
                kgLabel: dict.units.kg ?? "kg",
                m2Label: dict.units.m2 ?? "m²",
                mLabel: dict.units.m ?? "m",
                pavers: yard.pavers,
                curbs: yard.curbs,
                ...(calculator.wastePercent !== undefined
                  ? { wastePercent: calculator.wastePercent }
                  : {}),
              }
            : null
        }
      />

      <section id="viewer" className="bg-stone-paper">
        <div className="section">
          <SectionHeading
            title={viewer.title}
            subtitle={viewer.subtitle}
            eyebrow={dict.eyebrows.viewer}
          />
          <TileViewer
            labels={dict.viewer}
            variants={viewer.variants}
            finishes={calculator.finishes}
            thicknesses={calculator.thicknesses}
            intlLocale={INTL_LOCALE[lang]}
          />
        </div>
      </section>

      <ProjectsMap
        title={projects.title}
        subtitle={projects.subtitle}
        eyebrow={dict.eyebrows.projects}
        items={projects.items}
      />

      {hasModule(profile, "modular_houses") ? (
        <Houses lang={lang} dict={dict} {...housesBlock(content, lang, dict)} />
      ) : null}
      {hasModule(profile, "partners") ? (
        <Partners lang={lang} dict={dict} block={partnersBlock(content, lang, dict)} />
      ) : null}
      {hasModule(profile, "export") ? (
        <Export lang={lang} dict={dict} block={exportBlock(content, lang, dict)} />
      ) : null}

      <Faq title={faq.title} eyebrow={dict.eyebrows.faq} items={faq.items} />
      {faqJsonLd(faq.items) ? <JsonLd data={faqJsonLd(faq.items)} /> : null}
      <Contacts lang={lang} dict={dict} settings={settings} />

      {stoneTools ? (
        <ConfiguratorBar
          lang={lang}
          intlLocale={intlLocale}
          currency={currency}
          labels={dict.calculator}
          formLabels={dict.form}
          barLabels={dict.configurator}
          closeLabel={dict.common.close}
          m2Label={dict.units.m2 ?? "m²"}
          kgLabel={dict.units.kg ?? "kg"}
          thicknesses={calculator.thicknesses}
          finishes={calculator.finishes}
          products={calcProducts}
        />
      ) : null}
    </>
  );
}
