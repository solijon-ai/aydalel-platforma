import { describe, expect, it } from "vitest";
import { isSortableKind, nextSort, sortRows } from "./tableSort";

describe("sortRows", () => {
  const rows = [
    { id: "1", amount: "900.00", title: "Bordyur", due: "2026-11-30" },
    { id: "2", amount: "12000.50", title: "akmal", due: null },
    { id: "3", amount: "150.00", title: "Zina 10", due: "2026-10-01" },
    { id: "4", amount: null, title: "Zina 9", due: "2026-12-05" },
  ];

  it("summani son sifatida saralaydi, matn sifatida emas", () => {
    expect(sortRows(rows, "amount", "money", "asc").map((r) => r.id)).toEqual(["3", "1", "2", "4"]);
    expect(sortRows(rows, "amount", "money", "desc").map((r) => r.id)).toEqual([
      "2",
      "1",
      "3",
      "4",
    ]);
  });

  it("bo'sh qiymat har ikki yo'nalishda oxirida", () => {
    expect(sortRows(rows, "due", "date", "asc").at(-1)?.id).toBe("2");
    expect(sortRows(rows, "due", "date", "desc").at(-1)?.id).toBe("2");
  });

  it("matnda registrni hisobga olmaydi va raqamni tushunadi", () => {
    expect(sortRows(rows, "title", "text", "asc").map((r) => r.title)).toEqual([
      "akmal",
      "Bordyur",
      "Zina 9",
      "Zina 10",
    ]);
  });

  it("asl massivni o'zgartirmaydi", () => {
    const before = rows.map((r) => r.id);
    sortRows(rows, "amount", "money", "desc");
    expect(rows.map((r) => r.id)).toEqual(before);
  });
});

describe("nextSort", () => {
  it("o'sish → kamayish → saralashsiz", () => {
    const first = nextSort(null, "amount");
    expect(first).toEqual({ key: "amount", dir: "asc" });
    const second = nextSort(first, "amount");
    expect(second).toEqual({ key: "amount", dir: "desc" });
    expect(nextSort(second, "amount")).toBeNull();
    expect(nextSort(second, "title")).toEqual({ key: "title", dir: "asc" });
  });
});

describe("isSortableKind", () => {
  it("havola va JSON ustunlari saralanmaydi", () => {
    expect(isSortableKind(undefined)).toBe(true);
    expect(isSortableKind("money")).toBe(true);
    expect(isSortableKind("ref")).toBe(false);
    expect(isSortableKind("member")).toBe(false);
    expect(isSortableKind("json")).toBe(false);
  });
});
