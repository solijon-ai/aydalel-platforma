import { describe, expect, it } from "vitest";

import en from "@/lib/i18n/dictionaries/en";
import ru from "@/lib/i18n/dictionaries/ru";
import tr from "@/lib/i18n/dictionaries/tr";
import uz from "@/lib/i18n/dictionaries/uz";
import zh from "@/lib/i18n/dictionaries/zh";

const DICTS = { uz, ru, en, tr, zh };
const LOCATION = /navo|навои|karman|карман|纳沃伊/i;

describe("lug'atlar: joylashuv ko'rinadigan matnda", () => {
  for (const [lang, dict] of Object.entries(DICTS)) {
    it(`${lang}: contacts.subtitle bor, bo'sh emas va hududni nomlaydi`, () => {
      expect(dict.contacts.subtitle.trim()).not.toBe("");
      expect(dict.contacts.subtitle).toMatch(LOCATION);
    });
  }
});
