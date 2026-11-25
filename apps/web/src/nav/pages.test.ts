import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NAV } from "./config";

describe("navigation pages", () => {
  it("every menu entry has a page", () => {
    const missing = NAV.flatMap((g) => g.items)
      .map((i) => i.href)
      .filter((href) => !existsSync(join(__dirname, "..", "app", "(app)", href, "page.tsx")));
    expect(missing).toEqual([]);
  });

  it("menu keys are unique", () => {
    const keys = NAV.flatMap((g) => g.items.map((i) => i.key));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
