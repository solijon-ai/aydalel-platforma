import { describe, expect, it, vi } from "vitest";

import {
  buildSetOrderPayload,
  catalogItemList,
  collectionJsonLd,
  defaultQuantities,
  nodePath,
  pageNumbers,
  parseCollection,
  parseNodePage,
  parseNodes,
  parsePage,
  parseQuote,
  quantitiesKey,
  quoteItems,
  requestSetQuote,
  selectedCount,
  silhouetteFor,
  stepQuantity,
  submitSetOrder,
  validateSetOrder,
} from "@/lib/furnitureCatalog";
import { toAttribution } from "@/lib/attribution";
import { getFurnitureDictionary } from "@/lib/i18n/furniture";
import { LOCALES } from "@/lib/i18n/locales";
import { sitemapEntries } from "@/lib/sitemapEntries";

const QUOTE = {
  collection: "night",
  currency: "USD",
  lines: [{ sku: "BED", name: "Bed", qty: 1, unit_price: "300.10", line_total: "300.10" }],
  items_count: 1,
  total: "300.10",
  price_complete: true,
  installment: { months: 12, markup_percent: "0", total: "300.10", monthly_payment: "25.01" },
};

const COLLECTION = {
  code: "night",
  name: "Tun",
  room: "bedroom",
  room_name: "Yotoqxona",
  photo: null,
  photos_count: 0,
  items_count: 3,
  is_popular: true,
  price_from: "420.00",
  currency: "USD",
  installment: null,
  description: "",
  photos: [],
  characteristics: [
    {
      title: "Materiallar",
      items: [
        { label: "Korpus", value: "LDSP" },
        { label: "", value: "x" },
      ],
    },
    { title: "Bo'sh", items: [] },
  ],
  delivery_note: "",
  items: [
    {
      sku: "BED",
      name: "Bed",
      unit: "pcs",
      photo: null,
      unit_price: "300.10",
      default_qty: 1,
      min_qty: 1,
      max_qty: 1,
      optional: false,
    },
    {
      sku: "STAND",
      name: "Stand",
      unit: "pcs",
      photo: null,
      unit_price: "59.95",
      default_qty: 2,
      min_qty: 0,
      max_qty: 2,
      optional: true,
    },
    {
      sku: "MIRROR",
      name: "Mirror",
      unit: "pcs",
      photo: null,
      unit_price: null,
      default_qty: 7,
      min_qty: 0,
      max_qty: 1,
      optional: true,
    },
  ],
  payment_methods: ["cash", "alif_nasiya", "bitcoin", "cash"],
  quote: QUOTE,
};

describe("furniture catalog parsing", () => {
  it("drops malformed nodes and keeps counts", () => {
    const nodes = parseNodes([
      {
        kind: "room",
        code: "bedroom",
        name: "Yotoqxona",
        image: null,
        products_count: 3,
        collections_count: 1,
      },
      { kind: "shop", code: "x" },
      { kind: "category", code: "" },
    ]);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({ code: "bedroom", productsCount: 3, collectionsCount: 1 });
  });

  it("parses a collection: bounded defaults, real payment methods, non-empty specs", () => {
    const set = parseCollection(COLLECTION);
    expect(set).not.toBeNull();
    expect(set!.items.map((i) => i.defaultQty)).toEqual([1, 2, 1]); // 7 → max 1
    expect(set!.paymentMethods).toEqual(["cash", "alif_nasiya"]);
    expect(set!.characteristics).toEqual([
      { title: "Materiallar", items: [{ label: "Korpus", value: "LDSP" }] },
    ]);
    expect(set!.quote?.total).toBe("300.10");
    expect(set!.quote?.installment?.monthlyPayment).toBe("25.01");
  });

  it("never trusts a non-decimal money string", () => {
    const quote = parseQuote({ ...QUOTE, total: "1e3", price_complete: true });
    expect(quote?.total).toBeNull();
    expect(quote?.priceComplete).toBe(false);
  });

  it("parses node pages", () => {
    const page = parseNodePage({
      node: { kind: "category", code: "beds", name: "Karavotlar" },
      products: [
        { sku: "BED", name: "Bed", unit: "pcs", photos: [], price: null, currency: "USD" },
      ],
      total: 30,
      page: 2,
      page_size: 24,
      pages: 2,
      collections: [],
    });
    expect(page?.node.kind).toBe("category");
    expect(page?.products[0]?.price).toBeNull();
    expect(nodePath(page!.node)).toBe("/mebel/modul/beds");
    expect(nodePath({ kind: "room", code: "bedroom" })).toBe("/mebel/xona/bedroom");
  });
});

