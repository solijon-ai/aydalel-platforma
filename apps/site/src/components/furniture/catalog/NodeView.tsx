import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/JsonLd";
import { getProfile } from "@/lib/api";
import { siteUrl } from "@/lib/config";
import { fill } from "@/lib/furniture";
import {
  catalogItemList,
  collectionPath,
  MEBEL_PATH,
  nodePath,
  pageNumbers,
  parsePage,
  type NodeKind,
} from "@/lib/furnitureCatalog";
import { getNodePage } from "@/lib/furnitureCatalogApi";
import { getFurnitureDictionary } from "@/lib/i18n/furniture";
import { isLocale, type Locale } from "@/lib/i18n/locales";
import { alternates, social } from "@/lib/seo";
import { hasModule, siteName } from "@/lib/site";

import { CollectionCard, Crumbs, ProductTile } from "./Cards";

export type NodeRouteProps = {
  params: Promise<{ lang: string; code: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
};

async function load(kind: NodeKind, props: NodeRouteProps) {
  const { lang, code } = await props.params;
  if (!isLocale(lang)) return null;
  const page = parsePage((await props.searchParams).page);
  const data = await getNodePage(lang, code, page);
  // Yo'l turi (xona / modul) javobdagi turga mos kelmasa — sahifa yo'q (ikki manzil bo'lmasin).
  if (!data || data.node.kind !== kind) return null;
  return { lang, data };
}

export async function nodeMetadata(kind: NodeKind, props: NodeRouteProps): Promise<Metadata> {
  const loaded = await load(kind, props);
  if (!loaded) return {};
  const { lang, data } = loaded;
  const t = getFurnitureDictionary(lang).catalog;
  const name = siteName(await getProfile(lang));
  const path = nodePath(data.node);
  const pageSuffix = data.page > 1 ? ` — ${fill(t.pagination.page, { page: data.page })}` : "";
  const title = `${data.node.name}${pageSuffix}`;
  const description = data.node.description || fill(t.meta.node, { name: data.node.name });
  const canonical = data.page > 1 ? `${path}?page=${data.page}` : path;
  const images = data.node.image ? [data.node.image] : undefined;
  return {
    title,
    description,
    alternates: alternates(lang, canonical),
    ...social(lang, canonical, `${title} — ${name}`, description, name, images),
  };
}

/** Xona yoki modul sahifasi: mahsulotlar (raqamli sahifalash) va shu bo'limdagi to'plamlar. */
export async function NodeView({ kind, props }: { kind: NodeKind; props: NodeRouteProps }) {
  const { lang } = await props.params;
  if (!isLocale(lang)) notFound();
  const profile = await getProfile(lang);
  if (profile && !hasModule(profile, "furniture")) notFound();
  const loaded = await load(kind, props);
  if (!loaded) notFound();
  const { data } = loaded;
  const t = getFurnitureDictionary(lang).catalog;
  const path = nodePath(data.node);
  const hint = `${data.node.code} ${data.node.name}`;
  const list = catalogItemList(siteUrl, lang, data.node.name, [
    ...data.collections.map((c) => ({ name: c.name, path: collectionPath(c.code) })),
    // Mahsulotning alohida sahifasi yo'q — shu sahifadagi kartasiga havola (`#sku`).
    ...data.products.map((p) => ({ name: p.name, path: `${path}#${encodeURIComponent(p.sku)}` })),
  ]);
  const counts = [
    data.collections.length ? fill(t.setsCount, { count: data.collections.length }) : null,
    data.total ? fill(t.productsCount, { count: data.total }) : null,
  ].filter(Boolean);
  const empty = !data.products.length && !data.collections.length;

  return (
    <article className="section">
      {list ? <JsonLd data={list} /> : null}
      <Crumbs
        label={t.crumbs.catalog}
        items={[
          { href: `/${lang}`, name: t.crumbs.home },
          { href: `/${lang}${MEBEL_PATH}`, name: t.crumbs.catalog },
          { name: data.node.name },
        ]}
      />
      <header className="max-w-3xl">
        <p className="eyebrow">{kind === "room" ? t.rooms.title : t.categories.title}</p>
        <h1 className="section-title">{data.node.name}</h1>
        {data.node.description ? <p className="section-subtitle">{data.node.description}</p> : null}
        {counts.length ? <p className="mt-3 text-sm text-stone-mid">{counts.join(" · ")}</p> : null}
      </header>

      {empty ? (
        <p className="mt-10 rounded-2xl bg-surface p-6 text-stone-mid ring-1 ring-black/5">
          {t.emptyNode}
        </p>
      ) : null}

      {data.collections.length && data.page === 1 ? (
        <section aria-labelledby="node-sets" className="mt-12">
          <h2 id="node-sets" className="mb-5 text-xl font-semibold text-stone-ink">
            {t.nodeCollections}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.collections.map((collection, i) => (
              <li key={collection.code}>
                <CollectionCard lang={lang} collection={collection} dict={t} order={i} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.products.length ? (
        <section aria-labelledby="node-products" className="mt-12">
          <h2 id="node-products" className="mb-5 text-xl font-semibold text-stone-ink">
            {t.products}
          </h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {data.products.map((product, i) => (
              <li key={product.sku}>
                <ProductTile lang={lang} product={product} dict={t} hint={hint} order={i} />
              </li>
            ))}
          </ul>
          {data.pages > 1 ? (
            <Pagination lang={lang} path={path} page={data.page} pages={data.pages} t={t} />
          ) : null}
        </section>
      ) : null}
    </article>
  );
}

function Pagination({
  lang,
  path,
  page,
  pages,
  t,
}: {
  lang: Locale;
  path: string;
  page: number;
  pages: number;
  t: ReturnType<typeof getFurnitureDictionary>["catalog"];
}) {
  const href = (p: number) => `/${lang}${path}${p > 1 ? `?page=${p}` : ""}`;
  const cell =
    "grid min-w-10 place-items-center rounded-full px-3 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
  return (
    <nav aria-label={t.pagination.label} className="mt-10 flex justify-center">
      <ul className="flex flex-wrap items-center gap-1">
        {page > 1 ? (
          <li>
            <Link href={href(page - 1)} rel="prev" className={`${cell} hover:bg-stone-soft`}>
              {t.pagination.prev}
            </Link>
          </li>
        ) : null}
        {pageNumbers(page, pages).map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-stone-mid">
              …
            </li>
          ) : (
            <li key={p}>
              <Link
                href={href(p)}
                aria-current={p === page ? "page" : undefined}
                aria-label={fill(t.pagination.page, { page: p })}
                className={`${cell} ${p === page ? "bg-bronze text-white" : "hover:bg-stone-soft"}`}
              >
                {p}
              </Link>
            </li>
          ),
        )}
        {page < pages ? (
          <li>
            <Link href={href(page + 1)} rel="next" className={`${cell} hover:bg-stone-soft`}>
              {t.pagination.next}
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
