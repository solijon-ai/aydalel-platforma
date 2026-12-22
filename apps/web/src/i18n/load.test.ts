import { describe, expect, it } from "vitest";
import { cachedMessages, loadMessages } from "./load";
import { uz } from "./uz";

describe("lug'atlarni yuklash", () => {
  it("o'zbekcha har doim tayyor", () => {
    expect(cachedMessages("uz")).toBe(uz);
  });

  it("boshqa til birinchi so'rovgacha yuklanmagan, keyin keshda", async () => {
    expect(cachedMessages("zh")).toBeUndefined();
    const dict = await loadMessages("zh");
    expect(cachedMessages("zh")).toBe(dict);
    expect(Object.keys(dict).sort()).toEqual(Object.keys(uz).sort());
  });

  it("bir vaqtdagi chaqiruvlar bitta lug'atni qaytaradi", async () => {
    const [a, b] = await Promise.all([loadMessages("ru"), loadMessages("ru")]);
    expect(a).toBe(b);
    expect(a["common.retry"]).not.toBe(uz["common.retry"]);
  });
});
