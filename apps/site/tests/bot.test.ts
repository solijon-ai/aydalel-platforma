import { describe, expect, it } from "vitest";

import { botStartLink, botStartPayload, isBotUsername, pageCode } from "@/lib/bot";
import { getDictionary } from "@/lib/i18n";
import { LOCALES } from "@/lib/i18n/locales";
import { navLinks } from "@/lib/nav";

describe("saytdan botga havola", () => {
  it("maps the page path to a short code", () => {
    expect(pageCode("/uz")).toBe("home");
    expect(pageCode("/ru/")).toBe("home");
    expect(pageCode("/ru/hovli")).toBe("yard");
    expect(pageCode("/en/products/KS-3")).toBe("product");
    expect(pageCode("/tr/mebel/rooms/x")).toBe("mebel");
    expect(pageCode("/uz/---")).toBe("page");
  });

  it("builds a Telegram start payload within 64 safe characters", () => {
    const visitor = "0193f0a27b1c7d4e9f00123456789abc";
    expect(botStartPayload("yard")).toBe("site-yard");
    expect(botStartPayload("yard", visitor)).toBe(`site-yard-${visitor}`);
    expect(botStartPayload("yard", visitor).length).toBeLessThanOrEqual(64);
    expect(botStartPayload("Bad Page!", "short")).toBe("site-page");
    expect(botStartPayload("home", "x".repeat(60))).toBe("site-home");
    expect(botStartLink("aydalel_bot", "home", visitor)).toBe(
      `https://t.me/aydalel_bot?start=site-home-${visitor}`,
    );
  });

  it("accepts only real bot usernames", () => {
    expect(isBotUsername("aydalel_bot")).toBe(true);
    expect(isBotUsername("@aydalel_bot")).toBe(false);
    expect(isBotUsername("abc")).toBe(false);
    expect(isBotUsername("evil.com/x")).toBe(false);
    expect(isBotUsername(null)).toBe(false);
  });

  it("shows «Mening hovlim» in the menu only when the yard is enabled", () => {
    for (const lang of LOCALES) {
      const dict = getDictionary(lang);
      expect(dict.nav.yard).toBeTruthy();
      expect(dict.nav.telegramBot).toBeTruthy();
      expect(navLinks(lang, dict, ["stone_tools"]).some((l) => l.href.endsWith("/hovli"))).toBe(
        false,
      );
      const withYard = navLinks(lang, dict, ["stone_tools", "yard"]);
      expect(withYard.find((l) => l.href === `/${lang}/hovli`)?.route).toBe(true);
    }
  });
});
