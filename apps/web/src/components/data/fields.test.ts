import { describe, expect, it } from "vitest";
import { collectCustom, spreadCustom } from "@/features/customFields";
import { en } from "@/i18n/en";
import { ru } from "@/i18n/ru";
import { uz } from "@/i18n/uz";
import { initialValues, toBody, type FormField } from "./fields";

const FIELDS: FormField[] = [
  { name: "title", kind: "text", required: true },
  { name: "amount", kind: "decimal" },
  { name: "days", kind: "int" },
  { name: "name", kind: "localized" },
  { name: "tags", kind: "tags" },
  { name: "active", kind: "bool" },
  { name: "settings", kind: "json" },
  { name: "secret", kind: "password" },
  { name: "code", kind: "text", createOnly: true },
];

describe("form conversion", () => {
  it("keeps money as strings and omits empty optional fields on create", () => {
    const values = initialValues(FIELDS);
    const { body, errors } = toBody(
      FIELDS,
      {
        ...values,
        title: " Deal ",
        amount: "1 250,50",
        days: "3",
        name: { uz: "Nom", ru: "", en: "" },
        tags: "a, b",
        code: "x",
      },
      "create",
    );
    expect(errors).toEqual({});
    expect(body).toEqual({
      title: "Deal",
      amount: "1250.50",
      days: 3,
      name: { uz: "Nom" },
      tags: ["a", "b"],
      active: false,
      settings: {},
      code: "x",
    });
  });

  it("normalizes phone numbers and rejects letters", () => {
    const phone: FormField[] = [{ name: "phone", kind: "tel" }];
    expect(toBody(phone, { phone: "+998 90 123-45-67" }, "create")).toEqual({
      body: { phone: "+998901234567" },
      errors: {},
    });
    expect(toBody(phone, { phone: "abc" }, "create").errors).toEqual({ phone: "invalid_phone" });
    expect(toBody(phone, { phone: "12" }, "create").errors).toEqual({ phone: "invalid_phone" });
    expect(toBody(phone, { phone: "" }, "create")).toEqual({ body: {}, errors: {} });
  });

  it("reports validation errors", () => {
    const { errors } = toBody(
      FIELDS,
      { ...initialValues(FIELDS), amount: "12a", days: "1.5", settings: "{" },
      "create",
    );
    expect(errors).toEqual({
      title: "required",
      amount: "invalid_number",
      days: "invalid_int",
      settings: "invalid_json",
    });
  });

  it("sends only changed fields on patch and never echoes secrets", () => {
    const source = {
      title: "Old",
      amount: "10.00",
      days: 1,
      name: { uz: "A" },
      tags: ["x"],
      active: true,
      settings: { a: 1 },
      secret: "***",
      code: "c",
    };
    const initial = initialValues(FIELDS, source);
    expect(initial.secret).toBe("");
    const { body } = toBody(FIELDS, { ...initial, amount: "", title: "New" }, "patch", initial);
    expect(body).toEqual({ title: "New", amount: null });
    const withSecret = toBody(FIELDS, { ...initial, secret: "s3cr3t" }, "patch", initial);
    expect(withSecret.body).toEqual({ secret: "s3cr3t" });
  });
});

describe("photos field", () => {
  const photos: FormField[] = [{ name: "photo_keys", kind: "photos" }];

  it("keeps uploaded keys as a list; empty is omitted on create and cleared on patch", () => {
    expect(initialValues(photos, { photo_keys: ["a.jpg", "b.jpg"] })).toEqual({
      photo_keys: ["a.jpg", "b.jpg"],
    });
    expect(initialValues(photos)).toEqual({ photo_keys: [] });
    expect(toBody(photos, { photo_keys: ["a.jpg"] }, "create").body).toEqual({
      photo_keys: ["a.jpg"],
    });
    expect(toBody(photos, { photo_keys: [] }, "create").body).toEqual({});
    expect(toBody(photos, { photo_keys: [] }, "patch", { photo_keys: ["a.jpg"] }).body).toEqual({
      photo_keys: [],
    });
  });
});

describe("custom fields", () => {
  it("round-trips values into the JSON column and merges with existing keys", () => {
    const spread = spreadCustom(
      { id: "1", custom_fields: { thickness: "3", grade: "A" } },
      "custom_fields",
    );
    expect(spread?.cf__thickness).toBe("3");
    const out = collectCustom({ title: "x", cf__thickness: "2" }, "custom_fields", {
      thickness: "3",
      grade: "A",
    });
    expect(out).toEqual({ title: "x", custom_fields: { thickness: "2", grade: "A" } });
    expect(collectCustom({ title: "x" }, "custom_fields")).toEqual({ title: "x" });
  });
});

describe("i18n dictionaries", () => {
  it("have the same keys in uz, ru and en with non-empty values", () => {
    const base = Object.keys(uz).sort();
    expect(Object.keys(ru).sort()).toEqual(base);
    expect(Object.keys(en).sort()).toEqual(base);
    for (const dict of [uz, ru, en] as Record<string, string>[]) {
      for (const k of base) expect(dict[k], k).toBeTruthy();
    }
  });
});
