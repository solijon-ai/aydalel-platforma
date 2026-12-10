import Link from "next/link";
import { notFound } from "next/navigation";

import { CalculatorSection, type CalculatorProduct } from "@/components/Calculator";
import { ConfiguratorBar } from "@/components/home/ConfiguratorBar";
import { StoneGallery } from "@/components/home/StoneGallery";
import { FilmAction, StoneFilm } from "@/components/home/StoneFilm";
import { JsonLd } from "@/components/JsonLd";
import { LeadForm } from "@/components/LeadForm";
import {
  Contacts,
  Export,
  Faq,
  HeroCopy,
  KineticBand,
  Houses,
  Partners,
  ProjectsMap,
  SectionHeading,
} from "@/components/sections";
import { TileViewer } from "@/components/TileViewer";
import { getCatalog, getHouses, getProfile, type Product } from "@/lib/api";
import { mediaUrl } from "@/lib/config";
import { houseCards } from "@/lib/houses";
import { realPhotosFor } from "@/lib/realPhotos";
import { getLandings } from "@/lib/i18n/landings";
import { LANDING_CODES, landingPath } from "@/lib/landings";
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
import { faqJsonLd } from "@/lib/seo";
import { hasModule } from "@/lib/site";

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
  // Uy turlari — panel katalogidan (faqat modulli uylar moduli yoqilgan kompaniyada)
  const houses = hasModule(profile, "modular_houses")
    ? await getHouses(lang)
    : { types: [], plans: [] };
  const content = profile?.content ?? {};
  const housesContent = housesBlock(content, lang, dict);
  const settings = parseSiteSettings(profile?.site, lang);
  const landings = getLandings(lang);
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

  return (
    <>
      <StoneFilm
        hero={
          <HeroCopy
            hero={hero}
            settings={settings}
            eyebrow={dict.hero.eyebrow}
            scrollLabel={dict.hero.scroll}
            priceHref={stoneTools ? "#calculator" : "#price-form"}
            productsLabel={dict.nav.products}
          />
        }
        eyebrow={story.eyebrow}
        title={story.title}
        subtitle={story.subtitle}
        // Filmdagi besh bosqich: kon, kesish, ishlov, yotqizish, obyekt
        stages={story.stages}
        stageLabel={dict.story.stage}
        // "Obyekt" bosqichi ostida: o'z hovlingiz hisobi yoki mebel katalogiga o'tish
        finale={
          stoneTools || hasModule(profile, "furniture") ? (
            <>
              {stoneTools ? (
                <FilmAction
                  href="#calculator"
                  title={dict.story.myHome}
                  text={dict.story.myHomeText}
                  primary
                />
              ) : null}
              {hasModule(profile, "furniture") ? (
                <FilmAction
                  href={`/${lang}/mebel`}
                  title={dict.story.myFurniture}
                  text={dict.story.myFurnitureText}
                />
              ) : null}
            </>
          ) : null
        }
      />

      {/* Film va mahsulotlar orasidagi "ko'prik": mahsulot turlari va tosh navlari */}
      <KineticBand
        rows={[
          dict.story.band,
          viewer.variants.length ? viewer.variants.map((v) => v.name) : dict.story.band,
        ]}
      />

      <section id="products" className="bg-cream">
        <div className="section">
          <SectionHeading
            title={products.title}
            subtitle={products.subtitle}
            eyebrow={dict.products.eyebrow}
          />
          {/* Mahsulot turlari — kategoriya sahifalariga to'g'ridan-to'g'ri havolalar */}
          <ul className="-mt-4 mb-10 flex flex-wrap gap-2.5 sm:-mt-6">
            {LANDING_CODES.map((code) => (
              <li key={code}>
                <Link
                  href={`/${lang}${landingPath(code, lang)}`}
                  className="inline-block rounded-full border border-stone-ink/20 bg-stone-paper px-4 py-2 text-sm font-medium transition hover:border-stone-ink"
                >
                  {landings[code].nav}
                </Link>
              </li>
            ))}
          </ul>
          {catalog.length ? (
            <>
              <StoneGallery
                products={catalog.slice(0, HOME_PRODUCTS)}
                lang={lang}
                dict={dict}
                currency={currency}
                variants={viewer.variants}
              />
              {catalog.length > HOME_PRODUCTS ? (
                <div className="mt-12 text-center">
                  <Link href={`/${lang}/products`} className="btn border border-stone-ink">
                    {dict.products.all}
                  </Link>
                </div>
              ) : null}
            </>
          ) : (
            <p className="rounded-3xl bg-stone-paper p-6 text-stone-mid">{dict.products.empty}</p>
          )}
          <div className="mt-16 grid gap-6 rounded-3xl bg-stone-paper p-6 ring-1 ring-black/5 sm:p-8 lg:grid-cols-[1fr_1.4fr] lg:items-center">
            <div>
              <h3 className="font-display text-3xl font-semibold tracking-tight">
                {dict.products.catalogTitle}
              </h3>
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

      {stoneTools ? (
        // Sarlavha ham shu komponent ichida: API kalkulyatorni bermasa bo'lim butunlay yashiriladi
        <CalculatorSection
          heading={
            <SectionHeading
              title={calculator.title}
              subtitle={calculator.subtitle}
              eyebrow={dict.eyebrows.calculator}
            />
          }
          lang={lang}
          intlLocale={intlLocale}
          currency={currency}
          labels={dict.calculator}
          formLabels={dict.form}
          kgLabel={dict.units.kg ?? "kg"}
          thicknesses={calculator.thicknesses}
          finishes={calculator.finishes}
          products={calcProducts}
          previewImage={realPhotosFor("granite", profile)[0]?.src}
        />
      ) : null}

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
        <Houses
          lang={lang}
          dict={dict}
          title={housesContent.title}
          subtitle={housesContent.subtitle}
          items={houseCards(houses, housesContent.items, lang, mediaUrl, {
            rooms: dict.houses.roomsCount,
            months: dict.houses.installmentMonths,
          })}
        />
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