describe("set quantities", () => {
  const set = parseCollection(COLLECTION)!;

  it("steps inside bounds and counts", () => {
    let q = defaultQuantities(set.items);
    const [bed, stand] = set.items;
    q = stepQuantity(q, bed!, 1);
    expect(q.BED).toBe(1);
    q = stepQuantity(q, stand!, -1);
    q = stepQuantity(q, stand!, -1);
    q = stepQuantity(q, stand!, -1);
    expect(q.STAND).toBe(0);
    expect(selectedCount(set.items, q)).toBe(2);
    expect(quoteItems(set.items, q)).toEqual([
      { sku: "BED", qty: 1 },
      { sku: "STAND", qty: 0 },
      { sku: "MIRROR", qty: 1 },
    ]);
    expect(quantitiesKey(set.items, q)).toBe("BED:1|STAND:0|MIRROR:1");
  });

  it("validates and builds the order payload without any price", () => {
    expect(validateSetOrder({ payment: "cash", consent: false }, 0)).toEqual([
      "range",
      "name_required",
      "phone_invalid",
      "consent_required",
    ]);
    const payload = buildSetOrderPayload(
      [{ sku: "BED", qty: 1 }],
      "ru",
      { name: "  Laylo ", phone: "90 777 66 55", payment: "alif_nasiya", consent: true },
      { attribution: toAttribution(null), marketingConsent: false },
    );
    expect(payload).toMatchObject({ name: "Laylo", phone: "907776655", website: "" });
    expect(JSON.stringify(payload)).not.toContain("total");
  });

  it("posts quote and order to the collection endpoints", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(QUOTE), { status: 200 }));
    const result = await requestSetQuote(
      "https://api.test",
      "demo",
      "night",
      { items: [{ sku: "BED", qty: 1 }], lang: "uz" },
      { fetcher },
    );
    expect(result.ok && result.quote.total).toBe("300.10");
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toBe(
      "https://api.test/api/v1/public/demo/furniture/collections/night/quote",
    );
    const bad = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: { code: "furniture.qty_range" } }), { status: 422 }),
    );
    const order = await submitSetOrder(
      "https://api.test",
      "demo",
      "night",
      buildSetOrderPayload(
        [],
        "uz",
        { payment: "cash", consent: true },
        {
          attribution: toAttribution(null),
          marketingConsent: false,
        },
      ),
      bad,
    );
    expect(order).toEqual({ ok: false, error: "range" });
  });
});

describe("catalog helpers", () => {
  it("pages and paginates", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage(["0"])).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(pageNumbers(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageNumbers(1, 2)).toEqual([1, 2]);
  });

  it("emits Product JSON-LD only with a real price", () => {
    const set = parseCollection(COLLECTION)!;
    const ld = collectionJsonLd({
      base: "https://x.test",
      lang: "uz",
      collection: set,
      images: [],
      brand: "B",
    });
    expect(ld).toMatchObject({ offers: { price: "420.00", priceCurrency: "USD" } });
    const noPrice = collectionJsonLd({
      base: "https://x.test",
      lang: "uz",
      collection: { ...set, priceFrom: null },
      images: [],
      brand: "B",
    });
    expect(noPrice).toBeNull();
    expect(catalogItemList("https://x.test", "uz", "x", [])).toBeNull();
  });

  it("maps codes to placeholder silhouettes", () => {
    expect(silhouetteFor("bedroom Yotoqxona")).toBe("bed");
    expect(silhouetteFor("living-room")).toBe("sofa");
    expect(silhouetteFor("hallway")).toBe("wardrobe");
    expect(silhouetteFor("zzz")).toBe("set");
  });

  it("has catalog strings in every locale", () => {
    for (const locale of LOCALES) {
      const t = getFurnitureDictionary(locale).catalog;
      expect(t.set.installment).toContain("{monthly}");
      expect(t.set.installment).toContain("{months}");
      expect(t.rooms.title.length).toBeGreaterThan(0);
    }
  });

  it("adds furniture pages to the sitemap only when enabled", () => {
    const paths = ["/mebel/xona/bedroom", "/mebel/toplam/night"];
    const off = sitemapEntries("https://x.test", new Map(), [], { furniturePaths: paths });
    expect(off.some((e) => e.url.includes("/mebel/"))).toBe(false);
    const on = sitemapEntries("https://x.test", new Map(), [], {
      furniture: true,
      furniturePaths: paths,
    });
    expect(on.filter((e) => e.url.endsWith("/mebel/toplam/night"))).toHaveLength(LOCALES.length);
  });
});
