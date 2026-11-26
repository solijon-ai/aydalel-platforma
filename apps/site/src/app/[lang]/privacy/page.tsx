import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ResetConsentButton } from "@/components/ResetConsentButton";
import { getProfile } from "@/lib/api";
import { parseSiteSettings, privacyBlock, telLink } from "@/lib/content";
import { getDictionary } from "@/lib/i18n";
import { isLocale } from "@/lib/i18n/locales";
import { alternates, social } from "@/lib/seo";
import { siteName } from "@/lib/site";

export const revalidate = 300;

type Params = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const dict = getDictionary(lang);
  const profile = await getProfile(lang);
  const name = siteName(profile);
  const block = privacyBlock(profile?.content, lang, dict);
  const title = block.title;
  // Tavsif — siyosat bo'limlari sarlavhalari (nima yig'iladi · nima uchun · cookie · ...)
  const description = block.sections.map((section) => section.title).join(" · ");
  return {
    title,
    description,
    alternates: alternates(lang, "/privacy"),
    ...social(lang, "/privacy", `${title} — ${name}`, description, name),
  };
}

export default async function PrivacyPage({ params }: Params) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const profile = await getProfile(lang);
  const settings = parseSiteSettings(profile?.site, lang);
  const block = privacyBlock(profile?.content, lang, dict);

  return (
    <article className="section max-w-3xl">
      <h1 className="section-title">{block.title}</h1>
      <p className="mt-2 text-stone-mid">{settings.legalName ?? siteName(profile)}</p>
      <div className="mt-8 grid gap-6">
        {block.sections.map((section) => (
          <section key={section.title}>
            <h2 className="text-lg font-semibold">{section.title}</h2>
            <p className="mt-1 whitespace-pre-line text-stone-dark">{section.text}</p>
          </section>
        ))}
        <section>
          <h2 className="text-lg font-semibold">{dict.privacy.contact}</h2>
          <ul className="mt-1 text-stone-dark">
            {settings.email ? (
              <li>
                <a href={`mailto:${settings.email}`} className="underline">
                  {settings.email}
                </a>
              </li>
            ) : null}
            {settings.phones.map((phone) => (
              <li key={phone}>
                <a href={telLink(phone)} className="underline">
                  {phone}
                </a>
              </li>
            ))}
            {settings.address ? <li>{settings.address}</li> : null}
          </ul>
        </section>
        <ResetConsentButton label={dict.privacy.resetConsent} />
      </div>
    </article>
  );
}
