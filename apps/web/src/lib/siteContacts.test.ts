import { describe, expect, it } from "vitest";
import { applyDraft, hasDirectChannel, toDraft } from "./siteContacts";

describe("site contacts form", () => {
  it("reads phones from a list or a single value and localized text for the language", () => {
    const draft = toDraft(
      { phone: "+998 90 111 22 33", address: { uz: "Karmana", ru: "Кармана" }, hours: "9–18" },
      "ru",
    );
    expect(draft.phones).toBe("+998 90 111 22 33");
    expect(draft.address).toBe("Кармана");
    expect(draft.hours).toBe("9–18");
    expect(toDraft({ phones: ["a", "", 5, "b"] }, "uz").phones).toBe("a\nb");
  });

  it("keeps unrelated keys and other languages, drops emptied fields", () => {
    const site = {
      map: { lat: 40.1, lng: 65.3 },
      trust: [{ value: "10" }],
      phone: "old",
      telegram: "old_handle",
      address: { uz: "Karmana", ru: "Кармана" },
    };
    const draft = { ...toDraft(site, "uz"), phones: "+998 90 1; +998 91 2\n", telegram: " " };
    draft.address = "Navoiy, Karmana";
    const next = applyDraft(site, draft, "uz");
    expect(next.map).toEqual(site.map);
    expect(next.trust).toEqual(site.trust);
    expect(next.phones).toEqual(["+998 90 1", "+998 91 2"]);
    expect(next).not.toHaveProperty("phone");
    expect(next).not.toHaveProperty("telegram");
    expect(next.address).toEqual({ uz: "Navoiy, Karmana", ru: "Кармана" });
  });

  it("reads, saves and clears social links", () => {
    const draft = toDraft({ facebook: "kompaniya", youtube: "https://youtube.com/@k" }, "uz");
    expect(draft.facebook).toBe("kompaniya");
    expect(draft.youtube).toBe("https://youtube.com/@k");
    const next = applyDraft(
      { youtube: "old" },
      { ...draft, instagram: " nik ", youtube: "" },
      "uz",
    );
    expect(next).toMatchObject({ facebook: "kompaniya", instagram: "nik" });
    expect(next).not.toHaveProperty("youtube");
  });

  it("warns only when there is no phone and no messenger", () => {
    const empty = toDraft({}, "uz");
    expect(hasDirectChannel(empty)).toBe(false);
    expect(hasDirectChannel({ ...empty, email: "a@b.uz" })).toBe(false);
    expect(hasDirectChannel({ ...empty, whatsapp: "+998901234567" })).toBe(true);
    expect(hasDirectChannel({ ...empty, phones: "+998 90 123 45 67" })).toBe(true);
  });
});
