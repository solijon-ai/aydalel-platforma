import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { SiteProfile } from "@/lib/api";
import { siteUrl } from "@/lib/config";
import { LANDING_CODES, landingPaths } from "@/lib/landings";
import { realPhotos, realPhotosFor } from "@/lib/realPhotos";
import { sitemapEntries } from "@/lib/sitemapEntries";

const PUBLIC = join(__dirname, "..", "public");

function profile(modules: string[]): SiteProfile {
  return { modules } as unknown as SiteProfile;
}

describe("kategoriya sahifasining haqiqiy suratlari", () => {
  it("har bir surat ikki kenglikda diskda bor", () => {
    let total = 0;
    for (const code of LANDING_CODES) {
      for (const photo of realPhotos(code)) {
        total += 1;
        for (const candidate of photo.srcSet.split(", ")) {
          const [url, width] = candidate.split(" ");
          expect(width).toMatch(/^\d+w$/);
          expect(existsSync(join(PUBLIC, url ?? "")), url).toBe(true);
        }
        expect(photo.srcSet).toContain(`${photo.width}w`);
      }
    }
    expect(total).toBeGreaterThan(0);
  });

  it("tosh moduli bo'lmagan kompaniyada galereya yo'q", () => {
    expect(realPhotosFor("granite", profile(["sales"]))).toEqual([]);
    expect(realPhotosFor("granite", null)).toEqual([]);
    expect(realPhotosFor("granite", profile(["stone_tools"])).length).toBeGreaterThan(0);
  });

  it("sitemap kategoriya yozuvida suratlar bor, bo'lmasa maydon qo'yilmaydi", () => {
    const entries = sitemapEntries(
      siteUrl,
      new Map(),
      LANDING_CODES.map((code) => ({
        paths: landingPaths(code),
        images: realPhotos(code).map((p) => `${siteUrl}${p.src}`),
      })),
    );
    const granite = entries.find((e) => e.url === `${siteUrl}/ru/granitnaya-plitka`);
    expect(granite?.images?.[0]).toBe(`${siteUrl}/media/real/granite-01-1280.webp`);
    const blocks = entries.find((e) => e.url === `${siteUrl}/ru/shlakoblok`);
    expect(blocks && "images" in blocks).toBe(false);
  });
});
