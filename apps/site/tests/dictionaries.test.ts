import { describe, expect, it } from "vitest";

import { HOUSE_FILM } from "@/lib/film";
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

describe("lug'atlar: uy filmi yorliqlari va suhbat oynasi", () => {
  for (const [lang, dict] of Object.entries(DICTS)) {
    it(`${lang}: har bir film yorlig'iga nom va izoh bor`, () => {
      for (const { key } of HOUSE_FILM.markers) {
        const label = (
          dict.houses.build.markers as Record<string, { title: string; text: string }>
        )[key];
        expect(label?.title.trim(), key).toBeTruthy();
        expect(label?.text.trim(), key).toBeTruthy();
      }
    });
    it(`${lang}: suhbat oynasi matnlari bo'sh emas`, () => {
      const p = dict.houses.planner;
      for (const text of [
        p.chatTitle,
        p.chatNote,
        p.greeting,
        p.thanks,
        p.open,
        p.close,
        p.typing,
      ]) {
        expect(text.trim()).not.toBe("");
      }
    });
  }
});
